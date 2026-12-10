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
