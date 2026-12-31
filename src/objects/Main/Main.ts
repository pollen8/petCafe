import { Camera } from "../../Camera";
import { events } from "../../Events";
import { GameObject } from "../../GameObject";
import { Input } from "../../Input";
import { Vector2 } from "../../Vector2";
import { Mouse } from "../../Mouse";
import { ArtObject } from "../ArtObject/ArtObject";
import { createCookingPotSprite } from "../ArtObject/cookingPot";
import { Inventory } from "../Inventory/Inventory";
import { Level } from "../Level/Level";
import { Hero } from "../Hero/Hero";
import { NPC } from "../NPC/NPC";
import { CaveLevel1 } from "../../levels/CaveLevel1";
import { loadMapById } from "../../levels/mapRegistry";
import { QuestManager } from "../../quests/QuestManager";
import { ACTIVE_GAME } from "../../gameData";
import { drawQuestLog, drawQuestTracker } from "../../quests/QuestHud";
import type { GameSnapshot } from "../../save/types";

const COOKING_POT_ITEM_IDS = ["item.cooking-pot"];

type DialogueState = {
  speaker: string;
  text: string;
};

export class Main extends GameObject {
  public input: Input;
  public level: Level | null = null;
  public camera: Camera;
  public dialogue: DialogueState | null = null;
  public questLogOpen = false;
  public paused = false;
  private inventory: Inventory;
  private questManager: QuestManager;
  private uiTime = 0;
  constructor({ position }: { position: Vector2 }) {
    super({ position });
    this.level = null;
    this.input = new Input();
    this.camera = new Camera();
    this.inventory = new Inventory();
    this.questManager = new QuestManager(this.inventory);
    this.addChild(this.questManager);
    new Mouse();
  }
  ready() {
    events.on("CHANGE_LEVEL", this, (level: Level) => {
      this.setLevel(level);
    });
    events.on("INTERACT", this, () => {
      this.handleInteract();
    });
    events.on("TOGGLE_QUEST_LOG", this, () => {
      this.questLogOpen = !this.questLogOpen;
      if (this.questLogOpen) this.dialogue = null;
    });
  }
  setLevel(levelInstance: Level) {
    this.dialogue = null;
    this.questLogOpen = false;
    if (this.level) {
      this.level.destroy();
    }
    this.level = levelInstance;
    this.addChild(this.level);
    this.camera.setLevel(this.level);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.input.setEnabled(!paused);
  }

  captureGameState(): GameSnapshot | null {
    const level = this.level;
    const hero = level?.getHero();
    if (!level || !hero) return null;
    return {
      schemaVersion: 1,
      version: 1,
      gameId: ACTIVE_GAME.id,
      mapId: level.map.id,
      hero: {
        x: Math.round(hero.position.x / 16) * 16,
        y: Math.round(hero.position.y / 16) * 16,
        facing: hero.facing,
      },
      inventory: this.inventory.getSnapshot(),
      quests: this.questManager.getSnapshot(),
      removedObjectIds: level.getRemovedObjectIds(),
      placedPotIds: level.getPlacedCookingPotIds(),
    };
  }

  async loadGameState(snapshot: GameSnapshot): Promise<void> {
    const map = await loadMapById(snapshot.mapId);
    if (!map) {
      throw new Error(`Saved map "${snapshot.mapId}" could not be found.`);
    }
    const level = new Level({
      map,
      heroPosition: new Vector2(snapshot.hero.x, snapshot.hero.y),
    });
    level.restoreWorldState(
      snapshot.removedObjectIds ?? [],
      snapshot.placedPotIds ?? [],
      snapshot.removedObjects ?? [],
      snapshot.placedPots ?? []
    );
    const hero = level.getHero();
    if (hero) hero.setFacing(snapshot.hero.facing);
    this.inventory.restoreSnapshot(snapshot.inventory ?? []);
    this.questManager.restoreSnapshot(
      snapshot.quests ?? { active: [], completed: [] }
    );
    this.setLevel(level);
  }

  startNewGame() {
    this.inventory.restoreSnapshot([]);
    this.questManager.restoreSnapshot({ active: [], completed: [] });
    this.setLevel(new CaveLevel1());
  }

  step(delta: number) {
    this.uiTime += delta;
  }

  private handleInteract() {
    if (this.questLogOpen) {
      this.questLogOpen = false;
      return;
    }
    if (this.dialogue) {
      this.dialogue = null;
      return;
    }
    const hero = this.level?.getHero();
    if (!hero) return;
    const npc = this.findAdjacentNpc(hero);
    if (npc) {
      const questSpeaker = npc.questId
        ? this.questManager.getGiverName(npc.questId)
        : null;
      this.dialogue = {
        speaker: questSpeaker ?? npc.displayName,
        text: npc.questId
          ? this.questManager.interact(npc.questId, npc.customDialogue)
          : npc.randomPhrase(),
      };
      return;
    }
    this.tryPlaceCookingPotOnCampfire(hero);
  }

  private tryPlaceCookingPotOnCampfire(hero: Hero): boolean {
    const level = this.level;
    if (!level) return false;
    const heroX = Math.round(hero.position.x / 16);
    const heroY = Math.round(hero.position.y / 16);
    const campfire = level.children.find((child) => {
      if (!(child instanceof ArtObject) || child.art !== "campfire") {
        return false;
      }
      const anchorX = Math.floor(
        (child.position.x + child.width / 2) / 16
      );
      const anchorY = Math.floor(
        (child.position.y + child.height / 2) / 16
      );
      return (
        Math.abs(heroX - anchorX) <= 1 && Math.abs(heroY - anchorY) <= 1
      );
    });
    if (!(campfire instanceof ArtObject)) return false;
    if (campfire.children.some((child) => child.id === "cooking-pot")) {
      return false;
    }
    if (this.inventory.countItemsByIds(COOKING_POT_ITEM_IDS) < 1) return false;
    if (!this.inventory.removeItemsByIds(COOKING_POT_ITEM_IDS, 1)) return false;
    campfire.addChild(createCookingPotSprite());
    return true;
  }

  private findAdjacentNpc(hero: Hero): NPC | undefined {
    const level = this.level;
    if (!level) return;
    const heroX = Math.round(hero.position.x / 16);
    const heroY = Math.round(hero.position.y / 16);
    const npcs = level.children.filter(
      (child): child is NPC => child instanceof NPC
    );
    const at = (nx: number, ny: number) =>
      npcs.find(
        (npc) =>
          Math.round(npc.position.x / 16) === nx &&
          Math.round(npc.position.y / 16) === ny
      );
    const facing = hero.facing;
    const facingOffsets = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    } as const;
    const [fdx, fdy] = facingOffsets[facing];
    const faced = at(heroX + fdx, heroY + fdy);
    if (faced) return faced;
    const heroBounds = {
      x: hero.position.x - 8,
      y: hero.position.y - 20,
      width: 32,
      height: 32,
    };
    const heroCenterX = heroBounds.x + heroBounds.width / 2;
    const heroCenterY = heroBounds.y + heroBounds.height / 2;
    return npcs
      .map((npc) => ({ npc, bounds: npc.getInteractionBounds() }))
      .filter(
        ({ bounds }) =>
          heroBounds.x < bounds.x + bounds.width &&
          heroBounds.x + heroBounds.width > bounds.x &&
          heroBounds.y < bounds.y + bounds.height &&
          heroBounds.y + heroBounds.height > bounds.y
      )
      .sort((a, b) => {
        const aDx =
          a.bounds.x + a.bounds.width / 2 - heroCenterX;
        const aDy =
          a.bounds.y + a.bounds.height / 2 - heroCenterY;
        const bDx =
          b.bounds.x + b.bounds.width / 2 - heroCenterX;
        const bDy =
          b.bounds.y + b.bounds.height / 2 - heroCenterY;
        return aDx * aDx + aDy * aDy - (bDx * bDx + bDy * bDy);
      })[0]?.npc;
  }

  // Draw everything offst by the curent camera position
  public draw(ctx: CanvasRenderingContext2D, x: number, y: number) {
    super.draw(ctx, x + this.camera.position.x, y + this.camera.position.y);
  }

  drawLayers(ctx: CanvasRenderingContext2D, layers: string[]) {
    if (!this.level) return;
    Object.entries(this.level.layers).forEach(([layerName, layer]) => {
      if (layers.includes(layerName)) {
        layer.drawTiles(ctx, this.camera);
      }
    });
  }

  drawUI(ctx: CanvasRenderingContext2D) {
    this.inventory.draw(
      ctx,
      this.inventory.position.x,
      this.inventory.position.y
    );
    drawQuestTracker(ctx, this.questManager);
    if (this.dialogue) this.drawDialogue(ctx);
    if (this.questLogOpen) drawQuestLog(ctx, this.questManager);
  }

  private drawDialogue(ctx: CanvasRenderingContext2D) {
    const dialogue = this.dialogue;
    if (!dialogue) return;
    const boxX = 10;
    const boxY = 100;
    const boxW = 280;
    const boxH = 68;

    ctx.save();

    // Drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(boxX + 3, boxY + 3, boxW, boxH);

    // Outer dark edge
    ctx.fillStyle = "#100e0b";
    ctx.fillRect(boxX - 2, boxY - 2, boxW + 4, boxH + 4);

    // Gold/cream frame
    ctx.fillStyle = "#e6d6a4";
    ctx.fillRect(boxX, boxY, boxW, boxH);

    // Inner dark edge
    ctx.fillStyle = "#1a140d";
    ctx.fillRect(boxX + 2, boxY + 2, boxW - 4, boxH - 4);

    // Classic deep-blue panel fill
    const gradient = ctx.createLinearGradient(0, boxY, 0, boxY + boxH);
    gradient.addColorStop(0, "#293a5c");
    gradient.addColorStop(1, "#111a2c");
    ctx.fillStyle = gradient;
    ctx.fillRect(boxX + 4, boxY + 4, boxW - 8, boxH - 8);

    // Inner highlight line
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(boxX + 4, boxY + 4, boxW - 8, 1);
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(boxX + 4, boxY + boxH - 5, boxW - 8, 1);

    // Corner studs
    ctx.fillStyle = "#e6d6a4";
    const studs = [
      [boxX + 1, boxY + 1],
      [boxX + boxW - 4, boxY + 1],
      [boxX + 1, boxY + boxH - 4],
      [boxX + boxW - 4, boxY + boxH - 4],
    ];
    for (const [sx, sy] of studs) ctx.fillRect(sx, sy, 3, 3);

    // Speaker name tab
    ctx.font = "bold 9px monospace";
    const nameWidth = ctx.measureText(dialogue.speaker).width;
    const tabW = Math.max(42, Math.ceil(nameWidth) + 16);
    const tabX = boxX + 8;
    const tabY = boxY - 11;
    const tabH = 15;
    ctx.fillStyle = "#100e0b";
    ctx.fillRect(tabX - 2, tabY - 2, tabW + 4, tabH + 4);
    ctx.fillStyle = "#e6d6a4";
    ctx.fillRect(tabX, tabY, tabW, tabH);
    ctx.fillStyle = "#1a140d";
    ctx.fillRect(tabX + 2, tabY + 2, tabW - 4, tabH - 4);
    ctx.fillStyle = "#293a5c";
    ctx.fillRect(tabX + 3, tabY + 3, tabW - 6, tabH - 6);
    ctx.fillStyle = "#f6e8bc";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(dialogue.speaker, tabX + 8, tabY + tabH / 2 + 0.5);

    // Wrapped dialogue text
    ctx.font = "10px monospace";
    ctx.fillStyle = "#faf3df";
    ctx.textBaseline = "top";
    const lines = this.wrapText(ctx, dialogue.text, boxW - 26);
    const lineHeight = 12;
    const startY = boxY + 15;
    for (let i = 0; i < Math.min(lines.length, 4); i++) {
      ctx.fillText(lines[i], boxX + 13, startY + i * lineHeight);
    }

    // Blinking continue prompt
    ctx.font = "bold 8px monospace";
    ctx.fillStyle = "#e6d6a4";
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    const prompt =
      Math.floor(this.uiTime / 400) % 2 === 0 ? "SPACE ▼" : "SPACE";
    ctx.fillText(prompt, boxX + boxW - 10, boxY + boxH - 7);

    ctx.restore();
  }

  private wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number
  ): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  }
}
