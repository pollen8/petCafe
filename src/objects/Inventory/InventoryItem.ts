import { events } from "../../Events";
import type { ResourceState } from "../../Resources";
import { Sprite, type SpriteProps } from "../../Sprite";

const HUD_SLOT_SIZE = 16;

export class InventoryItem extends Sprite {
  private readonly itemResource: ResourceState;

  constructor(props: SpriteProps) {
    super(props);
    this.itemResource = props.resource;
    events.on("MOUSE_CLICKED", this, (data) => {
      console.log("InventoryItem clicked", this, this.position, data);

      console.log(this.pointInItem(data));
      //   if (data && data.x && data.y) {
      //     const mousePosition = new Vector2(data.x, data.y);
      //     if (
      //       mousePosition.x >= this.position.x &&
      //       mousePosition.x <= this.position.x + this.frameSize.x &&
      //       mousePosition.y >= this.position.y &&
      //       mousePosition.y <= this.position.y + this.frameSize.y
      //     ) {
      //       events.emit("HERO_PICKS_UP_ITEM", {
      //         image: this.resource,
      //         position: this.position,
      //       });
      //       this.destroy();
      //     }
      //   }
    });
  }

  public drawImage(
    ctx: CanvasRenderingContext2D,
    drawPosX: number,
    drawPosY: number
  ) {
    const resource = this.itemResource;
    if (!resource?.isLoaded) return;
    const image = resource.image;
    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    if (!imageWidth || !imageHeight) return;

    const scale = Math.min(
      1,
      HUD_SLOT_SIZE / imageWidth,
      HUD_SLOT_SIZE / imageHeight
    );
    const drawWidth = Math.max(1, Math.floor(imageWidth * scale));
    const drawHeight = Math.max(1, Math.floor(imageHeight * scale));
    const offsetX = Math.floor((HUD_SLOT_SIZE - drawWidth) / 2);
    const offsetY = Math.floor((HUD_SLOT_SIZE - drawHeight) / 2);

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
}
