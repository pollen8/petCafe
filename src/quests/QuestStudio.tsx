import { useEffect, useMemo, useRef, useState } from "react";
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
import { ApiError } from "../workflow/http";
import {
  clearDraft,
  formatDraftTime,
  loadDraft,
  saveDraft,
  type DraftEnvelope,
} from "../workflow/drafts";
import { useUnsavedChangesWarning } from "../workflow/useUnsavedChangesWarning";
import { ProblemsPanel } from "../workflow/ProblemsPanel";
import { ConflictModal } from "../workflow/ConflictModal";
import { BackupsModal } from "../workflow/BackupsModal";
import {
  designerLink,
  editorLink,
  genericProblemLinks,
  indexFromPath,
  questsLink,
  type ProblemLink,
} from "../workflow/links";
import {
  buildPlaytestSnapshot,
  createPlaytestSession,
  type PlaytestPreset,
} from "../workflow/playtest";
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

function cloneQuests(quests: QuestDef[]): QuestDef[] {
  return JSON.parse(JSON.stringify(quests)) as QuestDef[];
}

type QuestHistorySnapshot = {
  quests: QuestDef[];
  selected: number | null;
};

const PLAYTEST_PRESET_LABELS: Record<PlaytestPreset, string> = {
  "map-start": "Map start",
  "quest-offered": "Quest offered",
  "quest-active": "Quest active",
  "quest-ready": "Quest ready to turn in (objective items in inventory)",
  "quest-completed": "Quest completed",
};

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
  const [revision, setRevision] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{
    cleaned: QuestDef[];
    currentRevision: string | null;
  } | null>(null);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [recoveryDraft, setRecoveryDraft] =
    useState<DraftEnvelope<QuestDef[]> | null>(null);
  const [playtestOpen, setPlaytestOpen] = useState(false);
  const [playtestPreset, setPlaytestPreset] =
    useState<PlaytestPreset>("quest-offered");
  const [playtestError, setPlaytestError] = useState("");
  const undoStackRef = useRef<QuestHistorySnapshot[]>([]);
  const redoStackRef = useRef<QuestHistorySnapshot[]>([]);
  const [, setHistoryVersion] = useState(0);
  const questsRef = useRef<QuestDef[]>(quests);
  questsRef.current = quests;
  const selectedRef = useRef<number | null>(selected);
  selectedRef.current = selected;

  const dirty = JSON.stringify(quests) !== JSON.stringify(savedQuests);
  const selectedQuest = selected !== null ? quests[selected] ?? null : null;
  const selectedGiverName = selectedQuest
    ? getNpcDef(selectedQuest.giverNpcId)?.name ?? selectedQuest.giverNpcId
    : "";

  useEffect(() => {
    let cancelled = false;
    fetchQuests()
      .then(({ quests: list, revision: loadedRevision }) => {
        if (cancelled) return;
        setQuests(list);
        setSavedQuests(list);
        setRevision(loadedRevision);
        const params = new URLSearchParams(window.location.search);
        const questParam = params.get("quest");
        const indexParam = params.get("questIndex");
        const itemParam = params.get("item");
        let nextSelected = list.length > 0 ? 0 : null;
        if (questParam) {
          const match = list.findIndex((quest) => quest.id === questParam);
          if (match >= 0) nextSelected = match;
        }
        if (indexParam !== null) {
          const index = Number(indexParam);
          if (
            Number.isInteger(index) &&
            index >= 0 &&
            index < list.length
          ) {
            nextSelected = index;
          }
        }
        setSelected(nextSelected);
        if (itemParam) setSearch(itemParam);
        const draft = loadDraft<QuestDef[]>("quests", ACTIVE_GAME.id);
        if (draft) {
          if (JSON.stringify(draft.data) !== JSON.stringify(list)) {
            setRecoveryDraft(draft);
          } else {
            clearDraft("quests", ACTIVE_GAME.id);
          }
        }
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

  useUnsavedChangesWarning(dirty);

  useEffect(() => {
    if (!dirty || loading || recoveryDraft) return;
    const timeout = window.setTimeout(() => {
      saveDraft("quests", ACTIVE_GAME.id, {
        target: "quests.json",
        label: "quests.json",
        savedAt: Date.now(),
        data: questsRef.current,
      });
    }, 600);
    return () => window.clearTimeout(timeout);
  }, [quests, dirty, loading, recoveryDraft]);

  useEffect(() => {
    if (!dirty || loading || recoveryDraft) return;
    const flushDraft = () => {
      saveDraft("quests", ACTIVE_GAME.id, {
        target: "quests.json",
        label: "quests.json",
        savedAt: Date.now(),
        data: questsRef.current,
      });
    };
    window.addEventListener("pagehide", flushDraft);
    window.addEventListener("beforeunload", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      window.removeEventListener("beforeunload", flushDraft);
    };
  }, [dirty, loading, recoveryDraft]);

  useEffect(() => {
    if (!dirty && !loading && !recoveryDraft) {
      clearDraft("quests", ACTIVE_GAME.id);
    }
  }, [dirty, loading, recoveryDraft]);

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

  const lastHistoryKeyRef = useRef<string | null>(null);
  const lastHistoryTimeRef = useRef(0);

  function captureHistory(): QuestHistorySnapshot {
    return {
      quests: cloneQuests(questsRef.current),
      selected: selectedRef.current,
    };
  }

  function pushHistory(key?: string) {
    const now = Date.now();
    if (
      key &&
      key === lastHistoryKeyRef.current &&
      now - lastHistoryTimeRef.current < 600
    ) {
      lastHistoryTimeRef.current = now;
      return;
    }
    undoStackRef.current.push(captureHistory());
    if (undoStackRef.current.length > 100) undoStackRef.current.shift();
    redoStackRef.current = [];
    lastHistoryKeyRef.current = key ?? null;
    lastHistoryTimeRef.current = now;
    setHistoryVersion((value) => value + 1);
  }

  function applyHistorySnapshot(snapshot: QuestHistorySnapshot) {
    setQuests(cloneQuests(snapshot.quests));
    setSelected(snapshot.selected);
    setStatus("");
    setError("");
    lastHistoryKeyRef.current = null;
    setHistoryVersion((value) => value + 1);
  }

  function commitQuests(
    next: QuestDef[],
    nextSelected?: number | null,
    historyKey?: string
  ) {
    pushHistory(historyKey);
    setQuests(next);
    if (nextSelected !== undefined) setSelected(nextSelected);
    setStatus("");
    setError("");
  }

  function undo() {
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    redoStackRef.current.push(captureHistory());
    applyHistorySnapshot(previous);
    setStatus("Undo");
  }

  function redo() {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(captureHistory());
    applyHistorySnapshot(next);
    setStatus("Redo");
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === "y") {
        event.preventDefault();
        redo();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // undo/redo use refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateSelectedQuest(patch: Partial<QuestDef>, historyKey?: string) {
    const index = selectedRef.current;
    if (index === null) return;
    const keys = Object.keys(patch) as (keyof QuestDef)[];
    const singleStringField =
      keys.length === 1 && typeof patch[keys[0]] === "string" ? keys[0] : null;
    const key = historyKey ?? singleStringField ?? undefined;
    commitQuests(
      questsRef.current.map((quest, i) =>
        i === index ? { ...quest, ...patch } : quest
      ),
      undefined,
      key
    );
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
    commitQuests([...quests, quest], quests.length, "new-quest");
    setSearch("");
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
    commitQuests(next, selected + 1, "duplicate-quest");
  }

  function handleDeleteQuest() {
    if (selected === null || !selectedQuest) return;
    const name = selectedQuest.title || selectedQuest.id || "this quest";
    if (!window.confirm(`Delete quest "${name}"?`)) return;
    const next = quests.filter((_, index) => index !== selected);
    const nextSelected =
      next.length === 0 ? null : Math.min(selected, next.length - 1);
    commitQuests(next, nextSelected, "delete-quest");
  }

  function handleMoveQuest(delta: number) {
    if (selected === null) return;
    const target = selected + delta;
    if (target < 0 || target >= quests.length) return;
    const next = [...quests];
    const [moved] = next.splice(selected, 1);
    next.splice(target, 0, moved);
    commitQuests(next, target, "move-quest");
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
    const next = cloneQuests(savedQuests);
    const nextSelected =
      savedQuests.length === 0
        ? null
        : Math.min(selected ?? 0, savedQuests.length - 1);
    commitQuests(next, nextSelected, "revert");
    clearDraft("quests", ACTIVE_GAME.id);
    setStatus("Reverted changes");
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
      const saved = await saveQuests(cleaned, revision);
      setQuests(saved.quests);
      setSavedQuests(saved.quests);
      setRevision(saved.revision);
      setSelected((prev) => {
        if (saved.quests.length === 0) return null;
        return Math.min(prev ?? 0, saved.quests.length - 1);
      });
      clearDraft("quests", ACTIVE_GAME.id);
      setStatus(
        `Saved ${saved.quests.length} quest${
          saved.quests.length === 1 ? "" : "s"
        }`
      );
    } catch (err: unknown) {
      if (err instanceof ApiError && err.isConflict) {
        setConflict({ cleaned, currentRevision: err.currentRevision });
        setStatus("Save conflict — choose how to resolve");
      } else {
        setError(err instanceof Error ? err.message : "Save failed");
      }
    } finally {
      setSaving(false);
    }
  }

  async function reloadQuestsFromServer(message: string) {
    setSaving(true);
    setError("");
    try {
      const data = await fetchQuests();
      setQuests(data.quests);
      setSavedQuests(data.quests);
      setRevision(data.revision);
      clearDraft("quests", ACTIVE_GAME.id);
      setSelected((prev) => {
        if (data.quests.length === 0) return null;
        return Math.min(prev ?? 0, data.quests.length - 1);
      });
      undoStackRef.current = [];
      redoStackRef.current = [];
      setHistoryVersion((value) => value + 1);
      setStatus(message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Reload failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleConflictReload() {
    setConflict(null);
    await reloadQuestsFromServer("Reloaded latest quests from disk");
  }

  async function handleConflictOverwrite() {
    if (!conflict) return;
    setSaving(true);
    setError("");
    try {
      const saved = await saveQuests(conflict.cleaned, conflict.currentRevision);
      setQuests(saved.quests);
      setSavedQuests(saved.quests);
      setRevision(saved.revision);
      clearDraft("quests", ACTIVE_GAME.id);
      setSelected((prev) => {
        if (saved.quests.length === 0) return null;
        return Math.min(prev ?? 0, saved.quests.length - 1);
      });
      setConflict(null);
      setStatus(
        `Saved ${saved.quests.length} quest${
          saved.quests.length === 1 ? "" : "s"
        }`
      );
    } catch (err: unknown) {
      setConflict(null);
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  function handleRecoveryRestore() {
    if (!recoveryDraft) return;
    const restored = cloneQuests(recoveryDraft.data);
    setQuests(restored);
    setSelected(restored.length > 0 ? 0 : null);
    setRecoveryDraft(null);
    setStatus(
      `Restored autosaved draft from ${formatDraftTime(
        recoveryDraft.savedAt
      )}`
    );
    setError("");
  }

  function handleRecoveryDiscard() {
    clearDraft("quests", ACTIVE_GAME.id);
    setRecoveryDraft(null);
    setStatus("Discarded autosaved draft");
  }

  function handleBackupRestored() {
    setBackupsOpen(false);
    void reloadQuestsFromServer("Restored quest backup");
  }

  const liveIssues = useMemo(
    () =>
      validateProject({
        items: ITEM_DATABASE,
        npcs: NPC_DATABASE,
        dialogues: DIALOGUE_DATABASE,
        animations: ANIMATION_DATABASE,
        audio: AUDIO_DATABASE,
        quests: { schemaVersion: 1, quests },
        maps: maps.map((entry) => ({ file: entry.file, map: entry.map })),
        assets: { manifest: ASSET_MANIFEST },
      }),
    [quests, maps]
  );

  function questIndexFromIssue(issue: (typeof liveIssues)[number]) {
    const index = indexFromPath(issue.path, "quests");
    if (index !== null && index >= 0 && index < quests.length) return index;
    return null;
  }

  function handleProblemSelect(issue: (typeof liveIssues)[number]) {
    const index = questIndexFromIssue(issue);
    if (index !== null) setSelected(index);
  }

  function problemLinks(issue: (typeof liveIssues)[number]): ProblemLink[] {
    const links: ProblemLink[] = [];
    const index = questIndexFromIssue(issue);
    if (index !== null) {
      links.push({
        label: "Select quest",
        onClick: () => setSelected(index),
      });
    }
    const quest = index !== null ? quests[index] : selectedQuest;
    if (quest) {
      const level = maps.find((entry) => entry.id === quest.giverMap);
      if (level) {
        const href = editorLink(
          `games/${ACTIVE_GAME.id}/levels/${level.file}`,
          { objectId: quest.giverObjectId, mapId: quest.giverMap }
        );
        if (href) {
          links.push({ label: "Open giver on map", href });
        }
      }
      const itemId =
        quest.objectives.flatMap((objective) => objective.itemIds)[0] ??
        quest.reward?.itemId;
      if (itemId) {
        links.push({
          label: `Search item ${itemId}`,
          onClick: () => setSearch(itemId),
        });
      }
    }
    const artMatch = /art "([^"]+)"/.exec(issue.message);
    if (artMatch) {
      links.push({
        label: `Open ${artMatch[1]} in Designer`,
        href: designerLink({ art: artMatch[1] }),
      });
    }
    if (index !== null && quest) {
      links.push({
        label: "Open quest",
        href: questsLink({
          questId: quest.id,
          questIndex: index,
        }),
      });
    }
    for (const link of genericProblemLinks(issue)) {
      if (link.label === "Open Quest Studio") continue;
      if (links.some((existing) => existing.label === link.label)) continue;
      links.push(link);
    }
    return links;
  }

  function openPlaytestDialog() {
    setPlaytestError("");
    setPlaytestOpen(true);
  }

  function launchPlaytest() {
    const quest = selectedQuest;
    if (!quest) {
      setPlaytestError("Select a quest to playtest.");
      return;
    }
    const mapEntry =
      maps.find((entry) => entry.id === quest.giverMap) ??
      maps.find((entry) => entry.id === ACTIVE_GAME.entryMapId) ??
      maps[0];
    if (!mapEntry) {
      setPlaytestError("No map is available to playtest this quest.");
      return;
    }
    const cleanedQuests = quests.map(cleanQuest);
    const start = buildPlaytestSnapshot({
      map: mapEntry.map,
      preset: playtestPreset,
      quest,
    });
    const session = createPlaytestSession({
      gameId: ACTIVE_GAME.id,
      label: `${quest.title || quest.id} · ${PLAYTEST_PRESET_LABELS[playtestPreset]}`,
      maps: [],
      quests: { schemaVersion: 1, quests: cleanedQuests },
      start,
    });
    const url = `/?playtest=${encodeURIComponent(session.id)}`;
    const opened = window.open(url, "_blank");
    if (!opened) window.location.href = url;
    setPlaytestOpen(false);
    setStatus(`Opened playtest for ${quest.title || quest.id}`);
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
        <button
          onClick={undo}
          disabled={loading || undoStackRef.current.length === 0}
          title="Undo (Ctrl/Cmd+Z)"
        >
          Undo
        </button>
        <button
          onClick={redo}
          disabled={loading || redoStackRef.current.length === 0}
          title="Redo (Ctrl/Cmd+Shift+Z)"
        >
          Redo
        </button>
        <button
          onClick={() => setBackupsOpen(true)}
          disabled={loading || saving}
          title="Restore a recovery backup"
        >
          Backups
        </button>
        <button
          onClick={openPlaytestDialog}
          disabled={loading || !selectedQuest}
          title="Launch the game with current quest state"
        >
          Play from here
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
      <ProblemsPanel
        issues={liveIssues}
        linksForIssue={problemLinks}
        onSelectIssue={handleProblemSelect}
        loading={loading}
        title="Quest problems"
      />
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
      {recoveryDraft && (
        <Modal
          title="Recover unsaved quests?"
          onClose={() => setRecoveryDraft(null)}
          footer={
            <>
              <button
                type="button"
                className="ui-modal-btn"
                onClick={handleRecoveryDiscard}
              >
                Discard draft
              </button>
              <button
                type="button"
                className="ui-modal-btn ui-modal-primary"
                onClick={handleRecoveryRestore}
              >
                Restore draft
              </button>
            </>
          }
        >
          <p className="ui-modal-note">
            An autosaved draft from{" "}
            <strong>{formatDraftTime(recoveryDraft.savedAt)}</strong> was found
            that differs from the quests on disk.
          </p>
          <p className="ui-modal-note">
            Restore it to continue where you left off, or discard it and load
            the disk version.
          </p>
        </Modal>
      )}
      {conflict && (
        <ConflictModal
          fileLabel={`games/${ACTIVE_GAME.id}/data/quests.json`}
          busy={saving}
          onReload={() => void handleConflictReload()}
          onOverwrite={() => void handleConflictOverwrite()}
          onCancel={() => {
            setConflict(null);
            setStatus("Save conflict dismissed — nothing overwritten");
          }}
        />
      )}
      {backupsOpen && (
        <BackupsModal
          file={`games/${ACTIVE_GAME.id}/data/quests.json`}
          fileLabel={`games/${ACTIVE_GAME.id}/data/quests.json`}
          onClose={() => setBackupsOpen(false)}
          onRestored={handleBackupRestored}
        />
      )}
      {playtestOpen && (
        <Modal
          title="Play from here"
          onClose={() => setPlaytestOpen(false)}
          footer={
            <>
              <button
                type="button"
                className="ui-modal-btn"
                onClick={() => setPlaytestOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ui-modal-btn ui-modal-primary"
                onClick={launchPlaytest}
              >
                Launch playtest
              </button>
            </>
          }
        >
          <p className="ui-modal-note">
            Launches the game in a new tab with your current unsaved quest
            edits and the selected start state.
          </p>
          <p className="ui-modal-note">
            Quest: <strong>{selectedQuest?.title || selectedQuest?.id}</strong>{" "}
            · Map:{" "}
            <strong>
              {selectedQuest?.giverMap ||
                ACTIVE_GAME.entryMapId ||
                "first map"}
            </strong>
          </p>
          <label className="quests-field">
            Start state
            <select
              value={playtestPreset}
              onChange={(e) =>
                setPlaytestPreset(e.target.value as PlaytestPreset)
              }
            >
              {(
                Object.keys(PLAYTEST_PRESET_LABELS) as PlaytestPreset[]
              ).map((preset) => (
                <option key={preset} value={preset}>
                  {PLAYTEST_PRESET_LABELS[preset]}
                </option>
              ))}
            </select>
          </label>
          {playtestError && (
            <div className="workflow-modal-error">{playtestError}</div>
          )}
        </Modal>
      )}
    </div>
  );
}
