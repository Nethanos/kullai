import type { Metadata } from "next";
import { Suspense } from "react";
import { FolderOpen } from "lucide-react";
import { DocumentosLista, type DocumentoView } from "@/components/documentos-lista";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { listDocumentos, type DocumentoComEventos } from "@/lib/db/documentos";
import { formatDateTime, formatTamanho } from "@/lib/format";
import { baseMime, isDocxMime, isPlanilhaMime } from "@/lib/materiais/arquivo";
import { getObraContext } from "@/lib/obras/context";

export const metadata: Metadata = { title: "Documentos" };

export default function DocumentosPage({ params }: PageProps<"/obras/[obraId]/documentos">) {
  return (
    <>
      <SectionHeader title="Documentos" description="Notas, comprovantes e arquivos recebidos no grupo ou importados no app." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <DocumentosContent params={params} />
      </Suspense>
    </>
  );
}

function tipoDoArquivo(documento: DocumentoComEventos): DocumentoView["tipo"] {
  if (documento.tipo_midia === "imagem") return "foto";
  if (baseMime(documento.mime_type) === "application/pdf") return "pdf";
  if (isDocxMime(documento.mime_type)) return "word";
  if (isPlanilhaMime(documento.mime_type)) return "planilha";
  return "outro";
}

async function DocumentosContent({ params }: Pick<PageProps<"/obras/[obraId]/documentos">, "params">) {
  const { obraId } = await params;
  const { db, obra } = await getObraContext(obraId);
  const documentos = await listDocumentos(db, obra.id);

  if (documentos.length === 0) {
    return (
      <EmptyState icon={FolderOpen} title="Nenhum documento ainda">
        PDFs, documentos do Word, planilhas e fotos de notas e comprovantes enviados no grupo da obra ficam guardados aqui.
      </EmptyState>
    );
  }

  const views: DocumentoView[] = documentos.map((documento) => ({
    id: documento.id,
    href: `/obras/${obra.id}/documentos/${documento.id}`,
    nome: documento.nome_arquivo ?? `Foto de ${formatDateTime(documento.created_at)}`,
    tipo: tipoDoArquivo(documento),
    remetente: documento.remetente,
    createdAt: documento.created_at,
    tamanho: formatTamanho(documento.tamanho_bytes),
    eventos: documento.eventos.map((evento) => ({
      tipo: evento.tipo,
      pendente: evento.status === "pendente_revisao",
      texto: evento.texto,
      valor: evento.valor,
    })),
  }));

  return <DocumentosLista documentos={views} />;
}
