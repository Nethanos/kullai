import "server-only";
import { z } from "zod";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { EVENT_TYPES, type ActionableEventType } from "@/lib/extraction/constants";
import type { Db } from "./client";
import { dbFail } from "./events";

export const PROJECT_STATUSES = ["active", "archived"] as const;
export const ROLES = ["owner", "member"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type Role = (typeof ROLES)[number];

const PROJECT_COLUMNS =
  "id, created_at, created_by, name, address, planned_budget, start_date, expected_end_date, status, whatsapp_group_jid, link_code, auto_approve_types";

export const ProjectRowSchema = z.object({
  id: z.string().min(1),
  created_at: z.string(),
  created_by: z.string().nullable(),
  name: z.string(),
  address: z.string().nullable(),
  planned_budget: z.coerce.number().nullable(),
  start_date: z.string().nullable(),
  expected_end_date: z.string().nullable(),
  status: z.enum(PROJECT_STATUSES),
  whatsapp_group_jid: z.string().nullable(),
  link_code: z.string().nullable(),
  auto_approve_types: z.array(z.enum(EVENT_TYPES)),
});

export type ProjectRow = z.infer<typeof ProjectRowSchema>;
export type ProjectWithRole = ProjectRow & { role: Role };

const MembershipSchema = z.object({
  role: z.enum(ROLES),
  projects: ProjectRowSchema,
});

function parseMembership(row: unknown): ProjectWithRole | null {
  const parsed = MembershipSchema.safeParse(row);
  if (!parsed.success) {
    console.error("[projects] row outside the contract omitted", z.prettifyError(parsed.error));
    return null;
  }
  return { ...parsed.data.projects, role: parsed.data.role };
}

// ---------------------------------------------------------------------------
// Reads (UI; RLS restricts to the user's projects)
// ---------------------------------------------------------------------------

export async function listMyProjects(db: Db, userId: string): Promise<ProjectWithRole[]> {
  const { data, error } = await db
    .from("project_members")
    .select(`role, projects (${PROJECT_COLUMNS})`)
    .eq("user_id", userId);
  if (error) dbFail("listMyProjects", error);
  return data
    .map(parseMembership)
    .filter((project): project is ProjectWithRole => project !== null)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Project + the user's role, or `null` if it does not exist or they are not a member. */
export async function getUserProject(db: Db, projectId: string, userId: string): Promise<ProjectWithRole | null> {
  const { data, error } = await db
    .from("project_members")
    .select(`role, projects (${PROJECT_COLUMNS})`)
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .limit(1);
  if (error) dbFail("getUserProject", error);
  const first = data[0];
  return first === undefined ? null : parseMembership(first);
}

const MemberSchema = z.object({
  user_id: z.string(),
  role: z.enum(ROLES),
  created_at: z.string(),
  profiles: z.object({ email: z.string(), name: z.string().nullable() }).nullable(),
});

export interface Member {
  userId: string;
  role: Role;
  email: string;
  name: string | null;
  since: string;
}

export async function listMembers(db: Db, projectId: string): Promise<Member[]> {
  const { data, error } = await db
    .from("project_members")
    .select("user_id, role, created_at, profiles (email, name)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });
  if (error) dbFail("listMembers", error);
  const members: Member[] = [];
  for (const row of data) {
    const parsed = MemberSchema.safeParse(row);
    if (!parsed.success) continue;
    members.push({
      userId: parsed.data.user_id,
      role: parsed.data.role,
      email: parsed.data.profiles?.email ?? "",
      name: parsed.data.profiles?.name ?? null,
      since: parsed.data.created_at,
    });
  }
  return members;
}

export interface PendingInvite {
  id: string;
  createdAt: string;
  expiresAt: string;
}

export async function listPendingInvites(db: Db, projectId: string): Promise<PendingInvite[]> {
  const { data, error } = await db
    .from("project_invites")
    .select("id, created_at, expires_at")
    .eq("project_id", projectId)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) dbFail("listPendingInvites", error);
  return data.map((row) => ({ id: row.id, createdAt: row.created_at, expiresAt: row.expires_at }));
}

// ---------------------------------------------------------------------------
// Mutations (UI)
// ---------------------------------------------------------------------------

export const ProjectInputSchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome da obra").max(120, "Nome muito longo"),
    address: z.string().trim().max(240, "Endereço muito longo").nullable(),
    planned_budget: z.number().finite().nonnegative("Orçamento não pode ser negativo").nullable(),
    start_date: z.iso.date().nullable(),
    expected_end_date: z.iso.date().nullable(),
  })
  .refine(
    (project) => !project.start_date || !project.expected_end_date || project.expected_end_date >= project.start_date,
    { message: "A entrega prevista deve ser depois do início", path: ["expected_end_date"] },
  );

export type ProjectInput = z.infer<typeof ProjectInputSchema>;

export async function createProject(db: Db, input: ProjectInput): Promise<string> {
  const { data, error } = await db.from("projects").insert(input).select("id").single();
  if (error) dbFail("createProject", error);
  return data.id;
}

export async function updateProject(db: Db, projectId: string, input: ProjectInput): Promise<boolean> {
  const { data, error } = await db.from("projects").update(input).eq("id", projectId).select("id");
  if (error) dbFail("updateProject", error);
  return data.length > 0;
}

export async function setProjectStatus(db: Db, projectId: string, status: ProjectStatus): Promise<boolean> {
  const { data, error } = await db.from("projects").update({ status }).eq("id", projectId).select("id");
  if (error) dbFail("setProjectStatus", error);
  return data.length > 0;
}

/** Types approved without going through Triage. Owner only (policy `projects_update`). */
export async function setAutoApproveTypes(
  db: Db,
  projectId: string,
  types: readonly ActionableEventType[],
): Promise<boolean> {
  const { data, error } = await db
    .from("projects")
    .update({ auto_approve_types: [...new Set(types)] })
    .eq("id", projectId)
    .select("id");
  if (error) dbFail("setAutoApproveTypes", error);
  return data.length > 0;
}

/** Read by ingestion (service role). A value outside the contract counts as no type. */
export async function getAutoApproveTypes(db: Db, projectId: string): Promise<ReadonlySet<ActionableEventType>> {
  const { data, error } = await db.from("projects").select("auto_approve_types").eq("id", projectId).limit(1);
  if (error) dbFail("getAutoApproveTypes", error);
  const parsed = z.array(z.enum(EVENT_TYPES)).safeParse(data[0]?.auto_approve_types);
  return new Set(parsed.success ? parsed.data : []);
}

/** Unlinks the current group (if any) and generates a new code. Owner only. */
export async function regenerateLinkCode(db: Db, projectId: string): Promise<string> {
  const { data, error } = await db.rpc("regenerate_link_code", { p_project: projectId });
  if (error) dbFail("regenerateLinkCode", error);
  return data;
}

export async function removeMember(db: Db, projectId: string, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("project_members")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .select("user_id");
  if (error) dbFail("removeMember", error);
  return data.length > 0;
}

/** Creates a single-use invite. Returns the plaintext token (it only exists at this moment). */
export async function createInvite(db: Db, projectId: string): Promise<string> {
  const token = randomToken();
  const { error } = await db.from("project_invites").insert({ project_id: projectId, token_hash: sha256Hex(token) });
  if (error) dbFail("createInvite", error);
  return token;
}

export async function revokeInvite(db: Db, projectId: string, inviteId: string): Promise<boolean> {
  const { data, error } = await db
    .from("project_invites")
    .delete()
    .eq("project_id", projectId)
    .eq("id", inviteId)
    .select("id");
  if (error) dbFail("revokeInvite", error);
  return data.length > 0;
}

export type InviteAcceptance =
  | { ok: true; projectId: string }
  | { ok: false; reason: "invite_invalid" | "invite_used" | "invite_expired" };

export async function acceptInvite(db: Db, token: string): Promise<InviteAcceptance> {
  const { data, error } = await db.rpc("accept_invite", { p_token: token });
  if (error) {
    for (const reason of ["invite_invalid", "invite_used", "invite_expired"] as const) {
      if (error.message.includes(reason)) return { ok: false, reason };
    }
    dbFail("acceptInvite", error);
  }
  return { ok: true, projectId: data };
}

// ---------------------------------------------------------------------------
// Ingestion (service role)
// ---------------------------------------------------------------------------

export async function findProjectByGroup(
  db: Db,
  groupJid: string,
): Promise<{ id: string; status: ProjectStatus } | null> {
  const { data, error } = await db
    .from("projects")
    .select("id, status")
    .eq("whatsapp_group_jid", groupJid)
    .limit(1);
  if (error) dbFail("findProjectByGroup", error);
  const parsed = z.object({ id: z.string(), status: z.enum(PROJECT_STATUSES) }).safeParse(data[0]);
  return parsed.success ? parsed.data : null;
}

/** Links the group to the active project that owns the code (if the code exists and the project has no group yet). */
export async function linkGroupByCode(db: Db, code: string, groupJid: string): Promise<string | null> {
  const { data, error } = await db
    .from("projects")
    .update({ whatsapp_group_jid: groupJid, link_code: null })
    .eq("link_code", code)
    .is("whatsapp_group_jid", null)
    .eq("status", "active")
    .select("id");
  if (error) {
    // 23505: the group is already linked to another project (race between two messages).
    if (error.code === "23505") return null;
    dbFail("linkGroupByCode", error);
  }
  return data[0]?.id ?? null;
}

export async function projectExists(db: Db, projectId: string): Promise<boolean> {
  const { data, error } = await db.from("projects").select("id").eq("id", projectId).limit(1);
  if (error) dbFail("projectExists", error);
  return data.length > 0;
}
