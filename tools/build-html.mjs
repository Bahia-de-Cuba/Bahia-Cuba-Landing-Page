/**
 * Ensambla index.html a partir de los fragmentos de src/html/.
 *
 *   node tools/build-html.mjs
 *
 * Los archivos se concatenan en orden alfabético de ruta, por eso todas las
 * carpetas y fragmentos van numerados. No edites index.html a mano: es salida.
 *
 * Además pone un ?v=<hash> en el CSS y el JS. GitHub Pages sirve los assets con
 * Cache-Control: max-age=600, y el HTML y el CSS se cachean por separado: sin
 * esto, tras un despliegue un visitante que ya tuviera el sitio abierto puede
 * quedarse con el HTML nuevo y el CSS viejo, y ver la página rota. Con el hash,
 * un CSS distinto es una URL distinta y no se pueden desparejar.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const RAIZ = "src/html";
const SALIDA = "index.html";

// archivo de salida -> cómo aparece referenciado en el HTML
const VERSIONAR = ["assets/css/styles.css", "assets/js/main.js"];

/** Devuelve todos los .html de una carpeta, en orden y recursivamente. */
function fragmentos(dir) {
  return readdirSync(dir)
    .sort()
    .flatMap((nombre) => {
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) return fragmentos(ruta);
      return ruta.endsWith(".html") ? [ruta] : [];
    });
}

const rutas = fragmentos(RAIZ);
if (!rutas.length) throw new Error(`No hay fragmentos en ${RAIZ}`);

let html =
  rutas
    // Saltos de línea normalizados a \n: en un clon de Windows (autocrlf) los
    // fragmentos llegan con \r\n, la huella de la CSP saldría sobre ese texto
    // y al subirlo git lo guarda con \n. El navegador recibiría un script
    // distinto del autorizado y bloquearía todo el JavaScript de la página.
    .map((r) => readFileSync(r, "utf8").replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, ""))
    .join("\n\n") + "\n";

for (const asset of VERSIONAR) {
  let contenido;
  try {
    contenido = readFileSync(asset);
  } catch {
    throw new Error(
      `Falta ${asset}. build:html va después de build:js y build:css: revisa el orden en package.json.`
    );
  }
  const hash = createHash("sha1").update(contenido).digest("hex").slice(0, 8);
  if (!html.includes(`"${asset}"`)) throw new Error(`No encuentro "${asset}" en el HTML`);
  html = html.replaceAll(`"${asset}"`, `"${asset}?v=${hash}"`);
  console.log(`  ${asset} -> ?v=${hash}`);
}

/* La política de seguridad (CSP) del <head> solo deja correr los scripts en
   línea cuya huella conoce. El cálculo solar va en línea a propósito (pinta el
   cartel con la hora correcta antes de cargar main.js), así que su huella se
   calcula aquí en cada build: si alguien edita ese script, la CSP se actualiza
   sola en vez de bloquearlo en silencio. Los JSON-LD no se ejecutan y no
   necesitan huella. */
const enLinea = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const huellas = enLinea
  .map((codigo) => `'sha256-${createHash("sha256").update(codigo, "utf8").digest("base64")}'`)
  .join(" ");
const cspAntes = html;
html = html.replace(
  /(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src 'self')((?: 'sha256-[^']+')*)/,
  (_, inicio) => `${inicio}${huellas ? " " + huellas : ""}`
);
if (enLinea.length && html === cspAntes && !cspAntes.includes(huellas)) {
  throw new Error("No encuentro el script-src de la CSP para poner la huella del script en línea");
}
console.log(`  CSP: ${enLinea.length} script(s) en línea autorizados por huella`);

writeFileSync(SALIDA, html, "utf8");
console.log(
  `${SALIDA} — ${rutas.length} fragmentos, ${html.split("\n").length} líneas, ` +
    `${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`
);

/* ---------- Guía de Playa Tuquillo: /playa-tuquillo/ ----------
   Usa la misma cabecera, menú, pie e iconos que la portada. Como vive en una
   subcarpeta, los recursos van desde la raíz y las anclas apuntan a la portada. */
const GUIA = "playa-tuquillo/index.html";
const leer = (r) => readFileSync(r, "utf8").replace(/\r\n?/g, "\n").trim();
const comun = (nombre) =>
  leer(join(RAIZ, nombre))
    .replaceAll('"assets/', '"/assets/')
    .replace(/href="#(?!i-|contenido)([^"]+)"/g, 'href="/#$1"');
const version = (asset) => html.match(new RegExp(`"(${asset.replaceAll(".", "\\.")}\\?v=[^"]+)"`))[1];
const csp = html
  .match(/<meta http-equiv="Content-Security-Policy"[^>]+>/)[0]
  .replace(/ 'sha256-[^']+'/g, "");
const iconos = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g)]
  .map((m) => m[0].replace(/href="\/?(?!https?:)/, 'href="/'))
  .join("\n");
const URL_GUIA = "https://hotelbahiadecuba.com/playa-tuquillo/";
const TITULO = "Playa Tuquillo, Huarmey: cómo llegar y dónde hospedarte";
const RESUMEN =
  "Guía de Playa Tuquillo en Huarmey: La Pocita, Maracaná y otras playas, cómo llegar desde Lima en auto o bus, cuándo ir y dónde hospedarte cerca del mar.";
const datos = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage", "@id": URL_GUIA, url: URL_GUIA, name: TITULO, description: RESUMEN, inLanguage: "es-PE",
      about: { "@type": "Beach", name: "Playa Tuquillo", address: { "@type": "PostalAddress", addressLocality: "Huarmey", addressRegion: "Áncash", addressCountry: "PE" } },
      publisher: { "@id": "https://hotelbahiadecuba.com/#hotel" },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Hotel Bahía de Cuba", item: "https://hotelbahiadecuba.com/" },
        { "@type": "ListItem", position: 2, name: "Playa Tuquillo", item: URL_GUIA },
      ],
    },
  ],
};
const guia = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${csp}
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${TITULO}</title>
<meta name="description" content="${RESUMEN}">
<meta name="theme-color" content="#10162B">
<link rel="canonical" href="${URL_GUIA}">
${iconos}
<meta property="og:type" content="article">
<meta property="og:locale" content="es_PE">
<meta property="og:site_name" content="Hotel Bahía de Cuba">
<meta property="og:title" content="${TITULO}">
<meta property="og:description" content="${RESUMEN}">
<meta property="og:url" content="${URL_GUIA}">
<meta property="og:image" content="https://hotelbahiadecuba.com/assets/img/og.jpg">
<link rel="stylesheet" href="/${version("assets/css/styles.css")}">
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/anybody-latin.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/archivo-latin.woff2" crossorigin>
<script type="application/ld+json">${JSON.stringify(datos)}</script>
<script src="/${version("assets/js/main.js")}" defer></script>
</head>
<body>
${[
  comun("02-generado/sprite-iconos.html"),
  comun("03-secciones/00-accesibilidad.html"),
  comun("03-secciones/03-header.html"),
  comun("03-secciones/04-menu-movil.html"),
  leer("src/paginas/playa-tuquillo.html"),
  comun("03-secciones/15-pie.html"),
  // Sin precio: las tarifas en vivo solo se cargan en la portada
  comun("03-secciones/16-acciones-flotantes.html").replace(/ <span class="boton__precio">.*?<\/span><\/span>/, ""),
].join("\n\n")}
</body>
</html>
`;
mkdirSync("playa-tuquillo", { recursive: true });
writeFileSync(GUIA, guia, "utf8");
console.log(`${GUIA} — ${(Buffer.byteLength(guia) / 1024).toFixed(0)} KB`);
