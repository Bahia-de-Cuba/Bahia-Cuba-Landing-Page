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
