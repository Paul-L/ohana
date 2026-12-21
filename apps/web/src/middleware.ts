import { defineMiddleware } from "astro:middleware";
import { directus, readSingleton } from "@/lib/directus";
import { isVisualEditing } from "@/lib/visual-editing";

/**
 * Adresses créées par le piratage de l'ancien site (spam japonais encore indexé par Google), ex. « /?items/6563….sthml ».
 * Sans cette règle elles affichent l'accueil (code 200) et Google les garde. 410 = supprimée définitivement :
 * Google les retire de son index plus vite qu'avec une 404.
 */
function isHackedUrl(url: URL) {
  return [...url.searchParams.keys()].some((k) => k.includes("/")) || /\.sthml$/i.test(url.pathname);
}

/** Autres domaines du lodge (déclarés dans Coolify sur le service web) : redirigés en 301 vers le domaine principal. */
const ALIAS_HOSTS = new Set(["www.ohanalodge.com", "ohana-lodge.com", "www.ohana-lodge.com"]);

export const onRequest = defineMiddleware(async (ctx, next) => {
  const host = (ctx.request.headers.get("x-forwarded-host") ?? ctx.request.headers.get("host") ?? "").split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  if (ALIAS_HOSTS.has(host)) {
    const target = new URL(ctx.url.pathname + ctx.url.search, "https://ohanalodge.com");
    return new Response(null, { status: 301, headers: { Location: target.toString(), "Cache-Control": "public, max-age=86400" } });
  }

  if (isHackedUrl(ctx.url)) {
    return new Response("Cette page n'existe pas (ou plus).", {
      status: 410,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=86400" },
    });
  }

  ctx.locals.visualEditing = isVisualEditing(ctx.url, ctx.cookies);

  // Les actions, assets et routes API n'ont pas besoin des réglages globaux
  if (!ctx.url.pathname.startsWith("/_") && !ctx.url.pathname.startsWith("/api/")) {
    ctx.locals.settings = await directus.request(readSingleton("settings")).catch(() => null);
  }

  const response = await next();

  if (response.headers.get("content-type")?.includes("text/html") && !response.headers.has("Cache-Control")) {
    if (ctx.locals.visualEditing) response.headers.set("Cache-Control", "private, no-store");
    else {
      // Navigateur : toujours redemander la page (une modification Directus se voit au rechargement suivant ;
      // stale-while-revalidate faisait réafficher une version vieille de 10 min).
      response.headers.set("Cache-Control", "public, no-cache");
      // Cache partagé éventuel (CDN devant le site) : court cache + revalidation en arrière-plan
      response.headers.set("CDN-Cache-Control", "max-age=60, stale-while-revalidate=600");
    }
  }
  return response;
});
