import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronDown, HardHat, MessageCircleWarning, Plus, TriangleExclamationPoint } from "lucide-react";
import { AppMark } from "@/components/app-mark";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { OrcamentoBar } from "@/components/orcamento-bar";
import { LogoutButton } from "@/components/page-header";
import { listEventosAtivos } from "@/lib/db/eventos";
import type { ObraComPapel } from "@/lib/db/obras";
import { formatBRL } from "@/lib/format";
import { getMinhasObras, getSession } from "@/lib/obras/context";
import { resumirObra, usoOrcamento, type ResumoObra } from "@/lib/obras/resumo";

export const metadata: Metadata = { title: "Obras" };

export default function ObrasPage() {
  return (
    <div className="pb-10">
      <header className="flex items-center gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-4">
        <AppMark className="size-9" />
        <h1 className="wide flex-1 text-[1.6rem] font-bold tracking-tight">Obras</h1>
        <LogoutButton />
      </header>
      <Suspense fallback={<ListSkeleton rows={3} />}>
        <ObrasList />
      </Suspense>
    </div>
  );
}

async function ObrasList() {
  const { db } = await getSession();
  const obras = await getMinhasObras();
  const eventos = await listEventosAtivos(
    db,
    obras.map((obra) => obra.id),
  );
  const resumoDe = (obraId: string) => resumirObra(eventos.filter((evento) => evento.obra_id === obraId));
  const ativas = obras.filter((obra) => obra.status === "ativa");
  const arquivadas = obras.filter((obra) => obra.status === "arquivada");

  return (
    <div className="space-y-4 px-4">
      <Link
        href="/obras/nova"
        className="flex h-12 items-center justify-center gap-2 rounded-lg bg-grafite font-semibold text-papel hover:bg-prumo"
      >
        <Plus className="size-5" aria-hidden />
        Nova obra
      </Link>

      {obras.length === 0 ? (
        <EmptyState icon={HardHat} title="Nenhuma obra ainda">
          Cadastre sua primeira obra e vincule o grupo do WhatsApp dela. Se alguém te convidou, abra o link do convite.
        </EmptyState>
      ) : null}

      {ativas.length > 0 ? (
        <ul className="space-y-3">
          {ativas.map((obra) => (
            <li key={obra.id}>
              <ObraCard obra={obra} resumo={resumoDe(obra.id)} />
            </li>
          ))}
        </ul>
      ) : null}

      {arquivadas.length > 0 ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1 px-1 py-2 text-sm font-semibold text-lapis hover:text-grafite">
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            Arquivadas ({arquivadas.length})
          </summary>
          <ul className="mt-2 space-y-3">
            {arquivadas.map((obra) => (
              <li key={obra.id}>
                <ObraCard obra={obra} resumo={resumoDe(obra.id)} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function ObraCard({ obra, resumo }: { obra: ObraComPapel; resumo: ResumoObra }) {
  const uso = usoOrcamento(resumo.totais.geral, obra.orcamento_previsto);
  const arquivada = obra.status === "arquivada";

  return (
    <Link
      href={`/obras/${obra.id}`}
      className={`block rounded-lg border border-linha bg-papel p-4 hover:border-grafite ${arquivada ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="wide truncate text-lg font-bold tracking-tight">{obra.nome}</p>
          {obra.endereco ? <p className="truncate text-sm text-lapis">{obra.endereco}</p> : null}
        </div>
        {obra.papel === "membro" ? (
          <span className="shrink-0 rounded bg-concreto px-1.5 py-0.5 text-xs font-semibold text-lapis">Convidado</span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className={resumo.pendentesRevisao > 0 ? "font-semibold" : "text-lapis"}>
          {resumo.pendentesRevisao === 0
            ? "Nada para revisar"
            : resumo.pendentesRevisao === 1
              ? "1 para revisar"
              : `${resumo.pendentesRevisao} para revisar`}
        </span>
        {resumo.travasAbertas > 0 ? (
          <span className="inline-flex items-center gap-1 font-semibold text-interdicao">
            <TriangleExclamationPoint className="size-4" aria-hidden />
            {resumo.travasAbertas === 1 ? "1 trava" : `${resumo.travasAbertas} travas`}
          </span>
        ) : null}
        {!arquivada && obra.whatsapp_group_jid === null ? (
          <span className="inline-flex items-center gap-1 font-medium text-trena">
            <MessageCircleWarning className="size-4" aria-hidden />
            Grupo não vinculado
          </span>
        ) : null}
      </div>

      <div className="mt-3">
        {uso && obra.orcamento_previsto !== null ? (
          <OrcamentoBar uso={uso} orcamento={obra.orcamento_previsto} tone="claro" />
        ) : (
          <p className="text-sm text-lapis">Gasto aprovado: {formatBRL(resumo.totais.geral)}</p>
        )}
      </div>
    </Link>
  );
}
