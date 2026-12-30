import type { QuestManager } from "./QuestManager";
import type { QuestProgress } from "./quests";

const CANVAS_WIDTH = 300;
const CANVAS_HEIGHT = 180;

export const QUEST_LOGO_RECT = {
  x: 254,
  y: 3,
  width: 44,
  height: 14,
};

function drawQuestLogo(ctx: CanvasRenderingContext2D) {
  const { x, y, width, height } = QUEST_LOGO_RECT;
  ctx.fillStyle = "#100e0b";
  ctx.fillRect(x - 1, y - 1, width + 2, height + 2);
  ctx.fillStyle = "#e6d6a4";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = "#1d2b47";
  ctx.fillRect(x + 1, y + 1, width - 2, height - 2);
  ctx.font = "bold 6px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f6e8bc";
  ctx.fillText("✦ Quests", x + width / 2, y + height / 2 + 0.5);
}

function drawPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number
) {
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.fillRect(x + 2, y + 2, width, height);
  ctx.fillStyle = "#100e0b";
  ctx.fillRect(x - 1, y - 1, width + 2, height + 2);
  ctx.fillStyle = "#e6d6a4";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = "#1a140d";
  ctx.fillRect(x + 2, y + 2, width - 4, height - 4);
  const gradient = ctx.createLinearGradient(0, y, 0, y + height);
  gradient.addColorStop(0, "#293a5c");
  gradient.addColorStop(1, "#111a2c");
  ctx.fillStyle = gradient;
  ctx.fillRect(x + 4, y + 4, width - 8, height - 8);
  ctx.fillStyle = "#e6d6a4";
  ctx.fillRect(x + 1, y + 1, 2, 2);
  ctx.fillRect(x + width - 3, y + 1, 2, 2);
  ctx.fillRect(x + 1, y + height - 3, 2, 2);
  ctx.fillRect(x + width - 3, y + height - 3, 2, 2);
}

function wrapText(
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

function drawCheckbox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  done: boolean
) {
  ctx.fillStyle = "#100e0b";
  ctx.fillRect(x, y, 5, 5);
  ctx.fillStyle = done ? "#9be28f" : "#e6d6a4";
  ctx.fillRect(x + 1, y + 1, 3, 3);
}

function drawTrackerQuest(
  ctx: CanvasRenderingContext2D,
  quest: QuestProgress,
  x: number,
  y: number,
  width: number
): number {
  const extraLines = quest.readyToTurnIn ? 1 : 0;
  const height = 10 + (quest.objectives.length + extraLines) * 8;
  drawPanel(ctx, x, y, width, height);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 3, width - 8, height - 6);
  ctx.clip();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "bold 7px monospace";
  ctx.fillStyle = "#f6e8bc";
  ctx.fillText(quest.title, x + 5, y + 4);

  let lineY = y + 13;
  ctx.font = "6px monospace";
  for (const objective of quest.objectives) {
    drawCheckbox(ctx, x + 5, lineY, objective.done);
    ctx.fillStyle = objective.done ? "#b9e4a0" : "#faf3df";
    ctx.fillText(
      `${objective.label} ${objective.current}/${objective.required}`,
      x + 13,
      lineY
    );
    lineY += 8;
  }
  if (quest.readyToTurnIn) {
    ctx.font = "bold 6px monospace";
    ctx.fillStyle = "#f6e8bc";
    ctx.fillText(`Return to ${quest.giver}`, x + 5, lineY);
  }
  ctx.restore();
  return height;
}

export function drawQuestTracker(
  ctx: CanvasRenderingContext2D,
  quests: QuestManager
) {
  const active = quests.getActiveQuests();
  const notice = quests.getNoticeText();

  ctx.save();
  drawQuestLogo(ctx);
  let y = QUEST_LOGO_RECT.y + QUEST_LOGO_RECT.height + 4;
  for (const quest of active) {
    const width = 101;
    const x = CANVAS_WIDTH - 4 - width;
    const height = drawTrackerQuest(ctx, quest, x, y, width);
    y += height + 4;
  }

  if (notice) {
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const width = Math.min(
      CANVAS_WIDTH - 20,
      Math.max(70, Math.ceil(ctx.measureText(notice).width) + 16)
    );
    const x = Math.floor((CANVAS_WIDTH - width) / 2);
    const bannerY = 84;
    drawPanel(ctx, x, bannerY, width, 14);
    ctx.fillStyle = "#f6e8bc";
    ctx.fillText(notice, CANVAS_WIDTH / 2, bannerY + 8);
  }
  ctx.restore();
}

export function drawQuestLog(
  ctx: CanvasRenderingContext2D,
  quests: QuestManager
) {
  const all = quests
    .getAllQuests()
    .filter((quest) => quest.status !== "not-started");
  const boxW = 224;
  const boxH =
    all.length === 0 ? 46 : Math.min(150, 42 + all.length * 44);
  const boxX = (CANVAS_WIDTH - boxW) / 2;
  const boxY = (CANVAS_HEIGHT - boxH) / 2;
  drawPanel(ctx, boxX, boxY, boxW, boxH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(boxX + 4, boxY + 4, boxW - 8, boxH - 8);
  ctx.clip();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  ctx.font = "bold 10px monospace";
  ctx.fillStyle = "#f6e8bc";
  ctx.fillText("Quest Log", boxX + 10, boxY + 8);

  ctx.font = "bold 8px monospace";
  ctx.fillStyle = "#e6d6a4";
  ctx.textAlign = "right";
  ctx.fillText("[Q] Close", boxX + boxW - 10, boxY + 9);
  ctx.textAlign = "left";

  if (all.length === 0) {
    ctx.font = "6px monospace";
    ctx.fillStyle = "#d7e0ee";
    ctx.fillText("No quests yet. Talk to NPCs around the world.", boxX + 10, boxY + 26);
    ctx.restore();
    return;
  }

  let y = boxY + 24;
  for (const quest of all) {
    ctx.font = "bold 7px monospace";
    ctx.fillStyle = "#f6e8bc";
    ctx.fillText(quest.title, boxX + 10, y);
    ctx.textAlign = "right";
    ctx.fillStyle =
      quest.status === "completed"
        ? "#9be28f"
        : quest.status === "active"
          ? "#f6e8bc"
          : "#9aa7bd";
    ctx.fillText(
      quest.status === "completed"
        ? "Completed"
        : quest.status === "active"
          ? "Active"
          : "Not started",
      boxX + boxW - 10,
      y
    );
    ctx.textAlign = "left";
    y += 10;

    ctx.font = "6px monospace";
    ctx.fillStyle = "#d7e0ee";
    const descLines = wrapText(ctx, quest.description, boxW - 24);
    for (const line of descLines.slice(0, 2)) {
      ctx.fillText(line, boxX + 10, y);
      y += 7;
    }

    ctx.font = "6px monospace";
    for (const objective of quest.objectives) {
      drawCheckbox(ctx, boxX + 10, y, objective.done);
      ctx.fillStyle = objective.done ? "#b9e4a0" : "#faf3df";
      ctx.fillText(
        `${objective.label} ${objective.current}/${objective.required}`,
        boxX + 18,
        y
      );
      y += 8;
    }
    y += 5;
  }
  ctx.restore();
}
