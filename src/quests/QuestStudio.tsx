import { useEffect, useState } from "react";
import {
  ACTIVE_GAME,
  ANIMATION_DATABASE,
  AUDIO_DATABASE,
  DIALOGUE_DATABASE,
  ITEMS,
  ITEM_DATABASE,
  NPC_DATABASE,
  getItemDef,
  getNpcDef,
  itemImagePath,
} from "../gameData";
import type { MapObject } from "../levels/types";
import { ASSET_MANIFEST } from "virtual:asset-manifest";
import { findPlaceableForObject } from "../levels/catalog";
import { fetchMaps, type MapFileEntry } from "../editor/api";
import { AppBrand } from "../ui/AppBrand";
import { Modal } from "../ui/Modal";
import { TopRightLogo } from "../ui/TopRightLogo";
import {
  formatValidationIssues,
  validateProject,
} from "../validation/projectValidator";
import { fetchQuests, saveQuests } from "./api";
import type {
  QuestDef,
  QuestObjectiveDef,
  QuestRewardDef,
} from "./quests";
import "./quests.css";

type ResourceOption = {
  id: string;
  name: string;
  image: string;
  note: string;
};

const RESOURCE_OPTIONS: ResourceOption[] = ITEMS.map((item) => ({
  id: item.id,
  name: item.name,
  image: itemImagePath(item),
  note: `Stable item ID · ${item.id}`,
}));

type ResourcePickerMode =
  | { kind: "reward" }
  | { kind: "objective"; objectiveIndex: number }
  | null;

type LevelNpc = {
  object: MapObject;
  index: number;
};

function levelNpcs(entry: MapFileEntry): LevelNpc[] {
  return entry.map.layers.objects
    .map((object, index) => ({ object, index }))
    .filter(({ object }) => object.type === "NPC");
}

function npcDisplayName(object: MapObject): string {
  return getNpcDef(object.npcId)?.name ?? object.name ?? object.npcId ?? "NPC";
}

function npcImage(object: MapObject): string {
  const npc = getNpcDef(object.npcId);
  if (npc?.art) return `/art/${encodeURIComponent(npc.art)}.png`;
  const placeable = findPlaceableForObject(object);
  return placeable?.image ?? "";
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 54);
}

function uniqueId(base: string, existing: string[]): string {
  const root = slugify(base) || "quest";
  const taken = new Set(existing);
  if (!taken.has(root)) return root;
  let n = 2;
  while (taken.has(`${root}-${n}`)) n++;
  return `${root}-${n}`;
}

function cleanQuest(quest: QuestDef): QuestDef {
  const reward = quest.reward?.itemId.trim();
  const giverMap = (quest.giverMap ?? "").trim() || undefined;
  const giverObjectId = (quest.giverObjectId ?? "").trim() || undefined;
  return {
    ...quest,
    id: quest.id.trim(),
    title: quest.title.trim(),
    giverNpcId: quest.giverNpcId.trim(),
    ...(giverMap ? { giverMap } : { giverMap: undefined }),
    ...(giverObjectId
      ? { giverObjectId }
      : { giverObjectId: undefined }),
    description: quest.description.trim(),
    offerText: quest.offerText.trim(),
    turnInText: quest.turnInText.trim(),
    completedText: quest.completedText.trim(),
    objectives: quest.objectives.map((objective) => ({
      ...objective,
      id: objective.id.trim(),
      label: objective.label.trim(),
      itemIds: objective.itemIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    })),
    ...(reward ? { reward: { itemId: reward } } : { reward: undefined }),
  };
}

function createQuest(quests: QuestDef[]): QuestDef {
  return {
    id: uniqueId(
      "new-quest",
      quests.map((quest) => quest.id)
    ),
    title: "New quest",
    description: "",
    giverNpcId: "npc.knight",
    objectives: [
      {
        id: "objective-1",
        label: "Collect item",
        itemIds: [],
        required: 1,
      },
    ],
    offerText: "",
    turnInText: "",
    completedText: "",
  };
}

export function QuestStudio() {
  const [quests, setQuests] = useState<QuestDef[]>([]);
  const [savedQuests, setSavedQuests] = useState<QuestDef[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [resourcePicker, setResourcePicker] =
    useState<ResourcePickerMode>(null);
  const [resourceSearch, setResourceSearch] = useState("");
  const [giverPickerOpen, setGiverPickerOpen] = useState(false);
  const [giverLevelId, setGiverLevelId] = useState("");
  const [npcSearch, setNpcSearch] = useState("");
  const [maps, setMaps] = useState<MapFileEntry[]>([]);
  const [mapsLoading, setMapsLoading] = useState(true);
  const [mapsError, setMapsError] = useState("");

  const dirty = JSON.stringify(quests) !== JSON.stringify(savedQuests);
  const selectedQuest = selected !== null ? quests[selected] ?? null : null;
  const selectedGiverName = selectedQuest
    ? getNpcDef(selectedQuest.giverNpcId)?.name ?? selectedQuest.giverNpcId
    : "";

  useEffect(() => {
    let cancelled = false;
    fetchQuests()
      .then((list) => {
        if (cancelled) return;
        setQuests(list);
        setSavedQuests(list);
        setSelected(list.length > 0 ? 0 : null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load quests");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMapsLoading(true);
    fetchMaps()
      .then((entries) => {
        if (cancelled) return;
        setMaps(entries);
        setMapsError("");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setMapsError(err instanceof Error ? err.message : "Failed to load maps");
      })
      .finally(() => {
        if (!cancelled) setMapsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!giverPickerOpen || giverLevelId || maps.length === 0 || !selectedQuest) {
      return;
    }
    const match = maps.find(
      (entry) =>
        entry.id === selectedQuest.giverMap ||
        entry.map.layers.objects.some(
          (object) =>
            object.type === "NPC" &&
            object.id === selectedQuest.giverObjectId
        )
    );
    const firstWithNpc = maps.find((entry) =>
      entry.map.layers.objects.some((object) => object.type === "NPC")
    );
    setGiverLevelId(match?.id ?? firstWithNpc?.id ?? maps[0]?.id ?? "");
  }, [giverPickerOpen, giverLevelId, maps, selectedQuest]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const filtered = quests
    .map((quest, index) => ({ quest, index }))
    .filter(({ quest }) => {
      const query = search.trim().toLowerCase();
      if (!query) return true;
      return [
        quest.title,
        quest.id,
        quest.giverNpcId,
        getNpcDef(quest.giverNpcId)?.name ?? "",
        quest.description,
        ...quest.objectives.flatMap((objective) => [
          objective.label,
          ...objective.itemIds,
          ...objective.itemIds.map((id) => getItemDef(id)?.name ?? ""),
        ]),
      ].some((value) => value.toLowerCase().includes(query));
    });

  function updateSelectedQuest(patch: Partial<QuestDef>) {
    if (selected === null) return;
    setQuests((prev) =>
      prev.map((quest, index) =>
        index === selected ? { ...quest, ...patch } : quest
      )
    );
    setStatus("");
    setError("");
  }

  function updateObjective(
    objectiveIndex: number,
    patch: Partial<QuestObjectiveDef>
  ) {
    if (!selectedQuest) return;
    updateSelectedQuest({
      objectives: selectedQuest.objectives.map((objective, index) =>
        index === objectiveIndex ? { ...objective, ...patch } : objective
      ),
    });
  }

  function handleNewQuest() {
    const quest = createQuest(quests);
    setQuests([...quests, quest]);
    setSelected(quests.length);
    setSearch("");
    setStatus("");
    setError("");
  }

  function handleDuplicateQuest() {
    if (selected === null || !selectedQuest) return;
    const copy: QuestDef = {
      ...selectedQuest,
      id: uniqueId(
        `${selectedQuest.id}-copy`,
        quests.map((quest) => quest.id)
      ),
      title: `${selectedQuest.title} Copy`,
      objectives: selectedQuest.objectives.map((objective) => ({
        ...objective,
        itemIds: [...objective.itemIds],
      })),
      ...(selectedQuest.reward
        ? { reward: { itemId: selectedQuest.reward.itemId } }
        : {}),
    };
    const next = [...quests];
    next.splice(selected + 1, 0, copy);
    setQuests(next);
    setSelected(selected + 1);
    setStatus("");
    setError("");
  }

  function handleDeleteQuest() {
    if (selected === null || !selectedQuest) return;
    const name = selectedQuest.title || selectedQuest.id || "this quest";
    if (!window.confirm(`Delete quest "${name}"?`)) return;
    const next = quests.filter((_, index) => index !== selected);
    setQuests(next);
    setSelected((prev) => {
      if (next.length === 0) return null;
      return Math.min(prev ?? 0, next.length - 1);
    });
    setStatus("");
    setError("");
  }

  function handleMoveQuest(delta: number) {
    if (selected === null) return;
    const target = selected + delta;
    if (target < 0 || target >= quests.length) return;
    const next = [...quests];
    const [moved] = next.splice(selected, 1);
    next.splice(target, 0, moved);
    setQuests(next);
    setSelected(target);
    setStatus("");
    setError("");
  }

  function handleAddObjective() {
    if (!selectedQuest) return;
    let n = selectedQuest.objectives.length + 1;
    let id = `objective-${n}`;
    while (selectedQuest.objectives.some((objective) => objective.id === id)) {
      n++;
      id = `objective-${n}`;
    }
    updateSelectedQuest({
      objectives: [
        ...selectedQuest.objectives,
        {
          id,
          label: `Objective ${n}`,
          itemIds: [],
          required: 1,
        },
      ],
    });
  }

  function handleRemoveObjective(objectiveIndex: number) {
    if (!selectedQuest) return;
    if (selectedQuest.objectives.length <= 1) {
      setError("A quest needs at least one objective");
      return;
    }
    updateSelectedQuest({
      objectives: selectedQuest.objectives.filter(
        (_, index) => index !== objectiveIndex
      ),
    });
  }

  const sortedGiverMaps = [...maps].sort((a, b) => a.id.localeCompare(b.id));
  const currentGiverLevel =
    sortedGiverMaps.find((entry) => entry.id === giverLevelId) ?? null;
  const currentLevelNpcs = currentGiverLevel
    ? levelNpcs(currentGiverLevel)
    : [];
  const npcQuery = npcSearch.trim().toLowerCase();
  const filteredLevelNpcs = currentLevelNpcs.filter(({ object }) => {
    if (!npcQuery) return true;
    return [
      object.name,
      object.npcId ?? "",
      npcDisplayName(object),
      object.questId ?? "",
    ].some((value) => value.toLowerCase().includes(npcQuery));
  });
  const selectedGiverImage = (() => {
    if (!selectedQuest) return "";
    const level = maps.find((entry) => entry.id === selectedQuest.giverMap);
    const npc = level?.map.layers.objects.find(
      (object) =>
        object.type === "NPC" &&
        (object.id === selectedQuest.giverObjectId ||
          object.npcId === selectedQuest.giverNpcId)
    );
    return npc ? npcImage(npc) : "";
  })();

  function openGiverPicker() {
    if (!selectedQuest) return;
    setNpcSearch("");
    let levelId = selectedQuest.giverMap ?? "";
    if (!maps.some((entry) => entry.id === levelId)) {
      const match = maps.find((entry) =>
        entry.map.layers.objects.some(
          (object) =>
            object.type === "NPC" &&
            object.id === selectedQuest.giverObjectId
        )
      );
      const firstWithNpc = maps.find((entry) =>
        entry.map.layers.objects.some((object) => object.type === "NPC")
      );
      levelId = match?.id ?? firstWithNpc?.id ?? maps[0]?.id ?? "";
    }
    setGiverLevelId(levelId);
    setGiverPickerOpen(true);
  }

  function chooseGiver(entry: MapFileEntry, npc: MapObject) {
    updateSelectedQuest({
      giverNpcId: npc.npcId ?? "",
      giverMap: entry.id,
      giverObjectId: npc.id,
    });
    setGiverPickerOpen(false);
  }

  const rewardQuery = resourceSearch.trim().toLowerCase();
  const filteredRewardOptions = RESOURCE_OPTIONS.filter((option) =>
    [option.name, option.id, option.note].some((value) =>
      value.toLowerCase().includes(rewardQuery)
    )
  );
  const rewardOptionFor = (reward: QuestRewardDef | undefined) => {
    if (!reward) return null;
    return (
      RESOURCE_OPTIONS.find((option) => option.id === reward.itemId) ?? {
        id: reward.itemId,
        name: getItemDef(reward.itemId)?.name ?? reward.itemId,
        image: "",
        note: `Stable item ID · ${reward.itemId}`,
      }
    );
  };
  const selectedRewardOption = rewardOptionFor(selectedQuest?.reward);
  const objectiveOptionFor = (itemIds: string[]) => {
    if (itemIds.length === 0) return null;
    for (const itemId of itemIds) {
      const option = RESOURCE_OPTIONS.find((candidate) => candidate.id === itemId);
      if (option) return option;
    }
    const first = itemIds[0];
    const item = getItemDef(first);
    return {
      id: first,
      name: item?.name ?? first,
      image: item ? itemImagePath(item) : "",
      note: `Stable item ID · ${first}`,
    };
  };

  function openRewardPicker() {
    setResourceSearch("");
    setResourcePicker({ kind: "reward" });
  }

  function openObjectivePicker(objectiveIndex: number) {
    setResourceSearch("");
    setResourcePicker({ kind: "objective", objectiveIndex });
  }

  function chooseRewardOption(option: ResourceOption) {
    updateSelectedQuest({ reward: { itemId: option.id } });
    setResourcePicker(null);
  }

  function chooseObjectiveResource(
    objectiveIndex: number,
    option: ResourceOption
  ) {
    updateObjective(objectiveIndex, { itemIds: [option.id] });
    setResourcePicker(null);
  }

  function handleRevert() {
    setQuests(savedQuests);
    setSelected((prev) => {
      if (savedQuests.length === 0) return null;
      return Math.min(prev ?? 0, savedQuests.length - 1);
    });
    setStatus("Reverted changes");
    setError("");
  }

  async function handleSave() {
    const cleaned = quests.map(cleanQuest);
    const issues = validateProject({
      items: ITEM_DATABASE,
      npcs: NPC_DATABASE,
      dialogues: DIALOGUE_DATABASE,
      animations: ANIMATION_DATABASE,
      audio: AUDIO_DATABASE,
      quests: { schemaVersion: 1, quests: cleaned },
      maps: maps.map((entry) => ({ file: entry.file, map: entry.map })),
      assets: { manifest: ASSET_MANIFEST },
    });
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length > 0) {
      const questMatch = errors[0]?.path?.match(/^quests\[(\d+)\]/);
      if (questMatch) setSelected(Number(questMatch[1]));
      console.error(formatValidationIssues(issues));
      setError(
        `Quest validation failed:\n${formatValidationIssues(errors)}`
      );
      setStatus("");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await saveQuests(cleaned);
      setQuests(saved);
      setSavedQuests(saved);
      setStatus(
        `Saved ${saved.length} quest${saved.length === 1 ? "" : "s"}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="quests-root">
      <header className="quests-topbar">
        <AppBrand current="quests" dirty={dirty} gameName={ACTIVE_GAME.name} />
        <span className="quests-topbar-title">Quest Manager</span>
        <span className="quests-sep" />
        <button onClick={handleNewQuest} disabled={loading || saving}>
          + New quest
        </button>
        <button
          className="quests-primary"
          onClick={() => void handleSave()}
          disabled={loading || saving || !dirty}
          title="Save quests"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          onClick={handleRevert}
          disabled={loading || saving || !dirty}
          title="Discard unsaved changes"
        >
          Revert
        </button>
        <span className="quests-status">
          {loading
            ? "Loading quests…"
            : status || (dirty ? "Unsaved changes" : "All changes saved")}
        </span>
        <TopRightLogo href="/" label="Play" title="Open the game" newTab />
      </header>

      <div className="quests-body">
        <aside className="quests-sidebar">
          <div className="quests-sidebar-head">
            <input
              type="search"
              placeholder="Search quests…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search quests"
            />
            <span className="quests-count">
              {filtered.length} of {quests.length} quest
              {quests.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="quests-list">
            {loading ? (
              <p className="quests-sidebar-empty">Loading…</p>
            ) : filtered.length === 0 ? (
              <p className="quests-sidebar-empty">
                {quests.length === 0
                  ? "No quests yet. Create your first quest."
                  : "No quests match your search."}
              </p>
            ) : (
              filtered.map(({ quest, index }) => (
                <button
                  key={index}
                  className={`quests-list-item${
                    selected === index ? " active" : ""
                  }`}
                  onClick={() => {
                    setSelected(index);
                    setError("");
                  }}
                >
                  <span className="quests-list-title">
                    {quest.title.trim() || "Untitled quest"}
                  </span>
                  <span className="quests-list-meta">
                    {quest.id || "no-id"} ·{" "}
                    {getNpcDef(quest.giverNpcId)?.name ??
                      quest.giverNpcId ??
                      "No giver"}
                  </span>
                  <span className="quests-list-meta">
                    {quest.objectives.length} objective
                    {quest.objectives.length === 1 ? "" : "s"}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        <main className="quests-main">
          {loading ? (
            <div className="quests-empty">
              <h2>Loading quests…</h2>
            </div>
          ) : selectedQuest && selected !== null ? (
            <div className="quests-editor">
              {error && <div className="quests-error">{error}</div>}
              <div className="quests-editor-head">
                <div>
                  <h2>{selectedQuest.title.trim() || "Untitled quest"}</h2>
                  <span className="quests-editor-sub">
                    #{selectedQuest.id || "no-id"}
                  </span>
                </div>
                <div className="quests-actions">
                  <button
                    onClick={() => handleMoveQuest(-1)}
                    disabled={selected === 0}
                    title="Move quest up"
                  >
                    ↑ Up
                  </button>
                  <button
                    onClick={() => handleMoveQuest(1)}
                    disabled={selected === quests.length - 1}
                    title="Move quest down"
                  >
                    ↓ Down
                  </button>
                  <button onClick={handleDuplicateQuest}>Duplicate</button>
                  <button
                    className="quests-danger"
                    onClick={handleDeleteQuest}
                  >
                    Delete
                  </button>
                </div>
              </div>

              <section className="quests-card">
                <h3>Quest details</h3>
                <div className="quests-grid-2">
                  <label className="quests-field">
                    Quest ID
                    <input
                      value={selectedQuest.id}
                      spellCheck={false}
                      onChange={(e) =>
                        updateSelectedQuest({ id: e.target.value })
                      }
                    />
                    <span className="quests-hint">
                      Stable ID independent of the display title
                    </span>
                  </label>
                  <div className="quests-field">
                    <span>Giver</span>
                    <button
                      type="button"
                      className="quests-resource-picker quests-giver-picker"
                      onClick={openGiverPicker}
                    >
                      {selectedGiverImage ? (
                        <img
                          className="quests-resource-picker-img"
                          src={selectedGiverImage}
                          alt=""
                        />
                      ) : null}
                      <span className="quests-resource-picker-text">
                        <strong>
                          {selectedGiverName || "Choose a quest giver…"}
                        </strong>
                        <small>
                          {selectedQuest.giverNpcId
                            ? `${selectedQuest.giverNpcId}${
                                selectedQuest.giverMap
                                  ? ` · ${selectedQuest.giverMap}`
                                  : ""
                              }${
                                selectedQuest.giverObjectId
                                  ? ` · ${selectedQuest.giverObjectId}`
                                  : ""
                              }`
                            : "Pick a level and NPC placement"}
                        </small>
                      </span>
                    </button>
                    <span className="quests-hint">
                      Links to stable NPC and map-object IDs, not display
                      names.
                    </span>
                  </div>
                </div>
                <label className="quests-field">
                  Title
                  <input
                    value={selectedQuest.title}
                    onChange={(e) =>
                      updateSelectedQuest({ title: e.target.value })
                    }
                  />
                </label>
                <label className="quests-field">
                  Description
                  <textarea
                    rows={2}
                    value={selectedQuest.description}
                    onChange={(e) =>
                      updateSelectedQuest({ description: e.target.value })
                    }
                  />
                </label>
              </section>

              <section className="quests-card">
                <div className="quests-card-head">
                  <h3>Objectives</h3>
                  <button
                    className="quests-small"
                    onClick={handleAddObjective}
                  >
                    + Add objective
                  </button>
                </div>
                <div className="quests-objectives">
                  {selectedQuest.objectives.map((objective, objectiveIndex) => (
                    <div className="quests-objective" key={objectiveIndex}>
                      <div className="quests-objective-head">
                        <strong>Objective {objectiveIndex + 1}</strong>
                        <span className="quests-objective-id">
                          #{objective.id}
                        </span>
                        <button
                          className="quests-small quests-danger"
                          onClick={() =>
                            handleRemoveObjective(objectiveIndex)
                          }
                          disabled={selectedQuest.objectives.length <= 1}
                        >
                          Remove
                        </button>
                      </div>
                      <div className="quests-grid-objective">
                        <label className="quests-field">
                          Objective ID
                          <input
                            value={objective.id}
                            spellCheck={false}
                            onChange={(e) =>
                              updateObjective(objectiveIndex, {
                                id: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label className="quests-field">
                          Label
                          <input
                            value={objective.label}
                            onChange={(e) =>
                              updateObjective(objectiveIndex, {
                                label: e.target.value,
                              })
                            }
                          />
                        </label>
                        <label className="quests-field">
                          Required
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={objective.required}
                            onChange={(e) =>
                              updateObjective(objectiveIndex, {
                                required: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="quests-field">
                        <span>Item to gather</span>
                        <button
                          type="button"
                          className="quests-resource-picker quests-objective-picker"
                          onClick={() =>
                            openObjectivePicker(objectiveIndex)
                          }
                        >
                          {(() => {
                            const option = objectiveOptionFor(
                              objective.itemIds
                            );
                            return option ? (
                              <>
                                {option.image ? (
                                  <img
                                    className="quests-resource-picker-img"
                                    src={option.image}
                                    alt=""
                                  />
                                ) : null}
                                <span className="quests-resource-picker-text">
                                  <strong>{option.name}</strong>
                                  <small>{option.note}</small>
                                </span>
                              </>
                            ) : (
                              <span className="quests-resource-picker-text">
                                <strong>
                                  {objective.itemIds[0] ||
                                    "Choose an item…"}
                                </strong>
                                <small>
                                  {objective.itemIds.length > 0
                                    ? "Unknown item ID · click to choose"
                                    : "Pick the item to gather"}
                                </small>
                              </span>
                            );
                          })()}
                        </button>
                        <span className="quests-hint">
                          Uses a stable item ID. Inventory counts are matched
                          by item ID.
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="quests-card">
                <div className="quests-card-head">
                  <h3>Reward</h3>
                  {selectedQuest.reward && (
                    <button
                      className="quests-small"
                      onClick={() => updateSelectedQuest({ reward: undefined })}
                    >
                      Clear reward
                    </button>
                  )}
                </div>
                <div className="quests-field">
                  Reward item
                  <button
                    type="button"
                    className="quests-resource-picker"
                    onClick={openRewardPicker}
                  >
                    {selectedRewardOption ? (
                      <>
                        {selectedRewardOption.image ? (
                          <img
                            className="quests-resource-picker-img"
                            src={selectedRewardOption.image}
                            alt=""
                          />
                        ) : null}
                        <span className="quests-resource-picker-text">
                          <strong>{selectedRewardOption.name}</strong>
                          <small>{selectedRewardOption.note}</small>
                        </span>
                      </>
                    ) : (
                      <span className="quests-resource-placeholder">
                        Choose a reward item…
                      </span>
                    )}
                  </button>
                  <span className="quests-hint">
                    Picked from the stable item registry and granted by item ID
                    on turn-in.
                  </span>
                </div>
              </section>

              <section className="quests-card">
                <h3>Dialogue</h3>
                <label className="quests-field">
                  Offer text (when the quest starts)
                  <textarea
                    rows={3}
                    value={selectedQuest.offerText}
                    onChange={(e) =>
                      updateSelectedQuest({ offerText: e.target.value })
                    }
                  />
                </label>
                <label className="quests-field">
                  Turn-in text (when objectives are complete)
                  <textarea
                    rows={2}
                    value={selectedQuest.turnInText}
                    onChange={(e) =>
                      updateSelectedQuest({ turnInText: e.target.value })
                    }
                  />
                </label>
                <label className="quests-field">
                  Completed text (when talked to again)
                  <textarea
                    rows={2}
                    value={selectedQuest.completedText}
                    onChange={(e) =>
                      updateSelectedQuest({ completedText: e.target.value })
                    }
                  />
                </label>
              </section>
            </div>
          ) : (
            <div className="quests-empty">
              <h2>No quest selected</h2>
              <p>
                Create a new quest or choose one from the list to start
                editing.
              </p>
              <button className="quests-primary" onClick={handleNewQuest}>
                + New quest
              </button>
            </div>
          )}
        </main>
      </div>
      {giverPickerOpen && (
        <Modal
          title="Choose quest giver"
          className="quests-giver-modal"
          onClose={() => setGiverPickerOpen(false)}
          footer={
            <button
              className="ui-modal-btn"
              onClick={() => setGiverPickerOpen(false)}
            >
              Cancel
            </button>
          }
        >
          {mapsError && (
            <p className="quests-hint">
              Could not load levels: {mapsError}
            </p>
          )}
          {mapsLoading ? (
            <p className="quests-resource-empty">Loading levels…</p>
          ) : sortedGiverMaps.length === 0 ? (
            <p className="quests-resource-empty">No levels found.</p>
          ) : (
            <div className="quests-giver-layout">
              <div
                className="quests-giver-levels"
                role="listbox"
                aria-label="Levels"
              >
                {sortedGiverMaps.map((entry) => {
                  const npcs = levelNpcs(entry);
                  const active = entry.id === giverLevelId;
                  return (
                    <button
                      key={`${entry.id}:${entry.file}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`quests-giver-level${
                        active ? " active" : ""
                      }`}
                      onClick={() => {
                        setGiverLevelId(entry.id);
                        setNpcSearch("");
                      }}
                    >
                      <strong>{entry.id}</strong>
                      <span>{entry.file}</span>
                      <small>
                        {npcs.length} NPC{npcs.length === 1 ? "" : "s"}
                      </small>
                    </button>
                  );
                })}
              </div>
              <div className="quests-giver-npcs">
                <input
                  autoFocus
                  type="search"
                  className="quests-resource-search"
                  placeholder="Search NPCs on this level…"
                  value={npcSearch}
                  onChange={(e) => setNpcSearch(e.target.value)}
                  aria-label="Search NPCs"
                />
                {!currentGiverLevel ? (
                  <p className="quests-resource-empty">
                    Choose a level on the left.
                  </p>
                ) : filteredLevelNpcs.length === 0 ? (
                  <p className="quests-resource-empty">
                    {currentLevelNpcs.length === 0
                      ? "This level has no NPCs."
                      : "No NPCs match your search."}
                  </p>
                ) : (
                  <div
                    className="quests-giver-grid"
                    role="listbox"
                    aria-label="NPCs"
                  >
                    {filteredLevelNpcs.map(({ object }) => {
                      const selected =
                        selectedQuest?.giverMap === currentGiverLevel.id &&
                        selectedQuest?.giverObjectId === object.id;
                      const image = npcImage(object);
                      return (
                        <button
                          key={object.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={`quests-giver-card${
                            selected ? " selected" : ""
                          }`}
                          onClick={() =>
                            chooseGiver(currentGiverLevel, object)
                          }
                        >
                          <span className="quests-giver-thumb">
                            {image ? (
                              <img src={image} alt="" />
                            ) : (
                              <span>
                                {npcDisplayName(object)
                                  .charAt(0)
                                  .toUpperCase()}
                              </span>
                            )}
                          </span>
                          <span className="quests-giver-name">
                            {npcDisplayName(object)}
                          </span>
                          <span className="quests-resource-key">
                            {object.id} · {object.npcId ?? "no npcId"}
                          </span>
                          {object.questId && (
                            <span className="quests-giver-quest">
                              Quest · {object.questId}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}
      {resourcePicker && (
        <Modal
          title={
            resourcePicker.kind === "objective"
              ? "Choose objective item"
              : "Choose reward item"
          }
          className="quests-resource-modal"
          onClose={() => setResourcePicker(null)}
          footer={
            <button
              className="ui-modal-btn"
              onClick={() => setResourcePicker(null)}
            >
              Cancel
            </button>
          }
        >
          {resourcePicker.kind === "objective" && (
            <p className="quests-hint">
              Choose the item the player needs to gather for this objective.
            </p>
          )}
          <input
            autoFocus
            type="search"
            className="quests-resource-search"
            placeholder="Search items…"
            value={resourceSearch}
            onChange={(e) => setResourceSearch(e.target.value)}
            aria-label={
              resourcePicker.kind === "objective"
                ? "Search objective items"
                : "Search reward items"
            }
          />
          {filteredRewardOptions.length === 0 ? (
            <p className="quests-resource-empty">
              No items match your search.
            </p>
          ) : (
            <div className="quests-resource-grid" role="listbox">
              {filteredRewardOptions.map((option) => {
                const isSelected =
                  resourcePicker.kind === "objective"
                    ? selectedQuest?.objectives[
                        resourcePicker.objectiveIndex
                      ]?.itemIds.includes(option.id) ?? false
                    : selectedQuest?.reward?.itemId === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`quests-resource-card${
                      isSelected ? " selected" : ""
                    }`}
                    onClick={() => {
                      if (resourcePicker.kind === "objective") {
                        chooseObjectiveResource(
                          resourcePicker.objectiveIndex,
                          option
                        );
                      } else {
                        chooseRewardOption(option);
                      }
                    }}
                  >
                    <span className="quests-resource-thumb">
                      <img src={option.image} alt="" />
                    </span>
                    <span className="quests-resource-name">{option.name}</span>
                    <span className="quests-resource-key">{option.id}</span>
                  </button>
                );
              })}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
