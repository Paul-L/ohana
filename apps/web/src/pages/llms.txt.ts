// /llms.txt (llmstxt.org) : résumé factuel du lodge pour les moteurs de réponse IA (GEO) — ChatGPT, Perplexity,
// Claude, Gemini… Généré à chaque demande depuis Directus (mêmes contenus que le site, jamais de copie à maintenir).
import type { APIRoute } from "astro";
import { directus, readItems, readSingleton, published, type Home } from "@/lib/directus";
import { formatPeriods, seasonConditions, eur } from "@/lib/pricing";
import { lines, stripTags } from "@/lib/format";

export const GET: APIRoute = async ({ locals, site }) => {
  const { settings } = locals;
  const [home, rooms, seasons, faq] = await Promise.all([
    directus.request(readSingleton("home")).catch(() => null) as Promise<Home | null>,
    directus.request(readItems("rooms", { filter: published, sort: ["sort", "name"] })).catch(() => []),
    directus.request(readItems("seasons", { filter: published, sort: ["sort"] })).catch(() => []),
    directus.request(readItems("faq", { filter: published, sort: ["sort"] })).catch(() => []),
  ]);

  // Directus indisponible (ex. pendant un redéploiement) : erreur temporaire plutôt qu'un résumé vide gardé en cache
  if (!settings || !home) {
    return new Response("Contenu momentanément indisponible.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "300", "Cache-Control": "no-store" },
    });
  }

  const url = (path: string) => new URL(path, site).toString();
  const name = settings?.site_name ?? "Ohana Lodge";
  const hhmm = (t: string | null | undefined) => t?.slice(0, 5).replace(":", " h ");
  const out: string[] = [];
  const section = (title: string, body: (string | false | null | undefined)[]) => {
    const items = body.filter(Boolean) as string[];
    if (items.length) out.push(`## ${title}`, "", ...items, "");
  };

  out.push(`# ${name}`, "");
  out.push(`> ${settings?.seo_description ?? `Chambres d'hôtes à Moliets-et-Maâ (Landes), entre forêt et océan.`}`, "");
  out.push(
    `${name} est une maison d'hôtes (chambres d'hôtes) de 4 chambres à Moliets-et-Maâ, dans les Landes (Nouvelle-Aquitaine, France), ` +
      `entre la forêt de pins et l'océan Atlantique. Petit-déjeuner inclus, piscine. Réservation directe sur ${url("/")}, sans commission.`,
    "",
  );

  section("L'essentiel", [
    ...(home?.key_facts ?? []).map((f) => `- ${f.label} : ${f.value}`),
    // Horaires : déjà dans le bandeau d'infos clés en général, sinon depuis les réglages
    !home?.key_facts?.length && settings?.checkin_from && `- Arrivée à partir de ${hhmm(settings.checkin_from)}`,
    !home?.key_facts?.length && settings?.checkout_until && `- Départ avant ${hhmm(settings.checkout_until)}`,
    ...(home?.good_to_know ?? []).map((g) => `- ${g.text}`),
    ...(home?.lodge_points ?? []).map((p) => `- ${p.text}`),
  ]);

  section("Chambres", [
    home?.rooms_intro && `${home.rooms_intro.replace(/\s*\n\s*/g, " ")}\n`,
    ...rooms.map((r) =>
      [
        `- [${r.name.replace(/\.$/, "")}](${url(`/chambres/${r.slug}`)})`,
        r.summary && ` : ${r.summary}`,
        r.capacity && ` Jusqu'à ${r.capacity} personnes.`,
        r.bed && ` Lit ${r.bed}.`,
        r.price_from != null && ` À partir de ${eur(r.price_from)} la nuit.`,
      ]
        .filter(Boolean)
        .join(""),
    ),
  ]);

  section("Tarifs (par nuit et par chambre, petit-déjeuner inclus)", [
    ...seasons.map((s) => {
      const { stay, discount } = seasonConditions(s);
      const prices = [s.price_double != null && `${eur(s.price_double)} pour 2 personnes`, s.price_single != null && `${eur(s.price_single)} pour 1 personne`]
        .filter(Boolean)
        .join(", ");
      const periods = formatPeriods(s.periods).join(", ");
      return `- ${s.name}${periods ? ` (${periods})` : ""} : ${prices}. ${stay}.${discount ? ` ${discount}.` : ""}`;
    }),
    settings?.tourist_tax != null && `- Taxe de séjour : ${eur(settings.tourist_tax)} par personne et par nuit.`,
    ...(home?.rates_notes ?? []).map((n) => `- ${n.text}`),
  ]);

  section("Réservation et annulation", [
    `- Réservation directe en ligne : ${url("/#reserver")} (disponibilités en temps réel, paiement sécurisé, confirmation immédiate par e-mail).`,
    ...(home?.booking_steps ?? []).map((st, i) => `- Étape ${i + 1}, ${st.title} : ${st.text}`),
    ...(home?.cancellation_tiers ?? []).map((t) => `- Annulation : ${t.value} (${t.label})`),
    home?.cancellation_note && `- ${home.cancellation_note}`,
  ]);

  section("Questions fréquentes", faq.map((q) => `### ${q.question}\n\n${stripTags(q.answer)}\n`));

  section("Contact et accès", [
    settings?.address && `- Adresse : ${lines(settings.address).join(", ")}`,
    settings?.phone && `- Téléphone : ${settings.phone}`,
    settings?.contact_email && `- E-mail : ${settings.contact_email}`,
    settings?.latitude != null && settings?.longitude != null && `- Coordonnées GPS : ${settings.latitude}, ${settings.longitude}`,
    settings?.instagram_url && `- Instagram : ${settings.instagram_url}`,
  ]);

  section("Avis des voyageurs", (home?.ratings ?? []).filter((r) => r.score).map((r) => {
    const source = { google: "Google", booking: "Booking.com", tripadvisor: "Tripadvisor" }[r.source];
    return `- ${source} : ${r.score}/${r.scale}${r.count ? ` (${r.count} avis)` : ""}${r.url ? ` — ${r.url}` : ""}`;
  }));

  section("Pages", [
    `- [Accueil](${url("/")})`,
    `- [Chambres](${url("/chambres")})`,
    `- [Conditions de vente](${url("/conditions-de-vente")})`,
    `- [Mentions légales](${url("/mentions-legales")})`,
    `- [Politique de confidentialité](${url("/confidentialite")})`,
  ]);

  return new Response(out.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
};
