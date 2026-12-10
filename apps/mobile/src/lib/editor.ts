import type { FormTarget } from "@ourly/core";
import { router } from "expo-router";

/**
 * The item editor is a modal route. Targets carry whole objects (an item plus
 * the occurrence tapped), which don't fit in URL params, so they wait here
 * until the editor screen picks them up.
 */
let pending: FormTarget | null = null;

export function openEditor(target: FormTarget) {
  pending = target;
  router.push("/item");
}

/** The target for the editor being opened. Not cleared on read, so a re-run initializer gets the same one. */
export function takeEditorTarget(): FormTarget {
  return pending ?? { mode: "create" };
}
