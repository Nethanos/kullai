import Link from "next/link";
import { Suspense } from "react";
import { Archive, ChevronLeft, MessageCircleWarning, Settings } from "lucide-react";
import { ProjectBillingNotice } from "@/components/billing-notice";
import { BottomNav } from "@/components/bottom-nav";
import { ProjectSwitcher } from "@/components/project-switcher";
import { LogoutButton } from "@/components/page-header";
import { formatShortDate } from "@/lib/format";
import { getMyProjects, getProjectContext } from "@/lib/projects/context";

type Params = LayoutProps<"/obras/[projectId]">["params"];

/**
 * Phone first: one column with the tabs at the bottom. From `lg` (desktop) the sections
 * live in the sidebar of `obras/layout.tsx` and the content widens; each page lays
 * itself out in columns.
 */
export default function ProjectLayout({ children, params }: LayoutProps<"/obras/[projectId]">) {
  return (
    <>
      <div className="mx-auto w-full max-w-md pb-[calc(5rem+env(safe-area-inset-bottom))] sm:max-w-xl lg:max-w-6xl lg:px-6 lg:pb-16">
        <Suspense fallback={<div className="h-32" aria-hidden />}>
          <ProjectHeader params={params} />
        </Suspense>
        {children}
      </div>

      <Suspense fallback={null}>
        <ProjectNav params={params} />
      </Suspense>
    </>
  );
}

async function ProjectNav({ params }: { params: Params }) {
  const { projectId } = await params;
  return <BottomNav projectId={projectId} />;
}

async function ProjectHeader({ params }: { params: Params }) {
  const { projectId } = await params;
  const [{ db, project }, projects] = await Promise.all([getProjectContext(projectId), getMyProjects()]);
  const options = projects.map((p) => ({ id: p.id, name: p.name, address: p.address, archived: p.status === "archived" }));

  return (
    <header className="px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3 lg:pt-8 lg:pb-0">
      {/* On desktop these shortcuts live in the sidebar. */}
      <div className="-mx-2 flex items-center gap-1 lg:hidden">
        <Link
          href="/obras"
          className="mr-auto inline-flex items-center gap-1 rounded-md py-2 pr-3 pl-1 text-sm font-medium text-lapis hover:bg-papel hover:text-grafite"
        >
          <ChevronLeft className="size-5" aria-hidden />
          Todas as obras
        </Link>
        <Link
          href={`/obras/${project.id}/configuracoes`}
          className="rounded-md p-2 text-lapis hover:bg-papel hover:text-grafite"
          aria-label="Configurações da obra"
          title="Configurações da obra"
        >
          <Settings className="size-5" aria-hidden />
        </Link>
        <LogoutButton />
      </div>

      {/* On desktop the project (name, address, picker) is the card at the top of the sidebar. */}
      <div className="mt-2 lg:hidden">
        <ProjectSwitcher projects={options} currentId={project.id} />
      </div>

      <div className="mt-1 flex gap-x-4 text-sm text-lapis lg:hidden">
        {project.address ? <span className="min-w-0 truncate">{project.address}</span> : null}
        {project.expected_end_date ? (
          <span className="shrink-0">Entrega {formatShortDate(project.expected_end_date)}</span>
        ) : null}
      </div>

      {project.status === "archived" ? (
        <p className="mt-3 flex items-center gap-2 rounded-md bg-concreto px-3 py-2 text-sm text-grafite ring-1 ring-linha lg:mt-0 lg:mb-2 lg:w-fit">
          <Archive className="size-4 shrink-0" aria-hidden />
          Obra arquivada: mensagens do grupo não são mais registradas.
        </p>
      ) : project.whatsapp_group_jid === null ? (
        <Link
          href={`/obras/${project.id}/configuracoes#whatsapp`}
          className="mt-3 flex items-center gap-2 rounded-md bg-trena-claro px-3 py-2 text-sm font-medium text-trena lg:mt-0 lg:mb-2 lg:w-fit"
        >
          <MessageCircleWarning className="size-4 shrink-0" aria-hidden />
          Grupo do WhatsApp ainda não vinculado. Vincular agora
        </Link>
      ) : null}

      {/* Billing: read-only (owner and members) or the owner's trial about to end. */}
      <Suspense fallback={null}>
        <ProjectBillingNotice db={db} projectId={project.id} className="mt-3 lg:mt-0 lg:mb-2" />
      </Suspense>
    </header>
  );
}
