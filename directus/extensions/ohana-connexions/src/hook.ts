// Synchros planifiées (heure du serveur, UTC) : avis Google chaque nuit, notes Booking/Tripadvisor chaque matin,
// photos Instagram toutes les 6 h (le flux Behold gratuit n'est rafraîchi qu'une fois par 24 h et ne donne que les
// 6 dernières publications : relevé fréquent pour limiter le délai, cumul côté site ; 4 lectures/jour << 1 200 vues/mois).
import type { Ctx } from "./shared";
import { syncGoogle } from "./google";
import { syncInstagram } from "./instagram";
import { syncRatings } from "./ratings";
import { updateModel, type ModelCtx } from "./model";

interface Register {
  schedule: (cron: string, fn: () => unknown) => void;
  action: (event: string, fn: () => unknown) => void;
}

export default ({ schedule, action }: Register, context: unknown) => {
  const ctx = context as unknown as Ctx;
  // Champs ajoutés au modèle depuis la dernière version : posés au démarrage
  action("server.start", () => updateModel(context as ModelCtx));
  schedule("0 3 * * *", () => syncGoogle(ctx));
  schedule("15 */6 * * *", () => syncInstagram(ctx));
  schedule("30 4 * * *", () => syncRatings(ctx));
};
