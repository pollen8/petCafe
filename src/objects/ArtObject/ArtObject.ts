import { getImageResourceForArt, type ResourceState } from "../../assets/runtime";
import { GameObject } from "../../GameObject";
import { Vector2 } from "../../Vector2";

/**
 * A static map object created in the editor from a designer PNG.
 * Resolved through the asset manifest (with a visible fallback if missing).
 */
export class ArtObject extends GameObject {
  public readonly art: string;
  private readonly resource: ResourceState;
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
    this.resource = getImageResourceForArt(art, w, h);
  }

  public drawImage(
    ctx: CanvasRenderingContext2D,
    drawPosX: number,
    drawPosY: number
  ) {
    if (!this.resource.isLoaded) return;
    ctx.drawImage(this.resource.image, drawPosX, drawPosY, this.width, this.height);
  }
}
