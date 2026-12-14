import Link from "next/link";
import { Suspense } from "react";
import { AppMark } from "@/components/app-mark";
import { SidebarAccountLink, SidebarLinks } from "@/components/bottom-nav";
import { LogoutButton } from "@/components/page-header";
import { getMyProjects } from "@/lib/projects/context";

/**
 * Desktop shell for every `/obras` screen: a fixed sidebar from `lg` (project list, the
 * open project's sections, sign out). Below `lg` it is hidden and each screen keeps its
 * phone layout, with the project tabs at the bottom.
 */
export default function ProjectsShellLayout({ children }: LayoutProps<"/obras">) {
  return (
    <div className="lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-linha px-3 py-5 lg:flex">
        <Link href="/obras" className="flex items-center gap-2.5 rounded-md px-2 py-1">
          <AppMark className="size-8" />
          <span className="wide text-lg font-bold tracking-tight">kullAi</span>
        </Link>
        {/* The links read the URL (`usePathname`): outside Suspense they would make every page dynamic. */}
        <Suspense fallback={<div className="mt-6" />}>
          <SidebarNav />
        </Suspense>
        <div className="mt-auto space-y-0.5 border-t border-linha pt-3">
          <Suspense fallback={null}>
            <SidebarAccountLink />
          </Suspense>
          <LogoutButton labeled />
        </div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Loads the projects for the picker at the top of the sidebar. */
async function SidebarNav() {
  const projects = await getMyProjects();
  return (
    <SidebarLinks
      projects={projects.map((p) => ({ id: p.id, name: p.name, address: p.address, archived: p.status === "archived" }))}
    />
  );
}
