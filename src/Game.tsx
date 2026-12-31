import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Vector2 } from "./Vector2";
import { GameLoop } from "./GameLoop";
import { Main } from "./objects/Main/Main";
import { events } from "./Events";
import { QUEST_LOGO_RECT } from "./quests/QuestHud";
import { GameMenu } from "./ui/GameMenu";
import {
  loadAutosave,
  saveAutosave,
} from "./save/saveStorage";
import type { GameSnapshot } from "./save/types";
import type { EventName } from "./Events";
import { ACTIVE_GAME } from "./gameData";
import { preloadActiveGameAssets } from "./assets/preload";
import {
  getAssetLoadFailures,
  onAssetFailuresChange,
  type AssetLoadFailure,
  type PreloadProgress,
} from "./assets/runtime";
import { getActivePlaytestSession } from "./workflow/playtest";

const baseWidth = 300;
const baseHeight = 180;

const mainScene = new Main({
  position: new Vector2(0, 0),
});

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

const AUTOSAVE_EVENTS: EventName[] = [
  "INTERACT",
  "HERO_PICKS_UP_ITEM",
  "CHANGE_LEVEL",
  "QUEST_ACCEPTED",
  "QUEST_PROGRESS",
  "QUEST_COMPLETED",
];

const Game = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [playtest] = useState(() => getActivePlaytestSession());
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<"assets" | "restore">(
    "assets"
  );
  const [preloadProgress, setPreloadProgress] = useState<PreloadProgress>({
    loaded: 0,
    total: 0,
    bytesLoaded: 0,
    bytesTotal: 0,
    failures: [],
  });
  const [assetFailures, setAssetFailures] = useState<AssetLoadFailure[]>(
    () => getAssetLoadFailures()
  );

  useEffect(() => {
    mainScene.setPaused(loading || menuOpen);
  }, [loading, menuOpen]);

  useEffect(() => onAssetFailuresChange(setAssetFailures), []);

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

    let cancelled = false;
    let readyForAutosave = false;
    const pendingTimeouts = new Set<number>();

    const restoreAutosave = async () => {
      const autosave = playtest ? null : loadAutosave(ACTIVE_GAME.id);
      try {
        if (playtest) {
          await mainScene.loadGameState(playtest.start);
        } else if (autosave) {
          await mainScene.loadGameState(autosave.snapshot);
        } else {
          mainScene.startNewGame();
        }
      } catch (error) {
        console.warn("Could not restore auto-save; starting a new game.", error);
        if (!cancelled) mainScene.startNewGame();
      } finally {
        if (!cancelled) {
          // Draw the restored level behind the loading modal before revealing
          // it, so the first visible frame is already at the saved position.
          draw();
          readyForAutosave = true;
          setLoading(false);
        }
      }
    };

    const autosaveNow = () => {
      if (cancelled || !readyForAutosave || playtest) return;
      const snapshot = mainScene.captureGameState();
      if (snapshot) saveAutosave(snapshot, ACTIVE_GAME.id);
    };

    const scheduleAutosave = () => {
      if (cancelled || !readyForAutosave || playtest) return;
      const timeout = window.setTimeout(() => {
        pendingTimeouts.delete(timeout);
        autosaveNow();
      }, 0);
      pendingTimeouts.add(timeout);
    };

    const autosaveEvents = AUTOSAVE_EVENTS.map((eventName) =>
      events.on(eventName, mainScene, scheduleAutosave)
    );
    const autosaveInterval = window.setInterval(autosaveNow, 1000);
    window.addEventListener("beforeunload", autosaveNow);
    const handleVisibilityChange = () => {
      if (document.hidden) autosaveNow();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const initialize = async () => {
      try {
        const progress = await preloadActiveGameAssets((nextProgress) => {
          if (cancelled) return;
          setPreloadProgress(nextProgress);
          setAssetFailures(nextProgress.failures);
        });
        if (cancelled) return;
        setPreloadProgress(progress);
        setAssetFailures(progress.failures);
      } catch (error) {
        console.warn("Asset preload failed; continuing with fallbacks.", error);
      }
      if (cancelled) return;
      setLoadingStage("restore");
      await restoreAutosave();
    };

    void initialize();

    const loop = new GameLoop(update, draw);
    loop.start();

    return () => {
      cancelled = true;
      autosaveEvents.forEach((id) => events.off(id));
      pendingTimeouts.forEach((timeout) => window.clearTimeout(timeout));
      window.clearInterval(autosaveInterval);
      window.removeEventListener("beforeunload", autosaveNow);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("resize", resize);
      loop.stop?.();
    };
  }, [playtest]);

  const handleLoadSnapshot = async (snapshot: GameSnapshot) => {
    await mainScene.loadGameState(snapshot);
    if (!playtest) saveAutosave(snapshot, ACTIVE_GAME.id);
  };

  const handleNewGame = async () => {
    mainScene.startNewGame();
    const snapshot = mainScene.captureGameState();
    if (snapshot && !playtest) saveAutosave(snapshot, ACTIVE_GAME.id);
  };

  const preloadPercent =
    preloadProgress.total > 0
      ? Math.round((preloadProgress.loaded / preloadProgress.total) * 100)
      : 0;

  return (
    <>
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
      {loading && (
        <div className="game-loading-backdrop">
          <div
            className="game-loading-modal"
            role="status"
            aria-live="polite"
          >
            <span className="game-loading-spinner" aria-hidden="true" />
            <div className="game-loading-content">
              <div className="game-loading-text">
                <strong>
                  {loadingStage === "assets"
                    ? "Loading game assets…"
                    : "Loading game…"}
                </strong>
                <span>
                  {loadingStage === "assets"
                    ? preloadProgress.total > 0
                      ? `${preloadProgress.loaded} / ${preloadProgress.total} assets`
                      : "Discovering game assets"
                    : "Restoring your saved progress"}
                </span>
              </div>
              {loadingStage === "assets" && preloadProgress.total > 0 && (
                <div
                  className="game-loading-progress"
                  role="progressbar"
                  aria-label="Asset loading progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={preloadPercent}
                >
                  <div
                    className="game-loading-progress-bar"
                    style={{ width: `${preloadPercent}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {assetFailures.length > 0 && (
        <div className="game-asset-warning" role="alert">
          <strong>
            Missing or failed assets ({assetFailures.length})
          </strong>
          <span>
            {assetFailures
              .slice(0, 6)
              .map((failure) => failure.label)
              .join(", ")}
            {assetFailures.length > 6
              ? ` +${assetFailures.length - 6} more`
              : ""}{" "}
            — visible placeholders are shown where needed.
          </span>
        </div>
      )}
      {playtest && (
        <div
          role="status"
          style={{
            position: "fixed",
            right: 10,
            bottom: 10,
            zIndex: 20,
            background: "rgba(24, 27, 34, 0.92)",
            border: "1px solid #f0a04b",
            color: "#ffe3c2",
            borderRadius: 5,
            padding: "5px 9px",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            fontSize: 12,
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          <span>Playtest · {playtest.label}</span>
          <a href="/editor" style={{ color: "#ffd18a" }}>
            Back to editor
          </a>
        </div>
      )}
      <GameMenu
        gameId={ACTIVE_GAME.id}
        isOpen={menuOpen}
        onOpenChange={setMenuOpen}
        captureSnapshot={() => mainScene.captureGameState()}
        onLoadSnapshot={handleLoadSnapshot}
        onNewGame={handleNewGame}
      />
    </>
  );
};

export default Game;
