// @ts-check
import { defineConfig, envField, fontProviders } from "astro/config";
import node from "@astrojs/node";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Domaine de production (sert au sitemap, pages/sitemap.xml.ts, et aux URL canoniques)
  site: "https://ohanalodge.com",

  // Rendu serveur : le contenu Directus est à jour dès l'enregistrement,
  // indispensable pour l'éditeur visuel. Les pages fixent leur propre Cache-Control.
  output: "server",
  adapter: node({ mode: "standalone" }),

  // Redirections permanentes (301) : ancienne page de réservation, remplacée par le widget Elloha de l'accueil, et
  // adresses de l'ancien site (WordPress, puis site .html avant 2017) relevées sur archive.org, pour garder leur
  // référencement et ne pas laisser de liens morts dans Google
  redirects: Object.fromEntries(
    Object.entries({
      "/reserver": "/#reserver",
      "/accueil": "/",
      "/nos-chambres": "/chambres",
      "/hebergement.html": "/chambres",
      "/tarifs": "/#tarifs",
      "/offres.html": "/#tarifs",
      "/esprit-lodge": "/#lodge",
      "/esprit-lodge.html": "/#lodge",
      "/conditions-generales.html": "/conditions-de-vente",
      "/a-moliets.html": "/#acces",
      "/bons-plans-a-moliets-et-maa": "/#acces",
      "/actualites": "/",
      "/partenaires.html": "/",
      "/en": "/",
      "/en/[...path]": "/",
      // Anciennes adresses du sitemap (@astrojs/sitemap), remplacé par /sitemap.xml
      "/sitemap-index.xml": "/sitemap.xml",
      "/sitemap-0.xml": "/sitemap.xml",
    }).map(([from, destination]) => [from, { status: 301, destination }]),
  ),

  i18n: { defaultLocale: "fr", locales: ["fr"] },

  // Polices auto-hébergées (téléchargées au build) : pas d'appel à Google Fonts côté visiteur
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: "Inter",
      cssVariable: "--font-inter",
      weights: [400, 500, 600],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["system-ui", "sans-serif"],
    },
    {
      provider: fontProviders.fontsource(),
      name: "Inter Tight",
      cssVariable: "--font-inter-tight",
      weights: [300, 500],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["system-ui", "sans-serif"],
    },
  ],

  image: {
    // Autorise <Image> à optimiser les images servies par Directus
    remotePatterns: [{ protocol: "http" }, { protocol: "https" }],
  },

  env: {
    schema: {
      DIRECTUS_URL: envField.string({ context: "server", access: "secret" }),
      DIRECTUS_PUBLIC_URL: envField.string({ context: "server", access: "public", default: "http://localhost:8055" }),
      // Hôte dédié aux images (ex. https://media.ohanalodge.com) : même Directus, mais le navigateur n'y envoie
      // jamais le cookie de session de l'admin (un cookie périmé fait répondre 401 à /assets). Vide = DIRECTUS_PUBLIC_URL.
      DIRECTUS_ASSETS_URL: envField.string({ context: "server", access: "public", optional: true }),
      DIRECTUS_WEB_TOKEN: envField.string({ context: "server", access: "secret" }),
      // Note Google en direct (API Places, src/lib/google-places.ts) : facultatif, lus au démarrage du serveur
      GOOGLE_PLACES_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      GOOGLE_PLACE_ID: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },

  vite: {
    // Un seul .env à la racine du monorepo
    envDir: "../..",
    plugins: [tailwindcss()],
  },
});
