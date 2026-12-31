import { GameObject } from "../../GameObject";
import { Vector2 } from "../../Vector2";

/**
 * A static map object created in the editor from a designer PNG.
 * The image is loaded directly from /art/<art>.png so newly saved
 * designer art works without rebuilding a resource manifest.
 */
export class ArtObject extends GameObject {
  public readonly art: string;
  private readonly image = new Image();
  private loaded = false;
  public readonly width: number;
  public readonly height: number;

  constructor(
    x: number,
    y: number,
    art: string,
    width = 16,
    height = 16
  ) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const offsetX = -Math.floor((w - 16) / 2);
    const offsetY = -Math.floor((h - 16) / 2);
    super({
      position: new Vector2(x + offsetX, y + offsetY),
    });
    this.art = art;
    this.width = w;
    this.height = h;
    this.image.onload = () => {
      this.loaded = true;
    };
    this.image.onerror = () => {
      console.warn(`Custom object image failed to load: /art/${art}.png`);
    };
    this.image.src = `/art/${encodeURIComponent(art)}.png`;
  }

  public drawImage(
    ctx: CanvasRenderingContext2D,
    drawPosX: number,
    drawPosY: number
  ) {
    if (!this.loaded) return;
    ctx.drawImage(this.image, drawPosX, drawPosY, this.width, this.height);
  }
}
