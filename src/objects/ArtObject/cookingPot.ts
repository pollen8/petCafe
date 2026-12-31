import { resoures } from "../../Resources";
import { Sprite } from "../../Sprite";
import { Vector2 } from "../../Vector2";

export function createCookingPotSprite(): Sprite {
  const pot = new Sprite({
    resource: resoures.images.cookingPot,
    frameSize: new Vector2(32, 32),
    scale: 0.5,
    position: new Vector2(6, 2),
  });
  pot.id = "cooking-pot";
  return pot;
}
