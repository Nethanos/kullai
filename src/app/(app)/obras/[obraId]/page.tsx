import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Inbox, Zap } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { TriagemCard, type TriagemContexto } from "@/components/triagem-card";
import { documentosPorMensagem } from "@/lib/db/documentos";
import { listPendentesRevisao } from "@/lib/db/eventos";
import { listMateriais, toMaterialAtual } from "@/lib/db/materiais";
import { diffLista } from "@/lib/materiais/diff";
import { formatQuantidade } from "@/lib/materiais/format";
import type { TipoEventoAcionavel } from "@/lib/extraction/constants";
import { getObraContext } from "@/lib/obras/context";

const NOME_AUTOMATICO: Record<TipoEventoAcionavel, string> = {
  pendencia: "pendências",
  gasto: "gastos",
  diario: "diário",
  lista_materiais: "listas de materiais",
};

/** `["gasto", "diario"]` → `gastos e diário`. */
function listarTipos(tipos: readonly TipoEventoAcionavel[]): string {
  const nomes = tipos.map((tipo) => NOME_AUTOMATICO[tipo]);
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

/** Lembra o que não passa pela Triagem, com atalho para mudar. */
function AvisoAutomatico({ obraId, tipos }: { obraId: string; tipos: readonly TipoEventoAcionavel[] }) {
  if (tipos.length === 0) return null;
  return (
    <p className="mx-4 mb-3 flex items-start gap-2 rounded-md bg-concreto px-3 py-2 text-sm">
      <Zap className="mt-0.5 size-4 shrink-0 text-lapis" aria-hidden />
      <span>
        Aprovação automática: {listarTipos(tipos)} não passam por aqui.{" "}
        <Link href={`/obras/${obraId}/configuracoes#aprovacao-automatica`} className="font-medium underline underline-offset-2">
          Alterar
        </Link>
      </span>
    </p>
  );
}

export const metadata: Metadata = { title: "Triagem" };

export default function TriagemPage({ params }: PageProps<"/obras/[obraId]">) {
  return (
    <>
      <SectionHeader title="Triagem" description="Confira o que a IA entendeu de cada mensagem antes de registrar." />
      <Suspense fallback={<ListSkeleton />}>
        <TriagemList params={params} />
      </Suspense>
    </>
  );
}

async function TriagemList({ params }: Pick<PageProps<"/obras/[obraId]">, "params">) {
  const { obraId } = await params;
  const { db, obra } = await getObraContext(obraId);
  const eventos = await listPendentesRevisao(db, obra.id);
  const precisaMateriais = eventos.some((evento) => evento.tipo_evento === "gasto" || evento.tipo_evento === "lista_materiais");
  const [materiais, documentos] = await Promise.all([
    precisaMateriais ? listMateriais(db, obra.id) : Promise.resolve([]),
    documentosPorMensagem(
      db,
      obra.id,
      eventos.filter((evento) => evento.tipo_midia === "imagem" || evento.tipo_midia === "documento").map((evento) => evento.whatsapp_message_id),
    ),
  ]);
  const atuais = materiais.map(toMaterialAtual);
  const contexto: TriagemContexto = {
    materiais: materiais.map((material) => ({
      id: material.id,
      descricao: material.descricao,
      grupo: material.grupo,
      detalhe: formatQuantidade(material.quantidade, material.unidade),
      comprado: material.comprado,
    })),
    diffs: Object.fromEntries(
      eventos.flatMap((evento) =>
        evento.tipo_evento === "lista_materiais" ? [[evento.id, diffLista(atuais, evento.dados_extraidos.itens)]] : [],
      ),
    ),
    arquivos: Object.fromEntries(
      Object.entries(documentos).map(([messageId, documentoId]) => [messageId, `/obras/${obra.id}/documentos/${documentoId}`]),
    ),
    itensPorMensagem: eventos.reduce<Record<string, number>>((contagem, evento) => {
      contagem[evento.whatsapp_message_id] = (contagem[evento.whatsapp_message_id] ?? 0) + 1;
      return contagem;
    }, {}),
  };

  const aviso = <AvisoAutomatico obraId={obra.id} tipos={obra.aprovacao_automatica} />;

  if (eventos.length === 0) {
    return (
      <>
        {aviso}
        <EmptyState icon={Inbox} title="Nada para revisar">
          Pendências, gastos, registros do diário e listas de materiais enviados no grupo da obra aparecem aqui para você aprovar.
        </EmptyState>
      </>
    );
  }

  return (
    <section aria-label="Eventos aguardando revisão" className="px-4">
      <div className="-mx-4">{aviso}</div>
      <p className="mb-3 px-1 text-sm text-lapis">
        {eventos.length === 1 ? "1 evento aguardando revisão" : `${eventos.length} eventos aguardando revisão`}
      </p>
      <ul className="space-y-3">
        {eventos.map((evento) => (
          <li key={evento.id}>
            <TriagemCard evento={evento} contexto={contexto} />
          </li>
        ))}
      </ul>
    </section>
  );
}
