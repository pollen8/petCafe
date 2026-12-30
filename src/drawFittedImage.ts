import type { ResourceState } from "./Resources";

/**
 * Draw a whole image scaled down (never up) and centered inside a slot,
 * preserving aspect ratio. Used for oversized pickup icons in the HUD and
 * the hero pickup animation.
 */
export function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  resource: ResourceState,
  maxWidth: number,
  maxHeight: number,
  drawPosX: number,
  drawPosY: number
) {
  if (!resource?.isLoaded) return;
  const image = resource.image;
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (!imageWidth || !imageHeight) return;

  const scale = Math.min(
    1,
    maxWidth / imageWidth,
    maxHeight / imageHeight
  );
  const drawWidth = Math.max(1, Math.floor(imageWidth * scale));
  const drawHeight = Math.max(1, Math.floor(imageHeight * scale));
  const offsetX = Math.floor((maxWidth - drawWidth) / 2);
  const offsetY = Math.floor((maxHeight - drawHeight) / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    image,
    0,
    0,
    imageWidth,
    imageHeight,
    drawPosX + offsetX,
    drawPosY + offsetY,
    drawWidth,
    drawHeight
  );
  ctx.restore();
}
