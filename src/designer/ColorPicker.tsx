import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

type Hsl = {
  h: number;
  s: number;
  l: number;
};

type ColorPickerProps = {
  color: string;
  onChange: (color: string) => void;
};

const WHEEL_SIZE = 196;
const WHEEL_PADDING = 4;
const WHEEL_RADIUS = WHEEL_SIZE / 2 - WHEEL_PADDING;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function parseHex(hex: string): [number, number, number] | null {
  let cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    cleaned = cleaned
      .split("")
      .map((char) => char + char)
      .join("");
  }
  if (!/^[0-9a-f]{6}$/i.test(cleaned)) return null;
  return [
    parseInt(cleaned.slice(0, 2), 16),
    parseInt(cleaned.slice(2, 4), 16),
    parseInt(cleaned.slice(4, 6), 16),
  ];
}

function hexToHsl(hex: string): Hsl {
  const rgb = parseHex(hex);
  if (!rgb) return { h: 0, s: 0, l: 100 };
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return {
    h: ((h * 360) % 360 + 360) % 360,
    s: s * 100,
    l: l * 100,
  };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  return `#${[r, g, b]
    .map((part) => part.toString(16).padStart(2, "0"))
    .join("")}`;
}

function hslCss(h: number, s: number, l: number): string {
  return `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`;
}

function drawColorWheel(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = WHEEL_SIZE;
  canvas.height = WHEEL_SIZE;
  const image = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
  const data = image.data;
  const center = WHEEL_SIZE / 2;
  for (let y = 0; y < WHEEL_SIZE; y++) {
    for (let x = 0; x < WHEEL_SIZE; x++) {
      const dx = x + 0.5 - center;
      const dy = y + 0.5 - center;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const index = (y * WHEEL_SIZE + x) * 4;
      if (dist > WHEEL_RADIUS + 0.8) {
        data[index + 3] = 0;
        continue;
      }
      const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const sat = Math.min(1, dist / WHEEL_RADIUS) * 100;
      const [r, g, b] = hslToRgb(hue, sat, 50);
      data[index] = r;
      data[index + 1] = g;
      data[index + 2] = b;
      data[index + 3] = Math.round(
        clamp(WHEEL_RADIUS + 0.8 - dist, 0, 1) * 255
      );
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function ColorPicker({ color, onChange }: ColorPickerProps) {
  const [hsl, setHsl] = useState<Hsl>(() => hexToHsl(color));
  const wheelRef = useRef<HTMLCanvasElement>(null);
  const wheelDragRef = useRef(false);
  const lastEmittedRef = useRef<string | null>(null);

  useEffect(() => {
    if (wheelRef.current) drawColorWheel(wheelRef.current);
  }, []);

  useEffect(() => {
    const normalized = color.toLowerCase();
    if (normalized === lastEmittedRef.current) return;
    setHsl(hexToHsl(normalized));
  }, [color]);

  function updateHsl(next: Hsl) {
    setHsl(next);
    const hex = hslToHex(next.h, next.s, next.l);
    lastEmittedRef.current = hex;
    onChange(hex);
  }

  function updateFromWheel(e: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    const maxRadius = rect.width * (WHEEL_RADIUS / WHEEL_SIZE);
    const dist = Math.sqrt(dx * dx + dy * dy);
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const sat = clamp(dist / maxRadius, 0, 1) * 100;
    const lightness =
      hsl.l <= 0.5 || hsl.l >= 99.5 ? 50 : hsl.l;
    updateHsl({ ...hsl, h: hue, s: sat, l: lightness });
  }

  function handleWheelPointerDown(
    e: ReactPointerEvent<HTMLCanvasElement>
  ) {
    if (e.button !== 0) return;
    e.preventDefault();
    wheelDragRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture isn't critical for picking a color.
    }
    updateFromWheel(e);
  }

  function handleWheelPointerMove(
    e: ReactPointerEvent<HTMLCanvasElement>
  ) {
    if (!wheelDragRef.current) return;
    updateFromWheel(e);
  }

  function handleWheelPointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    wheelDragRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
  }

  const angle = (hsl.h * Math.PI) / 180;
  const radiusPct =
    (clamp(hsl.s, 0, 100) / 100) * (WHEEL_RADIUS / WHEEL_SIZE) * 100;
  const markerStyle = {
    left: `${50 + Math.cos(angle) * radiusPct}%`,
    top: `${50 + Math.sin(angle) * radiusPct}%`,
    background: color,
  };

  const hueGradient =
    "linear-gradient(to right, #ff0000 0%, #ffff00 16.666%, #00ff00 33.333%, #00ffff 50%, #0000ff 66.666%, #ff00ff 83.333%, #ff0000 100%)";
  const satGradient = `linear-gradient(to right, ${hslCss(
    hsl.h,
    0,
    hsl.l
  )}, ${hslCss(hsl.h, 100, hsl.l)})`;
  const lightGradient = `linear-gradient(to right, ${hslCss(
    hsl.h,
    hsl.s,
    0
  )} 0%, ${hslCss(hsl.h, hsl.s, 50)} 50%, ${hslCss(
    hsl.h,
    hsl.s,
    100
  )} 100%)`;

  return (
    <div className="designer-color-picker">
      <div className="designer-color-wheel-wrap">
        <canvas
          ref={wheelRef}
          className="designer-color-wheel"
          aria-label="Color wheel"
          onPointerDown={handleWheelPointerDown}
          onPointerMove={handleWheelPointerMove}
          onPointerUp={handleWheelPointerUp}
          onPointerCancel={handleWheelPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        />
        <span
          className="designer-color-wheel-marker"
          style={markerStyle}
          aria-hidden="true"
        />
      </div>
      <div className="designer-hsl-sliders">
        <div className="designer-hsl-row">
          <span className="designer-hsl-label" title="Hue">
            H
          </span>
          <input
            type="range"
            className="designer-hsl-slider"
            min={0}
            max={360}
            step={1}
            value={Math.round(hsl.h)}
            style={{ background: hueGradient }}
            onChange={(e) =>
              updateHsl({ ...hsl, h: Number(e.target.value) })
            }
            aria-label="Hue"
            title="Hue"
          />
          <span className="designer-hsl-value">{Math.round(hsl.h)}°</span>
        </div>
        <div className="designer-hsl-row">
          <span className="designer-hsl-label" title="Saturation">
            S
          </span>
          <input
            type="range"
            className="designer-hsl-slider"
            min={0}
            max={100}
            step={1}
            value={Math.round(hsl.s)}
            style={{ background: satGradient }}
            onChange={(e) =>
              updateHsl({ ...hsl, s: Number(e.target.value) })
            }
            aria-label="Saturation"
            title="Saturation"
          />
          <span className="designer-hsl-value">{Math.round(hsl.s)}%</span>
        </div>
        <div className="designer-hsl-row">
          <span className="designer-hsl-label" title="Lightness">
            L
          </span>
          <input
            type="range"
            className="designer-hsl-slider"
            min={0}
            max={100}
            step={1}
            value={Math.round(hsl.l)}
            style={{ background: lightGradient }}
            onChange={(e) =>
              updateHsl({ ...hsl, l: Number(e.target.value) })
            }
            aria-label="Lightness"
            title="Lightness"
          />
          <span className="designer-hsl-value">{Math.round(hsl.l)}%</span>
        </div>
      </div>
    </div>
  );
}
