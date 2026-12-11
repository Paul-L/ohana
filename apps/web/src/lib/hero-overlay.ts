// Voile de la photo d'accueil : source unique utilisée par la page (index.astro)
// ET par la vérification de contraste (pnpm check:contrast). Modifier ici uniquement.

/** Couleur du voile (= --color-night) */
export const OVERLAY_RGB = [17, 17, 17] as const;

/** Arrêts d'un dégradé : [position 0→1, opacité 0→1] */
export type Stops = readonly (readonly [number, number])[];

export const HERO_OVERLAY = {
  /** Mobile et tablette (< 1024 px) : dégradé depuis le BAS, le titre occupe toute la largeur */
  fromBottom: [
    [0, 0.69],
    [0.55, 0.59],
    [0.85, 0.18],
    [1, 0.12],
  ] as Stops,
  /**
   * Ordinateur (≥ 1024 px) : ellipse centrée sur le coin BAS GAUCHE (sous le texte), le reste de la photo garde sa lumière.
   * rx / ry : rayons en fraction de la largeur / hauteur du bandeau.
   */
  cornerDesktop: {
    rx: 1.0,
    ry: 2.0,
    stops: [
      [0, 0.75],
      [0.5, 0.55],
      [1, 0],
    ] as Stops,
  },
};

/** Dégradé CSS linéaire, ex. linear-gradient(to top, rgb(17 17 17 / 0.6) 0%, …) */
export function cssGradient(direction: "to top" | "to right", stops: Stops) {
  return `linear-gradient(${direction}, ${cssStops(stops)})`;
}

/** Dégradé CSS radial centré en bas à gauche, rayons en % de la largeur / hauteur */
export function cssCornerGradient({ rx, ry, stops }: { rx: number; ry: number; stops: Stops }) {
  return `radial-gradient(ellipse ${rx * 100}% ${ry * 100}% at 0% 100%, ${cssStops(stops)})`;
}

function cssStops(stops: Stops) {
  const [r, g, b] = OVERLAY_RGB;
  return stops.map(([pos, a]) => `rgb(${r} ${g} ${b} / ${a}) ${pos * 100}%`).join(", ");
}

/** Opacité du voile à la position t (0→1) pour une liste d'arrêts (interpolation linéaire, comme le CSS) */
export function alphaAt(stops: Stops, t: number) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [p1, a1] = stops[i];
    const [p0, a0] = stops[i - 1];
    if (t <= p1) return a0 + ((a1 - a0) * (t - p0)) / (p1 - p0);
  }
  return stops[stops.length - 1][1];
}
