import { getFittedImageLayout } from "../../drawFittedImage";
import { events } from "../../Events";
import type { ResourceState } from "../../Resources";
import { Sprite, type SpriteProps } from "../../Sprite";

const HUD_SLOT_SIZE = 16;

type InventoryItemProps = SpriteProps & {
  count?: number;
};

export class InventoryItem extends Sprite {
  private readonly itemResource: ResourceState;
  private readonly count: number;

  constructor(props: InventoryItemProps) {
    const { count = 1, ...spriteProps } = props;
    super({ ...spriteProps, fit: true });
    this.itemResource = props.resource;
    this.count = count;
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
    super.drawImage(ctx, drawPosX, drawPosY);
    if (this.count <= 1) return;
    const layout = getFittedImageLayout(
      this.itemResource,
      HUD_SLOT_SIZE,
      HUD_SLOT_SIZE
    );
    if (!layout) return;

    const label = String(this.count);
    const centerX = drawPosX + layout.offsetX + layout.drawWidth / 2;
    const bottomY = drawPosY + layout.offsetY + layout.drawHeight;
    ctx.save();
    ctx.font = "bold 6px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
    ctx.strokeText(label, centerX, bottomY);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, centerX, bottomY);
    ctx.restore();
  }
}
