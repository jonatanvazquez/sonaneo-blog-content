/**
 * verificar.mjs — el CI «verificar» del blog. Un post que pasa aquí lo pinta la web; uno que no, no se fusiona.
 *
 * 1) Reglas del LECTOR: las mismas que aplica sonaneo-web al leer (src/lib/blog.ts › validarPost y validarIndice). Si el CI fuera
 *    más laxo que el lector, un post fusionado desaparecería en silencio de la web. Si cambia el lector, se cambia esto igual:
 *    idiomas, tipos de bloque, límites de caracteres, fechas, imagen sólo de images/ del repo, botón sólo a una ruta propia o a
 *    https://sonaneo.com, nada de caracteres de control, ≤ 512 KB por fichero.
 * 2) Reglas de la GUÍA editorial (Legal u3196) que se pueden comprobar sin leer: autor «Equipo de Sonaneo», sin correos ni
 *    teléfonos, sin enlaces de pago ni cupones, sin promesas prohibidas («100 %», «garantizado», «sin errores»…), sin detalles
 *    internos (IPs, llaves), imagen que exista en images/ y traducciones con la misma forma que el español. Lo demás (fuentes,
 *    que lo prometido exista, fidelidad) lo revisa una persona con la lista del §6.
 * 3) posts/index.json al día (lo que generaría build-index; se ignora generatedAt).
 *
 * Uso: npm run verificar (sale con 1 y la lista de errores si algo no cuadra). Las funciones se exportan para las pruebas.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ─── Reglas del lector (src/lib/blog.ts de sonaneo-web) ──────────────────────
export const IDIOMAS = ["es", "en", "pt", "fr", "de", "it"]; // = LOCALES de src/lib/idiomas.ts
export const BLOG_RAW = "https://raw.githubusercontent.com/jonatanvazquez/sonaneo-blog-content/main";
export const SITIO = "sonaneo.com";
export const BYTES_MAX = 512 * 1024;
export const LIMITES = { slug: 100, categoria: 40, titulo: 200, extracto: 600, alt: 300, texto: 6000, elemento: 1500, bloques: 300, elementos: 60, palabras: 30, palabra: 80, nombre: 120, enlace: 500, minutos: 240, relacionados: 4 };
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

// ─── Reglas de la guía (~/shared-out/sonaneo/blog-guia-editorial.md) ─────────
export const AUTOR = "Equipo de Sonaneo";
// Acotada (seg-20261207-192, nit): sin límites es cuadrática con textos largos sin @.
const CORREO_RE = /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,}/;
// 8 o más dígitos seguidos o separados por espacio, guion, punto o paréntesis (un teléfono); un año o un precio no llegan.
const TELEFONO_RE = /(?:\+\s?)?\d(?:[\s().-]{0,2}\d){7,}/;
// Fechas ISO y cifras con separador de miles («10.000.000», «1,500,000») no son teléfonos.
const sinCifras = (s) => s.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ").replace(/\b\d{1,3}(?:[.,]\d{3})+\b/g, " ");
const IP_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
const PAGO_RE = /(?:buy\.stripe\.com|checkout\.stripe\.com|stripe\.com\/pay|paypal\.(?:com|me)|mpago\.la|mercadopago\.|\bcup[oó]n(?:es)?\b|\bcoupons?\b|\bpromo ?codes?\b|c[oó]digo de descuento)/i;
const LLAVE_RE = /(?:\b(?:sk|pk|rk)_(?:live|test)_|\bacct_[A-Za-z0-9]|\bxox[bp]-|\bAKIA[0-9A-Z]{12}|\bghp_[A-Za-z0-9]{10})/;
// §2.4: promesas que el producto no puede cumplir. En los idiomas del blog.
const PROMESAS_RE = /(?:\b100\s?%|garantizad[oa]s?\b|\bsin (?:ning[uú]n )?errores?\b|sustituye a tu personal|reemplaza a tu personal|\bguarantee(?:d|s)?\b|\berror[- ]free\b|replaces? your staff|\bgarantid[oa]s?\b|\bsem erros?\b|\bgaranti(?:e|es)\b|\bsans erreurs?\b|\bgarantiert\b|\bfehlerfrei\b|\bgarantit[oa]\b|\bsenza errori\b)/i;

// «Sigue leyendo» (`related`): las páginas de sonaneo-web con las que puede seguir un artículo (tests/blog-relacionados.test.ts de allí).
export const RELACIONADOS = {
  caso: ["centrales", "hoteles", "talleres", "clinicas", "inmobiliarias", "salientes", "numeroEeuu"],
  doc: ["mcp", "panel", "soporte", "skill"],
};

const tipo = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
const esObjeto = (x) => tipo(x) === "object";

/** Valida un post (objeto ya parseado). Devuelve la lista de errores (vacía = bien). `ficheroSlug`: nombre sin .json. */
export function erroresPost(p, ficheroSlug, { hayImagen = () => true, hayPost = () => true } = {}) {
  const errores = [];
  const err = (ruta, m) => errores.push(`${ruta}: ${m}`);
  const textos = []; // [ruta, texto] para las reglas de la guía

  const cadena = (x, ruta, max) => {
    if (typeof x !== "string") return err(ruta, "no es texto"), null;
    const s = x.trim();
    if (!s) return err(ruta, "vacío"), null;
    if (s.length > max) err(ruta, `pasa de ${max} caracteres (${s.length})`);
    if (CONTROL_RE.test(s)) err(ruta, "caracteres de control");
    textos.push([ruta, s]);
    return s;
  };
  // Nodo i18n: sólo idiomas del sitio, «es» obligatorio; cada valor un texto válido.
  const texto = (x, ruta, max) => {
    if (!esObjeto(x)) return err(ruta, "no es un nodo i18n {es, en?, pt?, fr?, de?, it?}"), null;
    for (const [k, v] of Object.entries(x)) {
      if (!IDIOMAS.includes(k)) { err(ruta, `idioma desconocido «${k}»`); continue; }
      cadena(v, `${ruta}.${k}`, max);
    }
    if (!("es" in x)) err(ruta, "sin «es»");
    return x;
  };
  const listaTextos = (x, ruta, maxN, max) => {
    if (!esObjeto(x)) return err(ruta, "no es un nodo i18n"), null;
    for (const [k, v] of Object.entries(x)) {
      if (!IDIOMAS.includes(k)) { err(ruta, `idioma desconocido «${k}»`); continue; }
      if (!Array.isArray(v) || v.length === 0 || v.length > maxN) { err(`${ruta}.${k}`, `lista vacía o de más de ${maxN}`); continue; }
      v.forEach((e, i) => cadena(e, `${ruta}.${k}[${i}]`, max));
    }
    if (!("es" in x)) err(ruta, "sin «es»");
    // Guía §4: una traducción tiene los mismos elementos que el español (no se añade ni se quita nada).
    if (Array.isArray(x.es)) for (const [k, v] of Object.entries(x)) {
      if (k !== "es" && Array.isArray(v) && v.length !== x.es.length) err(`${ruta}.${k}`, `${v.length} elementos y en «es» ${x.es.length}`);
    }
    return x;
  };
  const opcional = (o, k, f) => (o[k] === undefined || o[k] === null ? undefined : f(o[k]));
  const fecha = (x, ruta) => {
    const s = cadena(x, ruta, 40);
    if (s !== null && (!FECHA_RE.test(s) || Number.isNaN(Date.parse(s)))) err(ruta, "no es una fecha ISO (AAAA-MM-DD o con hora y zona)");
  };

  if (!esObjeto(p)) return ["$: no es un objeto"];
  const slug = cadena(p.slug, "$.slug", LIMITES.slug);
  if (slug !== null && !SLUG_RE.test(slug)) err("$.slug", "no es kebab-case");
  if (slug !== null && slug !== ficheroSlug) err("$.slug", `«${slug}» no coincide con el fichero «${ficheroSlug}»`);
  const cat = cadena(p.category, "$.category", LIMITES.categoria);
  if (cat !== null && !SLUG_RE.test(cat)) err("$.category", "no es kebab-case");
  if (!Number.isInteger(p.readingMinutes) || p.readingMinutes < 1 || p.readingMinutes > LIMITES.minutos) err("$.readingMinutes", `entero de 1 a ${LIMITES.minutos}`);
  opcional(p, "heroImage", (v) => {
    const s = cadena(v, "$.heroImage", LIMITES.enlace);
    if (s === null) return;
    const rel = rutaImagen(s);
    if (!rel) err("$.heroImage", "fuera de la lista blanca (images/… del repo)");
    else if (!hayImagen(rel)) err("$.heroImage", `no existe ${rel} en el repo`);
  });
  texto(p.title, "$.title", LIMITES.titulo);
  texto(p.excerpt, "$.excerpt", LIMITES.extracto);
  if (p.heroImageAlt != null) texto(p.heroImageAlt, "$.heroImageAlt", LIMITES.alt);
  if (p.heroImage != null && p.heroImageAlt == null) err("$.heroImageAlt", "una imagen lleva su texto alternativo");
  fecha(p.publishedAt, "$.publishedAt");
  if (p.updatedAt != null) fecha(p.updatedAt, "$.updatedAt");

  if (!Array.isArray(p.blocks) || p.blocks.length === 0 || p.blocks.length > LIMITES.bloques) err("$.blocks", `de 1 a ${LIMITES.bloques} bloques`);
  const ids = [];
  (Array.isArray(p.blocks) ? p.blocks : []).forEach((b, i) => {
    const r = `$.blocks[${i}]`;
    if (!esObjeto(b)) return err(r, "no es un objeto");
    switch (b.type) {
      case "paragraph": texto(b.text, `${r}.text`, LIMITES.texto); break;
      case "heading": {
        if (b.level !== 2 && b.level !== 3) err(`${r}.level`, "2 o 3");
        const id = cadena(b.id, `${r}.id`, LIMITES.slug);
        if (id !== null && !SLUG_RE.test(id)) err(`${r}.id`, "no es kebab-case");
        if (id !== null) ids.push(id);
        texto(b.text, `${r}.text`, LIMITES.titulo);
        break;
      }
      case "list":
        if (b.style !== undefined && b.style !== "bullet" && b.style !== "number") err(`${r}.style`, "bullet o number");
        opcional(b, "intro", (v) => texto(v, `${r}.intro`, LIMITES.texto));
        listaTextos(b.items, `${r}.items`, LIMITES.elementos, LIMITES.elemento);
        break;
      case "callout":
        if (b.variant !== undefined && !["info", "tip", "warning"].includes(b.variant)) err(`${r}.variant`, "info, tip o warning");
        texto(b.text, `${r}.text`, LIMITES.texto);
        break;
      case "quote":
        opcional(b, "attribution", (v) => texto(v, `${r}.attribution`, LIMITES.nombre));
        texto(b.text, `${r}.text`, LIMITES.texto);
        break;
      default: err(`${r}.type`, `tipo de bloque desconocido «${String(b.type)}» (paragraph, heading, list, callout o quote)`);
    }
  });
  if (new Set(ids).size !== ids.length) err("$.blocks", "id de título repetido");
  opcional(p, "keywords", (v) => listaTextos(v, "$.keywords", LIMITES.palabras, LIMITES.palabra));
  opcional(p, "author", (v) => {
    if (!esObjeto(v)) return err("$.author", "no es un objeto");
    const n = cadena(v.name, "$.author.name", LIMITES.nombre);
    if (n !== null && n !== AUTOR) err("$.author.name", `tiene que ser «${AUTOR}» (guía §3: no se inventan personas)`);
    opcional(v, "role", (w) => texto(w, "$.author.role", LIMITES.nombre));
  });
  opcional(p, "seo", (v) => {
    if (!esObjeto(v)) return err("$.seo", "no es un objeto");
    opcional(v, "metaTitle", (w) => texto(w, "$.seo.metaTitle", LIMITES.titulo));
    opcional(v, "metaDescription", (w) => texto(w, "$.seo.metaDescription", LIMITES.extracto));
  });
  opcional(p, "cta", (v) => {
    if (!esObjeto(v)) return err("$.cta", "no es un objeto");
    const href = cadena(v.buttonHref, "$.cta.buttonHref", LIMITES.enlace);
    if (href !== null && !enlaceSeguro(href)) err("$.cta.buttonHref", "enlace fuera de la lista blanca (ruta propia o https://sonaneo.com)");
    texto(v.heading, "$.cta.heading", LIMITES.titulo);
    opcional(v, "body", (w) => texto(w, "$.cta.body", LIMITES.texto));
    texto(v.buttonLabel, "$.cta.buttonLabel", LIMITES.nombre);
  });
  opcional(p, "related", (v) => {
    if (!Array.isArray(v) || v.length === 0 || v.length > LIMITES.relacionados) return err("$.related", `de 1 a ${LIMITES.relacionados}`);
    if (new Set(v).size !== v.length) err("$.related", "repetido");
    v.forEach((e, i) => {
      const [, t, clave] = /^(caso|doc|blog):([A-Za-z0-9-]+)$/.exec(typeof e === "string" ? e : "") ?? [];
      const bien = t === "blog" ? SLUG_RE.test(clave) && clave !== ficheroSlug && hayPost(clave) : t ? RELACIONADOS[t].includes(clave) : false;
      if (!bien) err(`$.related[${i}]`, "no es una página nuestra que exista (caso:…, doc:… o blog:<otro artículo>)");
    });
  });
  // Guía §4: una traducción del título lleva también la del extracto (si no, la web la mezcla con el español).
  if (esObjeto(p.title) && esObjeto(p.excerpt)) for (const k of IDIOMAS) {
    if (k !== "es" && (k in p.title) !== (k in p.excerpt)) err("$", `«${k}» tiene que estar en title y en excerpt, o en ninguno`);
  }

  // Reglas de la guía sobre todos los textos (no se aplican a heroImage ni a buttonHref, que ya tienen su lista blanca).
  for (const [ruta, s] of textos) {
    if (ruta === "$.heroImage" || ruta === "$.cta.buttonHref") continue;
    if (CORREO_RE.test(s)) err(ruta, "parece un correo (guía §2.1: ningún dato personal)");
    if (TELEFONO_RE.test(sinCifras(s))) err(ruta, "parece un teléfono (guía §2.1: ningún dato personal)");
    if (IP_RE.test(s)) err(ruta, "parece una IP (guía §2.10: nada interno)");
    if (LLAVE_RE.test(s)) err(ruta, "parece una llave o un id de cuenta (guía §2.10)");
    if (PAGO_RE.test(s)) err(ruta, "enlace de pago o cupón (guía §2.7)");
    const m = s.match(PROMESAS_RE);
    if (m) err(ruta, `promesa prohibida «${m[0]}» (guía §2.4)`);
  }
  return errores;
}

/** Imagen: `images/x.webp` o la misma ruta en raw.githubusercontent.com del repo. Devuelve la ruta relativa o null. */
export function rutaImagen(x) {
  if (/^images\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp|avif|gif)$/.test(x) && !x.includes("..")) return x;
  if (x.startsWith(`${BLOG_RAW}/images/`) && !x.includes("..") && /^[A-Za-z0-9:._/-]+$/.test(x)
    && /\.(?:png|jpe?g|webp|avif|gif)$/.test(x)) return x.slice(BLOG_RAW.length + 1);
  return null;
}

/** Botón: una ruta del sitio («/registro») o https a sonaneo.com. Nunca javascript:, data: ni //. */
export function enlaceSeguro(x) {
  if (/^\/(?!\/)[A-Za-z0-9\-._~/?#=&%]*$/.test(x) && !/[\\]/.test(x)) return true;
  try {
    const u = new URL(x);
    return u.protocol === "https:" && (u.hostname === SITIO || u.hostname === `www.${SITIO}`);
  } catch { return false; }
}

/** El resumen que build-index escribe en posts/index.json para un post. */
export const resumenDe = (p) => ({ slug: p.slug, category: p.category, title: p.title, excerpt: p.excerpt, heroImage: p.heroImage,
  heroImageAlt: p.heroImageAlt, publishedAt: p.publishedAt, updatedAt: p.updatedAt, readingMinutes: p.readingMinutes });

/** Verifica una carpeta con posts/ e images/. Devuelve { errores, n }. */
export function verificar(root) {
  const POSTS = join(root, "posts");
  const errores = [];
  const ficheros = readdirSync(POSTS).filter((f) => f.endsWith(".json") && f !== "index.json");
  const vistos = new Set();
  const resumenes = [];
  for (const f of ficheros) {
    const ruta = join(POSTS, f);
    if (statSync(ruta).size > BYTES_MAX) { errores.push(`${f}: pasa de ${BYTES_MAX} bytes (la web no lo lee)`); continue; }
    let p;
    try { p = JSON.parse(readFileSync(ruta, "utf8")); } catch (e) { errores.push(`${f}: JSON inválido (${e.message})`); continue; }
    const hayImagen = (rel) => existsSync(join(root, rel)) && statSync(join(root, rel)).isFile();
    for (const e of erroresPost(p, f.slice(0, -5), { hayImagen, hayPost: (x) => ficheros.includes(`${x}.json`) })) errores.push(`${f}: ${e}`);
    if (typeof p?.slug === "string") {
      if (vistos.has(p.slug)) errores.push(`${f}: slug repetido «${p.slug}»`);
      vistos.add(p.slug);
    }
    resumenes.push(resumenDe(p ?? {}));
  }
  resumenes.sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));

  const rutaIndice = join(POSTS, "index.json");
  let indice;
  try {
    if (statSync(rutaIndice).size > BYTES_MAX) errores.push(`index.json: pasa de ${BYTES_MAX} bytes (la web no lo lee)`);
    indice = JSON.parse(readFileSync(rutaIndice, "utf8"));
  } catch { errores.push("index.json: falta o no es JSON: corre npm run build-index"); }
  if (indice) {
    const norm = (x) => JSON.stringify(JSON.parse(JSON.stringify(x)));
    if (!Array.isArray(indice.posts) || norm(indice.posts) !== norm(resumenes)) errores.push("index.json: no está al día: corre npm run build-index");
  }
  return { errores, n: ficheros.length };
}

// Sólo al ejecutarlo (no al importarlo en las pruebas).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { errores, n } = verificar(dirname(dirname(fileURLToPath(import.meta.url))));
  if (errores.length) { console.error(`verificar: ${errores.length} error(es)\n- ` + errores.join("\n- ")); process.exit(1); }
  console.log(`verificar: ${n} post(s) OK, índice al día`);
}
