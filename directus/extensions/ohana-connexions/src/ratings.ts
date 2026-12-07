// Notes des autres plateformes (Booking, Tripadvisor…) relevées chaque jour pour l'accueil, sans intervention.
// Seuls la note et le nombre d'avis sont relevés : aucun texte d'avis n'est copié (le site renvoie vers chaque
// plateforme, dans un nouvel onglet, pour lire les avis complets).
//
// Pour chaque note de Accueil › Notes (hors Google, synchronisée par google.ts) :
// 1. Tripadvisor + TRIPADVISOR_API_KEY → API officielle Tripadvisor Content (note et nombre d'avis).
// 2. Sinon, données structurées schema.org (AggregateRating) de la « page source » (data_url), puis du lien
//    affiché (url) : JSON-LD, microdata, puis JSON embarqué. Ces données suivent un standard, elles résistent
//    aux changements de mise en page. Booking protège ses pages contre les robots : sa note est lue sur des pages
//    qui la republient (fiches Mappy, Ohotel… : plusieurs adresses possibles, essayées dans l'ordre).
// Une valeur incohérente (hors échelle, nombre d'avis qui s'effondre) est refusée ; en cas d'échec la dernière
// valeur connue reste affichée et l'erreur apparaît dans le module Connexions. « Mise à jour automatique »
// décochée = note saisie à la main, jamais modifiée par la synchro.
import { type Ctx, env, publicUrl, items, recordSync, errorMessage } from "./shared";

export interface RatingEntry {
  source: string;
  score: string | null;
  scale: number | null;
  count: number | null;
  label?: string | null;
  url?: string | null;
  auto?: boolean | null;
  data_url?: string | null;
  checked_at?: string | null;
  check_error?: string | null;
}

interface Found {
  value: number;
  best: number | null;
  count: number | null;
  via: string;
}

const NAMES: Record<string, string> = { booking: "Booking.com", tripadvisor: "Tripadvisor", google: "Google" };
const nameOf = (source: string) => NAMES[source] ?? source;
const LODGING = /LodgingBusiness|Hotel|BedAndBreakfast|Hostel|Motel|Resort|VacationRental|Accommodation|LocalBusiness|Place|Organization|Product/i;

const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = v.replace(/\s/g, "").match(/\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : null;
};
const types = (o: any) => [o?.["@type"]].flat().filter(Boolean).join(" ");

/** Format affiché : « 9,6 », « 4,8 », « 10 ». */
function format(value: number, scale: number) {
  const rounded = Math.round(value * 10) / 10;
  const whole = Number.isInteger(rounded) && scale === 10;
  return rounded.toLocaleString("fr-FR", { minimumFractionDigits: whole ? 0 : 1, maximumFractionDigits: 1 });
}

// ---------------------------------------------------------------- Lecture des données structurées

/** Toutes les notes agrégées trouvées dans le JSON-LD, avec le type de l'objet noté (pour choisir la bonne). */
function fromJsonLd(html: string) {
  const out: (Found & { owner: string })[] = [];
  const walk = (o: any, owner: string) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) return o.forEach((x) => walk(x, owner));
    const t = types(o);
    const rating = /AggregateRating/i.test(t) ? o : o.aggregateRating;
    if (rating && typeof rating === "object") {
      const r = Array.isArray(rating) ? rating[0] : rating;
      const value = num(r?.ratingValue);
      if (value !== null)
        out.push({ value, best: num(r.bestRating), count: num(r.reviewCount) ?? num(r.ratingCount), via: "JSON-LD", owner: /AggregateRating/i.test(t) ? types(r.itemReviewed) || owner : t });
    }
    for (const [k, v] of Object.entries(o)) if (k !== "aggregateRating") walk(v, t || owner);
  };
  for (const m of html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = m[1]!.replace(/^\s*(<!--|\/\/\s*<!\[CDATA\[)/, "").replace(/(-->|\/\/\s*\]\]>)\s*$/, "").trim();
    try {
      walk(JSON.parse(raw), "");
    } catch {
      // JSON-LD invalide (fréquent : retours à la ligne dans une chaîne) : seconde chance après nettoyage
      try {
        walk(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ")), "");
      } catch {
        /* bloc ignoré */
      }
    }
  }
  return out;
}

/** Microdata : itemprop="ratingValue" (attribut content ou texte de la balise). */
function fromMicrodata(html: string): Found | null {
  const prop = (name: string) => {
    const re = new RegExp(`itemprop=["']${name}["'][^>]*?(?:content=["']([^"']+)["'][^>]*>|>\\s*([^<]+))`, "i");
    const alt = new RegExp(`content=["']([^"']+)["'][^>]*itemprop=["']${name}["']`, "i");
    const m = html.match(re) ?? html.match(alt);
    return m ? num(m[1] ?? m[2]) : null;
  };
  const value = prop("ratingValue");
  if (value === null) return null;
  return { value, best: prop("bestRating"), count: prop("reviewCount") ?? prop("ratingCount"), via: "microdata" };
}

/** Dernier recours : JSON embarqué dans la page (applications JavaScript) utilisant le vocabulaire schema.org. */
function fromEmbeddedJson(html: string): Found | null {
  const m = html.match(/"ratingValue"\s*:\s*"?(\d+(?:[.,]\d+)?)"?([\s\S]{0,400})/);
  if (!m) return null;
  const around = m[2]!;
  const count = around.match(/"(?:reviewCount|ratingCount)"\s*:\s*"?(\d+)/);
  const best = around.match(/"bestRating"\s*:\s*"?(\d+(?:[.,]\d+)?)/);
  return { value: num(m[1])!, best: best ? num(best[1]) : null, count: count ? num(count[1]) : null, via: "JSON embarqué" };
}

/** Choisit la note de l'établissement : échelle attendue, objet de type hébergement, plus grand nombre d'avis. */
function pick(candidates: (Found & { owner?: string })[], scale: number) {
  const fits = (c: Found) => (c.best ?? (c.value > 5 ? 10 : 5)) === scale;
  const rank = (c: Found & { owner?: string }) => (fits(c) ? 4 : 0) + (LODGING.test(c.owner ?? "") ? 2 : 0) + (c.count ? 1 : 0);
  return [...candidates].sort((a, b) => rank(b) - rank(a) || (b.count ?? 0) - (a.count ?? 0))[0] ?? null;
}

async function fetchPage(url: string) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; OhanaLodgeBot/1.0; +https://ohanalodge.com) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      accept: "text/html,application/xhtml+xml",
      "accept-language": "fr-FR,fr;q=0.9,en;q=0.5",
    },
  });
  const html = await res.text();
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (res.status === 403 || res.status === 429 || /captcha-delivery|datadome|awswaf|challenge-platform|chal_t=/i.test(html.slice(0, 20_000)))
    throw new Error(`${host} refuse la lecture automatique (protection anti-robot)`);
  if (!res.ok) throw new Error(`${host} : erreur ${res.status}`);
  return html;
}

async function fromPage(url: string, scale: number): Promise<Found> {
  const html = await fetchPage(url);
  const found = pick(fromJsonLd(html), scale) ?? fromMicrodata(html) ?? fromEmbeddedJson(html);
  if (!found) throw new Error(`aucune note publiée sur ${new URL(url).hostname.replace(/^www\./, "")}`);
  return found;
}

// ---------------------------------------------------------------- Tripadvisor (API officielle, option)

export const tripadvisorConfigured = () => !!env("TRIPADVISOR_API_KEY");

async function fromTripadvisorApi(entry: RatingEntry): Promise<Found> {
  const id = `${entry.data_url ?? ""} ${entry.url ?? ""}`.match(/-d(\d+)-/)?.[1];
  if (!id) throw new Error("identifiant Tripadvisor introuvable dans le lien (…-d1234567-…)");
  const res = await fetch(
    `https://api.content.tripadvisor.com/api/v1/location/${id}/details?` + new URLSearchParams({ key: env("TRIPADVISOR_API_KEY"), language: "fr", currency: "EUR" }),
    { headers: { accept: "application/json", referer: publicUrl() }, signal: AbortSignal.timeout(20_000) },
  );
  const body = (await res.json().catch(() => ({}))) as { rating?: string; num_reviews?: string; error?: { message?: string } };
  if (!res.ok || body.error) throw new Error(`API Tripadvisor : ${res.status} ${body.error?.message ?? ""}`.trim());
  const value = num(body.rating);
  if (value === null) throw new Error("API Tripadvisor : pas encore de note pour cet établissement");
  return { value, best: 5, count: num(body.num_reviews), via: "API Tripadvisor" };
}

// ---------------------------------------------------------------- Synchro

async function measure(entry: RatingEntry, scale: number): Promise<Found> {
  const errors: string[] = [];
  if (entry.source === "tripadvisor" && tripadvisorConfigured()) {
    try {
      return await fromTripadvisorApi(entry);
    } catch (err) {
      errors.push(errorMessage(err));
    }
  }
  // « Page source » : une ou plusieurs adresses (une par ligne ou séparées par des espaces), essayées dans l'ordre
  const urls = [...(entry.data_url ?? "").split(/[\s,]+/), entry.url ?? ""].map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u));
  for (const url of [...new Set(urls)]) {
    try {
      return await fromPage(url, scale);
    } catch (err) {
      errors.push(errorMessage(err));
    }
  }
  throw new Error(errors.join(" ; ") || "aucune page source : renseigner « Page source » ou « Lien vers les avis »");
}

/** Refuse une valeur manifestement fausse (mauvaise note lue sur la page, établissement voisin…). */
function check(entry: RatingEntry, found: Found, scale: number) {
  const best = found.best ?? scale;
  const value = (found.value * scale) / best;
  if (!(value > 0 && value <= scale)) throw new Error(`note lue incohérente (${found.value}/${best})`);
  const before = entry.count ?? 0;
  if (found.count !== null && before >= 10 && found.count < before * 0.6)
    throw new Error(`nombre d'avis incohérent (${found.count} lus au lieu de ${before}) : valeur ignorée`);
  return { value, count: found.count ?? entry.count ?? null };
}

export async function syncRatings(ctx: Ctx) {
  try {
    const home = await items(ctx, "home");
    const current = ((await home.readSingleton({ fields: ["ratings"] })) ?? {}) as { ratings?: RatingEntry[] | null };
    const list = (current.ratings ?? []).map((r) => ({ ...r }));
    const targets = list.filter((r) => r.source !== "google" && r.auto !== false);
    if (!targets.length) return await recordSync(ctx, "ratings", true, "Aucune note en mise à jour automatique");

    const now = new Date().toISOString();
    const done: string[] = [];
    const failed: string[] = [];
    for (const entry of targets) {
      const scale = entry.scale || (entry.source === "booking" ? 10 : 5);
      try {
        const found = await measure(entry, scale);
        const { value, count } = check(entry, found, scale);
        Object.assign(entry, { score: format(value, scale), scale, count, checked_at: now, check_error: null });
        done.push(`${nameOf(entry.source)} ${entry.score}/${scale}${count ? ` (${count} avis)` : ""} via ${found.via}`);
      } catch (err) {
        entry.check_error = errorMessage(err);
        failed.push(`${nameOf(entry.source)} : ${entry.check_error} (dernière valeur conservée)`);
      }
    }

    const patch: Record<string, unknown> = { ratings: list };
    if (done.length) patch.ratings_checked_on = now.slice(0, 10); // date affichée sous les notes
    await home.upsertSingleton(patch);
    await recordSync(ctx, "ratings", failed.length === 0, [...done, ...failed].join(" · "));
  } catch (err) {
    await recordSync(ctx, "ratings", false, errorMessage(err));
  }
}

/** État affiché dans le module Connexions. */
export async function ratingsStatus(ctx: Ctx) {
  const home = await items(ctx, "home");
  const { ratings } = ((await home.readSingleton({ fields: ["ratings"] })) ?? {}) as { ratings?: RatingEntry[] | null };
  return (ratings ?? [])
    .filter((r) => r.source !== "google")
    .map((r) => ({
      source: nameOf(r.source),
      score: r.score,
      scale: r.scale,
      count: r.count,
      auto: r.auto !== false,
      checkedAt: r.checked_at ?? null,
      error: r.auto !== false ? (r.check_error ?? null) : null,
      via: r.source === "tripadvisor" && tripadvisorConfigured() ? "API Tripadvisor" : (r.data_url || r.url || null),
    }));
}
