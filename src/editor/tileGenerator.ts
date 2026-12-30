import {
  GRID16_BASE_CELLS,
  GRID16_INNER_CELLS,
} from "./brushes";

export const GENERATOR_COLUMNS = 3;
export const GENERATOR_ROWS = 17;
export const GENERATOR_TILE = 16;
export const GENERATOR_WIDTH = GENERATOR_COLUMNS * GENERATOR_TILE;
export const GENERATOR_HEIGHT = GENERATOR_ROWS * GENERATOR_TILE;

export type TileEdgeDesign = "grassy" | "smooth" | "rocky";

export const TILE_EDGE_DESIGNS: { id: TileEdgeDesign; label: string }[] = [
  { id: "grassy", label: "Grassy / organic" },
  { id: "smooth", label: "Smooth / clean" },
  { id: "rocky", label: "Rocky / chunky" },
];

export type TileGeneratorParams = {
  shades: {
    base: string;
    light: string;
    dark: string;
  };
  edgeDesign: TileEdgeDesign;
  seed: number;
  /** Draw the hard palette.dark edge line. Defaults to false. */
  outline?: boolean;
};

export type TileGeneratorSheet = {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
};

type RGB = readonly [number, number, number];
type RGBA = readonly [number, number, number, number];

type StyleConfig = {
  borderWidth: number;
  cornerRadius: number;
  fringeDepth0: number;
  fringeDepth1: number;
  highlightDensity: number;
  softDensity: number;
  chunky: boolean;
  raggedWidth: boolean;
  borderJitter: number;
};

const STYLES: Record<TileEdgeDesign, StyleConfig> = {
  grassy: {
    borderWidth: 4,
    cornerRadius: 4,
    fringeDepth0: 0.32,
    fringeDepth1: 0.08,
    highlightDensity: 0.07,
    softDensity: 0.1,
    chunky: false,
    raggedWidth: true,
    borderJitter: 0.55,
  },
  smooth: {
    borderWidth: 3,
    cornerRadius: 5,
    fringeDepth0: 0,
    fringeDepth1: 0,
    highlightDensity: 0.025,
    softDensity: 0.035,
    chunky: false,
    raggedWidth: false,
    borderJitter: 0.12,
  },
  rocky: {
    borderWidth: 5,
    cornerRadius: 2,
    fringeDepth0: 0.1,
    fringeDepth1: 0,
    highlightDensity: 0.05,
    softDensity: 0.09,
    chunky: true,
    raggedWidth: false,
    borderJitter: 0.35,
  },
};

const TRANSPARENT: RGBA = [0, 0, 0, 0];

export function isHexColor(value: string): boolean {
  return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim());
}

export function slugifyTilesetName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function parseHexColor(value: string): RGB {
  let hex = value.trim().replace(/^#/, "");
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return [128, 128, 128];
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function toRgba(color: RGB): RGBA {
  return [color[0], color[1], color[2], 255];
}

function hashNoise(x: number, y: number, seed: number): number {
  let h =
    Math.imul(x + 374761393, 668265263) ^
    Math.imul(y + 1274126177, 2246822519) ^
    Math.imul(seed + 1, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function tileSpecs(): { orthMask: number; innerMask: number }[] {
  const specs: { orthMask: number; innerMask: number }[] = Array.from(
    { length: GENERATOR_COLUMNS * GENERATOR_ROWS },
    () => ({ orthMask: 15, innerMask: 0 })
  );
  for (let mask = 0; mask < 16; mask++) {
    const tile = GRID16_BASE_CELLS[mask];
    if (tile !== null && tile !== undefined) {
      specs[tile] = { orthMask: mask, innerMask: 0 };
    }
  }
  for (const [key, tile] of Object.entries(GRID16_INNER_CELLS)) {
    if (tile === null || tile === undefined) continue;
    const [maskText, innerText] = key.split(":");
    specs[tile] = {
      orthMask: Number(maskText),
      innerMask: Number(innerText),
    };
  }
  return specs;
}

type Palette = {
  base: RGB;
  light: RGB;
  dark: RGB;
  soft: RGB;
  midDark: RGB;
  mid: RGB;
  midLight: RGB;
};

function makePalette(shades: TileGeneratorParams["shades"]): Palette {
  const base = parseHexColor(shades.base);
  const light = parseHexColor(shades.light);
  const dark = parseHexColor(shades.dark);
  return {
    base,
    light,
    dark,
    soft: mix(base, light, 0.55),
    midDark: mix(dark, base, 0.38),
    mid: mix(dark, base, 0.62),
    midLight: mix(dark, base, 0.8),
  };
}

type CornerKey = "NW" | "NE" | "SE" | "SW";

function cornerCoords(
  corner: CornerKey,
  x: number,
  y: number
): [number, number] {
  if (corner === "NW") return [x, y];
  if (corner === "NE") return [15 - x, y];
  if (corner === "SE") return [15 - x, 15 - y];
  return [x, 15 - y];
}

function renderTilePixel(
  x: number,
  y: number,
  orthMask: number,
  innerMask: number,
  style: StyleConfig,
  palette: Palette,
  seed: number,
  outline: boolean
): RGBA {
  const expN = !(orthMask & 1);
  const expE = !(orthMask & 2);
  const expS = !(orthMask & 4);
  const expW = !(orthMask & 8);

  let sideDepth = Number.POSITIVE_INFINITY;
  if (expN) sideDepth = Math.min(sideDepth, y);
  if (expE) sideDepth = Math.min(sideDepth, 15 - x);
  if (expS) sideDepth = Math.min(sideDepth, 15 - y);
  if (expW) sideDepth = Math.min(sideDepth, x);

  const radius = style.cornerRadius;
  let cornerDepth = Number.POSITIVE_INFINITY;
  const outerCorners: { corner: CornerKey; active: boolean }[] = [
    { corner: "NW", active: expN && expW },
    { corner: "NE", active: expN && expE },
    { corner: "SE", active: expS && expE },
    { corner: "SW", active: expS && expW },
  ];
  for (const { corner, active } of outerCorners) {
    if (!active) continue;
    const [dx, dy] = cornerCoords(corner, x, y);
    if (dx >= radius || dy >= radius) continue;
    const cx = radius - dx;
    const cy = radius - dy;
    const dist = Math.sqrt(cx * cx + cy * cy);
    if (dist > radius) return TRANSPARENT;
    cornerDepth = Math.min(cornerDepth, radius - dist);
  }

  let notchBorder: 0 | 1 | 2 = 0;
  const innerCorners: { corner: CornerKey; bit: number }[] = [
    { corner: "NW", bit: 1 },
    { corner: "NE", bit: 2 },
    { corner: "SE", bit: 4 },
    { corner: "SW", bit: 8 },
  ];
  for (const { corner, bit } of innerCorners) {
    if (!(innerMask & bit)) continue;
    const [dx, dy] = cornerCoords(corner, x, y);
    if (dx >= 8 || dy >= 8) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 <= 4) return TRANSPARENT;
    if (d2 <= 9) notchBorder = Math.max(notchBorder, 1) as 0 | 1 | 2;
    else if (d2 <= 16) notchBorder = Math.max(notchBorder, 2) as 0 | 1 | 2;
  }

  const salt = seed + orthMask * 131 + innerMask * 977;
  const detail = hashNoise(x, y, salt + 17);
  if (sideDepth === 0 && detail < style.fringeDepth0) return TRANSPARENT;
  if (
    sideDepth === 1 &&
    style.fringeDepth1 > 0 &&
    cornerDepth > 1.5 &&
    detail < style.fringeDepth1
  ) {
    return TRANSPARENT;
  }

  const noiseSeed = salt + (style.chunky ? 41 : 0);
  const noise = style.chunky
    ? hashNoise(Math.floor(x / 2), Math.floor(y / 2), noiseSeed)
    : hashNoise(x, y, noiseSeed);

  let width = style.borderWidth;
  if (style.raggedWidth) {
    const edgeNoise = hashNoise(
      x * 13 + y * 7,
      x * 5 - y * 11,
      salt + 61
    );
    if (edgeNoise < 0.28) width += 1;
    else if (edgeNoise > 0.86) width -= 1;
  }

  const depth = Math.min(sideDepth, cornerDepth);
  let color: RGB;

  if (notchBorder === 1) {
    color = outline ? palette.dark : palette.midDark;
  } else if (notchBorder === 2) {
    color = palette.mid;
  } else if (depth < width) {
    if (outline && depth <= 1) {
      color = palette.dark;
    } else if (style.borderJitter < 0.2) {
      color = depth < width - 1 ? palette.midDark : palette.mid;
    } else if (outline && noise < 0.3 + style.borderJitter * 0.1) {
      color = palette.dark;
    } else if (noise < 0.68) {
      color = palette.midDark;
    } else {
      color = palette.mid;
    }
  } else {
    color = palette.base;
    const speck = style.chunky
      ? hashNoise(Math.floor(x / 2) + 9, Math.floor(y / 2) + 3, salt + 173)
      : hashNoise(x * 3 + 11, y * 7 + 5, salt + 173);
    if (depth > width + 1) {
      if (speck < style.highlightDensity) {
        color = palette.light;
      } else if (speck < style.highlightDensity + style.softDensity) {
        color = style.chunky ? palette.midLight : palette.soft;
      }
    }
  }
  return toRgba(color);
}

export function generateTilesetSheet(
  params: TileGeneratorParams
): TileGeneratorSheet {
  const width = GENERATOR_WIDTH;
  const height = GENERATOR_HEIGHT;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const style = STYLES[params.edgeDesign];
  const palette = makePalette(params.shades);
  const specs = tileSpecs();
  const outline = params.outline ?? false;
  for (let tile = 0; tile < specs.length; tile++) {
    const col = tile % GENERATOR_COLUMNS;
    const row = Math.floor(tile / GENERATOR_COLUMNS);
    const { orthMask, innerMask } = specs[tile];
    for (let y = 0; y < GENERATOR_TILE; y++) {
      for (let x = 0; x < GENERATOR_TILE; x++) {
        const rgba = renderTilePixel(
          x,
          y,
          orthMask,
          innerMask,
          style,
          palette,
          params.seed,
          outline
        );
        const px = col * GENERATOR_TILE + x;
        const py = row * GENERATOR_TILE + y;
        const offset = (py * width + px) * 4;
        pixels[offset] = rgba[0];
        pixels[offset + 1] = rgba[1];
        pixels[offset + 2] = rgba[2];
        pixels[offset + 3] = rgba[3];
      }
    }
  }
  return { width, height, pixels };
}

export function drawSheetToCanvas(
  canvas: HTMLCanvasElement,
  sheet: TileGeneratorSheet
): void {
  canvas.width = sheet.width;
  canvas.height = sheet.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const data = new ImageData(
    new Uint8ClampedArray(sheet.pixels),
    sheet.width,
    sheet.height
  );
  ctx.putImageData(data, 0, 0);
}

export function sheetToDataUrl(sheet: TileGeneratorSheet): string {
  const canvas = document.createElement("canvas");
  drawSheetToCanvas(canvas, sheet);
  return canvas.toDataURL("image/png");
}
