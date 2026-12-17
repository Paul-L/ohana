// Au démarrage de Directus (donc à chaque déploiement) : ajoute les champs manquants de model-additions.ts.
// Seule écriture : createField d'une colonne vide et facultative sur une collection existante. Contenus, réglages,
// permissions et champs existants ne sont jamais modifiés. Une erreur est journalisée, jamais bloquante.
import { additions, invalid, toField } from "./model-additions";

type Field = { field: string; type: string; meta: { sort?: number | null } | null };
type FieldsService = { readAll(collection: string): Promise<Field[]>; createField(collection: string, field: unknown): Promise<void> };
export interface ModelCtx {
  services: { FieldsService: new (options: { schema: unknown }) => FieldsService };
  getSchema: () => Promise<{ collections: Record<string, unknown> }>;
  logger: { info(message: string): void; warn(message: string): void; error(message: string): void };
}

export async function updateModel({ services, getSchema, logger }: ModelCtx) {
  for (const a of additions) {
    const name = `${a.collection}.${a.field}`;
    try {
      // Schéma relu à chaque tour : il change après un ajout
      const schema = await getSchema();
      if (invalid(a) || !schema.collections[a.collection]) {
        logger.warn(`[modèle] ${name} ignoré : collection absente ou nom refusé`);
        continue;
      }
      const service = new services.FieldsService({ schema });
      const fields = await service.readAll(a.collection);
      const found = fields.find((x) => x.field === a.field);
      if (found) {
        if (found.type !== a.type) logger.warn(`[modèle] ${name} existe avec le type ${found.type} (attendu : ${a.type}), laissé tel quel`);
        continue;
      }
      await service.createField(a.collection, toField(a, fields.find((x) => x.field === a.after)?.meta?.sort));
      logger.info(`[modèle] champ ${name} ajouté`);
    } catch (error) {
      logger.error(`[modèle] ${name} non ajouté : ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
