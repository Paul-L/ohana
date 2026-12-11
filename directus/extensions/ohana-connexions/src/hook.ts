// Synchros planifiées (heure du serveur, UTC) : avis Google chaque nuit, notes Booking/Tripadvisor chaque matin,
// photos Instagram chaque nuit (cumul : le flux Behold gratuit ne donne que les 6 dernières).
import type { Ctx } from "./shared";
import { syncGoogle } from "./google";
import { syncInstagram } from "./instagram";
import { syncRatings } from "./ratings";

export default ({ schedule }: { schedule: (cron: string, fn: () => unknown) => void }, context: unknown) => {
  const ctx = context as unknown as Ctx;
  schedule("0 3 * * *", () => syncGoogle(ctx));
  schedule("0 4 * * *", () => syncInstagram(ctx));
  schedule("30 4 * * *", () => syncRatings(ctx));
};
