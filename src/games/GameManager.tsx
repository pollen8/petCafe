import { useCallback, useEffect, useMemo, useState } from "react";
import { AppBrand } from "../ui/AppBrand";
import { Modal } from "../ui/Modal";
import {
  LIBRARY_CATEGORIES,
  activateGame,
  createGame,
  deleteGame,
  fetchGames,
  fetchLibrary,
  importLibraryResources,
  type GameSummary,
  type LibraryCategory,
  type LibraryEntry,
  type LibraryResponse,
} from "./api";
import "./gameManager.css";

type SelectionState = Record<LibraryCategory, Set<string>>;

function emptySelection(): SelectionState {
  return {
    items: new Set(),
    npcs: new Set(),
    dialogues: new Set(),
    animations: new Set(),
    audio: new Set(),
  };
}

function entryLabel(entry: LibraryEntry): string {
  return entry.name ?? entry.title ?? entry.id;
}

function entryDetail(entry: LibraryEntry): string {
  if (entry.role && entry.role !== entry.id) return `${entry.id} · ${entry.role}`;
  if (entry.text) {
    const snippet =
      entry.text.length > 72 ? `${entry.text.slice(0, 72)}…` : entry.text;
    return `${entry.id} · “${snippet}”`;
  }
  return entry.id;
}

function countSummary(game: GameSummary): string {
  const parts = [
    `${game.levelCount} level${game.levelCount === 1 ? "" : "s"}`,
    `${game.counts.items} item${game.counts.items === 1 ? "" : "s"}`,
    `${game.counts.npcs} NPC${game.counts.npcs === 1 ? "" : "s"}`,
    `${game.counts.quests} quest${game.counts.quests === 1 ? "" : "s"}`,
  ];
  return parts.join(" · ");
}

export function GameManager() {
  const [games, setGames] = useState<GameSummary[]>([]);
  const [activeGameId, setActiveGameId] = useState("");
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [selection, setSelection] = useState<SelectionState>(emptySelection);
  const [loading, setLoading] = useState(true);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [newGameOpen, setNewGameOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newId, setNewId] = useState("");
  const [newDescription, setNewDescription] = useState("");

  const activeGame = useMemo(
    () => games.find((game) => game.id === activeGameId) ?? null,
    [games, activeGameId]
  );

  const refreshLibrary = useCallback(async (gameId: string) => {
    if (!gameId) return;
    setLibraryLoading(true);
    try {
      const data = await fetchLibrary(gameId);
      setLibrary(data);
      setSelection(emptySelection());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  const refreshGames = useCallback(
    async (preferredGameId?: string) => {
      const data = await fetchGames();
      setGames(data.games);
      const nextActive =
        preferredGameId &&
        data.games.some((game) => game.id === preferredGameId)
          ? preferredGameId
          : data.activeGameId;
      setActiveGameId(nextActive);
      await refreshLibrary(nextActive);
    },
    [refreshLibrary]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchGames();
        if (cancelled) return;
        setGames(data.games);
        setActiveGameId(data.activeGameId);
        await refreshLibrary(data.activeGameId);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshLibrary]);

  async function handleActivate(gameId: string) {
    setBusy(`activate:${gameId}`);
    setError("");
    setMessage("");
    try {
      await activateGame(gameId);
      await refreshGames(gameId);
      setMessage("Active game changed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function openGame(gameId: string, destination: "editor" | "play") {
    setBusy(`open:${gameId}`);
    setError("");
    setMessage("");
    try {
      if (gameId !== activeGameId) {
        await activateGame(gameId);
      }
      window.location.href = destination === "play" ? "/" : "/editor";
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  }

  async function handleDelete(game: GameSummary) {
    if (
      !window.confirm(
        `Delete game "${game.name}" and all of its levels and data? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusy(`delete:${game.id}`);
    setError("");
    setMessage("");
    try {
      const result = await deleteGame(game.id);
      await refreshGames(result.activeGameId);
      setMessage(`Deleted "${game.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateGame() {
    const name = newName.trim();
    if (!name) {
      setError("Game name is required.");
      return;
    }
    setBusy("create");
    setError("");
    setMessage("");
    try {
      const created = await createGame({
        name,
        ...(newId.trim() ? { id: newId.trim() } : {}),
        description: newDescription.trim(),
      });
      await activateGame(created.game.id);
      await refreshGames(created.game.id);
      setNewGameOpen(false);
      setNewName("");
      setNewId("");
      setNewDescription("");
      setMessage(
        `Created "${created.game.name}". Import shared library resources below, then open it in the editor or play it.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function toggleEntry(category: LibraryCategory, id: string) {
    setSelection((prev) => {
      const next = { ...prev, [category]: new Set(prev[category]) };
      if (next[category].has(id)) next[category].delete(id);
      else next[category].add(id);
      return next;
    });
  }

  function selectAvailable(category: LibraryCategory) {
    if (!library) return;
    setSelection((prev) => {
      const next = { ...prev, [category]: new Set(prev[category]) };
      for (const entry of library.categories[category]) {
        if (!entry.imported) next[category].add(entry.id);
      }
      return next;
    });
  }

  const selectedCount = useMemo(
    () =>
      LIBRARY_CATEGORIES.reduce(
        (sum, category) => sum + selection[category.id].size,
        0
      ),
    [selection]
  );

  async function handleImport() {
    if (!activeGameId || selectedCount === 0) return;
    setBusy("import");
    setError("");
    setMessage("");
    try {
      const payload = {} as Record<LibraryCategory, string[]>;
      for (const category of LIBRARY_CATEGORIES) {
        payload[category.id] = [...selection[category.id]];
      }
      const result = await importLibraryResources(activeGameId, payload);
      const importedTotal = Object.values(result.imported).reduce(
        (sum, count) => sum + count,
        0
      );
      const skippedTotal = Object.values(result.skipped).reduce(
        (sum, ids) => sum + ids.length,
        0
      );
      await refreshGames(activeGameId);
      setMessage(
        `Imported ${importedTotal} shared resource${
          importedTotal === 1 ? "" : "s"
        } into "${activeGame?.name ?? activeGameId}"${
          skippedTotal > 0
            ? ` (${skippedTotal} already existed and ${
                skippedTotal === 1 ? "was" : "were"
              } skipped)`
            : ""
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="games-root">
      <header className="games-header">
        <AppBrand
          current="games"
          gameName={activeGame?.name ?? undefined}
        />
        <div className="games-header-title">
          <h1>Games &amp; Shared Library</h1>
          <span className="games-header-sub">
            {activeGame
              ? `Active game: ${activeGame.name}`
              : "Load a game project to work on"}
          </span>
        </div>
        <div className="games-header-actions">
          <button
            type="button"
            className="games-button primary"
            onClick={() => {
              setError("");
              setNewGameOpen(true);
            }}
            disabled={Boolean(busy)}
          >
            + New Game
          </button>
        </div>
      </header>

      <main className="games-main">
        {error && (
          <div className="games-banner error" role="alert">
            <strong>Error:</strong> {error}
          </div>
        )}
        {message && (
          <div className="games-banner success" role="status">
            {message}
          </div>
        )}

        <div className="games-layout">
          <section className="games-panel">
            <div className="games-panel-heading">
              <div>
                <h2>Game Projects</h2>
                <p>
                  Each game has its own levels, objects, items, NPCs, dialogue,
                  animations, audio and quests.
                </p>
              </div>
            </div>

            {loading ? (
              <p className="games-empty">Loading games…</p>
            ) : games.length === 0 ? (
              <p className="games-empty">
                No games yet. Create one to get started.
              </p>
            ) : (
              <div className="games-list">
                {games.map((game) => {
                  const isActive = game.id === activeGameId;
                  const isBusy = busy === `activate:${game.id}` ||
                    busy === `open:${game.id}` ||
                    busy === `delete:${game.id}`;
                  return (
                    <article
                      key={game.id}
                      className={`game-card${isActive ? " active" : ""}`}
                    >
                      <div className="game-card-top">
                        <div>
                          <h3>
                            {game.name}
                            {isActive && (
                              <span className="game-badge">Active</span>
                            )}
                          </h3>
                          <div className="game-card-id">
                            {game.id} · entry: {game.entryMapId}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="games-button subtle danger"
                          disabled={Boolean(busy) || games.length <= 1}
                          title={
                            games.length <= 1
                              ? "Cannot delete the only game"
                              : "Delete this game"
                          }
                          onClick={() => void handleDelete(game)}
                        >
                          Delete
                        </button>
                      </div>
                      {game.description && (
                        <p className="game-card-description">
                          {game.description}
                        </p>
                      )}
                      <div className="game-card-counts">{countSummary(game)}</div>
                      <div className="game-card-actions">
                        <button
                          type="button"
                          className="games-button primary"
                          disabled={Boolean(busy)}
                          onClick={() => void openGame(game.id, "editor")}
                        >
                          {isBusy && busy?.startsWith("open:")
                            ? "Loading…"
                            : "Load in Editor"}
                        </button>
                        <button
                          type="button"
                          className="games-button"
                          disabled={Boolean(busy)}
                          onClick={() => void openGame(game.id, "play")}
                        >
                          Play
                        </button>
                        {!isActive && (
                          <button
                            type="button"
                            className="games-button subtle"
                            disabled={Boolean(busy)}
                            onClick={() => void handleActivate(game.id)}
                          >
                            Set Active
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="games-panel library-panel">
            <div className="games-panel-heading">
              <div>
                <h2>
                  {library?.library.name ?? "Common Library"}
                  <span className="library-outside-badge">Outside games</span>
                </h2>
                <p>
                  {library?.library.description ||
                    "Shared resources available to import into any game."}
                </p>
              </div>
            </div>

            {activeGame ? (
              <div className="library-target">
                Import into: <strong>{activeGame.name}</strong>
              </div>
            ) : null}

            {libraryLoading ? (
              <p className="games-empty">Loading shared library…</p>
            ) : !library ? (
              <p className="games-empty">Select a game to browse the library.</p>
            ) : (
              <>
                <div className="library-categories">
                  {LIBRARY_CATEGORIES.map((category) => {
                    const entries = library.categories[category.id];
                    const availableCount = entries.filter(
                      (entry) => !entry.imported
                    ).length;
                    return (
                      <div className="library-category" key={category.id}>
                        <div className="library-category-head">
                          <h3>
                            {category.label}
                            <span className="library-count">
                              {entries.length}
                            </span>
                          </h3>
                          {availableCount > 0 && (
                            <button
                              type="button"
                              className="library-link-button"
                              onClick={() => selectAvailable(category.id)}
                            >
                              Select all available
                            </button>
                          )}
                        </div>
                        {entries.length === 0 ? (
                          <p className="library-empty">
                            No shared {category.label.toLowerCase()} yet.
                          </p>
                        ) : (
                          <ul className="library-entry-list">
                            {entries.map((entry) => {
                              const checked =
                                selection[category.id].has(entry.id);
                              return (
                                <li
                                  key={entry.id}
                                  className={`library-entry${
                                    entry.imported ? " imported" : ""
                                  }`}
                                >
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={entry.imported || Boolean(busy)}
                                      onChange={() =>
                                        toggleEntry(category.id, entry.id)
                                      }
                                    />
                                    <span className="library-entry-text">
                                      <strong>{entryLabel(entry)}</strong>
                                      <span>{entryDetail(entry)}</span>
                                    </span>
                                    {entry.imported && (
                                      <span className="library-imported-badge">
                                        In game
                                      </span>
                                    )}
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="library-actions">
                  <span>
                    {selectedCount === 0
                      ? "Select shared resources above to import."
                      : `${selectedCount} resource${
                          selectedCount === 1 ? "" : "s"
                        } selected`}
                  </span>
                  <div className="library-action-buttons">
                    <button
                      type="button"
                      className="games-button subtle"
                      disabled={Boolean(busy) || selectedCount === 0}
                      onClick={() => setSelection(emptySelection())}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="games-button primary"
                      disabled={
                        Boolean(busy) || selectedCount === 0 || !activeGameId
                      }
                      onClick={() => void handleImport()}
                    >
                      {busy === "import"
                        ? "Importing…"
                        : `Import Selected${
                            selectedCount > 0 ? ` (${selectedCount})` : ""
                          }`}
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {newGameOpen && (
        <Modal
          title="New Game"
          className="games-modal"
          onClose={() => {
            if (busy !== "create") setNewGameOpen(false);
          }}
          footer={
            <>
              <button
                type="button"
                className="games-button"
                onClick={() => setNewGameOpen(false)}
                disabled={busy === "create"}
              >
                Cancel
              </button>
              <button
                type="button"
                className="games-button primary"
                onClick={() => void handleCreateGame()}
                disabled={busy === "create" || !newName.trim()}
              >
                {busy === "create" ? "Creating…" : "Create Game"}
              </button>
            </>
          }
        >
          <p className="games-modal-copy">
            Creates a new game folder with its own levels and data, plus a
            starter map. Shared library resources can be imported after
            creation.
          </p>
          <label className="games-field">
            <span>Name</span>
            <input
              type="text"
              value={newName}
              maxLength={80}
              autoFocus
              placeholder="My Adventure"
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleCreateGame();
              }}
            />
          </label>
          <label className="games-field">
            <span>Game ID (optional)</span>
            <input
              type="text"
              value={newId}
              maxLength={64}
              placeholder="auto-generated from name"
              onChange={(event) => setNewId(event.target.value)}
            />
          </label>
          <label className="games-field">
            <span>Description (optional)</span>
            <textarea
              value={newDescription}
              maxLength={300}
              rows={3}
              onChange={(event) => setNewDescription(event.target.value)}
            />
          </label>
        </Modal>
      )}
    </div>
  );
}
