import "server-only";
import { z } from "zod";
import type { ListApplication, CurrentMaterial } from "@/lib/materials/diff";
import type { PendingItem } from "@/lib/extraction/expense-items";
import type { Db } from "./client";
import { dbFail } from "./events";

/**
 * Repository for `materials` and `expense_materials`. Same pattern as `events.ts`:
 * the UI uses the user client (RLS); ingestion uses the service role only to read pending items.
 */

const numberOrNull = z.union([z.number(), z.string()]).nullable().transform((value) => (value === null ? null : Number(value)));

const MaterialRowSchema = z.object({
  id: z.string().min(1),
  project_id: z.string().min(1),
  match_key: z.string(),
  section: z.string().nullable(),
  description: z.string(),
  unit: z.string().nullable(),
  quantity: numberOrNull,
  unit_price: numberOrNull,
  planned_amount: numberOrNull,
  supplier: z.string().nullable(),
  purchased: z.boolean(),
  expense_materials: z.array(z.object({ event_id: z.string() })),
});

export type MaterialRow = Omit<z.infer<typeof MaterialRowSchema>, "expense_materials"> & {
  /** Approved expenses linked to the item. */
  expenseIds: string[];
};

const COLUMNS =
  "id, project_id, match_key, section, description, unit, quantity, unit_price, planned_amount, supplier, purchased, expense_materials(event_id)";

const MAX_ITEMS = 3000;

export async function listMaterials(db: Db, projectId: string): Promise<MaterialRow[]> {
  const { data, error } = await db
    .from("materials")
    .select(COLUMNS)
    .eq("project_id", projectId)
    .order("section", { ascending: true, nullsFirst: false })
    .order("description", { ascending: true })
    .limit(MAX_ITEMS);
  if (error) dbFail("listMaterials", error);
  const rows: MaterialRow[] = [];
  for (const row of data) {
    const parsed = MaterialRowSchema.safeParse(row);
    if (!parsed.success) {
      console.error("[materials] row outside the contract omitted", z.prettifyError(parsed.error));
      continue;
    }
    const { expense_materials, ...material } = parsed.data;
    rows.push({ ...material, expenseIds: expense_materials.map((link) => link.event_id) });
  }
  return rows;
}

export function toCurrentMaterial(material: MaterialRow): CurrentMaterial {
  return {
    id: material.id,
    match_key: material.match_key,
    section: material.section,
    description: material.description,
    unit: material.unit,
    quantity: material.quantity,
    unit_price: material.unit_price,
    planned_amount: material.planned_amount,
    supplier: material.supplier,
    purchased: material.purchased,
    linked_to_expense: material.expenseIds.length > 0,
  };
}

/** Applies the accepted changes of a list proposal and approves the event (transactional RPC). */
export async function applyMaterialsList(db: Db, eventId: string, application: ListApplication): Promise<boolean> {
  const { error } = await db.rpc("apply_materials_list", {
    p_event: eventId,
    p_new: application.new,
    p_changed: application.changed,
    p_remove: application.remove,
  });
  if (error) {
    if (error.message.includes("event_unavailable")) return false;
    dbFail("applyMaterialsList", error);
  }
  return true;
}

export async function setMaterialPurchased(db: Db, projectId: string, id: string, purchased: boolean): Promise<boolean> {
  const { data, error } = await db
    .from("materials")
    .update({ purchased })
    .eq("id", id)
    .eq("project_id", projectId)
    .select("id");
  if (error) dbFail("setMaterialPurchased", error);
  return data.length > 0;
}

/** Items not yet purchased, in the order they are numbered in the classifier prompt (service role). */
export async function listPendingItems(
  db: Db,
  projectId: string,
  limit: number,
): Promise<PendingItem[]> {
  const { data, error } = await db
    .from("materials")
    .select("id, description, quantity, unit")
    .eq("project_id", projectId)
    .eq("purchased", false)
    .order("section", { ascending: true, nullsFirst: false })
    .order("description", { ascending: true })
    .limit(limit);
  if (error) dbFail("listPendingItems", error);
  return data.map((row) => ({
    id: row.id,
    description: row.description,
    quantity: row.quantity === null ? null : Number(row.quantity),
    unit: row.unit,
  }));
}
