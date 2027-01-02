// Pruebas de verificar.mjs: las reglas del lector (iguales a src/lib/blog.ts de sonaneo-web) y las de la guía editorial.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { erroresPost, enlaceSeguro, rutaImagen, resumenDe, verificar, BLOG_RAW } from "./verificar.mjs";

const base = () => ({
  slug: "atender-llamadas-de-noche",
  category: "guias",
  title: { es: "Cómo atender llamadas de noche", en: "How to answer calls at night" },
  excerpt: { es: "Ideas para no perder pedidos fuera de horario.", en: "Ideas to keep orders after hours." },
  heroImage: "images/atender-llamadas-de-noche.webp",
  heroImageAlt: { es: "Teléfono en un mostrador", en: "Phone on a counter" },
  publishedAt: "2026-12-08",
  readingMinutes: 4,
  author: { name: "Equipo de Sonaneo" },
  blocks: [
    { type: "heading", level: 2, id: "por-que", text: { es: "Por qué importa", en: "Why it matters" } },
    { type: "paragraph", text: { es: "El 2026-12-01 medimos 10.000.000 de minutos y 1,500 pedidos.", en: "Example." } },
    { type: "list", style: "number", items: { es: ["Uno", "Dos"], en: ["One", "Two"] } },
    { type: "callout", variant: "tip", text: { es: "Ejemplo ilustrativo." } },
    { type: "quote", text: { es: "Una frase." }, attribution: { es: "Una central de taxis de Puebla" } },
  ],
  cta: { heading: { es: "Prueba Sonaneo" }, buttonLabel: { es: "Prueba Sonaneo" }, buttonHref: "/registro" },
});
const errs = (p, slug = "atender-llamadas-de-noche") => erroresPost(p, slug);

test("un post bien hecho pasa", () => assert.deepEqual(errs(base()), []));

test("lector: slug, categoría, minutos, fecha y bloques", () => {
  assert.match(errs(base(), "otro").join(), /no coincide con el fichero/);
  assert.match(errs({ ...base(), category: "Guías" }).join(), /category: no es kebab-case/);
  assert.match(errs({ ...base(), readingMinutes: 0 }).join(), /readingMinutes/);
  assert.match(errs({ ...base(), publishedAt: "8 dic" }).join(), /fecha ISO/);
  assert.match(errs({ ...base(), blocks: [] }).join(), /de 1 a 300 bloques/);
  assert.match(errs({ ...base(), blocks: [{ type: "html", text: { es: "<b>x</b>" } }] }).join(), /tipo de bloque desconocido/);
  const p = base(); p.blocks.push({ ...p.blocks[0] });
  assert.match(errs(p).join(), /id de título repetido/);
});

test("lector: idiomas del sitio, «es» obligatorio y límites", () => {
  assert.deepEqual(errs({ ...base(), title: { es: "T", de: "T", it: "T" }, excerpt: { es: "E", de: "E", it: "E" } }), []);
  assert.match(errs({ ...base(), title: { es: "T", ja: "T" } }).join(), /idioma desconocido «ja»/);
  assert.match(errs({ ...base(), title: { en: "T" }, excerpt: { en: "E" } }).join(), /sin «es»/);
  assert.match(errs({ ...base(), title: { es: "x".repeat(201) } }).join(), /pasa de 200/);
  assert.match(errs({ ...base(), title: { es: "a\u0007b" } }).join(), /caracteres de control/);
  assert.match(errs({ ...base(), title: { es: "   " } }).join(), /vacío/);
});

test("lector: imagen sólo de images/ del repo, y que exista", () => {
  assert.equal(rutaImagen("images/a.webp"), "images/a.webp");
  assert.equal(rutaImagen(`${BLOG_RAW}/images/a.jpg`), "images/a.jpg");
  for (const x of ["https://evil.example/a.png", "images/../x.png", "images/a.svg", "/images/a.png"]) assert.equal(rutaImagen(x), null, x);
  assert.match(errs({ ...base(), heroImage: "https://evil.example/a.png" }).join(), /lista blanca/);
  assert.match(erroresPost(base(), "atender-llamadas-de-noche", { hayImagen: () => false }).join(), /no existe images\//);
  const { heroImageAlt, ...sinAlt } = base();
  assert.match(errs(sinAlt).join(), /texto alternativo/);
});

test("lector: botón sólo a una ruta propia o a sonaneo.com", () => {
  for (const x of ["/registro", "/es/hoteles#precios", "https://sonaneo.com/registro", "https://www.sonaneo.com/"]) assert.ok(enlaceSeguro(x), x);
  for (const x of ["javascript:alert(1)", "//evil.example", "http://sonaneo.com", "https://sonaneo.com.evil.example", "data:text/html,x", "/a\\b"]) assert.ok(!enlaceSeguro(x), x);
});

test("guía: autor, datos personales, pagos, promesas y detalles internos", () => {
  const con = (es) => ({ ...base(), blocks: [{ type: "paragraph", text: { es } }] });
  assert.match(errs({ ...base(), author: { name: "Ana López" } }).join(), /Equipo de Sonaneo/);
  assert.match(errs(con("Escríbenos a hola@ejemplo.com")).join(), /correo/);
  assert.match(errs(con("Llama al +52 55 1234 5678")).join(), /teléfono/);
  assert.match(errs(con("Llama al (555) 123-4567")).join(), /teléfono/);
  assert.match(errs(con("Paga en https://buy.stripe.com/abc")).join(), /pago/);
  assert.match(errs(con("Usa el cupón NAVIDAD")).join(), /cupón/);
  assert.match(errs(con("Atiende el 100 % de las llamadas")).join(), /promesa prohibida/);
  assert.match(errs(con("Resultados garantizados")).join(), /promesa prohibida/);
  assert.match(errs(con("Never miss a call, guaranteed")).join(), /promesa prohibida/);
  assert.match(errs(con("Funciona sin errores")).join(), /promesa prohibida/);
  assert.match(errs(con("Corre en 10.0.0.12")).join(), /IP/);
  assert.match(errs(con("La cuenta acct_1AbC")).join(), /llave/);
  // Fechas, años, cifras con miles y precios no son teléfonos.
  assert.deepEqual(errs(con("Del 2026-12-01 al 2026-12-07, 10.000.000 de minutos, 1,500 pedidos y 499 MXN al mes en 2026.")), []);
});

test("guía: traducciones con la misma forma que el español", () => {
  const p = base(); p.blocks[2].items.en = ["One"];
  assert.match(errs(p).join(), /1 elementos y en «es» 2/);
  assert.match(errs({ ...base(), excerpt: { es: "E" } }).join(), /«en» tiene que estar en title y en excerpt/);
});

test("carpeta: índice al día, slugs y tamaño", () => {
  const raiz = mkdtempSync(join(tmpdir(), "blog-"));
  mkdirSync(join(raiz, "posts")); mkdirSync(join(raiz, "images"));
  writeFileSync(join(raiz, "images", "atender-llamadas-de-noche.webp"), "x");
  const p = base();
  writeFileSync(join(raiz, "posts", `${p.slug}.json`), JSON.stringify(p));
  assert.match(verificar(raiz).errores.join(), /index.json: falta/);
  writeFileSync(join(raiz, "posts", "index.json"), JSON.stringify({ generatedAt: "x", posts: [resumenDe(p)] }));
  assert.deepEqual(verificar(raiz).errores, []);
  writeFileSync(join(raiz, "posts", "index.json"), JSON.stringify({ posts: [] }));
  assert.match(verificar(raiz).errores.join(), /no está al día/);
  writeFileSync(join(raiz, "posts", "grande.json"), " ".repeat(512 * 1024 + 1));
  assert.match(verificar(raiz).errores.join(), /grande.json: pasa de/);
});

test("un texto largo sin @ se revisa rápido (seg-20261207-192)", () => {
  const p = base(); p.blocks = Array.from({ length: 10 }, () => ({ type: "paragraph", text: { es: "a".repeat(6000) } }));
  const t0 = Date.now(); erroresPost(p, p.slug);
  assert.ok(Date.now() - t0 < 1000, `tardó ${Date.now() - t0} ms`);
  const largo = "a".repeat(40000); const t1 = Date.now();
  assert.equal(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,}/.test(largo), false);
  assert.ok(Date.now() - t1 < 200, `tardó ${Date.now() - t1} ms`);
});

test("sigue leyendo: sólo páginas nuestras que existen, hasta cuatro y sin repetir", () => {
  assert.deepEqual(errs({ ...base(), related: ["caso:hoteles", "doc:panel", "blog:otro"] }), []);
  for (const mal of [["https://ejemplo.com"], ["/es/hoteles"], ["caso:nada"], ["doc:cuenta"], ["blog:atender-llamadas-de-noche"], ["blog:../x"], [3], [], "caso:hoteles", ["doc:mcp", "doc:mcp"], Array(5).fill("caso:hoteles")]) {
    assert.match(errs({ ...base(), related: mal }).join(), /related/, JSON.stringify(mal));
  }
  const p = { ...base(), related: ["blog:no-esta"] };
  assert.match(erroresPost(p, p.slug, { hayPost: () => false }).join(), /related/);
});
