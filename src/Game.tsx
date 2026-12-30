import { useEffect, useRef, type MouseEvent } from "react";
import { Vector2 } from "./Vector2";
import { GameLoop } from "./GameLoop";
import { Main } from "./objects/Main/Main";
import { CaveLevel1 } from "./levels/CaveLevel1";
import { events } from "./Events";
import { QUEST_LOGO_RECT } from "./quests/QuestHud";

const baseWidth = 300;
const baseHeight = 180;

const mainScene = new Main({
  position: new Vector2(0, 0),
});

mainScene.setLevel(new CaveLevel1());

const update = (delta: number) => {
  mainScene.stepEntry(delta, mainScene);
};

function pointerOnQuestLogo(event: MouseEvent<HTMLCanvasElement>): boolean {
  if (!import.meta.env.DEV) return false;
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const x = ((event.clientX - rect.left) / rect.width) * baseWidth;
  const y = ((event.clientY - rect.top) / rect.height) * baseHeight;
  return (
    x >= QUEST_LOGO_RECT.x &&
    x <= QUEST_LOGO_RECT.x + QUEST_LOGO_RECT.width &&
    y >= QUEST_LOGO_RECT.y &&
    y <= QUEST_LOGO_RECT.y + QUEST_LOGO_RECT.height
  );
}

const Game = () => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const scale = Math.min(
        window.innerWidth / baseWidth,
        window.innerHeight / baseHeight
      );
      canvas.width = scale * baseWidth;
      canvas.height = scale * baseHeight;
      events.emit("RESIZE_WINDOW", {
        width: canvas.width,
        height: canvas.height,
        scale,
      });
    };

    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); // Reset transform
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Scale and center the game scene
      const scale = Math.min(
        canvas.width / baseWidth,
        canvas.height / baseHeight
      );
      const offsetX = (canvas.width - baseWidth * scale) / 2;
      const offsetY = (canvas.height - baseHeight * scale) / 2;
      ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
      ctx.imageSmoothingEnabled = false;

      mainScene.drawLayers(ctx, ["background", "backgroundDecoration"]);
      mainScene.draw(ctx, 0, 0);
      mainScene.drawLayers(ctx, ["foreground"]);
      mainScene.drawUI(ctx);
    };

    const loop = new GameLoop(update, draw);
    loop.start();

    return () => {
      window.removeEventListener("resize", resize);
      loop.stop?.();
    };
  }, []);

  return (
    <canvas
      ref={ref}
      onClick={(event) => {
        if (pointerOnQuestLogo(event)) {
          window.location.href = "/quests";
        }
      }}
      onMouseMove={(event) => {
        const canvas = event.currentTarget;
        canvas.style.cursor = pointerOnQuestLogo(event) ? "pointer" : "default";
      }}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        imageRendering: "crisp-edges",
        zIndex: 1,
        border: "1px solid black",
      }}
    />
  );
};

export default Game;
