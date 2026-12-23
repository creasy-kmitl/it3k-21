import { describe, expect, test } from "bun:test";
import { fontFamilies, withPageFonts } from "@it3k/ui/lib/map-fonts";

const PAGE = ["Inter Variable", "IBM Plex Sans Thai", "sans-serif"];

const label = (id: string, font?: string[]) => ({
  id,
  type: "symbol" as const,
  source: "tiles",
  layout: { "text-field": "{name}", "text-size": 12, ...(font && { "text-font": font }) },
});

const STYLE: Parameters<typeof withPageFonts>[0] = {
  version: 8,
  glyphs: "https://tiles.example/{fontstack}/{range}.pbf",
  sources: {},
  layers: [
    { id: "land", type: "background" },
    label("road", ["Montserrat Medium", "Open Sans Regular"]),
    label("city", ["Montserrat SemiBold", "Open Sans Bold"]),
    label("unset"),
    { id: "shield", type: "symbol", source: "tiles", layout: { "icon-image": "shield" } },
  ],
};

test("reads the names out of a computed font-family", () => {
  expect(fontFamilies(`"Inter Variable", 'IBM Plex Sans Thai', sans-serif`)).toEqual(PAGE);
});

describe("withPageFonts", () => {
  const styled = withPageFonts(STYLE, PAGE);
  const layout = (id: string) => {
    const layer = styled.layers.find((one) => one.id === id);
    return layer?.type === "symbol" ? layer.layout : undefined;
  };

  test("asks the tile host for no glyphs", () => {
    expect("glyphs" in styled).toBe(false);
  });

  test("labels use the page's fonts and stay as bold as the style had them", () => {
    expect(layout("road")).toEqual({
      "text-field": "{name}",
      "text-size": 12,
      "text-font": ["medium", ...PAGE],
    });
    expect(layout("city")?.["text-font"]).toEqual(["bold", ...PAGE]);
    expect(layout("unset")?.["text-font"]).toEqual(["medium", ...PAGE]);
  });

  test("leaves layers without text alone", () => {
    expect(styled.layers[0]).toBe(STYLE.layers[0]!);
    expect(layout("shield")).toEqual({ "icon-image": "shield" });
  });
});
