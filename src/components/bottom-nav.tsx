"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ProjectSwitcher, type ProjectOption } from "@/components/project-switcher";
import {
  ClipboardList,
  CreditCard,
  Ellipsis,
  FolderOpen,
  House,
  Inbox,
  LayoutGrid,
  NotebookPen,
  Settings,
  TriangleExclamationPoint,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

type Segment = "" | "/triagem" | "/gargalos" | "/materiais" | "/financeiro" | "/diario" | "/documentos" | "/configuracoes";

/**
 * Bar tabs. `ifRoom`: only shown when there is space (from 480 px); on narrow screens
 * it lives in the "Mais" sheet.
 */
const TABS: ReadonlyArray<{ segment: Segment; label: string; icon: LucideIcon; ifRoom: boolean }> = [
  { segment: "", label: "Resumo", icon: House, ifRoom: false },
  { segment: "/triagem", label: "Triagem", icon: Inbox, ifRoom: false },
  { segment: "/gargalos", label: "Gargalos", icon: TriangleExclamationPoint, ifRoom: true },
  { segment: "/materiais", label: "Materiais", icon: ClipboardList, ifRoom: false },
  { segment: "/financeiro", label: "Financeiro", icon: Wallet, ifRoom: false },
];

/** "Mais" sheet. `narrowOnly`: listed only while its tab is hidden. Settings is also behind the gear at the top. */
const MORE: ReadonlyArray<{ segment: Segment; label: string; description: string; icon: LucideIcon; narrowOnly?: boolean }> = [
  { segment: "/gargalos", label: "Gargalos", description: "Pendências e o que trava a obra", icon: TriangleExclamationPoint, narrowOnly: true },
  { segment: "/diario", label: "Diário", description: "Avanço da obra por dia", icon: NotebookPen },
  { segment: "/documentos", label: "Documentos", description: "Notas, comprovantes e arquivos", icon: FolderOpen },
  { segment: "/configuracoes", label: "Configurações", description: "Grupo, aprovação automática e acesso", icon: Settings },
];

const itemClass = "relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors";

/** `narrowOnly`: shown only below 480 px (the "Mais" tab when its section has no tab of its own there). */
function Indicator({ active, narrowOnly = false }: { active: boolean; narrowOnly?: boolean }) {
  return (
    <span
      aria-hidden
      className={`absolute inset-x-5 top-0 h-[3px] rounded-b ${active ? "bg-grafite" : "bg-transparent"} ${
        narrowOnly ? "min-[480px]:bg-transparent" : ""
      }`}
    />
  );
}

/** Every section, in the desktop sidebar (from `lg`), where they all fit. */
const SIDE: ReadonlyArray<{ segment: Segment; label: string; icon: LucideIcon }> = [
  { segment: "", label: "Resumo", icon: House },
  { segment: "/triagem", label: "Triagem", icon: Inbox },
  { segment: "/gargalos", label: "Gargalos", icon: TriangleExclamationPoint },
  { segment: "/diario", label: "Diário", icon: NotebookPen },
  { segment: "/materiais", label: "Materiais", icon: ClipboardList },
  { segment: "/financeiro", label: "Financeiro", icon: Wallet },
  { segment: "/documentos", label: "Documentos", icon: FolderOpen },
  { segment: "/configuracoes", label: "Configurações", icon: Settings },
];

function useIsActive(projectId: string) {
  const pathname = usePathname();
  const base = `/obras/${projectId}`;
  return (segment: Segment) => (segment === "" ? pathname === base : pathname.startsWith(`${base}${segment}`));
}

const sideItemClass = "relative flex items-center gap-3 rounded-md px-3 py-2 text-[15px] transition-colors";
/**
 * Current page: papel fill, semibold and (inside a project) a grafite bar. Hover only darkens the
 * text, with no fill, so a hovered item never looks selected.
 */
const sideItemState = (current: boolean) =>
  current ? "bg-papel font-semibold text-grafite" : "font-medium text-lapis hover:text-grafite";

/** `/obras/<uuid>/...` → `<uuid>`; `/obras` and `/obras/nova` → null. */
const PROJECT_PATH = /^\/obras\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;

/**
 * Desktop sidebar. With a project open: the project picker at the top (the context), its sections
 * under a left rule, then "Todas as obras". Elsewhere (`/obras`, `/obras/nova`): just "Todas as obras".
 */
export function SidebarLinks({ projects = [] }: { projects?: ReadonlyArray<ProjectOption> }) {
  const pathname = usePathname();
  const projectId = PROJECT_PATH.exec(pathname)?.[1] ?? null;
  const onList = pathname === "/obras";
  const allProjects = (
    <Link href="/obras" aria-current={onList ? "page" : undefined} className={`${sideItemClass} ${sideItemState(onList)}`}>
      <LayoutGrid className="size-[18px] shrink-0" strokeWidth={onList ? 2.4 : 1.8} aria-hidden />
      Todas as obras
    </Link>
  );

  if (!projectId) return <div className="mt-6">{allProjects}</div>;
  return (
    <>
      <div className="mt-5">
        <ProjectSwitcher projects={projects} currentId={projectId} variant="sidebar" />
      </div>
      <SideNav projectId={projectId} name={projects.find((p) => p.id === projectId)?.name ?? "Obra"} />
      <div className="mt-3">{allProjects}</div>
    </>
  );
}

/** Account link at the foot of the desktop sidebar. */
export function SidebarAccountLink() {
  const pathname = usePathname();
  const current = pathname === "/obras/assinatura";
  return (
    <Link
      href="/obras/assinatura"
      aria-current={current ? "page" : undefined}
      className={`${sideItemClass} ${sideItemState(current)}`}
    >
      <CreditCard className="size-[18px] shrink-0" strokeWidth={current ? 2.4 : 1.8} aria-hidden />
      Assinatura
    </Link>
  );
}

/** Sections of the open project in the desktop sidebar. Below `lg` the `BottomNav` takes over. */
function SideNav({ projectId, name }: { projectId: string; name: string }) {
  const isActive = useIsActive(projectId);
  return (
    <nav aria-label={`Seções da obra ${name}`} className="mt-4">
      {/* The left rule ties the sections to the project above; the current one marks it in grafite. */}
      <ul className="ml-5 space-y-0.5 border-l border-linha pl-1.5">
        {SIDE.map(({ segment, label, icon: Icon }) => {
          const current = isActive(segment);
          return (
            <li key={label} className={segment === "/configuracoes" ? "mt-1.5 border-t border-linha pt-1.5" : undefined}>
              <Link
                href={`/obras/${projectId}${segment}`}
                aria-current={current ? "page" : undefined}
                className={`${sideItemClass} ${sideItemState(current)}`}
              >
                {current ? <span aria-hidden className="absolute inset-y-1.5 -left-2 w-[3px] rounded-full bg-grafite" /> : null}
                <Icon className="size-[18px] shrink-0" strokeWidth={current ? 2.4 : 1.8} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Tabs of the open project. The project comes from the URL (`/obras/[projectId]/...`). */
export function BottomNav({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/obras/${projectId}`;
  const sheet = useRef<HTMLDialogElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const isActive = useIsActive(projectId);
  const moreActive = MORE.some(({ segment, narrowOnly }) => !narrowOnly && isActive(segment));
  const narrowMoreActive = MORE.some(({ segment, narrowOnly }) => narrowOnly && isActive(segment));

  // Close the sheet on page change (tapped link or browser back).
  useEffect(() => {
    sheet.current?.close();
  }, [pathname]);

  return (
    <>
      <nav
        aria-label="Seções da obra"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-linha bg-papel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5 min-[480px]:max-w-lg min-[480px]:grid-cols-6">
          {TABS.map(({ segment, label, icon: Icon, ifRoom }) => {
            const current = isActive(segment);
            return (
              <li key={label} className={ifRoom ? "hidden min-[480px]:block" : undefined}>
                <Link
                  href={`${base}${segment}`}
                  aria-current={current ? "page" : undefined}
                  className={`${itemClass} ${current ? "text-grafite" : "text-lapis hover:text-grafite"}`}
                >
                  <Indicator active={current} />
                  <Icon className="size-5" strokeWidth={current ? 2.4 : 1.8} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={sheetOpen}
              onClick={() => {
                sheet.current?.showModal();
                setSheetOpen(true);
              }}
              className={`${itemClass} w-full ${
                moreActive
                  ? "text-grafite"
                  : narrowMoreActive
                    ? "text-grafite min-[480px]:text-lapis min-[480px]:hover:text-grafite"
                    : "text-lapis hover:text-grafite"
              }`}
            >
              <Indicator active={moreActive || narrowMoreActive} narrowOnly={!moreActive && narrowMoreActive} />
              <Ellipsis className="size-5" strokeWidth={moreActive || narrowMoreActive ? 2.4 : 1.8} aria-hidden />
              Mais
            </button>
          </li>
        </ul>
      </nav>

      <dialog
        ref={sheet}
        aria-label="Mais seções da obra"
        onClose={() => setSheetOpen(false)}
        // Tapping the dimmed backdrop closes it (the click lands on the <dialog> itself, outside the content).
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto w-full max-w-md rounded-t-xl bg-papel p-0 text-grafite shadow-[0_-8px_32px_rgb(30_36_39/0.18)] backdrop:bg-grafite/40 open:animate-sheet-up"
      >
        <div className="pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <p className="font-semibold">Mais</p>
            <button
              type="button"
              onClick={() => sheet.current?.close()}
              aria-label="Fechar"
              className="-mr-2 rounded-md p-2 text-lapis hover:bg-concreto hover:text-grafite"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <ul className="px-2">
            {MORE.map(({ segment, label, description, icon: Icon, narrowOnly }) => {
              const current = isActive(segment);
              return (
                <li key={label} className={narrowOnly ? "min-[480px]:hidden" : undefined}>
                  <Link
                    href={`${base}${segment}`}
                    aria-current={current ? "page" : undefined}
                    onClick={() => sheet.current?.close()}
                    className={`flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-concreto ${current ? "bg-concreto" : ""}`}
                  >
                    <Icon className="size-5 shrink-0 text-lapis" aria-hidden />
                    <span className="min-w-0">
                      <span className="block font-medium">{label}</span>
                      <span className="block text-sm text-lapis">{description}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </>
  );
}
