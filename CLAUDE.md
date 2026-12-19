# CLAUDE.md — Ohana Lodge

Site vitrine + réservation directe pour un lodge de chambres d'hôtes à Moliets-et-Maâ : barre de réservation Elloha (widget officiel) sur l'accueil, disponibilités et paiement chez Elloha.
Priorités : performance, mobile-first, SEO/GEO, simplicité d'administration pour une propriétaire non technique, durée de vie longue (10+ ans).

## Stack
- `apps/web` : Astro 7, `output: "server"` (adapter Node standalone), Tailwind 4, TypeScript strict, env typées via `astro:env`.
- Directus 12.6 (Docker, Postgres 17), éditeur visuel via `@directus/visual-editing`.
- Réservation : widget Elloha (`src/components/EllohaWidget.astro`, ancre `/#reserver`). Elloha a refusé l'accès à son API : pas d'intégration serveur.
- Un seul `.env` à la racine (Vite `envDir: "../.."`).

## Commandes
- `pnpm dev` · `pnpm check` (doit rester à 0 erreur) · `pnpm build`
- `pnpm cms:up` · `pnpm cms:bootstrap` (idempotent)
- `pnpm ext:build` : compile l'extension Directus `ohana-connexions` ; **committer `dist/`** (intégré à l'image Directus de prod par `directus/Dockerfile` : sous Coolify un montage de dossier arrive vide)
- `pnpm check:contrast [photo|id]` : contraste du texte sur la photo d'accueil (voile réglé dans `src/lib/hero-overlay.ts`, partagé avec la page)

## Règles
- Tout accès Directus passe par `src/lib/directus.ts`, côté serveur uniquement (le token ne doit jamais atteindre le client).
- Toujours filtrer par `published` sur `pages` et `rooms` : Directus (licence gratuite) ne peut pas le faire côté permissions.
- Modifier le schéma = mettre à jour **à la fois** `scripts/bootstrap-directus.ts` et les types de `src/lib/directus.ts`. Ajouts uniquement (le script ne supprime rien). Nouveau champ simple sur une collection existante : le déclarer dans `directus/extensions/ohana-connexions/src/model-additions.ts` (lu aussi par le bootstrap), puis `pnpm ext:build` et committer `dist/` : Directus l'ajoute seul au démarrage, donc au déploiement (`pnpm cms:model` pour contrôler). Ne pas lancer le bootstrap sur le site en ligne (il réécrit réglages et jeton du site).
- Chaque élément éditable reçoit `{...editable(Astro.locals.visualEditing, collection, id, fields)}` ; rien de plus pour l'éditeur visuel.
- Photos de la propriétaire : Directus refuse de transformer une photo de plus de `ASSETS_TRANSFORM_IMAGE_MAX_DIMENSION` px de côté (8192, docker-compose) : elle ne s'afficherait pas sur le site.
- Images : `assetUrl(id, { width })` (transformations Directus, format auto) + `srcset`, `loading="lazy"` sauf l'image LCP (`fetchpriority="high"`). Photo en `object-cover` dans un cadre de format fixe : passer le format à `srcset(id, widths, ratio)` (recadrage Directus, sinon photo floue), `<picture>` si le format change entre mobile et ordinateur.
- Texte enrichi (`input-rich-text-html`) : l'éditeur de Directus 12 passe en lecture seule si le HTML diffère de ce qu'il écrit lui-même (ex. `<li>texte</li>` au lieu de `<li><p>texte</p></li>`) ; écrire le contenu dans sa forme.
- Back-office pensé pour une propriétaire non technique : pas de texte enrichi quand une liste suffit (répéteur), titres visibles sur mobile comme sur ordinateur, liens croisés (`presentation-links`, URL sans `/admin`) entre écrans qui se complètent.
- Zéro JS client par défaut (exceptions : le widget Elloha, chargé à l'approche de la barre ; la fenêtre « Réserver » ; la visionneuse photo `PhotoViewer.astro`, liens `data-viewer` qui ouvrent la photo seule sans JS). Pas de framework UI (React/Vue) sans raison forte.
- Textes de l'interface en français. Données structurées schema.org dans `layouts/Base.astro` (lodge, `@id` = `LODGE_ID`, complété par la prop `lodgeLd` sur l'accueil), `HotelRoom` sur les pages chambre, `FAQPage` sur l'accueil. GEO : `/llms.txt` (`pages/llms.txt.ts`) est généré depuis Directus, ne jamais y écrire de faits en dur ; `public/robots.txt` autorise explicitement les robots des IA.
- Ne jamais committer `.env`, `directus/uploads`, `backups/`.
- Elloha : les styles Elloha sont neutralisés (les `<template id="CoWidgetCss…">` occupent leurs id) ; tout l'habillage est dans `EllohaWidget.astro`, à vérifier si Elloha change son HTML. Si Elloha ne répond pas, la barre affiche téléphone et e-mail. Tous les boutons « Réserver » pointent vers `/#reserver` (`/reserver` y redirige) : `BookingDialog.astro` (dans `Base.astro`) intercepte ces liens et ouvre une fenêtre avec le widget ; sur l'accueil (`inlineBooking`), la barre Elloha y est déplacée puis remise en place (un seul widget par page). Pas de `<dialog>` natif : le calendrier Elloha est ajouté à la fin de `<body>`.
- Avis Google (`reviews`) : règles Business Profile API → 50 avis max, conservés 30 jours au plus après leur dernière synchro, texte jamais modifié (champs en lecture seule ; seule la case « visible » est éditable). Garder la mention de sélection sous les avis.
- Note Google en direct : `src/lib/google-places.ts` (API Places New, `GOOGLE_PLACES_API_KEY` + `GOOGLE_PLACE_ID`), lue à chaque affichage, **jamais stockée ni mise en cache** (règles Google Maps Platform, seul le place_id peut l'être), libellé « Google Maps » obligatoire ; sinon repli sur la note Google enregistrée.
- Notes Booking/Tripadvisor (`home.ratings`) : relevées chaque jour par `ratings.ts` (extension `ohana-connexions`), **note et nombre d'avis seulement, jamais le texte d'un avis** ; chaque note renvoie vers sa plateforme dans un nouvel onglet. Lecture des données schema.org (`AggregateRating` : JSON-LD, puis microdata, puis JSON embarqué) de la « page source » (`data_url`, sinon `url`) ; Booking et Tripadvisor bloquent les robots → Booking lu sur les fiches Mappy/Ohotel (plusieurs pages sources, essayées dans l'ordre), Tripadvisor via l'API Content si `TRIPADVISOR_API_KEY`. Ne pas contourner de protection anti-robot. Valeur incohérente refusée, dernière valeur gardée en cas d'échec. `auto: false` = saisie manuelle, jamais écrasée.
- Google et Instagram : connexion OAuth et synchros dans l'extension `directus/extensions/ohana-connexions` (module « Connexions », synchros planifiées dans Directus). Les accès (`google_auth`, `instagram_auth`) n'ont aucune permission : seule l'extension les lit. Identifiants des apps OAuth dans les variables du service `directus`. Instagram passe par défaut par un flux Behold (adresse collée dans le module), l'API Meta est optionnelle.
- Photos Instagram (`instagram_posts`) : API Instagram officielle, jamais de scraping. Images copiées dans la médiathèque (les URL Instagram expirent), synchro toutes les 6 h qui cumule (le flux Behold gratuit ne donne que les 6 dernières et n'est rafraîchi qu'une fois par 24 h, 1 200 lectures/mois), roulement sur les 12 plus récentes ; la galerie de l'accueil n'utilise Instagram qu'à partir de 5 photos (9 affichées dès qu'il y en a 9 : grande photo + 4, puis une rangée de 4), sinon la galerie manuelle.
