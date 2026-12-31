import { beforeEach, describe, expect, it } from "vitest";
import { installFakeLocalStorage } from "../test/fakeLocalStorage";
import {
  clearDraft,
  formatDraftTime,
  loadDraft,
  saveDraft,
} from "./drafts";

beforeEach(() => {
  installFakeLocalStorage();
});

describe("drafts", () => {
  it("saves, loads, and clears scoped drafts", () => {
    expect(
      saveDraft("quests", "demo", {
        target: "quests.json",
        label: "quests.json",
        savedAt: 1234,
        data: { quests: [1, 2, 3] },
      })
    ).toBe(true);

    const loaded = loadDraft<{ quests: number[] }>("quests", "demo");
    expect(loaded?.target).toBe("quests.json");
    expect(loaded?.savedAt).toBe(1234);
    expect(loaded?.data.quests).toEqual([1, 2, 3]);
    expect(loadDraft("editor", "demo")).toBeNull();
    expect(loadDraft("quests", "other")).toBeNull();

    clearDraft("quests", "demo");
    expect(loadDraft("quests", "demo")).toBeNull();
    expect(typeof formatDraftTime(1234)).toBe("string");
  });

  it("ignores malformed stored drafts", () => {
    window.localStorage.setItem(
      "petcafe.draft.v1.editor.demo",
      "{not-json"
    );
    expect(loadDraft("editor", "demo")).toBeNull();

    window.localStorage.setItem(
      "petcafe.draft.v1.editor.demo",
      JSON.stringify({ schemaVersion: 99, scope: "editor", gameId: "demo" })
    );
    expect(loadDraft("editor", "demo")).toBeNull();
  });
});
