import { useEffect, useState } from "react";
import { PLACEABLES } from "../levels/catalog";
import type { MapObject } from "../levels/types";
import { normalizeItemName } from "../helpers/itemNames";
import { fetchArtList, type ArtEntry } from "../designer/api";
import { fetchMaps, type MapFileEntry } from "../editor/api";
import { AppBrand } from "../ui/AppBrand";
import { Modal } from "../ui/Modal";
import { TopRightLogo } from "../ui/TopRightLogo";
import { fetchQuests, saveQuests } from "./api";
import type {
  QuestDef,
  QuestObjectiveDef,
  QuestRewardDef,
} from "./quests";
import "./quests.css";

type RewardOption = {
  source: "resource" | "art";
  id: string;
  name: string;
  image: string;
  note: string;
};

function humanizeName(value: string): string {
  return value
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const BUILTIN_REWARD_OPTIONS: RewardOption[] = PLACEABLES.filter(
  (placeable) => placeable.type === "Pickup" && placeable.resource
).map((placeable) => ({
  source: "resource",
  id: placeable.resource as string,
  name: placeable.name,
  image: placeable.image,
  note: `Built-in resource · ${placeable.resource}`,
}));

const QUEST_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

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

function npcImage(variant: string | undefined, name: string): string {
  const normalizedVariant = variant?.toLowerCase();
  const normalizedName = name.toLowerCase();
  const placeable = PLACEABLES.find(
    (item) =>
      item.type === "NPC" &&
      ((normalizedVariant && item.variant === normalizedVariant) ||
        item.name.toLowerCase() === normalizedName)
  );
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
  let reward: QuestRewardDef | undefined;
  if (quest.reward) {
    const name = quest.reward.name.trim();
    const resource = (quest.reward.resource ?? "").trim() || undefined;
    const art = (quest.reward.art ?? "").trim() || undefined;
    if (name || resource || art) {
      reward = {
        name,
        ...(resource ? { resource } : {}),
        ...(art ? { art } : {}),
      };
    }
  }
  const giverMap = (quest.giverMap ?? "").trim() || undefined;
  return {
    ...quest,
    id: quest.id.trim(),
    title: quest.title.trim(),
    giver: quest.giver.trim(),
    ...(giverMap ? { giverMap } : { giverMap: undefined }),
    description: quest.description.trim(),
    offerText: quest.offerText.trim(),
    turnInText: quest.turnInText.trim(),
    completedText: quest.completedText.trim(),
    objectives: quest.objectives.map((objective) => ({
      ...objective,
      id: objective.id.trim(),
      label: objective.label.trim(),
      itemNames: objective.itemNames
        .map((name) => name.trim())
        .filter((name) => name.length > 0),
    })),
    ...(reward ? { reward } : { reward: undefined }),
  };
}

function validateQuest(
  quest: QuestDef,
  index: number,
  allQuests: QuestDef[]
): string | null {
  const label = quest.title || quest.id || `Quest ${index + 1}`;
  if (!QUEST_ID_RE.test(quest.id)) {
    return `${label}: ID must use lowercase letters, numbers, - or _ (max 64)`;
  }
  if (allQuests.findIndex((other) => other.id === quest.id) !== index) {
    return `${label}: quest ID "${quest.id}" is already in use`;
  }
  if (!quest.title) return `Quest ${index + 1}: title is required`;
  if (!quest.giver) return `${label}: giver is required`;
  if (quest.objectives.length === 0) {
    return `${label}: add at least one objective`;
  }
  const objectiveIds = new Set<string>();
  for (let i = 0; i < quest.objectives.length; i++) {
    const objective = quest.objectives[i];
    if (!QUEST_ID_RE.test(objective.id)) {
      return `${label} / objective ${i + 1}: invalid objective ID`;
    }
    if (objectiveIds.has(objective.id)) {
      return `${label} / objective ${i + 1}: duplicate objective ID`;
    }
    objectiveIds.add(objective.id);
    if (!objective.label) {
      return `${label} / objective ${i + 1}: label is required`;
    }
    if (
      !Number.isInteger(objective.required) ||
      objective.required < 1 ||
      objective.required > 9999
    ) {
      return `${label} / objective ${i + 1}: required count must be a positive whole number`;
    }
    if (objective.itemNames.length === 0) {
      return `${label} / objective ${i + 1}: choose a resource to gather`;
    }
  }
  if (quest.reward) {
    if (!quest.reward.name) {
      return `${label}: reward item name is required`;
    }
    if (!quest.reward.resource && !quest.reward.art) {
      return `${label}: reward needs a resource key or art name`;
    }
    if (
      quest.reward.resource &&
      !/^[A-Za-z0-9_-]{1,64}$/.test(quest.reward.resource)
    ) {
      return `${label}: reward resource key has invalid characters`;
    }
    if (quest.reward.art && !QUEST_ID_RE.test(quest.reward.art)) {
      return `${label}: reward art name must use lowercase letters, numbers, - or _ (max 64)`;
    }
  }
  return null;
}

function createQuest(quests: QuestDef[]): QuestDef {
  return {
    id: uniqueId(
      "new-quest",
      quests.map((quest) => quest.id)
    ),
    title: "New quest",
    description: "",
    giver: "NPC",
    objectives: [
      {
        id: "objective-1",
        label: "Collect item",
        itemNames: [],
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
  const [designerArt, setDesignerArt] = useState<ArtEntry[]>([]);
  const [artLoading, setArtLoading] = useState(true);
  const [artError, setArtError] = useState("");
  const [giverPickerOpen, setGiverPickerOpen] = useState(false);
  const [giverLevelId, setGiverLevelId] = useState("");
  const [npcSearch, setNpcSearch] = useState("");
  const [maps, setMaps] = useState<MapFileEntry[]>([]);
  const [mapsLoading, setMapsLoading] = useState(true);
  const [mapsError, setMapsError] = useState("");

  const dirty = JSON.stringify(quests) !== JSON.stringify(savedQuests);
  const selectedQuest = selected !== null ? quests[selected] ?? null : null;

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
    setArtLoading(true);
    fetchArtList()
      .then((items) => {
        if (cancelled) return;
        setDesignerArt(items);
        setArtError("");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setArtError(
          err instanceof Error ? err.message : "Failed to load designer art"
        );
      })
      .finally(() => {
        if (!cancelled) setArtLoading(false);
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
    const match = maps.find((entry) =>
      entry.map.layers.objects.some(
        (object) => object.type === "NPC" && object.name === selectedQuest.giver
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
        quest.giver,
        quest.description,
        ...quest.objectives.flatMap((objective) => [
          objective.label,
          ...objective.itemNames,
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
        itemNames: [...objective.itemNames],
      })),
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
          itemNames: [],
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
    return [object.name, object.variant ?? "", object.questId ?? ""].some(
      (value) => value.toLowerCase().includes(npcQuery)
    );
  });
  const selectedGiverImage = (() => {
    if (!selectedQuest) return "";
    const level = maps.find((entry) => entry.id === selectedQuest.giverMap);
    const npc = level?.map.layers.objects.find(
      (object) =>
        object.type === "NPC" && object.name === selectedQuest.giver
    );
    if (npc) return npcImage(npc.variant, npc.name);
    return npcImage(undefined, selectedQuest.giver);
  })();

  function openGiverPicker() {
    if (!selectedQuest) return;
    setNpcSearch("");
    let levelId = selectedQuest.giverMap ?? "";
    if (!maps.some((entry) => entry.id === levelId)) {
      const match = maps.find((entry) =>
        entry.map.layers.objects.some(
          (object) =>
            object.type === "NPC" && object.name === selectedQuest.giver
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
      giver: npc.name || npc.variant || "NPC",
      giverMap: entry.id,
    });
    setGiverPickerOpen(false);
  }

  const designerRewardOptions: RewardOption[] = designerArt.map((item) => ({
    source: "art",
    id: item.name,
    name: humanizeName(item.name),
    image: item.url,
    note: `Designer art · ${item.name}`,
  }));
  const allRewardOptions: RewardOption[] = [
    ...BUILTIN_REWARD_OPTIONS,
    ...designerRewardOptions,
  ];
  const rewardQuery = resourceSearch.trim().toLowerCase();
  const filteredRewardOptions = allRewardOptions.filter((option) =>
    [option.name, option.id, option.note].some((value) =>
      value.toLowerCase().includes(rewardQuery)
    )
  );
  const rewardOptionFor = (reward: QuestRewardDef | undefined) => {
    if (!reward) return null;
    if (reward.resource) {
      return (
        allRewardOptions.find(
          (option) =>
            option.source === "resource" && option.id === reward.resource
        ) ?? {
          source: "resource" as const,
          id: reward.resource,
          name: reward.resource,
          image: "",
          note: `Built-in resource · ${reward.resource}`,
        }
      );
    }
    if (reward.art) {
      return (
        allRewardOptions.find(
          (option) => option.source === "art" && option.id === reward.art
        ) ?? {
          source: "art" as const,
          id: reward.art,
          name: humanizeName(reward.art),
          image: `/art/${encodeURIComponent(reward.art)}.png`,
          note: `Designer art · ${reward.art}`,
        }
      );
    }
    return null;
  };
  const selectedRewardOption = rewardOptionFor(selectedQuest?.reward);
  const objectiveOptionFor = (itemNames: string[]) => {
    if (itemNames.length === 0) return null;
    const targets = new Set(itemNames.map(normalizeItemName));
    return (
      allRewardOptions.find(
        (option) =>
          targets.has(normalizeItemName(option.name)) ||
          targets.has(normalizeItemName(option.id))
      ) ?? null
    );
  };
  const objectiveOptionSelected = (
    itemNames: string[],
    option: RewardOption
  ) => {
    const targets = new Set(itemNames.map(normalizeItemName));
    return (
      targets.has(normalizeItemName(option.name)) ||
      targets.has(normalizeItemName(option.id))
    );
  };

  function openRewardPicker() {
    setResourceSearch("");
    setResourcePicker({ kind: "reward" });
  }

  function openObjectivePicker(objectiveIndex: number) {
    setResourceSearch("");
    setResourcePicker({ kind: "objective", objectiveIndex });
  }

  function chooseRewardOption(option: RewardOption) {
    if (!selectedQuest) return;
    const current = selectedQuest.reward;
    const previous = rewardOptionFor(current);
    const autoName =
      !current?.name.trim() ||
      (previous !== null && current.name.trim() === previous.name);
    const next: QuestRewardDef = {
      name: autoName ? option.name : current?.name ?? option.name,
    };
    if (option.source === "resource") next.resource = option.id;
    else next.art = option.id;
    updateSelectedQuest({ reward: next });
    setResourcePicker(null);
  }

  function chooseObjectiveResource(
    objectiveIndex: number,
    option: RewardOption
  ) {
    const current = selectedQuest?.objectives[objectiveIndex];
    if (current && objectiveOptionSelected(current.itemNames, option)) {
      // Keep existing aliases when re-selecting the same resource.
      setResourcePicker(null);
      return;
    }
    const names = [option.name];
    if (normalizeItemName(option.id) !== normalizeItemName(option.name)) {
      names.push(option.id);
    }
    updateObjective(objectiveIndex, { itemNames: names });
    setResourcePicker(null);
  }

  function updateReward(patch: Partial<QuestRewardDef>) {
    if (!selectedQuest) return;
    const next: QuestRewardDef = {
      ...(selectedQuest.reward ?? { name: "" }),
      ...patch,
    };
    if (
      !next.name.trim() &&
      !(next.resource ?? "").trim() &&
      !(next.art ?? "").trim()
    ) {
      updateSelectedQuest({ reward: undefined });
    } else {
      updateSelectedQuest({ reward: next });
    }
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
    for (let i = 0; i < cleaned.length; i++) {
      const validationError = validateQuest(cleaned[i], i, cleaned);
      if (validationError) {
        setSelected(i);
        setError(validationError);
        setStatus("");
        return;
      }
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
        <AppBrand current="quests" dirty={dirty} />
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
                    {quest.id || "no-id"} · {quest.giver || "No giver"}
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
                      Lowercase letters, numbers, - or _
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
                          {selectedQuest.giver || "Choose a quest giver…"}
                        </strong>
                        <small>
                          {selectedQuest.giver
                            ? selectedQuest.giverMap
                              ? `Level · ${selectedQuest.giverMap}`
                              : "No level selected"
                            : "Pick a level and NPC"}
                        </small>
                      </span>
                    </button>
                    <span className="quests-hint">
                      Select the level and NPC that gives this quest.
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
                    <div
                      className="quests-objective"
                      key={objective.id}
                    >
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
                        <span>Resource to gather</span>
                        <button
                          type="button"
                          className="quests-resource-picker quests-objective-picker"
                          onClick={() =>
                            openObjectivePicker(objectiveIndex)
                          }
                        >
                          {(() => {
                            const option = objectiveOptionFor(
                              objective.itemNames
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
                                  {objective.itemNames[0] ||
                                    "Choose a resource…"}
                                </strong>
                                <small>
                                  {objective.itemNames.length > 0
                                    ? "Custom item · click to choose a resource"
                                    : "Pick the resource to gather"}
                                </small>
                              </span>
                            );
                          })()}
                        </button>
                        <span className="quests-hint">
                          Select the resource the player needs to gather for
                          this objective. Matching is case-insensitive.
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
                <label className="quests-field">
                  Reward item name
                  <input
                    value={selectedQuest.reward?.name ?? ""}
                    placeholder="e.g. Cooking Pot"
                    onChange={(e) => updateReward({ name: e.target.value })}
                  />
                </label>
                <div className="quests-field">
                  Reward resource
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
                        Choose a reward resource…
                      </span>
                    )}
                  </button>
                  <span className="quests-hint">
                    Pick from all built-in pickup resources and designer art.
                    The selected resource is given to the player when the quest
                    is turned in.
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
                        selectedQuest?.giver === object.name;
                      const image = npcImage(object.variant, object.name);
                      return (
                        <button
                          key={`${object.name}:${object.variant ?? ""}:${object.x}:${object.y}`}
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
                                {(object.name || object.variant || "N")
                                  .charAt(0)
                                  .toUpperCase()}
                              </span>
                            )}
                          </span>
                          <span className="quests-giver-name">
                            {object.name || object.variant || "NPC"}
                          </span>
                          <span className="quests-resource-key">
                            {object.variant ?? "npc"} ·{" "}
                            {Math.round(object.x / 16)},
                            {Math.round(object.y / 16)}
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
              ? "Choose objective resource"
              : "Choose reward resource"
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
              Choose the resource the player needs to gather for this
              objective.
            </p>
          )}
          <input
            autoFocus
            type="search"
            className="quests-resource-search"
            placeholder="Search resources…"
            value={resourceSearch}
            onChange={(e) => setResourceSearch(e.target.value)}
            aria-label={
              resourcePicker.kind === "objective"
                ? "Search objective resources"
                : "Search reward resources"
            }
          />
          {artError && (
            <p className="quests-hint">
              Could not load designer art: {artError}
            </p>
          )}
          {filteredRewardOptions.length === 0 ? (
            <p className="quests-resource-empty">
              {artLoading
                ? "Loading resources…"
                : "No resources match your search."}
            </p>
          ) : (
            <div className="quests-resource-grid" role="listbox">
              {filteredRewardOptions.map((option) => {
                const isSelected =
                  resourcePicker.kind === "objective"
                    ? (() => {
                        const objective =
                          selectedQuest?.objectives[
                            resourcePicker.objectiveIndex
                          ];
                        return objective
                          ? objectiveOptionSelected(
                              objective.itemNames,
                              option
                            )
                          : false;
                      })()
                    : selectedQuest?.reward?.resource ===
                        (option.source === "resource"
                          ? option.id
                          : undefined) &&
                      selectedQuest?.reward?.art ===
                        (option.source === "art" ? option.id : undefined);
                return (
                  <button
                    key={`${option.source}:${option.id}`}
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
              {artLoading && (
                <p className="quests-resource-loading">
                  Loading designer art…
                </p>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
