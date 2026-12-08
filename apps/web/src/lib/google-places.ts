// Note Google en direct via l'API Places (New) : aucune demande d'accès à Google, une simple clé API.
// Règles Google Maps Platform : contenu ni stocké ni mis en cache (seul le place_id peut l'être) → lu à chaque
// affichage par le serveur, jamais enregistré dans Directus ; attribution « Google Maps » à côté de la note.
// Champs demandés : note, nombre d'avis, lien de la fiche et les avis (5 au plus, choisis par Google) ; le masque fixe
// le coût de l'appel (Place Details Enterprise + Atmosphere, 1 000 appels gratuits par mois, plafond 30/jour).
// Avis affichés tels quels, avec leur auteur (lien vers son profil) et la mention Google Maps.
// Sans clé, sans place_id ou si Google ne répond pas vite : null, le site garde la note enregistrée dans Directus.
import { GOOGLE_PLACES_API_KEY, GOOGLE_PLACE_ID } from "astro:env/server";

export interface PlaceReview {
  rating: number;
  text: string; // texte d'origine, jamais modifié
  author: string;
  authorUrl: string | null;
  when: string | null; // « il y a 2 mois »
}

export interface PlaceRating {
  score: number; // sur 5
  count: number | null;
  url: string | null; // fiche Google Maps (avis complets)
  reviews: PlaceReview[];
}

interface ApiReview {
  rating?: number;
  text?: { text?: string };
  originalText?: { text?: string };
  authorAttribution?: { displayName?: string; uri?: string };
  relativePublishTimeDescription?: string;
}

export async function googlePlaceRating(): Promise<PlaceRating | null> {
  if (!GOOGLE_PLACES_API_KEY || !GOOGLE_PLACE_ID) return null;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(GOOGLE_PLACE_ID)}?languageCode=fr`, {
      headers: { "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "rating,userRatingCount,googleMapsUri,reviews" },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) {
      console.warn(`[google-places] ${res.status} ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    const place = (await res.json()) as { rating?: number; userRatingCount?: number; googleMapsUri?: string; reviews?: ApiReview[] };
    if (typeof place.rating !== "number") return null;
    const reviews = (place.reviews ?? [])
      .map((r) => ({
        rating: r.rating ?? 0,
        text: (r.originalText?.text ?? r.text?.text ?? "").trim(),
        author: r.authorAttribution?.displayName ?? "Un voyageur",
        authorUrl: r.authorAttribution?.uri ?? null,
        when: r.relativePublishTimeDescription ?? null,
      }))
      .filter((r) => r.text);
    return { score: place.rating, count: place.userRatingCount ?? null, url: place.googleMapsUri ?? null, reviews };
  } catch (err) {
    console.warn(`[google-places] ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
