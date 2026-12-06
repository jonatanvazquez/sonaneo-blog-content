# sonaneo-blog-content

Contenido del blog de Sonaneo. Repo público: sonaneo-web lo lee en el build/ISR. Sólo llegan aquí, por PR, artículos ya revisados y listos para publicar (nada de borradores).
Mismo molde que `cabgo-blog-content`, con cuatro idiomas.

## Estructura
- `posts/<slug>.json`: un post. Los textos van en nodos i18n `{ "es": …, "en": …, "pt": …, "fr": … }`; `es` es obligatorio y los idiomas que falten caen a `es`.
  Campos mínimos: `slug` (= nombre del fichero, kebab-case), `category`, `title` (i18n), `excerpt` (i18n), `publishedAt` (ISO), `readingMinutes`.
- `posts/index.json`: índice para el listado y el sitemap. Se regenera con `npm run build-index` (nunca a mano).
- `images/`: imágenes de los posts.

## Flujo
1. Rama nueva → editar o añadir posts → `npm run build-index` → `npm run verificar`.
2. PR a `main`. El CI («verificar») tiene que salir verde; `main` está protegida (sin push directo).
