// Labels a MapLibre basemap in the page's own font instead of the one its
// style downloads from the tile host.
import type { StyleSpecification } from "maplibre-gl";

/** `"Inter Variable", sans-serif` as the bare names MapLibre takes. */
export function fontFamilies(cssFontFamily: string): string[] {
  return cssFontFamily.split(",").map((name) => name.trim().replace(/^["']|["']$/g, ""));
}

/**
 * `style` with every label in `families`. Without a `glyphs` URL MapLibre draws
 * text from the page's fonts. It reads the weight out of the first name in the
 * stack, so that one only says how bold the style meant the label to be.
 */
export function withPageFonts(style: StyleSpecification, families: string[]): StyleSpecification {
  const { glyphs: _, ...rest } = style;
  return {
    ...rest,
    layers: style.layers.map((layer) => {
      if (layer.type !== "symbol" || !layer.layout?.["text-field"]) return layer;
      const weight = /bold/i.test(JSON.stringify(layer.layout["text-font"] ?? ""))
        ? "bold"
        : "medium";
      return { ...layer, layout: { ...layer.layout, "text-font": [weight, ...families] } };
    }),
  };
}

/**
 * Loads what those labels need. MapLibre waits only for the file that holds a
 * space, and keeps whatever it drew before the Thai one arrived. Both weights
 * are ones pages preload (see `fonts.ts`).
 */
export async function loadLabelFonts(cssFontFamily: string) {
  await Promise.allSettled(
    [500, 700].map((weight) => document.fonts?.load(`${weight} 1em ${cssFontFamily}`, "Aก")),
  );
}
