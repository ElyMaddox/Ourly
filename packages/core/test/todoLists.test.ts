import { describe, expect, it } from "vitest";
import {
  ALL_LISTS,
  MAIN_LIST,
  calendarsForList,
  cleanListName,
  inListFilter,
  listIdForNew,
  listLabel,
  listNameTaken,
  openCountsByList,
  sortLists,
} from "../src";

const known = new Set(["clean", "yard"]);

describe("to-do lists", () => {
  it("cleans names", () => {
    expect(cleanListName("  Deep   clean  ")).toBe("Deep clean");
    expect(cleanListName("x".repeat(80))).toHaveLength(60);
  });

  it("spots duplicate names, ignoring case and the list being renamed", () => {
    const lists = [{ id: "clean", name: "Cleaning" }];
    expect(listNameTaken(lists, " cleaning ")).toBe(true);
    expect(listNameTaken(lists, "Cleaning", "clean")).toBe(false);
    expect(listNameTaken(lists, "Yard")).toBe(false);
  });

  it("sorts by order then age", () => {
    const sorted = sortLists([
      { id: "b", sort_order: 1, created_at: "2026-12-01" },
      { id: "c", sort_order: 0, created_at: "2026-12-03" },
      { id: "a", sort_order: 0, created_at: "2026-12-02" },
    ]);
    expect(sorted.map((l) => l.id)).toEqual(["a", "c", "b"]);
  });

  it("filters to-dos by list; unknown lists count as the main list", () => {
    expect(inListFilter({ list_id: "clean" }, ALL_LISTS, known)).toBe(true);
    expect(inListFilter({ list_id: null }, MAIN_LIST, known)).toBe(true);
    expect(inListFilter({}, MAIN_LIST, known)).toBe(true);
    expect(inListFilter({ list_id: "gone" }, MAIN_LIST, known)).toBe(true);
    expect(inListFilter({ list_id: "clean" }, MAIN_LIST, known)).toBe(false);
    expect(inListFilter({ list_id: "clean" }, "clean", known)).toBe(true);
    expect(inListFilter({ list_id: "yard" }, "clean", known)).toBe(false);
    expect(inListFilter({ list_id: null }, "clean", known)).toBe(false);
  });

  it("files new to-dos under the list being shown", () => {
    expect(listIdForNew(ALL_LISTS)).toBeNull();
    expect(listIdForNew(MAIN_LIST)).toBeNull();
    expect(listIdForNew("clean")).toBe("clean");
  });

  it("puts a family list's to-dos on that family's calendar", () => {
    const cals = [
      { id: "me", kind: "personal" as const, family_id: null },
      { id: "fam", kind: "family" as const, family_id: "f1" },
    ];
    expect(calendarsForList({ family_id: "f1" }, cals, "me")).toEqual(["fam"]);
    expect(calendarsForList({ family_id: null }, cals, "me")).toEqual(["me"]);
    expect(calendarsForList(null, cals, "me")).toEqual(["me"]);
    expect(calendarsForList({ family_id: "other" }, cals, "me")).toEqual(["me"]);
  });

  it("counts open top-level to-dos per list", () => {
    const t = (list_id: string | null, over: Record<string, unknown> = {}) =>
      ({ list_id, is_task: true, parent_id: null, completed_at: null, ...over });
    const counts = openCountsByList(
      [t("clean"), t("clean"), t(null), t("gone"), t("clean", { completed_at: "x" }), t("clean", { parent_id: "p" }), t("yard", { is_task: false })],
      known,
    );
    expect(counts.get("clean")).toBe(2);
    expect(counts.get(MAIN_LIST)).toBe(2);
    expect(counts.get("yard")).toBeUndefined();
  });

  it("labels lists", () => {
    expect(listLabel({ name: "Cleaning", icon: "🧹" })).toBe("🧹 Cleaning");
    expect(listLabel({ name: "Yard", icon: null })).toBe("Yard");
    expect(listLabel(null)).toBe("To-dos");
  });
});
