/**
 * Champs ajoutés au modèle après la mise en ligne. Source unique, lue par model.ts (ajout automatique au démarrage
 * de Directus, donc à chaque déploiement), scripts/update-model.ts et scripts/bootstrap-directus.ts.
 * Pour ajouter un champ : une entrée ici, le type dans apps/web/src/lib/directus.ts, puis `pnpm ext:build` (committer dist/).
 * Uniquement des champs simples et facultatifs (ni obligatoire, ni unique, ni valeur par défaut, ni relation).
 */
export interface Addition {
  collection: string;
  /** Champ existant à côté duquel ranger le nouveau dans le formulaire */
  after?: string;
  field: string;
  type: "string" | "text" | "integer" | "float" | "boolean" | "date" | "time" | "timestamp" | "json";
  /** Libellé français dans le back-office */
  label: string;
  meta: { interface: string; width?: "half" | "full"; note?: string; options?: Record<string, unknown>; special?: ["cast-json"] };
}

export const additions: Addition[] = [
  {
    collection: "seasons",
    after: "name",
    field: "year",
    type: "integer",
    label: "Année",
    meta: { interface: "input", width: "half", note: "Année des tarifs, affichée au-dessus du nom de la saison (ex. 2027) ; vide = pas d'année" },
  },
];

/** Refuse les tables système de Directus et les noms invalides. */
export function invalid(a: Addition) {
  const name = /^[a-z][a-z0-9_]*$/;
  return !name.test(a.collection) || a.collection.startsWith("directus_") || !name.test(a.field);
}

/** Corps envoyé à Directus : toujours une colonne vide et facultative. */
export function toField(a: Addition, sort?: number | null) {
  return {
    field: a.field,
    type: a.type,
    schema: { is_nullable: true },
    meta: { ...a.meta, required: false, translations: [{ language: "fr-FR", translation: a.label }], ...(sort != null && { sort }) },
  };
}
