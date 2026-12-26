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
