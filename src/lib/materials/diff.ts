import type { ListItem } from "@/lib/extraction/schema";
import { materialMatchKey, normalizeText } from "./match-key";

/**
 * Differences between the project's current materials list and a proposal (new spreadsheet).
 * Pure function: runs on the server when rendering Triage and again on approval (the client only
 * sends which keys to accept; the diff never comes from the client).
 */

export interface CurrentMaterial {
  id: string;
  match_key: string;
  section: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  unit_price: number | null;
  planned_amount: number | null;
  supplier: string | null;
  purchased: boolean;
  /** Linked to some expense (never removed). */
  linked_to_expense: boolean;
}

/** Proposed item, already with the match key and the `materials` column names. (type: serializable as Json in the RPC) */
export type ProposedMaterial = {
  match_key: string;
  section: string | null;
  description: string;
  unit: string | null;
  quantity: number | null;
  unit_price: number | null;
  planned_amount: number | null;
  supplier: string | null;
};

export type ComparedField = "quantity" | "unit_price" | "planned_amount" | "supplier";

export interface FieldChange {
  field: ComparedField;
  before: number | string | null;
  after: number | string | null;
}

export interface ListDiff {
  new: ProposedMaterial[];
  changed: { current: CurrentMaterial; proposed: ProposedMaterial; changes: FieldChange[] }[];
  /** `locked`: purchased or linked to an expense, stays in the list even if missing from the spreadsheet. */
  removed: { current: CurrentMaterial; locked: boolean }[];
  unchanged: CurrentMaterial[];
}

const sumOrNull = (a: number | null, b: number | null): number | null =>
  a === null || b === null ? null : Math.round((a + b) * 1000) / 1000;

/** Converts AI items into proposals, summing duplicates of the same key (same item repeated in the spreadsheet). */
export function mergeItems(items: readonly ListItem[]): ProposedMaterial[] {
  const byKey = new Map<string, ProposedMaterial>();
  for (const item of items) {
    const proposed: ProposedMaterial = {
      match_key: materialMatchKey(item),
      section: item.section,
      description: item.description,
      unit: item.unit,
      quantity: item.quantity,
      unit_price: item.unit_price,
      planned_amount: item.total_amount,
      supplier: item.supplier,
    };
    const existing = byKey.get(proposed.match_key);
    if (existing) {
      existing.quantity = sumOrNull(existing.quantity, proposed.quantity);
      existing.planned_amount = sumOrNull(existing.planned_amount, proposed.planned_amount);
      existing.unit_price ??= proposed.unit_price;
      existing.supplier ??= proposed.supplier;
    } else {
      byKey.set(proposed.match_key, proposed);
    }
  }
  return [...byKey.values()];
}

function numbersEqual(a: number | null, b: number | null, tolerance: number): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < tolerance;
}

function changes(current: CurrentMaterial, proposed: ProposedMaterial): FieldChange[] {
  const list: FieldChange[] = [];
  if (!numbersEqual(current.quantity, proposed.quantity, 0.0005)) {
    list.push({ field: "quantity", before: current.quantity, after: proposed.quantity });
  }
  if (!numbersEqual(current.unit_price, proposed.unit_price, 0.005)) {
    list.push({ field: "unit_price", before: current.unit_price, after: proposed.unit_price });
  }
  if (!numbersEqual(current.planned_amount, proposed.planned_amount, 0.005)) {
    list.push({ field: "planned_amount", before: current.planned_amount, after: proposed.planned_amount });
  }
  if ((current.supplier ?? "").trim().toLowerCase() !== (proposed.supplier ?? "").trim().toLowerCase()) {
    list.push({ field: "supplier", before: current.supplier, after: proposed.supplier });
  }
  return list;
}

/**
 * Same item (same key) spelled differently in the new spreadsheet, e.g. "ELÉTRICA" vs "Elétrica":
 * keeps the name, section and unit from the current list so as not to create duplicate sections or false changes.
 * A supplier missing from the new spreadsheet means "not provided", not "remove".
 */
function inheritFromCurrent(proposed: ProposedMaterial, current: CurrentMaterial): ProposedMaterial {
  return {
    ...proposed,
    section: current.section,
    description: current.description,
    unit: current.unit,
    supplier: proposed.supplier ?? current.supplier,
  };
}

export function diffList(currentItems: readonly CurrentMaterial[], items: readonly ListItem[]): ListDiff {
  const currentByKey = new Map(currentItems.map((material) => [material.match_key, material]));
  // Section spellings already used in the list, so new items land in the same section.
  const sections = new Map(
    currentItems.flatMap((material) =>
      material.section === null ? [] : [[normalizeText(material.section), material.section] as const],
    ),
  );
  const proposals = mergeItems(items).map((proposed) => {
    const current = currentByKey.get(proposed.match_key);
    if (current) return inheritFromCurrent(proposed, current);
    const section =
      proposed.section === null ? null : (sections.get(normalizeText(proposed.section)) ?? proposed.section);
    return { ...proposed, section };
  });
  const proposedKeys = new Set(proposals.map((item) => item.match_key));

  const diff: ListDiff = { new: [], changed: [], removed: [], unchanged: [] };
  for (const proposed of proposals) {
    const current = currentByKey.get(proposed.match_key);
    if (!current) {
      diff.new.push(proposed);
      continue;
    }
    const list = changes(current, proposed);
    if (list.length > 0) diff.changed.push({ current, proposed, changes: list });
    else diff.unchanged.push(current);
  }
  for (const current of currentItems) {
    if (!proposedKeys.has(current.match_key)) {
      diff.removed.push({ current, locked: current.purchased || current.linked_to_expense });
    }
  }
  return diff;
}

/** Selection key of each change in Triage (checkbox). */
export const newSelection = (matchKey: string) => `new:${matchKey}`;
export const changedSelection = (id: string) => `chg:${id}`;
export const removedSelection = (id: string) => `rm:${id}`;

export interface ListApplication {
  new: ProposedMaterial[];
  changed: (Omit<ProposedMaterial, "match_key"> & { id: string })[];
  remove: string[];
}

/** Only the changes accepted by the reviewer. Locked removals never go in. */
export function selectedApplication(diff: ListDiff, accepted: ReadonlySet<string>): ListApplication {
  return {
    new: diff.new.filter((item) => accepted.has(newSelection(item.match_key))),
    changed: diff.changed
      .filter(({ current }) => accepted.has(changedSelection(current.id)))
      .map(({ current, proposed }) => ({
        id: current.id,
        section: proposed.section,
        description: proposed.description,
        unit: proposed.unit,
        quantity: proposed.quantity,
        unit_price: proposed.unit_price,
        planned_amount: proposed.planned_amount,
        supplier: proposed.supplier,
      })),
    remove: diff.removed
      .filter(({ current, locked }) => !locked && accepted.has(removedSelection(current.id)))
      .map(({ current }) => current.id),
  };
}

/** All changes, as if the reviewer accepted everything (auto-approval). Locked removals never go in. */
export function fullApplication(diff: ListDiff): ListApplication {
  const all = new Set([
    ...diff.new.map((item) => newSelection(item.match_key)),
    ...diff.changed.map(({ current }) => changedSelection(current.id)),
    ...diff.removed.map(({ current }) => removedSelection(current.id)),
  ]);
  return selectedApplication(diff, all);
}
