"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  approveEvent,
  approveExpense,
  discardEvent,
  getPendingReview,
  setTaskDone,
  type EventRow,
} from "@/lib/db/events";
import { applyMaterialsList, listMaterials, toCurrentMaterial } from "@/lib/db/materials";
import { selectedApplication, diffList } from "@/lib/materials/diff";
import { DailyLogSchema, ExpenseSchema, TaskSchema, type ExtractedEvent } from "@/lib/extraction/schema";
import { parseDecimalInput } from "@/lib/format";
import { projectWriteError } from "@/lib/billing/access";
import { requireUser } from "@/lib/supabase/server";

export type ActionState = { error: string | null };

const IdSchema = z.uuid();

const FIELD_LABELS: Record<string, string> = {
  title: "Título",
  assignee: "Responsável",
  due_date: "Prazo",
  affected_stage: "Etapa travada",
  description: "Descrição",
  total_amount: "Valor",
  category: "Categoria",
  payee: "Fornecedor",
  paid_on: "Data do pagamento",
  area: "Ambiente",
  progress: "Avanço",
  crew: "Equipe",
};

function field(form: FormData, key: string): string | null {
  const value = form.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function describeIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  const key = typeof issue?.path[0] === "string" ? issue.path[0] : "";
  const label = FIELD_LABELS[key] ?? "um dos campos";
  return `Revise ${label}: valor ausente ou inválido.`;
}

type EditableEvent = Exclude<ExtractedEvent, { event_type: "materials_list" }>;
type BuildResult = { ok: true; event: EditableEvent } | { ok: false; error: string };

/** Ids (uuid) from a repeated form field, without duplicates. */
function formUuids(form: FormData, key: string): string[] {
  const values = form.getAll(key).filter((value): value is string => typeof value === "string");
  return [...new Set(values.filter((value) => IdSchema.safeParse(value).success))];
}

/** Builds the edited data from the form. The type comes from the database, never from the client. */
function buildEditedEvent(current: Exclude<EventRow, { event_type: "materials_list" }>, form: FormData): BuildResult {
  switch (current.event_type) {
    case "task": {
      const blocksStage = form.get("blocks_stage") === "on";
      const parsed = TaskSchema.safeParse({
        title: field(form, "title"),
        assignee: field(form, "assignee") ?? "Não definido",
        due_date: field(form, "due_date"),
        blocks_stage: blocksStage,
        affected_stage: blocksStage ? field(form, "affected_stage") : null,
      });
      return parsed.success
        ? { ok: true, event: { event_type: "task", data: parsed.data } }
        : { ok: false, error: describeIssue(parsed.error) };
    }
    case "expense": {
      const rawAmount = field(form, "total_amount");
      const parsed = ExpenseSchema.safeParse({
        description: field(form, "description"),
        total_amount: rawAmount === null ? null : parseDecimalInput(rawAmount),
        category: field(form, "category"),
        payee: field(form, "payee"),
        paid_on: field(form, "paid_on"),
        suggested_material_ids: formUuids(form, "materialIds"),
      });
      return parsed.success
        ? { ok: true, event: { event_type: "expense", data: parsed.data } }
        : { ok: false, error: describeIssue(parsed.error) };
    }
    case "daily_log": {
      const parsed = DailyLogSchema.safeParse({
        area: field(form, "area"),
        progress: field(form, "progress"),
        crew: field(form, "crew"),
      });
      return parsed.success
        ? { ok: true, event: { event_type: "daily_log", data: parsed.data } }
        : { ok: false, error: describeIssue(parsed.error) };
    }
  }
}

function revalidateProject(projectId: string): void {
  revalidatePath(`/obras/${projectId}`, "layout");
  revalidatePath("/obras");
}

const ALREADY_REVIEWED = "Este evento já foi revisado. Atualize a lista.";

function parseIds(form: FormData): { projectId: string; id: string } | null {
  const parsed = z
    .object({ projectId: IdSchema, id: IdSchema })
    .safeParse({ projectId: form.get("projectId"), id: form.get("id") });
  return parsed.success ? parsed.data : null;
}

export async function approveEventAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireUser();
  const ids = parseIds(form);
  if (ids === null) return { error: "Evento inválido." };
  const blocked = await projectWriteError(db, ids.projectId);
  if (blocked) return { error: blocked };

  // RLS: only returns the event if the user is a member of the project.
  const current = await getPendingReview(db, ids.projectId, ids.id);
  if (current === null) {
    revalidateProject(ids.projectId);
    return { error: ALREADY_REVIEWED };
  }

  if (current.event_type === "materials_list") {
    // The diff is recomputed here against the current list; the client only sends the accepted changes.
    const materials = await listMaterials(db, ids.projectId);
    const diff = diffList(materials.map(toCurrentMaterial), current.extracted_data.items);
    const accepted = new Set(form.getAll("accept").filter((value): value is string => typeof value === "string"));
    const updated = await applyMaterialsList(db, ids.id, selectedApplication(diff, accepted));
    revalidateProject(ids.projectId);
    return { error: updated ? null : ALREADY_REVIEWED };
  }

  const built = buildEditedEvent(current, form);
  if (!built.ok) return { error: built.error };

  if (built.event.event_type === "expense") {
    // Only items from the project itself (the expense_materials policy also blocks the others).
    const projectMaterialIds = new Set((await listMaterials(db, ids.projectId)).map((material) => material.id));
    const materialIds = built.event.data.suggested_material_ids.filter((id) => projectMaterialIds.has(id));
    const updated = await approveExpense(db, ids.id, { ...built.event.data, suggested_material_ids: materialIds }, materialIds);
    revalidateProject(ids.projectId);
    return { error: updated ? null : ALREADY_REVIEWED };
  }

  const updated = await approveEvent(db, ids.projectId, ids.id, built.event);
  revalidateProject(ids.projectId);
  return { error: updated ? null : ALREADY_REVIEWED };
}

export async function discardEventAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireUser();
  const ids = parseIds(form);
  if (ids === null) return { error: "Evento inválido." };
  const blocked = await projectWriteError(db, ids.projectId);
  if (blocked) return { error: blocked };

  const updated = await discardEvent(db, ids.projectId, ids.id);
  revalidateProject(ids.projectId);
  return { error: updated ? null : ALREADY_REVIEWED };
}

export async function toggleDoneAction(projectId: string, id: string, done: boolean): Promise<ActionState> {
  const { db } = await requireUser();
  const ids = z.object({ projectId: IdSchema, id: IdSchema }).safeParse({ projectId, id });
  if (!ids.success) return { error: "Pendência inválida." };
  const blocked = await projectWriteError(db, ids.data.projectId);
  if (blocked) return { error: blocked };

  const updated = await setTaskDone(db, ids.data.projectId, ids.data.id, done);
  revalidatePath(`/obras/${ids.data.projectId}/gargalos`);
  return { error: updated ? null : "Pendência não encontrada." };
}
