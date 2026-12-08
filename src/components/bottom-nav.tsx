"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ClipboardList,
  Ellipsis,
  FolderOpen,
  Inbox,
  NotebookPen,
  Settings,
  TriangleExclamationPoint,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

type Segmento = "" | "/gargalos" | "/materiais" | "/financeiro" | "/diario" | "/documentos" | "/configuracoes";

/**
 * Abas da barra. `seCouber`: só aparecem com espaço (a partir de 480 px, quando
 * "Documentos" cabe inteiro); em tela estreita ficam na folha "Mais".
 */
const ABAS: ReadonlyArray<{ segment: Segmento; label: string; icon: LucideIcon; seCouber: boolean }> = [
  { segment: "", label: "Triagem", icon: Inbox, seCouber: false },
  { segment: "/gargalos", label: "Gargalos", icon: TriangleExclamationPoint, seCouber: false },
  { segment: "/diario", label: "Diário", icon: NotebookPen, seCouber: true },
  { segment: "/materiais", label: "Materiais", icon: ClipboardList, seCouber: false },
  { segment: "/financeiro", label: "Financeiro", icon: Wallet, seCouber: false },
  { segment: "/documentos", label: "Documentos", icon: FolderOpen, seCouber: true },
];

/** Folha "Mais" (só em tela estreita). Configurações também fica na engrenagem do topo. */
const MAIS: ReadonlyArray<{ segment: Segmento; label: string; descricao: string; icon: LucideIcon }> = [
  { segment: "/diario", label: "Diário", descricao: "Avanço da obra por dia", icon: NotebookPen },
  { segment: "/documentos", label: "Documentos", descricao: "Notas, comprovantes e arquivos", icon: FolderOpen },
  { segment: "/configuracoes", label: "Configurações", descricao: "Grupo, aprovação automática e acesso", icon: Settings },
];

const itemClass = "relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors";

function Marcador({ ativo }: { ativo: boolean }) {
  return <span aria-hidden className={`absolute inset-x-5 top-0 h-[3px] rounded-b ${ativo ? "bg-grafite" : "bg-transparent"}`} />;
}

/** Abas da obra aberta. A obra vem da URL (`/obras/[obraId]/...`). */
export function BottomNav({ obraId }: { obraId: string }) {
  const pathname = usePathname();
  const base = `/obras/${obraId}`;
  const folha = useRef<HTMLDialogElement>(null);
  const [aberta, setAberta] = useState(false);

  const ativo = (segment: Segmento) => (segment === "" ? pathname === base : pathname.startsWith(`${base}${segment}`));
  const maisAtivo = MAIS.some(({ segment }) => ativo(segment));

  // Fecha a folha ao trocar de página (link tocado ou voltar do navegador).
  useEffect(() => {
    folha.current?.close();
  }, [pathname]);

  return (
    <>
      <nav
        aria-label="Seções da obra"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-linha bg-papel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5 min-[480px]:max-w-lg min-[480px]:grid-cols-6">
          {ABAS.map(({ segment, label, icon: Icon, seCouber }) => {
            const atual = ativo(segment);
            return (
              <li key={label} className={seCouber ? "hidden min-[480px]:block" : undefined}>
                <Link
                  href={`${base}${segment}`}
                  aria-current={atual ? "page" : undefined}
                  className={`${itemClass} ${atual ? "text-grafite" : "text-lapis hover:text-grafite"}`}
                >
                  <Marcador ativo={atual} />
                  <Icon className="size-5" strokeWidth={atual ? 2.4 : 1.8} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
          <li className="min-[480px]:hidden">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={aberta}
              onClick={() => {
                folha.current?.showModal();
                setAberta(true);
              }}
              className={`${itemClass} w-full ${maisAtivo ? "text-grafite" : "text-lapis hover:text-grafite"}`}
            >
              <Marcador ativo={maisAtivo} />
              <Ellipsis className="size-5" strokeWidth={maisAtivo ? 2.4 : 1.8} aria-hidden />
              Mais
            </button>
          </li>
        </ul>
      </nav>

      <dialog
        ref={folha}
        aria-label="Mais seções da obra"
        onClose={() => setAberta(false)}
        // Toque no fundo escurecido fecha (o clique cai no próprio <dialog>, fora do conteúdo).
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
              onClick={() => folha.current?.close()}
              aria-label="Fechar"
              className="-mr-2 rounded-md p-2 text-lapis hover:bg-concreto hover:text-grafite"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <ul className="px-2">
            {MAIS.map(({ segment, label, descricao, icon: Icon }) => {
              const atual = ativo(segment);
              return (
                <li key={label}>
                  <Link
                    href={`${base}${segment}`}
                    aria-current={atual ? "page" : undefined}
                    onClick={() => folha.current?.close()}
                    className={`flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-concreto ${atual ? "bg-concreto" : ""}`}
                  >
                    <Icon className="size-5 shrink-0 text-lapis" aria-hidden />
                    <span className="min-w-0">
                      <span className="block font-medium">{label}</span>
                      <span className="block text-sm text-lapis">{descricao}</span>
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
