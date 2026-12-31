import { useEffect, useState } from "react";
import { Modal } from "./Modal";
import {
  SAVE_SLOTS,
  deleteSaveSlot,
  loadSavedGames,
  saveGameToSlot,
  type SaveSlotId,
  type SavedGameMap,
} from "../save/saveStorage";
import type { GameSnapshot } from "../save/types";
import "./ui.css";
import "./gameMenu.css";

type GameMenuProps = {
  gameId: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  captureSnapshot: () => GameSnapshot | null;
  onLoadSnapshot: (snapshot: GameSnapshot) => Promise<void>;
  onNewGame: () => Promise<void>;
};

function formatMapName(mapId: string): string {
  return mapId
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatSavedAt(timestamp: number): string {
  return new Date(timestamp).toLocaleString();
}

export function GameMenu({
  gameId,
  isOpen,
  onOpenChange,
  captureSnapshot,
  onLoadSnapshot,
  onNewGame,
}: GameMenuProps) {
  const [saves, setSaves] = useState<SavedGameMap>(() =>
    loadSavedGames(gameId)
  );
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSaves(loadSavedGames(gameId));
    setMessage(null);
    setBusy(false);
  }, [isOpen, gameId]);

  function refreshSaves() {
    setSaves(loadSavedGames(gameId));
  }

  function handleSave(slotId: SaveSlotId, label: string) {
    const snapshot = captureSnapshot();
    if (!snapshot) {
      setMessage("Nothing to save yet.");
      return;
    }
    const saved = saveGameToSlot(slotId, snapshot, gameId);
    if (!saved) {
      setMessage("Could not save: browser storage is unavailable.");
      return;
    }
    refreshSaves();
    setMessage(`Saved to ${label}.`);
  }

  async function handleLoad(slotId: SaveSlotId, label: string) {
    const save = loadSavedGames(gameId)[slotId];
    if (!save) return;
    setBusy(true);
    try {
      await onLoadSnapshot(save.snapshot);
      onOpenChange(false);
    } catch (error) {
      setMessage(
        `Could not load ${label}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      setBusy(false);
    }
  }

  function handleDelete(slotId: SaveSlotId, label: string) {
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    if (!deleteSaveSlot(slotId, gameId)) {
      setMessage("Could not delete: browser storage is unavailable.");
      return;
    }
    refreshSaves();
    setMessage(`Deleted ${label}.`);
  }

  async function handleNewGame() {
    if (
      !window.confirm(
        "Start a new game? Your current auto-saved progress will be replaced. Save slots are kept."
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await onNewGame();
      onOpenChange(false);
    } catch (error) {
      setMessage(
        `Could not start a new game: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="game-menu-button"
        onClick={() => onOpenChange(true)}
        aria-label="Open game menu"
        title="Game menu"
      >
        <span aria-hidden="true">☰</span> Menu
      </button>
      {isOpen && (
        <Modal
          title="Game"
          className="game-menu-modal"
          onClose={() => onOpenChange(false)}
          footer={
            <button
              type="button"
              className="ui-modal-btn"
              onClick={() => onOpenChange(false)}
            >
              Close
            </button>
          }
        >
          <div className="game-new-game-row">
            <div>
              <strong>Start over</strong>
              <p className="ui-modal-note">
                Begin a fresh adventure from the beach. Your save slots stay
                untouched.
              </p>
            </div>
            <button
              type="button"
              className="game-btn game-btn-primary"
              disabled={busy}
              onClick={() => void handleNewGame()}
            >
              New game
            </button>
          </div>

          <div className="game-save-heading">
            <strong>Save slots</strong>
            <span className="ui-modal-note">
              Your current game is auto-saved as you play.
            </span>
          </div>

          <div className="game-save-list">
            {SAVE_SLOTS.map((slot) => {
              const save = saves[slot.id];
              return (
                <div
                  key={slot.id}
                  className={`game-save-slot${save ? " has-save" : ""}`}
                >
                  <div className="game-save-info">
                    <strong>{slot.label}</strong>
                    <span>
                      {save
                        ? `${formatMapName(save.snapshot.mapId)} · ${formatSavedAt(
                            save.updatedAt
                          )}`
                        : "Empty slot"}
                    </span>
                  </div>
                  <div className="game-save-actions">
                    <button
                      type="button"
                      className="game-btn"
                      disabled={busy}
                      onClick={() => handleSave(slot.id, slot.label)}
                    >
                      {save ? "Overwrite" : "Save"}
                    </button>
                    <button
                      type="button"
                      className="game-btn"
                      disabled={busy || !save}
                      onClick={() => void handleLoad(slot.id, slot.label)}
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      className="game-btn game-btn-danger"
                      disabled={busy || !save}
                      onClick={() => handleDelete(slot.id, slot.label)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {message && <p className="game-menu-message">{message}</p>}
        </Modal>
      )}
    </>
  );
}
