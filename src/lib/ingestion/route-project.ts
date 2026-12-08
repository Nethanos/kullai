import "server-only";
import { getServiceDb } from "@/lib/db/client";
import { findProjectByGroup, linkGroupByCode } from "@/lib/db/projects";
import { extractLinkCode } from "@/lib/projects/link-code";

export type ProjectResolution =
  | { kind: "project"; projectId: string }
  | { kind: "linked"; projectId: string }
  | { kind: "skip"; reason: "project_archived" | "unlinked_group" | "invalid_code" };

/**
 * Finds a message's project from its source group (1 group = 1 project).
 * Group without a project yet: if the message carries a valid `OBRA-XXXXXX` code,
 * the group is linked (and the message doesn't go on to the AI). Nothing is sent to the group.
 */
export async function resolveProject(groupJid: string, text: string | null): Promise<ProjectResolution> {
  const db = getServiceDb();
  const project = await findProjectByGroup(db, groupJid);
  if (project) {
    return project.status === "active"
      ? { kind: "project", projectId: project.id }
      : { kind: "skip", reason: "project_archived" };
  }

  const code = extractLinkCode(text);
  if (code === null) return { kind: "skip", reason: "unlinked_group" };

  const projectId = await linkGroupByCode(db, code, groupJid);
  return projectId ? { kind: "linked", projectId } : { kind: "skip", reason: "invalid_code" };
}
