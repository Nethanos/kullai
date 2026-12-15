import "server-only";
import { getProjectAccess } from "@/lib/billing/access";
import { getServiceDb } from "@/lib/db/client";
import { findProjectByGroup, linkGroupByCode } from "@/lib/db/projects";
import { extractLinkCode } from "@/lib/projects/link-code";

export type ProjectResolution =
  | { kind: "project"; projectId: string }
  | { kind: "linked"; projectId: string }
  | { kind: "skip"; reason: "project_archived" | "billing_read_only" | "unlinked_group" | "invalid_code" };

/**
 * Finds a message's project from its source group (1 group = 1 project).
 * Group without a project yet: if the message carries a valid `OBRA-XXXXXX` code,
 * the group is linked (and the message doesn't go on to the AI). Nothing is sent to the group.
 * A project in read-only (its owner's trial ended or the subscription is not paid) records
 * nothing: the message is skipped before reaching the AI.
 */
export async function resolveProject(groupJid: string, text: string | null): Promise<ProjectResolution> {
  const db = getServiceDb();
  const project = await findProjectByGroup(db, groupJid);
  if (project) {
    if (project.status !== "active") return { kind: "skip", reason: "project_archived" };
    const access = await getProjectAccess(db, project.id);
    if (access !== null && !access.can_write) return { kind: "skip", reason: "billing_read_only" };
    return { kind: "project", projectId: project.id };
  }

  const code = extractLinkCode(text);
  if (code === null) return { kind: "skip", reason: "unlinked_group" };

  const projectId = await linkGroupByCode(db, code, groupJid);
  return projectId ? { kind: "linked", projectId } : { kind: "skip", reason: "invalid_code" };
}
