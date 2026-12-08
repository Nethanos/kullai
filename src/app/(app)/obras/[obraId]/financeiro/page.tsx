import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, ClipboardList, Paperclip, Receipt, Wallet } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { OrcamentoBar } from "@/components/orcamento-bar";
import { SectionHeader } from "@/components/page-header";
import { agruparPorDia } from "@/lib/dates";
import { documentosPorMensagem } from "@/lib/db/documentos";
import { listGastosAprovados, type GastoRow } from "@/lib/db/eventos";
import { listMateriais } from "@/lib/db/materiais";
import { CATEGORIA_LABEL, formatBRL, formatDiaTitulo, formatShortDate } from "@/lib/format";
import { getObraContext } from "@/lib/obras/context";
import { calcularTotais, usoOrcamento } from "@/lib/obras/resumo";

export const metadata: Metadata = { title: "Financeiro" };

export default function FinanceiroPage({ params }: PageProps<"/obras/[obraId]/financeiro">) {
  return (
    <>
      <SectionHeader title="Financeiro" description="Gastos aprovados e consumo do orçamento." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <FinanceiroContent params={params} />
      </Suspense>
    </>
  );
}

async function FinanceiroContent({ params }: Pick<PageProps<"/obras/[obraId]/financeiro">, "params">) {
  const { obraId } = await params;
  const { db, obra } = await getObraContext(obraId);
  const [gastos, materiais] = await Promise.all([listGastosAprovados(db, obra.id), listMateriais(db, obra.id)]);
  const previstoMateriais = materiais.reduce((soma, material) => soma + (material.valor_previsto ?? 0), 0);
  const listaComPrecos = materiais.some((material) => material.valor_previsto !== null);
  const compradosMateriais = materiais.filter((material) => material.comprado).length;
  // Totais recalculados a cada requisição a partir dos gastos aprovados.
  const totais = calcularTotais(gastos);
  const uso = usoOrcamento(totais.geral, obra.orcamento_previsto);
  const grupos = agruparPorDia(gastos);
  const arquivos = await documentosPorMensagem(
    db,
    obra.id,
    gastos.map((gasto) => gasto.whatsapp_message_id),
  );

  return (
    <>
      <section aria-label="Totais de gastos aprovados" className="mx-4 rounded-lg bg-grafite px-5 py-5 text-papel">
        <p className="text-sm text-papel/70">Total gasto</p>
        <p className="wide mt-1 text-[2.5rem] leading-none font-bold tracking-tight tabular-nums">
          {formatBRL(totais.geral)}
        </p>
        {uso && obra.orcamento_previsto !== null ? (
          <div className="mt-4">
            <OrcamentoBar uso={uso} orcamento={obra.orcamento_previsto} tone="escuro" />
          </div>
        ) : null}
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-papel/15 pt-4">
          <div>
            <dt className="text-sm text-papel/70">Material</dt>
            <dd className="wide mt-0.5 text-lg font-semibold tabular-nums">{formatBRL(totais.material)}</dd>
          </div>
          <div>
            <dt className="text-sm text-papel/70">Mão de obra</dt>
            <dd className="wide mt-0.5 text-lg font-semibold tabular-nums">{formatBRL(totais.maoDeObra)}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-papel/60">
          {totais.quantidade === 1 ? "1 gasto aprovado" : `${totais.quantidade} gastos aprovados`}
        </p>
      </section>

      {materiais.length > 0 ? (
        <Link
          href={`/obras/${obra.id}/materiais`}
          className="mx-4 mt-3 flex items-center gap-3 rounded-lg border border-linha bg-papel px-4 py-3 hover:border-grafite"
        >
          <ClipboardList className="size-5 shrink-0 text-lapis" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              {listaComPrecos ? `Lista de materiais: ${formatBRL(previstoMateriais)} previstos` : "Lista de materiais sem preços"}
            </span>
            <span className="block text-sm text-lapis">
              {compradosMateriais} de {materiais.length} {materiais.length === 1 ? "item comprado" : "itens comprados"}
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-lapis" aria-hidden />
        </Link>
      ) : null}

      {grupos.length === 0 ? (
        <EmptyState icon={Wallet} title="Nenhum gasto aprovado">
          Comprovantes e notas aprovados na Triagem aparecem aqui, somados nos totais.
        </EmptyState>
      ) : (
        <div className="mt-6 space-y-6 px-4">
          {grupos.map((grupo) => (
            <section key={grupo.dia} aria-labelledby={`dia-${grupo.dia}`}>
              <h3 id={`dia-${grupo.dia}`} className="mb-2 px-1 text-sm font-semibold text-lapis">
                {formatDiaTitulo(grupo.dia)}
              </h3>
              <ul className="divide-y divide-linha rounded-lg border border-linha bg-papel">
                {grupo.itens.map((gasto) => (
                  <GastoLinha
                    key={gasto.id}
                    gasto={gasto}
                    arquivo={arquivos[gasto.whatsapp_message_id] ? `/obras/${obra.id}/documentos/${arquivos[gasto.whatsapp_message_id]}` : null}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function GastoLinha({ gasto, arquivo }: { gasto: GastoRow; arquivo: string | null }) {
  const dados = gasto.dados_extraidos;
  const detalhes = [
    CATEGORIA_LABEL[dados.categoria],
    dados.fornecedor_ou_recebedor,
    dados.data_pagamento ? `pago em ${formatShortDate(dados.data_pagamento)}` : null,
  ].filter((parte) => parte !== null);

  return (
    <li className="flex gap-3 px-4 py-3">
      <Receipt className="mt-0.5 size-4 shrink-0 text-prumo" aria-label="Gasto" role="img" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{dados.descricao}</p>
        <p className="mt-0.5 text-sm text-lapis">{detalhes.join(", ")}</p>
        {arquivo ? (
          <a
            href={arquivo}
            target="_blank"
            rel="noopener"
            className="mt-1 inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline"
          >
            <Paperclip className="size-3.5" aria-hidden />
            Nota ou comprovante
          </a>
        ) : null}
      </div>
      <p className="wide shrink-0 font-semibold tabular-nums">{formatBRL(dados.valor_total)}</p>
    </li>
  );
}
