import type { ResourceState } from "./Resources";

export type FittedImageLayout = {
  imageWidth: number;
  imageHeight: number;
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
};

/**
 * Compute how a whole image should scale down (never up) and center inside a
 * slot while preserving aspect ratio.
 */
export function getFittedImageLayout(
  resource: ResourceState,
  maxWidth: number,
  maxHeight: number
): FittedImageLayout | null {
  if (!resource?.isLoaded) return null;
  const image = resource.image;
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  if (!imageWidth || !imageHeight) return null;

  const scale = Math.min(
    1,
    maxWidth / imageWidth,
    maxHeight / imageHeight
  );
  const drawWidth = Math.max(1, Math.floor(imageWidth * scale));
  const drawHeight = Math.max(1, Math.floor(imageHeight * scale));
  return {
    imageWidth,
    imageHeight,
    drawWidth,
    drawHeight,
    offsetX: Math.floor((maxWidth - drawWidth) / 2),
    offsetY: Math.floor((maxHeight - drawHeight) / 2),
  };
}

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
  const layout = getFittedImageLayout(resource, maxWidth, maxHeight);
  if (!layout) return;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    resource.image,
    0,
    0,
    layout.imageWidth,
    layout.imageHeight,
    drawPosX + layout.offsetX,
    drawPosY + layout.offsetY,
    layout.drawWidth,
    layout.drawHeight
  );
  ctx.restore();
}
