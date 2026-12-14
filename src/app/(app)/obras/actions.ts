"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAppEnv } from "@/env";
import { planLimitMessage, projectWriteError } from "@/lib/billing/access";
import {
  ProjectInputSchema,
  acceptInvite,
  updateProject,
  createInvite,
  createProject,
  regenerateLinkCode,
  removeMember,
  revokeInvite,
  setAutoApproveTypes,
  setProjectStatus,
  type ProjectInput,
} from "@/lib/db/projects";
import { EVENT_TYPES } from "@/lib/extraction/constants";
import { parseDecimalInput } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";

export type ProjectActionState = { error: string | null; ok?: boolean };
export type InviteActionState = { error: string | null; link: string | null };

const IdSchema = z.uuid();

function field(form: FormData, key: string): string | null {
  const value = form.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

type ParsedProject = { ok: true; input: ProjectInput } | { ok: false; error: string };

function parseProjectForm(form: FormData): ParsedProject {
  const rawBudget = field(form, "planned_budget");
  const budget = rawBudget === null ? null : parseDecimalInput(rawBudget);
  if (rawBudget !== null && budget === null) {
    return { ok: false, error: "Orçamento inválido. Use apenas números, ex.: 150000,00." };
  }
  const parsed = ProjectInputSchema.safeParse({
    name: field(form, "name") ?? "",
    address: field(form, "address"),
    planned_budget: budget,
    start_date: field(form, "start_date"),
    expected_end_date: field(form, "expected_end_date"),
  });
  return parsed.success
    ? { ok: true, input: parsed.data }
    : { ok: false, error: parsed.error.issues[0]?.message ?? "Revise os dados da obra." };
}

function revalidateProject(projectId: string): void {
  revalidatePath("/obras");
  revalidatePath(`/obras/${projectId}`, "layout");
}

const NOT_ALLOWED = "Só o dono da obra pode fazer isso.";

export async function createProjectAction(_prev: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const parsed = parseProjectForm(form);
  if (!parsed.ok) return { error: parsed.error };

  let projectId: string;
  try {
    projectId = await createProject(db, parsed.input);
  } catch (error) {
    const message = planLimitMessage(error);
    if (message) return { error: message };
    throw error;
  }
  revalidatePath("/obras");
  redirect(`/obras/${projectId}/configuracoes`);
}

export async function updateProjectAction(_prev: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const projectId = IdSchema.safeParse(form.get("projectId"));
  if (!projectId.success) return { error: "Obra inválida." };
  const parsed = parseProjectForm(form);
  if (!parsed.ok) return { error: parsed.error };
  const blocked = await projectWriteError(db, projectId.data);
  if (blocked) return { error: blocked };

  const updated = await updateProject(db, projectId.data, parsed.input);
  revalidateProject(projectId.data);
  return updated ? { error: null, ok: true } : { error: NOT_ALLOWED };
}

export async function saveAutoApprovalAction(_prev: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const projectId = IdSchema.safeParse(form.get("projectId"));
  if (!projectId.success) return { error: "Obra inválida." };
  const types = z.array(z.enum(EVENT_TYPES)).safeParse(form.getAll("types"));
  if (!types.success) return { error: "Opção inválida. Atualize a página e tente de novo." };
  const blocked = await projectWriteError(db, projectId.data);
  if (blocked) return { error: blocked };

  const updated = await setAutoApproveTypes(db, projectId.data, types.data);
  revalidateProject(projectId.data);
  return updated ? { error: null, ok: true } : { error: NOT_ALLOWED };
}

export async function changeProjectStatusAction(projectId: string, status: "active" | "archived"): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const id = IdSchema.safeParse(projectId);
  if (!id.success) return { error: "Obra inválida." };
  // Archiving is always allowed (it is how an owner gets back under the plan limit);
  // reactivating needs a free slot, checked by the database.
  let updated: boolean;
  try {
    updated = await setProjectStatus(db, id.data, status);
  } catch (error) {
    const message = planLimitMessage(error);
    if (message) return { error: message };
    throw error;
  }
  revalidateProject(id.data);
  return updated ? { error: null, ok: true } : { error: NOT_ALLOWED };
}

export async function regenerateLinkCodeAction(projectId: string): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const id = IdSchema.safeParse(projectId);
  if (!id.success) return { error: "Obra inválida." };
  const blocked = await projectWriteError(db, id.data);
  if (blocked) return { error: blocked };
  try {
    await regenerateLinkCode(db, id.data);
  } catch {
    return { error: NOT_ALLOWED };
  }
  revalidateProject(id.data);
  return { error: null, ok: true };
}

export async function createInviteAction(_prev: InviteActionState, form: FormData): Promise<InviteActionState> {
  const { db } = await requireUser();
  const projectId = IdSchema.safeParse(form.get("projectId"));
  if (!projectId.success) return { error: "Obra inválida.", link: null };
  const blocked = await projectWriteError(db, projectId.data);
  if (blocked) return { error: blocked, link: null };
  try {
    const token = await createInvite(db, projectId.data);
    revalidateProject(projectId.data);
    return { error: null, link: `${getAppEnv().SITE_URL}/convite/${token}` };
  } catch {
    return { error: NOT_ALLOWED, link: null };
  }
}

export async function revokeInviteAction(projectId: string, inviteId: string): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const ids = z.object({ projectId: IdSchema, inviteId: IdSchema }).safeParse({ projectId, inviteId });
  if (!ids.success) return { error: "Convite inválido." };
  const removed = await revokeInvite(db, ids.data.projectId, ids.data.inviteId);
  revalidateProject(ids.data.projectId);
  return removed ? { error: null, ok: true } : { error: NOT_ALLOWED };
}

export async function removeMemberAction(projectId: string, userId: string): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const ids = z.object({ projectId: IdSchema, userId: IdSchema }).safeParse({ projectId, userId });
  if (!ids.success) return { error: "Membro inválido." };
  const removed = await removeMember(db, ids.data.projectId, ids.data.userId);
  revalidateProject(ids.data.projectId);
  return removed ? { error: null, ok: true } : { error: NOT_ALLOWED };
}

export async function leaveProjectAction(projectId: string): Promise<ProjectActionState> {
  const { db, user } = await requireUser();
  const id = IdSchema.safeParse(projectId);
  if (!id.success) return { error: "Obra inválida." };
  const removed = await removeMember(db, id.data, user.id);
  if (!removed) return { error: "O dono não pode sair da própria obra." };
  revalidatePath("/obras");
  redirect("/obras");
}

const INVITE_ERROR = {
  invite_invalid: "Este convite não existe. Peça um novo link ao dono da obra.",
  invite_used: "Este convite já foi usado por outra pessoa. Peça um novo link ao dono da obra.",
  invite_expired: "Este convite expirou. Peça um novo link ao dono da obra.",
} as const;

export async function acceptInviteAction(_prev: ProjectActionState, form: FormData): Promise<ProjectActionState> {
  const { db } = await requireUser();
  const token = field(form, "token");
  if (token === null) return { error: INVITE_ERROR.invite_invalid };

  const result = await acceptInvite(db, token);
  if (!result.ok) return { error: INVITE_ERROR[result.reason] };

  revalidatePath("/obras");
  redirect(`/obras/${result.projectId}`);
}
