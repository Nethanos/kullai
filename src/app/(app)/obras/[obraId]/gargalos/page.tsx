import type { Metadata } from "next";
import { Suspense } from "react";
import { Construction } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { GargaloItem } from "@/components/gargalo-item";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { localDate } from "@/lib/dates";
import { listPendenciasAprovadas, type PendenciaRow } from "@/lib/db/eventos";
import { getObraContext } from "@/lib/obras/context";

export const metadata: Metadata = { title: "Gargalos" };

/** Travas primeiro, depois prazo mais próximo (sem prazo por último), depois mais antigas. */
function compareGargalos(a: PendenciaRow, b: PendenciaRow): number {
  const travaA = a.dados_extraidos.trava_etapa ? 0 : 1;
  const travaB = b.dados_extraidos.trava_etapa ? 0 : 1;
  if (travaA !== travaB) return travaA - travaB;

  const prazoA = a.dados_extraidos.prazo_data;
  const prazoB = b.dados_extraidos.prazo_data;
  if (prazoA !== prazoB) {
    if (prazoA === null) return 1;
    if (prazoB === null) return -1;
    return prazoA < prazoB ? -1 : 1;
  }
  return a.created_at.localeCompare(b.created_at);
}

export default function GargalosPage({ params }: PageProps<"/obras/[obraId]/gargalos">) {
  return (
    <>
      <SectionHeader title="Gargalos" description="Pendências aprovadas, com o que trava a obra no topo." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <GargalosList params={params} />
      </Suspense>
    </>
  );
}

async function GargalosList({ params }: Pick<PageProps<"/obras/[obraId]/gargalos">, "params">) {
  const { obraId } = await params;
  const { db, obra } = await getObraContext(obraId);
  const pendencias = await listPendenciasAprovadas(db, obra.id);
  const today = localDate(new Date());

  if (pendencias.length === 0) {
    return (
      <EmptyState icon={Construction} title="Nenhuma pendência aprovada">
        Aprove pendências na Triagem para acompanhar prazos e bloqueios aqui.
      </EmptyState>
    );
  }

  const abertas = pendencias.filter((p) => !p.concluido).sort(compareGargalos);
  const concluidas = pendencias.filter((p) => p.concluido).sort(compareGargalos);
  const travando = abertas.filter((p) => p.dados_extraidos.trava_etapa).length;
  const atrasadas = abertas.filter((p) => p.dados_extraidos.prazo_data !== null && p.dados_extraidos.prazo_data < today).length;

  return (
    <div className="space-y-6 px-4">
      <section aria-labelledby="gargalos-abertos">
        <h3 id="gargalos-abertos" className="mb-3 flex items-baseline justify-between px-1">
          <span className="font-semibold">Em aberto</span>
          <span className="text-sm text-lapis">
            {travando > 0 ? <span className="font-semibold text-interdicao">{travando} travando etapa</span> : null}
            {travando > 0 && atrasadas > 0 ? ", " : null}
            {atrasadas > 0 ? (
              <span className="font-semibold text-interdicao">
                {atrasadas} atrasada{atrasadas > 1 ? "s" : ""}
              </span>
            ) : null}
            {travando === 0 && atrasadas === 0 ? `${abertas.length}` : null}
          </span>
        </h3>
        {abertas.length > 0 ? (
          <ul className="space-y-3">
            {abertas.map((pendencia) => (
              <GargaloItem key={pendencia.id} pendencia={pendencia} today={today} />
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed border-linha px-4 py-6 text-center text-sm text-lapis">
            Todas as pendências foram concluídas.
          </p>
        )}
      </section>

      {concluidas.length > 0 ? (
        <section aria-labelledby="gargalos-concluidos">
          <h3 id="gargalos-concluidos" className="mb-3 flex items-baseline justify-between px-1">
            <span className="font-semibold">Concluídas</span>
            <span className="text-sm text-lapis">{concluidas.length}</span>
          </h3>
          <ul className="space-y-3">
            {concluidas.map((pendencia) => (
              <GargaloItem key={pendencia.id} pendencia={pendencia} today={today} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
