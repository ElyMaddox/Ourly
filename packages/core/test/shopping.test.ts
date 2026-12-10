import { describe, expect, it } from "vitest";
import {
  findDuplicate,
  groupShoppingList,
  guessCategory,
  parseShoppingEntry,
  parseShoppingInput,
  sameShoppingItem,
  shoppingListText,
  shoppingSuggestions,
  type ShoppingItem,
} from "../src";

let n = 0;
function item(over: Partial<ShoppingItem> = {}): ShoppingItem {
  n++;
  return {
    id: `i${n}`,
    family_id: "f1",
    user_id: "u1",
    name: "Milk",
    quantity: null,
    category: "Dairy & Eggs",
    notes: null,
    checked: false,
    checked_at: null,
    checked_by: null,
    created_at: `2026-12-10T00:00:${String(n % 60).padStart(2, "0")}Z`,
    updated_at: "2026-12-10T00:00:00Z",
    ...over,
  };
}

describe("guessCategory", () => {
  it.each([
    ["Bananas", "Produce"],
    ["bell pepper", "Produce"],
    ["Strawberries", "Produce"],
    ["Eggs", "Dairy & Eggs"],
    ["peanut butter", "Pantry"],
    ["ice cream", "Frozen"],
    ["rice", "Pantry"],
    ["chicken broth", "Pantry"],
    ["Chicken breast", "Meat & Seafood"],
    ["hot dog buns", "Bakery"],
    ["orange juice", "Drinks"],
    ["Paper towels", "Household"],
    ["toothpaste", "Personal Care"],
    ["Diapers", "Baby"],
    ["cat litter", "Pets"],
    ["birthday card", "Other"],
  ])("%s -> %s", (name, cat) => {
    expect(guessCategory(name)).toBe(cat);
  });
});

describe("parseShoppingEntry", () => {
  it("reads a leading amount and unit", () => {
    expect(parseShoppingEntry("2 lbs chicken breast")).toEqual({ name: "chicken breast", quantity: "2 lbs" });
    expect(parseShoppingEntry("1 gallon of milk")).toEqual({ name: "milk", quantity: "1 gallon" });
  });
  it("reads a bare leading number", () => {
    expect(parseShoppingEntry("3 avocados")).toEqual({ name: "avocados", quantity: "3" });
  });
  it("reads x2 and parentheses", () => {
    expect(parseShoppingEntry("milk x2")).toEqual({ name: "milk", quantity: "2" });
    expect(parseShoppingEntry("2x bread")).toEqual({ name: "bread", quantity: "2" });
    expect(parseShoppingEntry("eggs (dozen)")).toEqual({ name: "eggs", quantity: "dozen" });
  });
  it("leaves plain names alone", () => {
    expect(parseShoppingEntry("  Greek yogurt ")).toEqual({ name: "Greek yogurt", quantity: null });
    expect(parseShoppingEntry("7up")).toEqual({ name: "7up", quantity: null });
  });
});

describe("parseShoppingInput", () => {
  it("splits on commas and new lines and guesses aisles", () => {
    expect(parseShoppingInput("milk, 2 bananas\nbread;")).toEqual([
      { name: "milk", quantity: null, category: "Dairy & Eggs" },
      { name: "bananas", quantity: "2", category: "Produce" },
      { name: "bread", quantity: null, category: "Bakery" },
    ]);
  });
  it("ignores empty input", () => {
    expect(parseShoppingInput(" , \n ")).toEqual([]);
  });
});

describe("duplicates", () => {
  it("treats plural and case as the same item", () => {
    expect(sameShoppingItem("Eggs", "egg")).toBe(true);
    expect(sameShoppingItem("Berries", "berry")).toBe(true);
    expect(sameShoppingItem("milk", "oat milk")).toBe(false);
  });
  it("only flags unchecked items", () => {
    const list = [item({ name: "Eggs", checked: true }), item({ name: "Bread" })];
    expect(findDuplicate(list, "egg")).toBeUndefined();
    expect(findDuplicate(list, "bread")?.name).toBe("Bread");
  });
});

describe("groupShoppingList", () => {
  it("orders aisles like a store walk and puts checked items apart", () => {
    const list = [
      item({ name: "Soap", category: "Personal Care" }),
      item({ name: "zucchini", category: "Produce" }),
      item({ name: "Apples", category: "Produce" }),
      item({ name: "Candles", category: "Party" }),
      item({ name: "Tape", category: "Other" }),
      item({ name: "Milk", checked: true, checked_at: "2026-12-09T10:00:00Z" }),
      item({ name: "Eggs", checked: true, checked_at: "2026-12-09T12:00:00Z" }),
    ];
    const { groups, checked } = groupShoppingList(list);
    expect(groups.map((g) => g.category)).toEqual(["Produce", "Personal Care", "Party", "Other"]);
    expect(groups[0]!.items.map((i) => i.name)).toEqual(["Apples", "zucchini"]);
    expect(checked.map((i) => i.name)).toEqual(["Eggs", "Milk"]);
  });
});

describe("shoppingSuggestions", () => {
  it("suggests past purchases, most bought first, skipping what is on the list", () => {
    const list = [
      item({ name: "Bread", checked: true }),
      item({ name: "Bananas", checked: true }),
      item({ name: "bananas", checked: true }),
      item({ name: "Basil", checked: true }),
      item({ name: "Basil" }),
      item({ name: "Cabbage", checked: true }),
    ];
    expect(shoppingSuggestions(list, "ba")).toEqual(["Bananas", "Cabbage"]);
    expect(shoppingSuggestions(list, "")).toEqual([]);
  });
});

describe("shoppingListText", () => {
  it("prints unchecked items by aisle", () => {
    const list = [
      item({ name: "Apples", category: "Produce", quantity: "6" }),
      item({ name: "Milk", category: "Dairy & Eggs" }),
      item({ name: "Bread", category: "Bakery", checked: true }),
    ];
    expect(shoppingListText(list)).toBe("Produce:\n- Apples (6)\n\nDairy & Eggs:\n- Milk");
  });
});
