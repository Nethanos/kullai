"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown, ChevronsUpDown, LayoutList, Plus } from "lucide-react";

export interface ProjectOption {
  id: string;
  name: string;
  address: string | null;
  archived: boolean;
}

/** Up to two initials for the project tile ("Condominio Rio Juruá" → "CR"). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => /\p{L}|\d/u.test(word[0] ?? ""));
  return (words.slice(0, 2).map((word) => word[0]).join("") || "?").toUpperCase();
}

/**
 * Project picker. Disclosure with links (each project is a page): arrows/Home/End navigate,
 * Esc closes and returns focus, clicking outside or tabbing out closes.
 * `variant="title"`: the screen title on phones. `variant="sidebar"`: the context card at the
 * top of the desktop sidebar (tile, name, address).
 */
export function ProjectSwitcher({
  projects,
  currentId,
  variant = "title",
}: {
  projects: ReadonlyArray<ProjectOption>;
  currentId: string;
  variant?: "title" | "sidebar";
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const current = projects.find((project) => project.id === currentId);
  const active = projects.filter((project) => !project.archived);
  const archived = projects.filter((project) => project.archived);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>('[aria-current="page"]') ?? panel?.querySelector<HTMLElement>("a"))?.focus();

    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("a") ?? []);
    if (items.length === 0) return;
    const index = items.findIndex((item) => item === document.activeElement);
    const target =
      event.key === "ArrowDown"
        ? items[(index + 1) % items.length]
        : event.key === "ArrowUp"
          ? items[(index - 1 + items.length) % items.length]
          : event.key === "Home"
            ? items[0]
            : event.key === "End"
              ? items[items.length - 1]
              : undefined;
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  function onRootBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative" onBlur={onRootBlur}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Obra atual: ${current?.name ?? ""}. Trocar de obra`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={
          variant === "sidebar"
            ? "flex w-full items-center gap-2.5 rounded-lg border border-linha bg-papel py-2 pr-2 pl-2 text-left hover:border-grafite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grafite aria-expanded:border-grafite"
            : "group -mx-2 block max-w-full rounded-md px-2 py-1 text-left hover:bg-papel focus-visible:outline-2 focus-visible:outline-grafite aria-expanded:bg-papel"
        }
      >
        {variant === "sidebar" ? (
          <>
            <span
              aria-hidden
              className="wide grid size-8 shrink-0 place-items-center rounded-md bg-grafite text-[11px] font-bold text-papel"
            >
              {initials(current?.name ?? "")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-grafite">{current?.name}</span>
              {current?.address ? <span className="block truncate text-xs text-lapis">{current.address}</span> : null}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-lapis" aria-hidden />
          </>
        ) : (
          <span className="wide text-[1.35rem] leading-[1.15] font-bold tracking-tight break-words sm:text-[1.6rem]">
            {current?.name}
            <ChevronDown
              className="ml-1.5 inline-block size-5 align-[0.05em] text-lapis transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
              aria-hidden
            />
          </span>
        )}
      </button>

      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          onKeyDown={onPanelKeyDown}
          className={`absolute ${variant === "sidebar" ? "inset-x-0 w-72" : "-inset-x-2"} top-full z-30 mt-2 max-h-[min(28rem,65dvh)] origin-top overflow-y-auto rounded-lg bg-papel p-1.5 shadow-[0_18px_40px_-16px_rgb(30_36_39/0.45)] ring-1 ring-linha motion-safe:animate-dropdown-in`}
        >
          <nav aria-label="Trocar de obra">
            <ProjectLinks projects={active} currentId={currentId} onNavigate={() => close(false)} />
            {archived.length > 0 ? (
              <>
                <p className="px-3 pt-3 pb-1 text-xs font-medium text-lapis">Arquivadas</p>
                <ProjectLinks projects={archived} currentId={currentId} onNavigate={() => close(false)} />
              </>
            ) : null}
          </nav>

          <div className="mt-1.5 border-t border-linha pt-1.5">
            <Link
              href="/obras"
              onClick={() => close(false)}
              className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-concreto focus-visible:bg-concreto focus-visible:outline-none"
            >
              <LayoutList className="size-4 text-lapis" aria-hidden />
              Ver todas as obras
            </Link>
            <Link
              href="/obras/nova"
              onClick={() => close(false)}
              className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-concreto focus-visible:bg-concreto focus-visible:outline-none"
            >
              <Plus className="size-4 text-lapis" aria-hidden />
              Nova obra
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProjectLinks({
  projects,
  currentId,
  onNavigate,
}: {
  projects: ReadonlyArray<ProjectOption>;
  currentId: string;
  onNavigate: () => void;
}) {
  return (
    <ul>
      {projects.map((project) => {
        const isCurrent = project.id === currentId;
        return (
          <li key={project.id}>
            <Link
              href={`/obras/${project.id}`}
              aria-current={isCurrent ? "page" : undefined}
              onClick={onNavigate}
              className="flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-concreto focus-visible:bg-concreto focus-visible:outline-none aria-[current=page]:bg-concreto"
            >
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-semibold ${project.archived ? "text-lapis" : ""}`}>{project.name}</span>
                {project.address ? <span className="block truncate text-sm text-lapis">{project.address}</span> : null}
              </span>
              {isCurrent ? <Check className="size-4 shrink-0 text-prumo" aria-hidden /> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
