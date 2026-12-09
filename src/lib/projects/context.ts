import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getUserProject, listMyProjects, type ProjectWithRole } from "@/lib/db/projects";
import type { Db } from "@/lib/db/client";
import { requireUser, type SessionUser } from "@/lib/supabase/server";
import { CURRENT_PROJECT_COOKIE } from "@/proxy";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ProjectContext {
  db: Db;
  user: SessionUser;
  project: ProjectWithRole;
}

/** User session, deduplicated per request. */
export const getSession = cache(requireUser);

/**
 * Project accessible to the logged-in user (deduplicated per request, shared
 * between layout and page). Nonexistent project or one from another customer → 404,
 * except when it is the remembered last project (cookie): the project was deleted or
 * the user lost access, so the cookie is cleared and the user goes to the project list
 * instead of landing on a 404 after every login.
 */
export const getProjectContext = cache(async (projectId: string): Promise<ProjectContext> => {
  if (!UUID.test(projectId)) notFound();
  const { db, user } = await getSession();
  const project = await getUserProject(db, projectId, user.id);
  if (project === null) {
    if ((await cookies()).get(CURRENT_PROJECT_COOKIE)?.value === projectId) redirect("/obras/esquecer");
    notFound();
  }
  return { db, user, project };
});

export const getMyProjects = cache(async (): Promise<ProjectWithRole[]> => {
  const { db, user } = await getSession();
  return listMyProjects(db, user.id);
});
