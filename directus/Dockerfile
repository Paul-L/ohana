# Directus de production avec les extensions du dépôt intégrées à l'image.
# Coolify (Docker Compose) ne garde pas les fichiers du dépôt sur le serveur : un montage ./directus/extensions
# y arrive vide. L'image embarque donc dist/ (compilé et versionné, cf. `pnpm ext:build`).
FROM directus/directus:12.6.1
COPY --chown=node:node extensions /directus/extensions
