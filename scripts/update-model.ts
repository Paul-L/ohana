/**
 * Ajoute au modèle Directus les champs manquants de model-additions.ts (extension ohana-connexions), et rien d'autre.
 * Directus le fait déjà seul à chaque démarrage : ce script sert à contrôler, ou à ajouter sans redéployer.
 *
 *   pnpm cms:model            simulation : affiche ce qui serait ajouté, n'écrit rien
 *   pnpm cms:model --apply    ajoute les champs manquants
 *
 * Production : DIRECTUS_PUBLIC_URL=https://admin.ohanalodge.com pnpm cms:model [--apply]
 * (compte administrateur demandé au clavier, ou DIRECTUS_ADMIN_TOKEN).
 *
 * Seule écriture possible : POST /fields/<collection existante>. Contenus, réglages, permissions, comptes,
 * jetons et champs existants ne sont jamais modifiés (contrairement à cms:bootstrap, réservé à l'installation).
 */
import { createInterface } from "node:readline";
import { additions, invalid, toField } from "../directus/extensions/ohana-connexions/src/model-additions.ts";

type Field = { field: string; type: string; meta: { sort?: number | null } | null };

const unknown = process.argv.slice(2).filter((a) => a !== "--apply" && a !== "--");
if (unknown.length) fail(`Option inconnue : ${unknown.join(" ")} (seule option : --apply)`);
const apply = process.argv.includes("--apply");

const base = (process.env.DIRECTUS_PUBLIC_URL ?? "").replace(/\/+$/, "");
if (!URL.canParse(base)) fail("DIRECTUS_PUBLIC_URL manquante ou invalide");
const local = ["localhost", "127.0.0.1"].includes(new URL(base).hostname);
if (!local && !base.startsWith("https://")) fail("Hors local, DIRECTUS_PUBLIC_URL doit être en https");

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function request<T>(method: "GET" | "POST", path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => fail(`${base} injoignable`));
  const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message: string }[] };
  if (!res.ok) fail(`${method} ${path} → ${res.status} ${json.errors?.map((e) => e.message).join(", ") ?? ""}`);
  return json.data as T;
}

function ask(question: string, hidden = false) {
  if (!process.stdin.isTTY) fail("Pas de terminal interactif : renseigner DIRECTUS_ADMIN_TOKEN");
  return new Promise<string>((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.on("SIGINT", () => fail("Annulé"));
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
    // Mot de passe : la saisie n'est pas réaffichée
    if (hidden) (rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
  });
}

/** En local : identifiants du .env. Ailleurs, jamais ceux du .env (ce sont ceux du poste de développement). */
async function login() {
  if (process.env.DIRECTUS_ADMIN_TOKEN) return process.env.DIRECTUS_ADMIN_TOKEN;
  const email = local ? process.env.DIRECTUS_ADMIN_EMAIL : await ask("E-mail administrateur : ");
  const password = local ? process.env.DIRECTUS_ADMIN_PASSWORD : await ask("Mot de passe : ", true);
  if (!email || !password) fail("Identifiants administrateur manquants");
  return (await request<{ access_token: string }>("POST", "/auth/login", undefined, { email, password })).access_token;
}

for (const a of additions) if (invalid(a)) fail(`Nom refusé : ${a.collection}.${a.field}`);

console.log(`${base} — ${apply ? "AJOUT des champs manquants" : "simulation, rien ne sera écrit"}`);
const token = await login();
const read = (collection: string) => request<Field[]>("GET", `/fields/${collection}`, token);

// 1. Tout contrôler avant la moindre écriture
const before = new Map<string, Field[]>();
for (const { collection } of additions) if (!before.has(collection)) before.set(collection, await read(collection));

const missing = additions.filter((a) => {
  const fields = before.get(a.collection)!;
  if (!fields.length) fail(`Collection introuvable : ${a.collection}`);
  const found = fields.find((x) => x.field === a.field);
  if (found && found.type !== a.type) fail(`${a.collection}.${a.field} existe déjà avec le type ${found.type} (attendu : ${a.type}) ; rien n'a été modifié`);
  console.log(found ? `= ${a.collection}.${a.field} existe déjà` : `+ ${a.collection}.${a.field} (${a.type}, « ${a.label} »)${apply ? "" : " à ajouter"}`);
  return !found;
});

if (!missing.length) console.log("✓ Modèle à jour, rien à faire");
else if (!apply) console.log("Relancer avec --apply pour ajouter.");
else {
  // 2. Seule écriture du script
  for (const a of missing) {
    const sort = before.get(a.collection)!.find((x) => x.field === a.after)?.meta?.sort;
    await request("POST", `/fields/${a.collection}`, token, toField(a, sort));
  }
  // 3. Relecture : nouveaux champs présents, champs existants identiques
  for (const [collection, old] of before) {
    const now = new Map((await read(collection)).map((x) => [x.field, x]));
    for (const a of missing) if (a.collection === collection && !now.has(a.field)) fail(`${collection}.${a.field} absent après l'ajout`);
    for (const x of old) if (JSON.stringify(now.get(x.field)) !== JSON.stringify(x)) fail(`${collection}.${x.field} a changé pendant l'opération, à vérifier dans Directus`);
  }
  console.log(`✓ ${missing.length} champ(s) ajouté(s), champs existants inchangés`);
}
