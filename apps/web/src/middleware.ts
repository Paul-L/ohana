import { defineMiddleware } from "astro:middleware";
import { directus, readSingleton } from "@/lib/directus";
import { isVisualEditing } from "@/lib/visual-editing";

export const onRequest = defineMiddleware(async (ctx, next) => {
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
