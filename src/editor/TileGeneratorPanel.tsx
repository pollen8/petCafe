import { useEffect, useRef, useState } from "react";
import {
  TILESETS,
  isBuiltinTilesetSource,
  type TilesetDef,
} from "../levels/catalog";
import { saveGeneratedTileset } from "./api";
import {
  GENERATOR_COLUMNS,
  GENERATOR_ROWS,
  TILE_EDGE_DESIGNS,
  drawSheetToCanvas,
  generateTilesetSheet,
  isHexColor,
  sheetToDataUrl,
  slugifyTilesetName,
  type TileEdgeDesign,
} from "./tileGenerator";

type TileGeneratorPanelProps = {
  onCreated: (
    tileset: TilesetDef,
    label: string,
    imageDataUrl: string
  ) => void;
  onStatus: (message: string) => void;
};

export function TileGeneratorPanel({
  onCreated,
  onStatus,
}: TileGeneratorPanelProps) {
  const [name, setName] = useState("terrain");
  const [baseShade, setBaseShade] = useState("#91b389");
  const [lightShade, setLightShade] = useState("#aad1a1");
  const [darkShade, setDarkShade] = useState("#29422c");
  const [edgeDesign, setEdgeDesign] = useState<TileEdgeDesign>("grassy");
  const [outline, setOutline] = useState(false);
  const [seed, setSeed] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const previewRef = useRef<HTMLCanvasElement>(null);

  const source = slugifyTilesetName(name);
  const colorsValid =
    isHexColor(baseShade) && isHexColor(lightShade) && isHexColor(darkShade);
  const builtinConflict = Boolean(source) && isBuiltinTilesetSource(source);
  const alreadyExists =
    Boolean(source) && TILESETS.some((t) => t.source === source);
  const canSave = Boolean(source) && colorsValid && !builtinConflict && !saving;

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const sheet = generateTilesetSheet({
      shades: { base: baseShade, light: lightShade, dark: darkShade },
      edgeDesign,
      outline,
      seed,
    });
    drawSheetToCanvas(canvas, sheet);
  }, [baseShade, lightShade, darkShade, edgeDesign, outline, seed]);

  function currentSheet() {
    return generateTilesetSheet({
      shades: { base: baseShade, light: lightShade, dark: darkShade },
      edgeDesign,
      outline,
      seed,
    });
  }

  async function handleSave() {
    if (!canSave) return;
    setError("");
    setSaving(true);
    try {
      const sheet = currentSheet();
      const imageDataUrl = sheetToDataUrl(sheet);
      const result = await saveGeneratedTileset({
        source,
        imageDataUrl,
        columns: GENERATOR_COLUMNS,
        rows: GENERATOR_ROWS,
      });
      onCreated(result.tileset, name.trim() || source, imageDataUrl);
      onStatus(
        `Saved tileset "${source}" and added its edge brush — pick Brush or Paint to use it`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed";
      setError(message);
      onStatus(`Tileset save failed: ${message}`);
    } finally {
      setSaving(false);
    }
  }

  function handleDownload() {
    if (!source) return;
    const url = sheetToDataUrl(currentSheet());
    const link = document.createElement("a");
    link.href = url;
    link.download = `${source}.png`;
    link.click();
  }

  return (
    <div className="editor-generator">
      <div className="editor-generator-controls">
        <label className="editor-field">
          Tileset name
          <input
            value={name}
            placeholder="moss"
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
          />
        </label>
        <p className="editor-hint editor-hint-small">
          Source id: <strong>{source || "—"}</strong> · saved to
          /tiles/generated/{source || "<name>"}.png
        </p>
        {builtinConflict && (
          <p className="editor-error">
            "{source}" is a built-in tileset — choose another name.
          </p>
        )}
        <label className="editor-field">
          Edge design
          <select
            value={edgeDesign}
            onChange={(e) => setEdgeDesign(e.target.value as TileEdgeDesign)}
          >
            {TILE_EDGE_DESIGNS.map((design) => (
              <option key={design.id} value={design.id}>
                {design.label}
              </option>
            ))}
          </select>
        </label>
        <label className="editor-generator-check">
          <input
            type="checkbox"
            checked={outline}
            onChange={(e) => setOutline(e.target.checked)}
          />
          Add dark edge outline
        </label>
        <div className="editor-generator-shades">
          <label className="editor-field">
            Base shade
            <input
              type="color"
              value={baseShade}
              onChange={(e) => setBaseShade(e.target.value)}
            />
          </label>
          <label className="editor-field">
            Light shade
            <input
              type="color"
              value={lightShade}
              onChange={(e) => setLightShade(e.target.value)}
            />
          </label>
          <label className="editor-field">
            Dark shade
            <input
              type="color"
              value={darkShade}
              onChange={(e) => setDarkShade(e.target.value)}
            />
          </label>
        </div>
        <label className="editor-field">
          Pattern seed
          <div className="editor-coord-row">
            <input
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 0)}
            />
            <button
              onClick={() => setSeed(Math.floor(Math.random() * 100000))}
            >
              Random
            </button>
          </div>
        </label>
        {error && <p className="editor-error">{error}</p>}
        <div className="editor-coord-row editor-generator-actions">
          <button onClick={() => void handleSave()} disabled={!canSave}>
            {saving
              ? "Saving…"
              : alreadyExists && !builtinConflict
              ? "Update tileset"
              : "Save & add brush"}
          </button>
          <button onClick={handleDownload} disabled={!source || !colorsValid}>
            Download PNG
          </button>
        </div>
      </div>
      <div className="editor-generator-preview-column">
        <div className="editor-generator-preview-wrap">
          <canvas
            ref={previewRef}
            className="editor-generator-preview"
            width={GENERATOR_COLUMNS * 16}
            height={GENERATOR_ROWS * 16}
          />
        </div>
        <p className="editor-hint editor-hint-small">
          3×17 terrain sheet: outer edges, isolated cell, caps, corridors and
          concave inner-corner variants for the 4×4 edge brush.
        </p>
      </div>
    </div>
  );
}
