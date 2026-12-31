import { events } from "../Events";
import { Level } from "../objects/Level/Level";
import { OutdoorLevel1 } from "./OutdoorLevel";
import { map } from "./test/beach";

export class CaveLevel1 extends Level {
  constructor() {
    super({
      id: "level.cave",
      map: map,
    });
    console.log("cave level map", map);

    // const house = new House(gridCells(0), gridCells(7));
    // this.addChild(house);
    // const exit = new Exit(gridCells(1), gridCells(7));
    // this.addChild(exit);

    // this.walls.add(`0,0`);
    // this.walls.add(`16,0`);
    // this.walls.add(`32,0`);
    // this.walls.add(`48,0`);

    // // house bottom
    // for (let i = 1; i <= 5; i++) {
    //   this.walls.add(`${i * 16},96`);
    // }
    // for (let i = 1; i <= 5; i++) {
    //   this.walls.add(``);
    // }
    // this.walls.add("16,96");
    // this.walls.add("32,96");
    // this.walls.add("48,96");
    // this.walls.add(`0,16`);
    // this.walls.add(`16,16`);
    // this.walls.add(`32,16`);
    // this.walls.add(`48,16`);
    // this.walls.add(`48,32`);
    // const knight = new NPC(gridCells(9), gridCells(3));
    // this.addChild(knight);
  }

  ready() {
    super.ready();
    events.on("HERO_EXITS", this, () => {
      events.emit(
        "CHANGE_LEVEL",
        new OutdoorLevel1({
          // heroPosition: new Vector2(gridCells(4), gridCells(3)),
          map: {
            schemaVersion: 1,
            id: "outdoor1",
            width: 15,
            height: 15,
            layers: {
              background: Array(15 * 15).fill(0),
              objects: [
                {
                  id: "obj.outdoor1.hero",
                  name: "Hero",
                  type: "Hero",
                  x: 64,
                  y: 32,
                  width: 16,
                  height: 16,
                },
              ],
              foreground: Array(15 * 15).fill(0),
              backgroundDecoration: Array(15 * 15).fill(0),
            },
            spawns: [{ id: "spawn.outdoor1.default", x: 64, y: 32 }],
            collision: [],
            tilesets: [],
          },
        })
      );
    });
  }
}
