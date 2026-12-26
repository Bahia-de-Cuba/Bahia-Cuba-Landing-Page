/* ==========================================================================
   Hotel Bahía de Cuba — comportamiento de la landing
   Sin dependencias. Todo se degrada con elegancia si algo no está disponible.

   Archivo generado por tools/build-js.mjs a partir de src/js/ — no editar.
   ========================================================================== */
(function () {
  "use strict";

  /** Número de WhatsApp del hotel (formato internacional, sin signos). */
  var WHATSAPP = "51908925065";

  /** Sistema de reservas. Es el único sitio donde se reserva de verdad. */
  var URL_RESERVAS = "https://reservas.hotelbahiadecuba.com/es/reservar";

  /* Lectura de tarifas desde la base del hotel.
     La clave es la publicable (sb_publishable_): viaja al navegador por
     diseño y `habitaciones` solo permite leer. Sustituye a la anon JWT
     antigua, que se desactivó en noviembre al rotar las claves: la
     publicable se puede revocar sola, sin tocar la clave de servidor. Con esto las tarifas se cambian desde el
     panel y esta web las refleja sin volver a publicarla. */
  var SUPABASE_URL = "https://xahrwafxzymxnuphpacl.supabase.co";
  var SUPABASE_ANON = "sb_publishable_ruQp0GStCznTnesz8UIhgA_xoHaatXa";

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Cálculo solar del <head> (window.SOL). Sin él, las funciones de sol se apagan solas. */
  var SOL = window.SOL || null;

  var UN_MIN = 6e4;
  var UNA_HORA = 36e5;
  var UN_DIA = 864e5;

  /* Todo se muestra en la hora de Huarmey, esté donde esté el visitante */
  var fmtHora = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima", hour: "numeric", minute: "2-digit", hour12: true,
  });
  var fmtDia = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima", weekday: "short", day: "numeric",
  });
  var fmtFechaLarga = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima", weekday: "long", day: "numeric", month: "long",
  });
  var fmtDiaSemana = new Intl.DateTimeFormat("en-US", { timeZone: "America/Lima", weekday: "short" });

  /** "6:12 p. m.", unido con espacios de no separación para que nunca se parta en dos líneas. */
  function hora(d) {
    return fmtHora.format(d).replace(/\s/g, " ").replace("a.m.", "a. m.").replace("p.m.", "p. m.").replace(/ /g, "\u00a0");
  }

  /** "2 h 14 min", "35 min" */
  function duracion(ms) {
    var min = Math.max(0, Math.round(ms / UN_MIN));
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + " min";
    return m ? h + " h " + m + " min" : h + " h";
  }

  /** Hora de Lima (0–23) de un instante */
  function horaLima(t) {
    return new Date(+t - 5 * UNA_HORA).getUTCHours();
  }

  /** "2026-11-14" → mediodía de ese día en Huarmey */
  function diaDesdeISO(iso) {
    var p = (iso || "").split("-");
    if (p.length !== 3 || !SOL) return null;
    return SOL.mediodiaLima(+p[0], +p[1] - 1, +p[2]);
  }

  /** Avisa a los demás módulos de que algo cambió */
  function emitir(nombre, detalle) {
    document.dispatchEvent(new CustomEvent("bdc:" + nombre, { detail: detalle }));
  }

  /** Precio por noche de un tipo, leído del <select> del cotizador (fuente única) */
  function precioDe(tipo) {
    var opt = document.querySelector('#cRoom option[value="' + tipo + '"]');
    return opt ? Number(opt.dataset.precio) || 0 : 0;
  }

  /**
   * Dibuja anillos de puntos (el sol del logo) dentro de un <svg>.
   * anillos: [{ r: radio del anillo, p: radio del punto, claro: bool }]
   */
  function anillos(svg, lista, opciones) {
    var ns = "http://www.w3.org/2000/svg";
    var o = opciones || {};
    var frag = document.createDocumentFragment();
    var puntos = [];
    lista.forEach(function (a, i) {
      var n = Math.max(6, Math.floor((2 * Math.PI * a.r) / (a.p * 2 + (o.aire || 7))));
      var giro = i % 2 ? Math.PI / n : 0;
      for (var j = 0; j < n; j++) {
        var ang = -Math.PI / 2 + giro + (j / n) * Math.PI * 2;
        var c = document.createElementNS(ns, "circle");
        c.setAttribute("cx", (Math.cos(ang) * a.r).toFixed(2));
        c.setAttribute("cy", (Math.sin(ang) * a.r).toFixed(2));
        c.setAttribute("r", a.p);
        if (a.claro) c.setAttribute("class", "claro");
        if (o.retardo) c.style.setProperty("--d", (o.retardo(i, j, n)).toFixed(3) + "s");
        c.dataset.f = (j / n).toFixed(3);
        frag.appendChild(c);
        puntos.push(c);
      }
    });
    svg.appendChild(frag);
    return puntos;
  }

  /* ------------------------------------------------------------------
     1. HORA DE TUQUILLO — día, atardecer y noche
     El script del <head> ya puso data-hora antes de pintar. Aquí se
     mantiene al día (cada minuto), se muestra el reloj y el selector
     deja ver el cartel en otra hora sin perder la real.
     ------------------------------------------------------------------ */
  var horaReal = SOL ? SOL.estado(new Date()) : "noche";
  var horaElegida = null;

  (function horaDeTuquillo() {
    var raiz = document.documentElement;
    var botones = $$("[data-ver-hora]");
    var reloj = $("[data-reloj]");
    var solSvg = $("#solCartel");
    var fraseEl = $('[data-sol="frase"]');

    /* Altura del sol en el cartel: 0 arriba, 1 tras el hotel */
    function alturaSol(estado) {
      if (estado === "noche") return 0.08; // la luna, alta
      if (estado === "atardecer") return 0.62;
      if (!SOL || horaElegida) return 0.12;
      var alt = SOL.altura(new Date());
      return Math.min(0.62, Math.max(0.04, 0.66 - alt / 95));
    }

    function pintar() {
      var estado = horaElegida || horaReal;
      raiz.dataset.hora = estado;
      botones.forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.dataset.verHora === estado));
      });
      if (solSvg) solSvg.style.setProperty("--sol-y", alturaSol(estado));
    }

    function tic() {
      var ahora = new Date();
      if (reloj) reloj.textContent = hora(ahora);
      if (!SOL) return;
      var antes = horaReal;
      horaReal = SOL.estado(ahora);

      var h = SOL.horas(SOL.hoyLima(ahora));
      if (fraseEl) {
        // Las horas salen del formateador (texto seguro), así que se pueden poner en negrita
        if (ahora < h.puesta) {
          fraseEl.innerHTML = "Hoy el sol se pone sobre el Pacífico a las <strong>" + hora(h.puesta) +
            "</strong> · faltan " + duracion(h.puesta - ahora) + ".";
        } else {
          var manana = SOL.horas(new Date(+SOL.hoyLima(ahora) + UN_DIA));
          fraseEl.innerHTML = "Hoy el sol se puso a las " + hora(h.puesta) +
            " sobre el Pacífico. Mañana se pone a las <strong>" + hora(manana.puesta) + "</strong>";
        }
      }
      pintar();
      if (antes !== horaReal) emitir("hora", horaReal);
    }

    botones.forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.dataset.verHora;
        horaElegida = v === horaReal ? null : v;
        pintar();
      });
    });

    tic();
    setInterval(tic, 30000);
  })();

  /* ------------------------------------------------------------------
     2. SOL DE PUNTOS — el anillo del logo, como sistema de luz
     El del cartel se arma punto a punto al cargar (del centro hacia
     fuera). Los puntos grandes van dentro y se achican hacia el borde,
     como en el logo.
     ------------------------------------------------------------------ */
  (function solDePuntos() {
    var svg = $("#solCartel");
    if (!svg) return;
    var lista = [];
    for (var i = 0; i < 7; i++) {
      lista.push({ r: 96 + i * 30, p: +(13.5 - i * 1.6).toFixed(2), claro: i === 0 });
    }
    anillos(svg, lista, {
      aire: 8,
      retardo: reduceMotion ? null : function (anillo, j, n) {
        // del centro hacia afuera, con un barrido que da la vuelta
        return 0.25 + anillo * 0.075 + (j / n) * 0.18;
      },
    });
  })();

  /* ------------------------------------------------------------------
     3. CABECERA Y BARRA MÓVIL
     Un solo rAF de scroll. La cabecera se esconde al bajar y vuelve al
     subir; la barra móvil aparece cuando el botón del cartel ya no se ve
     y se aparta cuando el formulario de reserva está en pantalla.
     ------------------------------------------------------------------ */
  (function cabeceraYBarra() {
    var cab = $("#cabecera");
    var barra = $("#barraMovil");
    var cartel = $("#inicio");
    if (!cab) return;

    var ultimo = window.scrollY;
    var pendiente = false;
    var menuAbierto = function () {
      var m = $("#menuMovil");
      return m && m.dataset.estado === "abierto";
    };

    function leer() {
      pendiente = false;
      var y = window.scrollY;
      var altoCartel = cartel ? cartel.offsetHeight : 600;
      var estado = "arriba";
      if (y > 24) estado = "abajo";
      // Se esconde solo al bajar con decisión, pasado el cartel (histéresis de 8px)
      if (y > altoCartel && y - ultimo > 8 && !menuAbierto()) estado = "oculta";
      else if (cab.dataset.estado === "oculta" && ultimo - y < 8 && y > altoCartel) estado = "oculta";
      cab.dataset.estado = estado;
      ultimo = y;
    }

    window.addEventListener("scroll", function () {
      if (!pendiente) {
        pendiente = true;
        requestAnimationFrame(leer);
      }
    }, { passive: true });
    leer();

    /* Barra móvil */
    if (barra && "IntersectionObserver" in window) {
      var accionCartel = $(".cartel__acciones");
      var reserva = $("#reservar");
      var accionVisible = true, reservaVisible = false;
      var actualizar = function () {
        barra.dataset.visible = String(!accionVisible && !reservaVisible);
      };
      new IntersectionObserver(function (e) {
        accionVisible = e[0].isIntersecting;
        actualizar();
      }).observe(accionCartel || cartel);
      if (reserva) {
        new IntersectionObserver(function (e) {
          reservaVisible = e[0].isIntersecting;
          actualizar();
        }, { rootMargin: "0px 0px -35% 0px" }).observe(reserva);
      }
    }

    /* Enlace activo del menú según la sección en pantalla */
    var enlaces = $$(".cabecera__nav a");
    if (enlaces.length && "IntersectionObserver" in window) {
      var porId = {};
      enlaces.forEach(function (a) { porId[a.getAttribute("href").slice(1)] = a; });
      var io = new IntersectionObserver(function (entradas) {
        entradas.forEach(function (en) {
          var a = porId[en.target.id];
          if (!a) return;
          if (en.isIntersecting) {
            enlaces.forEach(function (x) { x.removeAttribute("aria-current"); });
            a.setAttribute("aria-current", "true");
          }
        });
      }, { rootMargin: "-45% 0px -50% 0px" });
      Object.keys(porId).forEach(function (id) {
        var s = document.getElementById(id);
        if (s) io.observe(s);
      });
    }
  })();

  /* ------------------------------------------------------------------
     4. MENÚ MÓVIL (Esc, foco atrapado y aria-expanded)
     ------------------------------------------------------------------ */
  (function menuMovil() {
    var abrir = $("#abrirMenu");
    var cerrar = $("#cerrarMenu");
    var panel = $("#menuMovil");
    if (!abrir || !panel || !cerrar) return;

    function enfocables() {
      return $$("a, button", panel);
    }

    function set(abierto) {
      abrir.setAttribute("aria-expanded", String(abierto));
      document.body.style.overflow = abierto ? "hidden" : "";
      if (abierto) {
        panel.hidden = false;
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { panel.dataset.estado = "abierto"; });
        });
        cerrar.focus();
      } else {
        panel.dataset.estado = "cerrado";
        var fin = function () { if (panel.dataset.estado === "cerrado") panel.hidden = true; };
        if (reduceMotion) fin();
        else setTimeout(fin, 320);
        abrir.focus();
      }
    }

    abrir.addEventListener("click", function () { set(true); });
    cerrar.addEventListener("click", function () { set(false); });
    $$("a", panel).forEach(function (a) {
      a.addEventListener("click", function () { set(false); });
    });
    panel.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") return set(false);
      if (ev.key !== "Tab") return;
      var f = enfocables(), primero = f[0], ultimo = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === primero) { ev.preventDefault(); ultimo.focus(); }
      else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primero.focus(); }
    });
  })();

  /* ------------------------------------------------------------------
     5. REVELADOS AL BAJAR
     Solo se ocultan los elementos que al cargar están fuera de pantalla:
     lo que ya se ve, se queda visible. Sin IntersectionObserver o con
     movimiento reducido, todo está a la vista desde el principio.
     ------------------------------------------------------------------ */
  (function revelados() {
    if (reduceMotion || !("IntersectionObserver" in window)) return;

    $$(".seccion .rotulo-seccion, .pie__rotulo").forEach(function (el) { el.dataset.revelar = "rotulo"; });
    $$(".seccion .foto-pegada").forEach(function (el) { el.dataset.revelar = "foto"; });
    $$(".cartelera, .programa, .casa__lista, .muro, .opiniones__lista, .instrumentos").forEach(function (el) {
      el.dataset.revelar = "lista";
      Array.prototype.forEach.call(el.children, function (h, i) { h.style.setProperty("--n", i); });
    });

    var io = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add("revelado");
        io.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px -12% 0px" });

    var alto = window.innerHeight;
    $$("[data-revelar]").forEach(function (el) {
      if (el.getBoundingClientRect().top < alto) return; // ya está a la vista
      el.classList.add("por-revelar");
      io.observe(el);
    });
  })();

  /* ------------------------------------------------------------------
     6. TIRA — corre en bucle; con movimiento reducido se queda quieta
     ------------------------------------------------------------------ */
  (function tira() {
    var t = $(".tira");
    var pista = t && $(".tira__pista", t);
    if (!pista || reduceMotion) return;
    $$("li", pista).forEach(function (li) {
      var copia = li.cloneNode(true);
      copia.setAttribute("aria-hidden", "true");
      pista.appendChild(copia);
    });
    t.classList.add("tira--anim");
  })();

  /* ------------------------------------------------------------------
     7. TARIFAS — una sola fuente y en vivo
     El <select> del cotizador es la fuente: las filas de habitaciones, el
     «desde S/» y el buscador leen de él. Al cargar se piden las tarifas
     reales a la base; si la consulta falla (sin red, base dormida) se
     quedan las publicadas en el HTML, que hacen de respaldo.
     ------------------------------------------------------------------ */
  (function tarifas() {
    var select = $("#cRoom");
    if (!select) return;

    function pintar() {
      var min = Infinity;
      $$("option", select).forEach(function (o) {
        var p = Number(o.dataset.precio);
        if (p > 0 && p < min) min = p;
      });
      $$(".js-precio[data-tipo]").forEach(function (span) {
        span.textContent = precioDe(span.dataset.tipo);
      });
      if (min < Infinity) {
        $$("[data-precio-min]").forEach(function (s) { s.textContent = min; });
      }
      emitir("tarifas");
    }

    pintar();
    if (!window.fetch) return;

    fetch(SUPABASE_URL + "/rest/v1/habitaciones?select=tipo,precio_noche,capacidad_max", {
      headers: { apikey: SUPABASE_ANON, Authorization: "Bearer " + SUPABASE_ANON },
    })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (filas) {
        if (!Array.isArray(filas) || !filas.length) return;
        var cambio = false;
        filas.forEach(function (f) {
          // Solo los cinco tipos conocidos: nada que venga de la base se mete en un selector sin validar
          if (typeof f.tipo !== "string" || !/^(individual|matrimonial|doble|triple|familiar)$/.test(f.tipo)) return;
          var tipo = f.tipo.charAt(0).toUpperCase() + f.tipo.slice(1);
          var opt = select.querySelector('option[value="' + tipo + '"]');
          if (!opt) return;
          // Con céntimos: la tarifa se muestra tal cual la guarda el hotel
          var n = Number(f.precio_noche);
          if (Number.isFinite(n) && n > 0 && opt.dataset.precio !== String(n)) {
            opt.dataset.precio = String(n);
            cambio = true;
          }
          // Aforo real de la base: el cotizador lo usa antes que su tabla de respaldo
          if (Number.isInteger(f.capacidad_max) && f.capacidad_max > 0 && opt.dataset.capacidad !== String(f.capacidad_max)) {
            opt.dataset.capacidad = String(f.capacidad_max);
            cambio = true;
          }
        });
        if (!cambio) return;
        pintar();
        select.dispatchEvent(new Event("change", { bubbles: true }));
      })
      .catch(function () {
        /* Sin conexión con la base se quedan las tarifas publicadas en el HTML. */
      });

    /* Precios por fechas (Navidad, feriados...) que pone recepción desde el
       panel de la app. Se guardan en `data-especiales` de cada opción como
       [[desde, hasta, precio], ...] —las dos fechas son noches incluidas— y el
       cotizador suma noche a noche, igual que cobra la app. Si la consulta
       falla, el cotizador sigue con la tarifa normal: es solo una estimación,
       el importe de verdad lo fija la app al reservar. */
    var hoyLima = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    fetch(
      SUPABASE_URL + "/rest/v1/tarifas_especiales?select=habitacion_tipo,fecha_desde,fecha_hasta,precio_noche" +
        "&fecha_hasta=gte." + hoyLima + "&order=fecha_desde",
      { headers: { apikey: SUPABASE_ANON, Authorization: "Bearer " + SUPABASE_ANON } }
    )
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (filas) {
        if (!Array.isArray(filas) || !filas.length) return;
        var FECHA = /^\d{4}-\d{2}-\d{2}$/;
        var porTipo = {};
        filas.forEach(function (f) {
          if (typeof f.habitacion_tipo !== "string" || !/^(individual|matrimonial|doble|triple|familiar)$/.test(f.habitacion_tipo)) return;
          if (!FECHA.test(f.fecha_desde) || !FECHA.test(f.fecha_hasta) || f.fecha_hasta < f.fecha_desde) return;
          var n = Number(f.precio_noche);
          if (!Number.isFinite(n) || n <= 0) return;
          var tipo = f.habitacion_tipo.charAt(0).toUpperCase() + f.habitacion_tipo.slice(1);
          (porTipo[tipo] = porTipo[tipo] || []).push([f.fecha_desde, f.fecha_hasta, n]);
        });
        var cambio = false;
        Object.keys(porTipo).forEach(function (tipo) {
          var opt = select.querySelector('option[value="' + tipo + '"]');
          if (!opt) return;
          opt.dataset.especiales = JSON.stringify(porTipo[tipo]);
          cambio = true;
        });
        if (cambio) select.dispatchEvent(new Event("change", { bubbles: true }));
      })
      .catch(function () {
        /* Sin precios por fechas, el cotizador usa la tarifa normal. */
      });
  })();

  /* ------------------------------------------------------------------
     8. ¿CON QUIÉN VIAJAS? — recomienda la habitación
     Con quién y cuántos → el cuarto que les queda, con su precio vivo.
     Marca en la cartelera los que sirven y apaga los que no, y deja el
     cotizador listo con la misma elección.
     ------------------------------------------------------------------ */
  (function conQuienViajas() {
    var form = $("#buscador");
    if (!form) return;

    var nEl = $("#buscadorN");
    var menos = $('[data-paso="-1"]', form);
    var mas = $('[data-paso="1"]', form);
    var mascota = $("#buscadorMascota");
    var veredicto = $("#veredicto");
    var filas = $$(".fila");
    var v = function (k) { return $('[data-veredicto="' + k + '"]', veredicto); };

    /* Aforo de respaldo; si la base trae `capacidad_max`, manda esa (07-tarifas.js) */
    var CAP = { Individual: 1, Matrimonial: 2, Doble: 3, Triple: 4, Familiar: 6 };
    function capDe(tipo) {
      var opt = document.querySelector('#cRoom option[value="' + tipo + '"]');
      return Number(opt && opt.dataset.capacidad) || CAP[tipo];
    }
    var CAMAS = {
      Individual: "1 cama de 1.5 plazas, silenciosa para descansar o trabajar.",
      Matrimonial: "1 cama de 2 plazas, para descansar en pareja.",
      Doble: "1 cama de 2 plazas + camarote.",
      Triple: "3 camas individuales: cada uno en la suya.",
      Familiar: "2 camarotes: todos juntos en un mismo cuarto.",
    };
    var POR_DEFECTO = { solo: 1, pareja: 2, amigos: 3, familia: 4 };
    var n = 2;
    var quien = "pareja";

    /** La regla: el cuarto más ajustado que les sirve, según con quién van */
    function elegir() {
      if (n <= 1) return "Individual";
      if (n === 2) {
        if (quien === "amigos") return "Doble";
        return "Matrimonial";
      }
      if (n === 3) return quien === "amigos" ? "Triple" : "Doble";
      if (n === 4) return "Triple";
      return "Familiar";
    }

    function razon(tipo) {
      if (tipo === "Doble" && quien === "amigos") return "1 cama de 2 plazas + camarote: cada uno en su cama.";
      if (tipo === "Doble" && n === 3) return "1 cama de 2 plazas + camarote, para los tres.";
      if (tipo === "Triple" && n === 4) return "3 camas individuales, para hasta 4 personas.";
      if (tipo === "Familiar") return "2 camarotes: hasta 6 personas en un mismo cuarto.";
      return CAMAS[tipo];
    }

    function actualizar(animar) {
      nEl.textContent = n;
      menos.disabled = n <= 1;
      mas.disabled = n >= 6;

      var tipo = elegir();
      // Si la base cambió un aforo y la regla ya no cabe, el cuarto más chico que sí
      if (capDe(tipo) < n) {
        tipo = ["Individual", "Matrimonial", "Doble", "Triple", "Familiar"]
          .filter(function (t) { return capDe(t) >= n; })
          .sort(function (a, b) { return capDe(a) - capDe(b); })[0] || "Familiar";
      }
      var precio = precioDe(tipo);
      v("nombre").textContent = tipo;
      v("razon").textContent = razon(tipo);
      v("precio").textContent = precio;
      v("reservar").href = URL_RESERVAS + "?tipo=" + tipo.toLowerCase();
      v("mascota").hidden = !mascota.checked;
      if (animar) {
        veredicto.removeAttribute("data-cambio");
        void veredicto.offsetWidth;
        veredicto.setAttribute("data-cambio", "");
      }

      filas.forEach(function (f) {
        var cap = capDe(f.dataset.room);
        f.dataset.encaja = cap >= n ? "si" : "no";
        if (f.dataset.room === tipo) f.setAttribute("data-recomendada", "");
        else f.removeAttribute("data-recomendada");
      });

      // El cotizador queda con la misma elección
      var room = $("#cRoom"), guests = $("#cGuests");
      if (room && guests && animar) {
        room.value = tipo;
        guests.value = String(n);
        room.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    form.addEventListener("submit", function (e) { e.preventDefault(); });
    form.addEventListener("change", function (e) {
      if (e.target.name === "quien") {
        quien = e.target.value;
        n = POR_DEFECTO[quien];
      }
      actualizar(true);
    });
    [menos, mas].forEach(function (b) {
      b.addEventListener("click", function () {
        n = Math.min(6, Math.max(1, n + parseInt(b.dataset.paso, 10)));
        if (n === 1) {
          quien = "solo";
          $('input[value="solo"]', form).checked = true;
        } else if (quien === "solo") {
          quien = n === 2 ? "pareja" : "amigos";
          $('input[value="' + quien + '"]', form).checked = true;
        }
        actualizar(true);
      });
    });
    document.addEventListener("bdc:tarifas", function () { actualizar(false); });

    actualizar(false);
  })();

  /* ------------------------------------------------------------------
     9. FOTO QUE ACOMPAÑA AL CURSOR (cartelera, escritorio)
     En pantallas con ratón la cartelera es solo texto y la foto de cada
     habitación sigue al cursor con un muelle suave. En móvil la foto va
     dentro de cada fila, así que esto no hace nada.
     ------------------------------------------------------------------ */
  (function previaCartelera() {
    var lista = $("#cartelera");
    if (!lista || reduceMotion) return;
    var mq = window.matchMedia("(hover: hover) and (min-width: 1024px)");

    var previa = document.createElement("figure");
    previa.className = "previa";
    previa.setAttribute("aria-hidden", "true");
    previa.innerHTML = '<img alt="" decoding="async"><figcaption class="costura"></figcaption>';
    document.body.appendChild(previa);
    var img = $("img", previa), pie = $("figcaption", previa);

    var x = 0, y = 0, tx = 0, ty = 0, vx = 0, corriendo = false, activa = false;

    function bucle() {
      // muelle amortiguado: rígido 0.14, amortiguado por la mezcla
      var dx = tx - x, dy = ty - y;
      x += dx * 0.16;
      y += dy * 0.16;
      vx = vx * 0.8 + dx * 0.02;
      previa.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) rotate(" +
        (-3 + Math.max(-6, Math.min(6, vx))).toFixed(2) + "deg)";
      if (activa || Math.abs(dx) + Math.abs(dy) > 0.5) requestAnimationFrame(bucle);
      else corriendo = false;
    }

    function mover(ev) {
      tx = ev.clientX + 28;
      ty = ev.clientY - 160;
      if (!corriendo) {
        corriendo = true;
        requestAnimationFrame(bucle);
      }
    }

    $$(".fila", lista).forEach(function (fila) {
      var foto = $(".fila__foto img", fila);
      var cap = $(".fila__foto figcaption", fila);
      fila.addEventListener("pointerenter", function (ev) {
        if (!mq.matches || ev.pointerType !== "mouse") return;
        img.src = foto.currentSrc || foto.src;
        pie.textContent = cap ? cap.textContent : "";
        if (!activa) {
          x = tx = ev.clientX + 28;
          y = ty = ev.clientY - 160;
        }
        activa = true;
        previa.dataset.visible = "true";
        mover(ev);
      });
      fila.addEventListener("pointermove", function (ev) { if (activa) mover(ev); });
    });
    lista.addEventListener("pointerleave", function () {
      activa = false;
      previa.dataset.visible = "false";
    });
  })();

  /* ------------------------------------------------------------------
     10. ATARDECER EN VIVO
     Puesta, salida y hora dorada para la ubicación exacta del hotel, hoy
     o el día que el visitante elija; el sol recorre su arco según la hora
     real, y abajo van los próximos siete atardeceres.
     ------------------------------------------------------------------ */
  (function atardecer() {
    var seccion = $("#atardecer");
    if (!seccion || !SOL) return;

    var q = function (k) { return $('[data-atardecer="' + k + '"]', seccion); };
    var fechaEl = $("#fechaSol");
    var grupoSol = $("#arcoSolPuntos");
    var mar = $("#arcoMar");
    var semana = $("#semanaSol");
    var ns = "http://www.w3.org/2000/svg";
    var elegido = null;

    // Sol pequeño de puntos para el arco
    anillos(grupoSol, [
      { r: 9, p: 4.2 }, { r: 19, p: 3.4 }, { r: 28, p: 2.4 }, { r: 36, p: 1.5 },
    ], { aire: 4 });

    // Mar en trama: filas de puntos que se achican hacia abajo
    var puntosMar = [];
    for (var fila = 0; fila < 5; fila++) {
      var r = 3.4 - fila * 0.62, paso = 13;
      for (var cx = (fila % 2) * paso / 2; cx <= 640; cx += paso) {
        var c = document.createElementNS(ns, "circle");
        c.setAttribute("cx", cx);
        c.setAttribute("cy", 300 + fila * 9);
        c.setAttribute("r", r.toFixed(2));
        mar.appendChild(c);
        puntosMar.push(c);
      }
    }

    // Punto de la curva cuadrática del arco (mismos valores que el path)
    function enArco(t) {
      var x = (1 - t) * (1 - t) * 40 + 2 * (1 - t) * t * 320 + t * t * 600;
      var y = (1 - t) * (1 - t) * 290 + 2 * (1 - t) * t * -70 + t * t * 290;
      return { x: x, y: y };
    }

    function pintar() {
      var ahora = new Date();
      var dia = elegido || SOL.hoyLima(ahora);
      var h = SOL.horas(dia);
      var esHoy = !elegido || +SOL.hoyLima(ahora) === +dia;

      var dh = h; // el día cuyos datos se cuentan abajo
      q("salida-corta").textContent = hora(h.salida);
      q("puesta-corta").textContent = hora(h.puesta);

      var t;
      if (esHoy) {
        q("etiqueta").textContent = "Hoy, a las";
        q("hora").textContent = hora(h.puesta);
        if (ahora < h.salida) {
          q("falta").textContent = "Todavía no amanece: el sol sale a las " + hora(h.salida);
          t = 0;
        } else if (ahora < h.puesta) {
          q("falta").textContent = "Faltan " + duracion(h.puesta - ahora) + ". La hora dorada empieza a las " + hora(h.dorada);
          t = (ahora - h.salida) / (h.puesta - h.salida);
        } else {
          // Ya pasó: la respuesta útil es la de mañana
          var m = SOL.horas(new Date(+dia + UN_DIA));
          q("etiqueta").textContent = "Mañana, a las";
          q("hora").textContent = hora(m.puesta);
          // hora() ya termina en "m.", así que no se le pone otro punto detrás
          q("falta").textContent = "Hoy se puso a las " + hora(h.puesta) + " La hora dorada de mañana empieza a las " + hora(m.dorada);
          dh = m;
          t = 1;
        }
        q("ahora").textContent = t <= 0 || t >= 1 ? "El sol, bajo el mar" : "El sol, ahora";
      } else {
        var largo = fmtFechaLarga.format(dia);
        q("etiqueta").textContent = largo.charAt(0).toUpperCase() + largo.slice(1) + ", a las";
        q("hora").textContent = hora(h.puesta);
        q("falta").textContent = "Ese día la hora dorada empieza a las " + hora(h.dorada);
        q("ahora").textContent = "Ese día, al caer la tarde";
        t = 0.93;
      }

      // El arco cuenta el mismo día que la respuesta grande
      q("salida-corta").textContent = hora(dh.salida);
      q("puesta-corta").textContent = hora(dh.puesta);
      var quien = !esHoy ? "Ese día el sol sale" : dh === h ? "Hoy el sol salió" : "Mañana el sol sale";
      q("detalle").textContent = quien + " a las " + hora(dh.salida) + " y hay " +
        duracion(dh.puesta - dh.salida) + " de luz.";

      var pos = enArco(Math.min(1, Math.max(0, t)));
      var bajo = t <= 0 || t >= 1 ? 46 : 0; // bajo el horizonte, escondido por la máscara
      grupoSol.setAttribute("transform", "translate(" + pos.x.toFixed(1) + " " + (pos.y + bajo).toFixed(1) + ")");

      // Reflejo: los puntos del mar bajo el sol se encienden cerca del ocaso
      var cerca = t > 0.75 && t < 1;
      puntosMar.forEach(function (c) {
        var dx = Math.abs(+c.getAttribute("cx") - pos.x);
        c.style.fill = cerca && dx < 40 ? "var(--rojo)" : "";
      });
    }

    function pintarSemana() {
      var hoy = SOL.hoyLima(new Date());
      var html = "";
      for (var i = 0; i < 7; i++) {
        var d = new Date(+hoy + i * UN_DIA);
        var corto = fmtDiaSemana.format(d);
        var finde = corto === "Sat" || corto === "Sun";
        var etiqueta = i === 0 ? "hoy" : i === 1 ? "mañana" : fmtDia.format(d).replace(".", "");
        html += "<li" + (finde ? " data-finde" : "") + '><span class="semana__dia">' + etiqueta +
          '</span><span class="semana__hora">' + hora(SOL.horas(d).puesta) + "</span></li>";
      }
      semana.innerHTML = html;
    }

    // Máscara: el sol se esconde bajo el horizonte
    var svg = $("#arcoSol");
    var defs = document.createElementNS(ns, "defs");
    defs.innerHTML = '<clipPath id="sobreHorizonte"><rect x="-60" y="-120" width="760" height="410"/></clipPath>';
    svg.insertBefore(defs, svg.firstChild);
    var envoltura = document.createElementNS(ns, "g");
    envoltura.setAttribute("clip-path", "url(#sobreHorizonte)");
    grupoSol.parentNode.insertBefore(envoltura, grupoSol);
    envoltura.appendChild(grupoSol);

    if (fechaEl) {
      var hoyISO = new Date(Date.now() - 5 * UNA_HORA).toISOString().slice(0, 10);
      fechaEl.min = hoyISO;
      fechaEl.value = hoyISO;
      fechaEl.addEventListener("change", function () {
        elegido = diaDesdeISO(fechaEl.value);
        pintar();
      });
    }

    pintar();
    pintarSemana();
    setInterval(pintar, 60000);
  })();

  /* ------------------------------------------------------------------
     11. COTIZADOR — calcula y manda al sistema de reservas

     Una reserva puede llevar varias habitaciones (hasta MAX_HABITACIONES),
     todas con las mismas fechas y un solo pago. La primera fila son los
     <select> de siempre, #cRoom y #cGuests: de ellos leen 07-tarifas.js
     (precios, aforos) y 08-con-quien-viajas.js, así que no cambian. Las
     demás filas las añade «Agregar otra habitación» y sacan precio y aforo
     de las <option> de #cRoom, que es la fuente única.
     ------------------------------------------------------------------ */
  (function cotizador() {
    var form = $("#formCotizacion");
    if (!form) return;

    var UN_DIA = 86400000;
    /** Igual que MAX_HABITACIONES_POR_RESERVA en la app de reservas. */
    var MAX_HABITACIONES = 4;
    var inEl = $("#cCheckin");
    var outEl = $("#cCheckout");
    var roomEl = $("#cRoom");
    var guestsEl = $("#cGuests");
    var totalEl = $("#calcTotal");
    var detalleEl = $("#calcDetalle");
    var avisoEl = $("#calcAviso");
    var extrasEl = $("#cExtras");
    var agregarEl = $("#cAgregar");
    var solLlegada = $("[data-sol-llegada]");
    var solLlegadaHora = $("[data-sol-llegada-hora]");

    /** Filas añadidas: { fila, room, guests }. La primera no está aquí. */
    var extras = [];

    var iso = function (d) { return d.toISOString().slice(0, 10); };

    function aviso(texto) {
      if (!avisoEl) return;
      avisoEl.textContent = texto || "";
      avisoEl.hidden = !texto;
    }

    function noches() {
      if (!inEl.value || !outEl.value) return 0;
      var d = Math.round((new Date(outEl.value) - new Date(inEl.value)) / UN_DIA);
      return d > 0 ? d : 0;
    }

    /** La <option> de #cRoom con los datos de ese tipo (precio, aforo, tarifas). */
    function opcionDe(tipo) {
      for (var i = 0; i < roomEl.options.length; i++) {
        if (roomEl.options[i].value === tipo) return roomEl.options[i];
      }
      return null;
    }

    /** Todas las habitaciones elegidas, en orden: [{ tipo, huespedes }]. */
    function filas() {
      var lista = [{ tipo: roomEl.value, huespedes: parseInt(guestsEl.value, 10) }];
      extras.forEach(function (e) {
        lista.push({ tipo: e.room.value, huespedes: parseInt(e.guests.value, 10) });
      });
      return lista;
    }

    /**
     * Precio de cada noche de la estadía para un tipo (la de salida no
     * cuenta). Las noches dentro de un precio por fechas (`data-especiales`,
     * de 07-tarifas.js) pagan ese precio; el resto, la tarifa normal. Misma
     * regla que `totalEstadia()` en la app de reservas, que es quien cobra.
     */
    function preciosPorNoche(tipo) {
      var n = noches();
      var opt = opcionDe(tipo);
      // Con céntimos si la base los tiene
      var base = Number((opt && opt.dataset.precio) || "0");
      var especiales = [];
      try {
        especiales = JSON.parse((opt && opt.dataset.especiales) || "[]");
      } catch (e) {
        especiales = [];
      }
      var lista = [];
      var dia = Date.parse(inEl.value + "T00:00:00Z");
      for (var i = 0; i < n; i++) {
        var hoy = new Date(dia + i * UN_DIA).toISOString().slice(0, 10);
        var precio = base;
        for (var j = 0; j < especiales.length; j++) {
          if (especiales[j][0] <= hoy && hoy <= especiales[j][1]) {
            precio = Number(especiales[j][2]);
            break;
          }
        }
        lista.push(precio);
      }
      return lista;
    }

    var suma = function (lista) {
      return Math.round(lista.reduce(function (s, p) { return s + p; }, 0) * 100) / 100;
    };

    /** «2 noches × S/ 180 + 2 noches × S/ 250», en el orden en que aparecen. */
    function detalle(lista) {
      var grupos = [];
      lista.forEach(function (p) {
        var g = grupos.filter(function (x) { return x.precio === p; })[0];
        if (g) g.noches++;
        else grupos.push({ precio: p, noches: 1 });
      });
      return grupos
        .map(function (g) {
          return g.noches + (g.noches === 1 ? " noche" : " noches") + " × S/ " + g.precio;
        })
        .join(" + ");
    }

    /**
     * Aforo de un tipo.
     *
     * Manda `data-capacidad`, que lo pone 07-tarifas.js con lo que dice la
     * columna `capacidad_max` de la base: si el hotel cambia un aforo, la web
     * se entera sola. La tabla de aquí abajo es solo el respaldo para cuando
     * la base no contesta.
     *
     * Ese respaldo tiene que llevar TODOS los tipos del desplegable. El que
     * falte no avisa nunca, porque `CAPACIDAD[tipo]` sale `undefined` y la
     * condición se cae en silencio: así estuvo Triple, admitiendo peticiones
     * de seis personas sin rechistar.
     */
    var CAPACIDAD = {
      Individual: 1,
      Matrimonial: 2,
      Doble: 3,
      Triple: 4,
      Familiar: 6,
    };

    function capacidad(tipo) {
      var opt = opcionDe(tipo);
      return Number(opt && opt.dataset.capacidad) || CAPACIDAD[tipo];
    }

    /** La primera habitación que no tiene sitio para sus huéspedes, o null. */
    function filaSinSitio(lista) {
      for (var i = 0; i < lista.length; i++) {
        var cap = capacidad(lista[i].tipo);
        if (cap && lista[i].huespedes > cap) return { indice: i, tipo: lista[i].tipo, cap: cap };
      }
      return null;
    }

    function textoSinSitio(m, varias) {
      return "La habitación " + (varias ? m.indice + 1 + " (" + m.tipo + ")" : m.tipo) +
        " admite hasta " + m.cap + (m.cap === 1 ? " persona" : " personas") +
        ". Elige una más grande, agrega otra habitación o escríbenos por camas extra.";
    }

    function recalcular() {
      // El check-out siempre al menos un día después del check-in
      if (inEl.value) {
        var minOut = iso(new Date(new Date(inEl.value).getTime() + UN_DIA));
        outEl.min = minOut;
        if (outEl.value && outEl.value < minOut) outEl.value = minOut;
      }

      var n = noches();
      var lista = filas();
      var precios = lista.map(function (f) { return n ? preciosPorNoche(f.tipo) : []; });
      var total = suma(precios.map(suma));
      totalEl.textContent = total.toFixed(2);

      if (!n) {
        detalleEl.textContent = "Elige tus fechas para ver el total";
      } else if (lista.length === 1) {
        detalleEl.textContent = detalle(precios[0]);
      } else {
        // Varias: «2 noches · Matrimonial S/ 440 + Triple S/ 620»
        detalleEl.textContent = n + (n === 1 ? " noche · " : " noches · ") +
          lista.map(function (f, i) { return f.tipo + " S/ " + suma(precios[i]); }).join(" + ");
      }

      var m = filaSinSitio(lista);
      aviso(m ? textoSinSitio(m, lista.length > 1) : "");

      if (agregarEl) agregarEl.hidden = lista.length >= MAX_HABITACIONES;

      // A qué hora cae el sol el día que llegan (solo si el cálculo solar está)
      var sol = typeof SOL !== "undefined" ? SOL : null;
      var dia = sol && typeof diaDesdeISO === "function" ? diaDesdeISO(inEl.value) : null;
      if (solLlegada && solLlegadaHora && dia) {
        solLlegadaHora.textContent = hora(sol.horas(dia).puesta);
        solLlegada.hidden = false;
      }
    }

    /* ---------- Filas extra ---------- */

    /** «Habitación 2», «Habitación 3»... tras añadir o quitar. */
    function renumerar() {
      extras.forEach(function (e, i) {
        var n = i + 2;
        e.fila.querySelector("[data-titulo]").textContent = "Habitación " + n;
        e.quitar.setAttribute("aria-label", "Quitar la habitación " + n);
      });
    }

    function crearCampo(texto, select) {
      var label = document.createElement("label");
      label.className = "campo";
      var span = document.createElement("span");
      span.textContent = texto;
      label.appendChild(span);
      label.appendChild(select);
      return label;
    }

    function agregarFila() {
      if (!extrasEl || filas().length >= MAX_HABITACIONES) return;

      var fila = document.createElement("div");
      fila.className = "boleto__fila boleto__fila--extra";

      var cabeza = document.createElement("div");
      cabeza.className = "boleto__fila-cabeza";
      var titulo = document.createElement("span");
      titulo.setAttribute("data-titulo", "");
      var quitar = document.createElement("button");
      quitar.type = "button";
      quitar.className = "boleto__quitar";
      quitar.textContent = "Quitar";
      cabeza.appendChild(titulo);
      cabeza.appendChild(quitar);

      // Mismos tipos que la primera fila; precio y aforo se leen de #cRoom.
      var room = document.createElement("select");
      for (var i = 0; i < roomEl.options.length; i++) {
        var o = document.createElement("option");
        o.value = roomEl.options[i].value;
        o.textContent = roomEl.options[i].textContent;
        room.appendChild(o);
      }
      room.value = "Matrimonial";
      var guests = document.createElement("select");
      for (var g = 1; g <= 6; g++) {
        var og = document.createElement("option");
        og.value = String(g);
        og.textContent = g + (g === 1 ? " persona" : " personas");
        guests.appendChild(og);
      }
      guests.value = "2";

      fila.appendChild(cabeza);
      fila.appendChild(crearCampo("Tipo", room));
      fila.appendChild(crearCampo("Huéspedes", guests));
      extrasEl.appendChild(fila);

      var extra = { fila: fila, room: room, guests: guests, quitar: quitar };
      extras.push(extra);
      quitar.addEventListener("click", function () {
        extras = extras.filter(function (e) { return e !== extra; });
        fila.remove();
        renumerar();
        recalcular();
        if (agregarEl) agregarEl.focus();
      });

      renumerar();
      recalcular();
      room.focus();
    }

    if (agregarEl) agregarEl.addEventListener("click", agregarFila);

    ["change", "input"].forEach(function (ev) {
      form.addEventListener(ev, recalcular);
    });

    /* Lleva al sistema de reservas con lo elegido. Aquí no se sabe qué
       noches están vendidas —eso vive en la base—, así que las fechas viajan
       como propuesta y el calendario de allá las descarta si pisan otra. */
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      // Decir "elige las fechas" a quien ya las eligió no ayuda: cada motivo
      // lleva su mensaje, o el visitante no sabe qué corregir.
      if (!inEl.value || !outEl.value || !noches()) {
        aviso("Elige las fechas de llegada y salida para continuar.");
        inEl.focus();
        return;
      }
      if (inEl.value < inEl.min) {
        aviso("La entrada más temprana que podemos reservar es mañana.");
        inEl.focus();
        return;
      }
      if (noches() > 365) {
        aviso("Para estancias de más de un año, escríbenos y lo vemos contigo.");
        outEl.focus();
        return;
      }
      var lista = filas();
      var m = filaSinSitio(lista);
      if (m) {
        aviso("El número de huéspedes supera la capacidad de " +
          (lista.length > 1 ? "la habitación " + (m.indice + 1) : "esta habitación") +
          ". Elige otra habitación, agrega otra o consulta al hotel.");
        (m.indice === 0 ? guestsEl : extras[m.indice - 1].guests).focus();
        return;
      }
      // `h`: todas las habitaciones como tipo-huéspedes (doble-3,triple-4).
      // `tipo` (la primera) se queda por compatibilidad con enlaces antiguos.
      var h = lista.map(function (f) { return f.tipo.toLowerCase() + "-" + f.huespedes; }).join(",");
      var q =
        "?h=" + encodeURIComponent(h) +
        "&tipo=" + encodeURIComponent(roomEl.value.toLowerCase()) +
        "&checkin=" + encodeURIComponent(inEl.value) +
        "&checkout=" + encodeURIComponent(outEl.value);
      window.location.href = URL_RESERVAS + q;
    });

    // Fechas por defecto: mañana y pasado. La llegada más temprana que admite
    // el sistema de reservas es mañana, así que ofrecer hoy solo llevaría a
    // que allá rechazasen las fechas nada más llegar.
    // Perú es UTC-5 todo el año; no usar el día UTC ni el del visitante.
    var hoyLima = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    var manana = new Date(Date.parse(hoyLima + "T00:00:00Z") + UN_DIA);
    var pasado = new Date(manana.getTime() + UN_DIA);
    inEl.min = iso(manana);
    inEl.value = iso(manana);
    outEl.value = iso(pasado);
    recalcular();
  })();

  /* ------------------------------------------------------------------
     12. RUTA DESDE LIMA
     La carretera es un <input type="range"> de verdad (teclado y lector
     de pantalla funcionan solos); aquí solo se le pone el letrero. La
     primera vez que entra en pantalla, el auto hace el viaje solo.
     Kilómetros y tiempos son aproximados y así se dice en la página.
     ------------------------------------------------------------------ */
  (function rutaDesdeLima() {
    var control = $("#rutaKm");
    var widget = $("#ruta-widget");
    if (!control || !widget) return;

    var carretera = $(".carretera", widget);
    var q = function (k) { return $('[data-ruta="' + k + '"]', widget); };
    var paradas = $$(".carretera__paradas li", widget);
    var TOTAL = 297;

    // km, minutos aproximados desde Lima, nota
    var TRAMO = [
      { km: 0, min: 0, lugar: "Lima", nota: "Sales por la Panamericana Norte, rumbo al norte." },
      { km: 43, min: 50, lugar: "Ancón", nota: "Quedan atrás la ciudad y el tráfico; empieza la costa abierta." },
      { km: 148, min: 135, lugar: "Huacho", nota: "Buen punto para parar a comer a mitad de camino." },
      { km: 195, min: 175, lugar: "Barranca", nota: "Pasando Barranca queda el último tramo largo." },
      { km: 293, min: 230, lugar: "Huarmey", nota: "Ya casi: Tuquillo está a pocos minutos." },
      { km: 297, min: 240, lugar: "Hotel Bahía de Cuba", nota: "Llegaste. Búscanos por el letrero amarillo." },
    ];

    function minutosEn(km) {
      for (var i = 1; i < TRAMO.length; i++) {
        var a = TRAMO[i - 1], b = TRAMO[i];
        if (km <= b.km) return a.min + ((km - a.km) / (b.km - a.km)) * (b.min - a.min);
      }
      return 240;
    }

    function tiempo(min) {
      if (min < 1) return "0 h";
      return duracion(min * UN_MIN);
    }

    function pintar() {
      var km = +control.value;
      var actual = 0;
      for (var i = 0; i < TRAMO.length; i++) if (km >= TRAMO[i].km) actual = i;
      var exacto = TRAMO.filter(function (t) { return Math.abs(t.km - km) <= 2; })[0];
      var siguiente = TRAMO[Math.min(actual + 1, TRAMO.length - 1)];

      var lugar = exacto ? exacto.lugar : "Rumbo a " + siguiente.lugar;
      var nota = exacto ? exacto.nota : "Entre " + TRAMO[actual].lugar + " y " + siguiente.lugar + ", con el mar a la izquierda.";
      var falta = TOTAL - km;

      q("lugar").textContent = lugar;
      q("km").textContent = km;
      q("tiempo").textContent = km ? "~" + tiempo(minutosEn(km)) : "0 h";
      q("falta").textContent = falta ? falta + " km" : "0 km";
      q("nota").textContent = nota;
      control.setAttribute("aria-valuetext", lugar + ", kilómetro " + km + ", faltan " + falta + " kilómetros");
      carretera.style.setProperty("--avance", (km / TOTAL).toFixed(4));

      paradas.forEach(function (li, i) {
        var t = TRAMO[i];
        li.toggleAttribute("data-pasada", km >= t.km);
        li.toggleAttribute("data-actual", exacto === t);
      });
    }

    var animacion = null;
    function irA(destino, ms) {
      if (animacion) cancelAnimationFrame(animacion);
      var desde = +control.value;
      if (reduceMotion || !ms) {
        control.value = destino;
        return pintar();
      }
      var t0 = performance.now();
      (function paso(ahora) {
        var p = Math.min(1, (ahora - t0) / ms);
        var e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; // entra y sale suave
        control.value = Math.round(desde + (destino - desde) * e);
        pintar();
        if (p < 1) animacion = requestAnimationFrame(paso);
        else animacion = null;
      })(t0);
    }

    control.addEventListener("input", function () {
      if (animacion) { cancelAnimationFrame(animacion); animacion = null; }
      pintar();
    });
    $$("button[data-km]", widget).forEach(function (b) {
      b.addEventListener("click", function () {
        var d = +b.dataset.km;
        irA(d, Math.min(1400, 300 + Math.abs(d - control.value) * 5));
      });
    });

    pintar();

    // El viaje solo, una vez, al aparecer
    if ("IntersectionObserver" in window && !reduceMotion) {
      var io = new IntersectionObserver(function (e) {
        if (!e[0].isIntersecting) return;
        io.disconnect();
        setTimeout(function () { irA(TOTAL, 3200); }, 350);
      }, { threshold: 0.6 });
      io.observe(carretera);
    }
  })();

  /* ------------------------------------------------------------------
     13. MAPA BAJO DEMANDA — Google solo carga si el visitante lo pide
     ------------------------------------------------------------------ */
  (function mapa() {
    var btn = $("#btnLoadMap");
    var shell = $("#mapShell");
    if (!btn || !shell) return;

    btn.addEventListener("click", function () {
      var iframe = document.createElement("iframe");
      // Coordenadas exactas del hotel (Plus Code 57X3XRM5+M7) para que el
      // marcador caiga en la puerta y no en el centro de Huarmey.
      iframe.src = "https://maps.google.com/maps?q=" +
        encodeURIComponent("loc:-10.0158125,-78.1918125 (Hotel Bahía de Cuba)") +
        "&z=16&hl=es&output=embed";
      iframe.title = "Mapa: Hotel Bahía de Cuba, Playa Tuquillo, Huarmey";
      iframe.loading = "lazy";
      iframe.referrerPolicy = "no-referrer-when-downgrade";
      iframe.allowFullscreen = true;
      btn.remove();
      shell.appendChild(iframe);
    });
  })();

  /* ------------------------------------------------------------------
     14. ROOFTOP ABIERTO / CERRADO Y LOS CUATRO INSTRUMENTOS
     Ambos salen de la hora real de Tuquillo. Los diales no inventan
     lecturas: un punto encendido indica qué fuente está trabajando ahora
     (el sol, según su altura real; las baterías, de noche).
     ------------------------------------------------------------------ */
  (function rooftopYEnergia() {
    var bar = $("#estadoBar");
    var barTexto = bar && $('[data-bar="texto"]', bar);
    var diales = {};

    $$(".instrumento").forEach(function (li) {
      var svg = $(".instrumento__dial", li);
      diales[li.dataset.fuente] = anillos(svg, [
        { r: 33, p: 4.4 }, { r: 43, p: 3.4 }, { r: 52, p: 2.4 },
      ], { aire: 5 });
    });

    function encender(fuente, fraccion) {
      (diales[fuente] || []).forEach(function (c) {
        c.classList.toggle("encendido", +c.dataset.f < fraccion);
      });
    }

    function estadoFuente(fuente, texto) {
      var el = $('[data-estado-fuente="' + fuente + '"]');
      if (el) el.textContent = texto;
    }

    function tic() {
      var ahora = new Date();

      // Varadero 319: de 19:00 a 01:00, hora de Huarmey
      if (bar) {
        var h = horaLima(ahora);
        var abierto = h >= 19 || h < 1;
        bar.dataset.abierto = String(abierto);
        if (abierto) {
          barTexto.textContent = "Abierto ahora · cierra a la 1:00 a. m.";
        } else {
          var hoy = SOL ? SOL.hoyLima(ahora) : null;
          var abre = hoy ? new Date(+hoy + 7 * UNA_HORA) : null; // 12:00 + 7 h = 19:00
          barTexto.textContent = abre
            ? "Abre hoy a las 7:00 p. m. · en " + duracion(abre - ahora)
            : "Todas las noches de 7:00 p. m. a 1:00 a. m.";
        }
      }

      if (!SOL) return;
      var dias = SOL.horas(SOL.hoyLima(ahora));
      var deDia = ahora > dias.salida && ahora < dias.puesta;
      var alt = SOL.altura(ahora);
      var altMax = SOL.altura(dias.mediodia);

      encender("sol", deDia ? Math.max(0.08, alt / altMax) : 0);
      estadoFuente("sol", deDia ? "De día, con el sol" : "Vuelve a las " + hora(SOL.horas(new Date(+SOL.hoyLima(ahora) + (ahora > dias.puesta ? UN_DIA : 0))).salida));
      // Viento y agua no tienen lectura en vivo: sus diales quedan quietos y sus
      // textos son hechos. Solo el sol y las baterías cambian con la hora.
      encender("viento", 1);
      encender("bateria", deDia ? 0.5 : 1);
      estadoFuente("bateria", deDia ? "De día se cargan" : "De noche dan la luz");
      encender("agua", 1);
    }

    tic();
    setInterval(tic, 60000);
  })();

  /* ------------------------------------------------------------------
     15. DETALLES
     ------------------------------------------------------------------ */
  (function detalles() {
    var y = $("#year");
    if (y) y.textContent = new Date().getFullYear();
  })();

  /* ------------------------------------------------------------------
     16. PAQUETES TEMPORALES — se ocultan solos tras su fecha de salida
     (data-visible-hasta, día de Tuquillo). Sin JavaScript se ven siempre.
     ------------------------------------------------------------------ */
  (function paquetesTemporales() {
    var hoy = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date());
    $$("[data-visible-hasta]").forEach(function (el) {
      if (hoy >= el.getAttribute("data-visible-hasta")) el.hidden = true;
    });
  })();

  /* ------------------------------------------------------------------
     17. FUEGOS ARTIFICIALES DE AÑO NUEVO — solo en temporada
     Al abrir la página, una tanda de unos 6 segundos delante del título;
     después, uno suelto detrás cada pocos segundos mientras la portada se ve.
     Cada estallido son anillos de puntos, como el sol del logo.
     Con movimiento reducido se dibujan tres estallidos quietos.
     ------------------------------------------------------------------ */
  (function fuegos() {
    var raiz = document.documentElement;
    var cartel = $("#inicio");
    var cielo = $(".cartel__cielo");
    if (raiz.dataset.temporada !== "ano-nuevo" || !cartel || !cielo) return;

    var lienzo = document.createElement("canvas");
    var ctx = lienzo.getContext("2d");
    if (!ctx) return;
    lienzo.className = "fuegos";
    lienzo.setAttribute("aria-hidden", "true");
    cielo.after(lienzo);

    /* Colores que se ven sobre el fondo de cada hora */
    var PALETAS = {
      noche: ["#ffc414", "#ff4a3d", "#b7a6ff", "#ffffff"],
      atardecer: ["#ffc414", "#ffffff", "#10162b", "#fff3c4"],
      dia: ["#d61f1b", "#5b3fc0", "#10162b", "#ffffff"],
    };
    var ancho = 0, alto = 0, cohetes = [], chispas = [];
    var cuadro = 0, antes = 0, reloj = 0, siguiente = 0, visible = true;
    /* Segundo en que sale cada cohete de la tanda inicial */
    var tanda = [0, 0.35, 0.9, 1.4, 1.8, 2.5, 2.9, 3.5, 4.2, 4.3, 4.4, 4.6];

    function azar(a, b) { return a + Math.random() * (b - a); }

    function medir() {
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      ancho = cartel.clientWidth;
      alto = Math.min(cartel.clientHeight, window.innerHeight);
      lienzo.width = Math.round(ancho * dpr);
      lienzo.height = Math.round(alto * dpr);
      lienzo.style.height = alto + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = "round";
    }

    function colores() { return PALETAS[raiz.dataset.hora] || PALETAS.noche; }

    function estallar(x, y, fuerza) {
      var c = colores();
      var i = Math.floor(Math.random() * c.length);
      var radio = Math.min(ancho, alto) * azar(0.3, 0.44) * fuerza;
      [[1, 32, 3.4], [0.68, 24, 3], [0.36, 14, 2.6]].forEach(function (a, k) {
        var giro = Math.random() * Math.PI;
        for (var j = 0; j < a[1]; j++) {
          var ang = giro + (j / a[1]) * Math.PI * 2;
          chispas.push({
            x: x, y: y, dx: Math.cos(ang) * radio * a[0], dy: Math.sin(ang) * radio * a[0],
            r: a[2], t: 0, vida: azar(1.5, 2), color: c[(i + k) % c.length],
          });
        }
      });
    }

    function lanzar() {
      cohetes.push({
        x: azar(0.08, 0.94) * ancho, desde: alto, hasta: azar(0.16, 0.5) * alto,
        t: 0, dura: azar(0.55, 0.8), color: colores()[0],
      });
    }

    function punto(x, y, r, color, alfa) {
      ctx.globalAlpha = alfa;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    /* Una chispa con su estela, a la edad `t` (segundos): un solo trazo */
    function dibujarChispa(p, t) {
      var f = t / p.vida, g = Math.max(0, f - 0.09);
      var a = 1 - Math.pow(1 - f, 3), b = 1 - Math.pow(1 - g, 3);
      ctx.globalAlpha = f < 0.55 ? 1 : 1 - (f - 0.55) / 0.45;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.r * 2 * (1 - 0.45 * f);
      ctx.beginPath();
      ctx.moveTo(p.x + p.dx * b, p.y + p.dy * b + 60 * g * g);
      ctx.lineTo(p.x + p.dx * a, p.y + p.dy * a + 60 * f * f + 0.01);
      ctx.stroke();
    }

    function pintar(ahora) {
      cuadro = 0;
      var dt = Math.min(0.05, (ahora - antes) / 1000 || 0);
      antes = ahora;
      reloj += dt;

      while (tanda.length && reloj >= tanda[0]) {
        tanda.shift();
        lanzar();
        if (!tanda.length) siguiente = reloj + 4;
      }
      if (!tanda.length && reloj >= siguiente) {
        lienzo.classList.remove("fuegos--delante");
        lanzar();
        siguiente = reloj + azar(3, 5);
      }

      ctx.clearRect(0, 0, ancho, alto);
      cohetes = cohetes.filter(function (c) {
        c.t += dt;
        var f = Math.min(1, c.t / c.dura);
        for (var k = 0; k < 6; k++) {
          var g = Math.max(0, f - k * 0.03);
          punto(c.x, c.desde + (c.hasta - c.desde) * (1 - Math.pow(1 - g, 2)), 2.6 - k * 0.35, c.color, 0.9 - k * 0.14);
        }
        if (f < 1) return true;
        estallar(c.x, c.hasta, 1);
        return false;
      });
      chispas = chispas.filter(function (p) {
        p.t += dt;
        if (p.t >= p.vida) return false;
        dibujarChispa(p, p.t);
        return true;
      });
      ctx.globalAlpha = 1;
      seguir();
    }

    function seguir() {
      if (!cuadro && visible && !document.hidden) cuadro = requestAnimationFrame(pintar);
    }

    function quietos() {
      ctx.clearRect(0, 0, ancho, alto);
      chispas = [];
      [[0.12, 0.24], [0.55, 0.2], [0.9, 0.4]].forEach(function (p) { estallar(p[0] * ancho, p[1] * alto, 0.8); });
      chispas.forEach(function (p) { dibujarChispa(p, p.vida * 0.5); });
      ctx.globalAlpha = 1;
    }

    medir();
    if (reduceMotion) quietos();
    else {
      lienzo.classList.add("fuegos--delante");
      seguir();
    }

    window.addEventListener("resize", function () {
      // La barra del navegador móvil cambia el alto al bajar: solo importa el ancho
      if (cartel.clientWidth === ancho) return;
      medir();
      if (reduceMotion) quietos();
    });
    if (reduceMotion) return;

    document.addEventListener("visibilitychange", seguir);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) {
        visible = e[0].isIntersecting;
        seguir();
      }).observe(lienzo);
    }
  })();
})();
