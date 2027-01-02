# sonaneo-blog-content

Contenido del blog de Sonaneo. Repo público: sonaneo-web lo lee en el build/ISR. Sólo llegan aquí, por PR, artículos ya revisados y listos para publicar (nada de borradores).
Mismo molde que `cabgo-blog-content`, con cuatro idiomas.

## Estructura
- `posts/<slug>.json`: un post. Los textos van en nodos i18n `{ "es": …, "en": …, "pt": …, "fr": …, "de": …, "it": … }`; `es` es obligatorio y los idiomas que falten caen a `es`.
  Campos mínimos: `slug` (= nombre del fichero, kebab-case), `category`, `title` (i18n), `excerpt` (i18n), `publishedAt` (ISO), `readingMinutes`.
  `related` (opcional, de 1 a 4): páginas con las que sigue el artículo, `caso:<clave>`, `doc:<slug>` o `blog:<slug>`; el título lo pone la web.
- `posts/index.json`: índice para el listado y el sitemap. Se regenera con `npm run build-index` (nunca a mano).
- `images/`: imágenes de los posts.

## Flujo
1. Rama nueva → editar o añadir posts → `npm run build-index` → `npm run verificar`.
   `npm run verificar` aplica las mismas reglas que el lector de la web (`src/lib/blog.ts` de sonaneo-web: idiomas, bloques
   `paragraph|heading|list|callout|quote`, límites, imagen sólo de `images/`, botón sólo a una ruta propia o a https://sonaneo.com,
   ≤ 512 KB) y las comprobables de la guía editorial (autor «Equipo de Sonaneo», sin correos, teléfonos, IPs, llaves, enlaces de pago
   ni cupones, sin «100 %», «garantizado» ni «sin errores», traducciones con la misma forma que el español). Si cambia el lector,
   se cambia `scripts/verificar.mjs` igual. Pruebas: `npm test`.
2. PR a `main`. El CI («verificar») tiene que salir verde; `main` está protegida (sin push directo).
