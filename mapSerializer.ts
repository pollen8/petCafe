import type { Map } from "./src/levels/types";

function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line.length ? pad + line : line))
    .join("\n");
}

function formatNumberArray(arr: number[], perLine = 25): string {
  if (arr.length === 0) return "[]";
  const lines: string[] = [];
  for (let i = 0; i < arr.length; i += perLine) {
    lines.push("      " + arr.slice(i, i + perLine).join(", ") + ",");
  }
  return "[\n" + lines.join("\n") + "\n    ]";
}

export function serializeMap(map: Map, file: string): string {
  const depth = file.split("/").length - 1;
  const typesImport = "../".repeat(3 + depth) + "src/levels/types";

  const collision =
    map.collision.length === 0
      ? "[]"
      : "[\n" +
        map.collision.map(([x, y]) => `    [${x}, ${y}],`).join("\n") +
        "\n  ]";

  const hasTerrain =
    map.terrain !== undefined &&
    Object.values(map.terrain).some(
      (record) => record && Object.keys(record).length > 0
    );
  const terrain = hasTerrain
    ? `\n  terrain: ${indent(
        JSON.stringify(map.terrain, null, 2),
        2
      ).trimStart()},`
    : "";

  const layers = map.layers;
  const spawns =
    map.spawns && map.spawns.length > 0
      ? indent(JSON.stringify(map.spawns, null, 2), 2).trimStart()
      : "[]";
  return `// Edited with the in-app map editor
import type { Map } from "${typesImport}";

export const map: Map = {
  schemaVersion: ${map.schemaVersion},
  id: ${JSON.stringify(map.id)},
  width: ${map.width},
  height: ${map.height},
  layers: {
    background: ${formatNumberArray(layers.background)},
    backgroundDecoration: ${formatNumberArray(
      layers.backgroundDecoration
    )},
    foreground: ${formatNumberArray(layers.foreground)},
    objects: ${indent(JSON.stringify(layers.objects, null, 2), 4).trimStart()},
  },
  spawns: ${spawns},
  collision: ${collision},${terrain}
  tilesets: ${indent(JSON.stringify(map.tilesets, null, 2), 2).trimStart()},
};
`;
}

