import type { Metadata } from "next";
import { Suspense } from "react";
import { NotebookPen } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { agruparPorDia } from "@/lib/dates";
import { listDiarioAprovado, type DiarioRow } from "@/lib/db/eventos";
import { formatDiaTitulo, formatTime } from "@/lib/format";
import { getObraContext } from "@/lib/obras/context";

export const metadata: Metadata = { title: "Diário" };

export default function DiarioPage({ params }: PageProps<"/obras/[obraId]/diario">) {
  return (
    <>
      <SectionHeader title="Diário" description="Avanço da obra por dia, aprovado na Triagem." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <DiarioContent params={params} />
      </Suspense>
    </>
  );
}

async function DiarioContent({ params }: Pick<PageProps<"/obras/[obraId]/diario">, "params">) {
  const { obraId } = await params;
  const { db, obra } = await getObraContext(obraId);
  const grupos = agruparPorDia(await listDiarioAprovado(db, obra.id));

  if (grupos.length === 0) {
    return (
      <EmptyState icon={NotebookPen} title="Nenhum registro no diário">
        Relatos de serviço feito ou iniciado, aprovados na Triagem, aparecem aqui por dia e ambiente.
      </EmptyState>
    );
  }

  return (
    <div className="mt-2 space-y-6 px-4">
      {grupos.map((grupo) => (
        <section key={grupo.dia} aria-labelledby={`dia-${grupo.dia}`}>
          <h3 id={`dia-${grupo.dia}`} className="mb-2 px-1 text-sm font-semibold text-lapis">
            {formatDiaTitulo(grupo.dia)}
          </h3>
          <ul className="divide-y divide-linha rounded-lg border border-linha bg-papel">
            {grupo.itens.map((diario) => (
              <DiarioLinha key={diario.id} diario={diario} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DiarioLinha({ diario }: { diario: DiarioRow }) {
  const dados = diario.dados_extraidos;
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-concreto px-1.5 py-0.5 text-xs font-semibold">{dados.ambiente}</span>
        <time dateTime={diario.created_at} className="text-xs text-lapis tabular-nums">
          {formatTime(diario.created_at)}
        </time>
      </div>
      <p className="mt-1">{dados.avanco_realizado}</p>
      {dados.equipe_presente ? <p className="mt-0.5 text-sm text-lapis">Equipe: {dados.equipe_presente}</p> : null}
    </li>
  );
}
