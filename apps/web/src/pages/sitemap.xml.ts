// /sitemap.xml : toutes les pages publiques, lues dans Directus à chaque demande (une chambre ou une page publiée
// apparaît aussitôt, une page dépubliée disparaît). Remplace @astrojs/sitemap, qui ne voit pas les pages dynamiques.
import type { APIRoute } from "astro";
import { directus, readItems, published } from "@/lib/directus";

export const GET: APIRoute = async ({ site }) => {
  const [rooms, pages] = await Promise.all([
    directus.request(readItems("rooms", { filter: published, sort: ["sort", "name"], fields: ["slug"] })),
    directus.request(readItems("pages", { filter: { ...published, slug: { _neq: "accueil" } }, sort: ["slug"], fields: ["slug"] })),
  ]).catch(() => [null, null]);

  // Directus indisponible : erreur temporaire plutôt qu'un sitemap incomplet
  if (!rooms || !pages) {
    return new Response("Sitemap momentanément indisponible.", { status: 503, headers: { "Retry-After": "300", "Cache-Control": "no-store" } });
  }

  const paths = ["/", "/chambres", ...rooms.map((r) => `/chambres/${r.slug}`), ...pages.map((p) => `/${p.slug}`)];
  const urls = paths.map((p) => `  <url><loc>${new URL(p, site)}</loc></url>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
};
