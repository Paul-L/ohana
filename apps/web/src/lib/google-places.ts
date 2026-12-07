// Note Google en direct via l'API Places (New) : aucune demande d'accès à Google, une simple clé API.
// Règles Google Maps Platform : contenu ni stocké ni mis en cache (seul le place_id peut l'être) → lu à chaque
// affichage par le serveur, jamais enregistré dans Directus ; attribution « Google Maps » à côté de la note.
// Seuls note, nombre d'avis et lien de la fiche sont demandés (masque de champs = coût de l'appel).
// Sans clé, sans place_id ou si Google ne répond pas vite : null, le site garde la note enregistrée dans Directus.
import { GOOGLE_PLACES_API_KEY, GOOGLE_PLACE_ID } from "astro:env/server";

export interface PlaceRating {
  score: number; // sur 5
  count: number | null;
  url: string | null; // fiche Google Maps (avis complets)
}

export async function googlePlaceRating(): Promise<PlaceRating | null> {
  if (!GOOGLE_PLACES_API_KEY || !GOOGLE_PLACE_ID) return null;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(GOOGLE_PLACE_ID)}?languageCode=fr`, {
      headers: { "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "rating,userRatingCount,googleMapsUri" },
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) {
      console.warn(`[google-places] ${res.status} ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    const place = (await res.json()) as { rating?: number; userRatingCount?: number; googleMapsUri?: string };
    return typeof place.rating === "number" ? { score: place.rating, count: place.userRatingCount ?? null, url: place.googleMapsUri ?? null } : null;
  } catch (err) {
    console.warn(`[google-places] ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
