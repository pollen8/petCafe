import { Level } from "../objects/Level/Level";
import type { Vector2 } from "../Vector2";
import { map } from "./test/beach";

export class HouseLevel extends Level {
  constructor(props: { heroPosition?: Vector2 } = {}) {
    super({
      id: "level.cave",
      map,
      heroPosition: props.heroPosition,
    });
  }
}
