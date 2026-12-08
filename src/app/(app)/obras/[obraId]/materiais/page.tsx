import type { Metadata } from "next";
import { Suspense } from "react";
import { ClipboardList } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { MateriaisImport } from "@/components/materiais-import";
import { MateriaisLista, type MaterialItemView } from "@/components/materiais-lista";
import { SectionHeader } from "@/components/page-header";
import { listGastosAprovados } from "@/lib/db/eventos";
import { listMateriais } from "@/lib/db/materiais";
import { formatBRL } from "@/lib/format";
import { resumirMateriais, type ResumoMateriais } from "@/lib/materiais/resumo";
import { getObraContext } from "@/lib/obras/context";

export const metadata: Metadata = { title: "Materiais" };

/** A importação (Server Action desta página) lê planilhas com a IA: pode levar dezenas de segundos. */
export const maxDuration = 60;

export default function MateriaisPage({ params }: PageProps<"/obras/[obraId]/materiais">) {
  return (
    <>
      <SectionHeader title="Materiais" description="O que a obra precisa comprar e o que já foi comprado." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <MateriaisContent params={params} />
      </Suspense>
    </>
  );
}

function Resumo({ resumo }: { resumo: ResumoMateriais }) {
  const percentual = resumo.itens === 0 ? 0 : Math.round((resumo.comprados / resumo.itens) * 100);
  const acima = resumo.pagoLigado - resumo.previstoComprados;

  return (
    <section aria-label="Previsto e comprado" className="mx-4 rounded-lg border border-linha bg-papel px-5 py-4">
      {resumo.itens > 0 && resumo.itensSemValor === resumo.itens ? (
        <>
          <p className="text-sm text-lapis">Lista sem preços</p>
          <p className="wide mt-0.5 text-[2rem] leading-none font-bold tracking-tight tabular-nums">
            {resumo.itens === 1 ? "1 item" : `${resumo.itens} itens`}
          </p>
          <p className="mt-1 text-xs text-lapis">Importe o orçamento com valores para ver o total previsto.</p>
        </>
      ) : (
        <>
          <p className="text-sm text-lapis">Previsto na lista</p>
          <p className="wide mt-0.5 text-[2rem] leading-none font-bold tracking-tight tabular-nums">
            {formatBRL(resumo.totalPrevisto)}
          </p>
        </>
      )}
      {resumo.itensSemValor > 0 && resumo.itensSemValor < resumo.itens ? (
        <p className="mt-1 text-xs text-lapis">
          {resumo.itensSemValor === 1 ? "1 item sem preço" : `${resumo.itensSemValor} itens sem preço`} fora da soma
        </p>
      ) : null}

      <div className="mt-4">
        <div
          role="meter"
          aria-label="Itens comprados"
          aria-valuemin={0}
          aria-valuemax={resumo.itens}
          aria-valuenow={resumo.comprados}
          aria-valuetext={`${resumo.comprados} de ${resumo.itens} itens comprados`}
          className="h-2 overflow-hidden rounded-full bg-concreto"
        >
          <div className="h-full rounded-full bg-prumo" style={{ width: `${percentual}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-lapis">
          {resumo.comprados} de {resumo.itens} {resumo.itens === 1 ? "item comprado" : "itens comprados"}
        </p>
      </div>

      {resumo.comprados > 0 ? (
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-linha pt-4">
          <div>
            <dt className="text-sm text-lapis">Previsto do comprado</dt>
            <dd className="wide mt-0.5 font-semibold tabular-nums">{formatBRL(resumo.previstoComprados)}</dd>
          </div>
          <div>
            <dt className="text-sm text-lapis">Pago nesses itens</dt>
            <dd className={`wide mt-0.5 font-semibold tabular-nums ${acima > 0.005 ? "text-interdicao" : ""}`}>
              {formatBRL(resumo.pagoLigado)}
            </dd>
          </div>
        </dl>
      ) : null}
      {resumo.comprados > 0 && acima > 0.005 ? (
        <p className="mt-2 text-sm text-interdicao">{formatBRL(acima)} acima do previsto nos itens comprados.</p>
      ) : null}
    </section>
  );
}

async function MateriaisContent({ params }: Pick<PageProps<"/obras/[obraId]/materiais">, "params">) {
  const { obraId } = await params;
  const { db, obra } = await getObraContext(obraId);
  const [materiais, gastos] = await Promise.all([listMateriais(db, obra.id), listGastosAprovados(db, obra.id)]);

  const valorGasto = new Map(
    gastos.map((gasto) => [gasto.id, gasto.dados_extraidos.valor_total] as const),
  );
  const resumo = resumirMateriais(materiais, valorGasto);

  const itens: MaterialItemView[] = materiais.map((material) => {
    const pagamento = resumo.pagamentos.get(material.id);
    return {
      id: material.id,
      obraId: obra.id,
      grupo: material.grupo,
      descricao: material.descricao,
      unidade: material.unidade,
      quantidade: material.quantidade,
      preco_unitario: material.preco_unitario,
      valor_previsto: material.valor_previsto,
      fornecedor: material.fornecedor,
      comprado: material.comprado,
      pagoExclusivo: pagamento?.pagoExclusivo ?? 0,
      comprasCompartilhadas: pagamento?.comprasCompartilhadas ?? [],
    };
  });

  if (materiais.length === 0) {
    return (
      <>
        <EmptyState icon={ClipboardList} title="Nenhuma lista de materiais ainda">
          Mande a planilha de materiais no grupo da obra ou importe aqui. Os itens passam pela Triagem antes de entrar.
        </EmptyState>
        <MateriaisImport obraId={obra.id} temLista={false} />
      </>
    );
  }

  return (
    <>
      <Resumo resumo={resumo} />
      <MateriaisImport obraId={obra.id} temLista />
      <MateriaisLista itens={itens} />
    </>
  );
}
