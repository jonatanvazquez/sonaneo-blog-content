/**
 * verificar.mjs — comprueba la estructura de posts/*.json y que posts/index.json esté al día.
 * - Cada post: slug (= nombre del fichero, kebab-case), category, publishedAt (ISO), readingMinutes (entero > 0).
 * - Nodo i18n = objeto cuyas claves son sólo es|en|pt|fr. Debe tener «es»; los demás idiomas, si están, del mismo tipo que «es».
 *   title, excerpt y heroImageAlt (si existe) son nodos i18n obligatorios.
 * - Slugs únicos; index.json con los mismos posts y campos que generaría build-index (se ignora generatedAt).
 * Sale con 1 y la lista de errores si algo no cuadra.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const POSTS = join(ROOT, "posts");
const IDIOMAS = ["es", "en", "pt", "fr"];
const errores = [];
const err = (f, m) => errores.push(`${f}: ${m}`);
const tipo = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
const esNodo = (v) => tipo(v) === "object" && Object.keys(v).length > 0 && Object.keys(v).every((k) => IDIOMAS.includes(k));

function revisa(f, v, ruta) {
  if (esNodo(v)) {
    if (!("es" in v)) err(f, `${ruta}: nodo i18n sin «es»`);
    for (const k of Object.keys(v)) {
      if (k !== "es" && "es" in v && tipo(v[k]) !== tipo(v.es)) err(f, `${ruta}.${k}: tipo ${tipo(v[k])} distinto de es (${tipo(v.es)})`);
      revisa(f, v[k], `${ruta}.${k}`);
    }
  } else if (tipo(v) === "object") for (const [k, x] of Object.entries(v)) revisa(f, x, `${ruta}.${k}`);
  else if (tipo(v) === "array") v.forEach((x, i) => revisa(f, x, `${ruta}[${i}]`));
}

const ficheros = readdirSync(POSTS).filter((f) => f.endsWith(".json") && f !== "index.json");
const vistos = new Set();
const resumenes = [];
for (const f of ficheros) {
  let p;
  try { p = JSON.parse(readFileSync(join(POSTS, f), "utf8")); } catch (e) { err(f, `JSON inválido (${e.message})`); continue; }
  if (typeof p.slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) err(f, "slug ausente o no kebab-case");
  else if (`${p.slug}.json` !== f) err(f, `slug «${p.slug}» no coincide con el fichero`);
  if (vistos.has(p.slug)) err(f, `slug repetido «${p.slug}»`);
  vistos.add(p.slug);
  if (typeof p.category !== "string" || !p.category) err(f, "category ausente");
  if (typeof p.publishedAt !== "string" || Number.isNaN(Date.parse(p.publishedAt))) err(f, "publishedAt ausente o no es fecha ISO");
  if (!Number.isInteger(p.readingMinutes) || p.readingMinutes <= 0) err(f, "readingMinutes debe ser un entero > 0");
  for (const k of ["title", "excerpt"]) if (!esNodo(p[k])) err(f, `${k} debe ser un nodo i18n {es, en?, pt?, fr?}`);
  if ("heroImageAlt" in p && !esNodo(p.heroImageAlt)) err(f, "heroImageAlt debe ser un nodo i18n");
  revisa(f, p, "$");
  resumenes.push({ slug: p.slug, category: p.category, title: p.title, excerpt: p.excerpt, heroImage: p.heroImage,
    heroImageAlt: p.heroImageAlt, publishedAt: p.publishedAt, updatedAt: p.updatedAt, readingMinutes: p.readingMinutes });
}
resumenes.sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));

let indice;
try { indice = JSON.parse(readFileSync(join(POSTS, "index.json"), "utf8")); } catch { err("index.json", "falta o no es JSON: corre npm run build-index"); }
if (indice) {
  const norm = (x) => JSON.stringify(JSON.parse(JSON.stringify(x)));
  if (!Array.isArray(indice.posts) || norm(indice.posts) !== norm(resumenes)) err("index.json", "no está al día: corre npm run build-index");
}

if (errores.length) { console.error(`verificar: ${errores.length} error(es)\n- ` + errores.join("\n- ")); process.exit(1); }
console.log(`verificar: ${ficheros.length} post(s) OK, índice al día`);
