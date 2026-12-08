import "server-only";
import type { Db } from "@/lib/db/client";
import { approveEvent, approveExpense, type InsertedEvent } from "@/lib/db/events";
import { applyMaterialsList, listMaterials, toCurrentMaterial } from "@/lib/db/materials";
import type { ActionableEventType } from "@/lib/extraction/constants";
import { fullApplication, diffList } from "@/lib/materials/diff";

/**
 * Approves, without going through Triage, the just-written events whose type the project marked
 * as automatic. Does the same as the Approve button with the AI's data: an expense links the
 * suggested items; a list applies all changes (purchased items never get removed).
 * One by one and in order, because expenses and lists touch the same materials. If an
 * approval fails, the event stays `pending_review` and shows up in Triage.
 * Returns the approved types.
 */
export async function autoApprove(
  db: Db,
  projectId: string,
  inserted: readonly InsertedEvent[],
  autoTypes: ReadonlySet<ActionableEventType>,
): Promise<ActionableEventType[]> {
  const approved: ActionableEventType[] = [];
  for (const { id, event } of inserted) {
    if (!autoTypes.has(event.event_type)) continue;
    try {
      let ok: boolean;
      switch (event.event_type) {
        case "expense":
          ok = await approveExpense(db, id, event.data, event.data.suggested_material_ids);
          break;
        case "materials_list": {
          const materials = await listMaterials(db, projectId);
          const diff = diffList(materials.map(toCurrentMaterial), event.data.items);
          ok = await applyMaterialsList(db, id, fullApplication(diff));
          break;
        }
        case "task":
        case "daily_log":
          ok = await approveEvent(db, projectId, id, event);
          break;
      }
      if (ok) approved.push(event.event_type);
    } catch (error) {
      console.warn(`[auto-approval] ${event.event_type} ${id} left in Triage`, error);
    }
  }
  return approved;
}
