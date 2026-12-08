import type { Metadata } from "next";
import { Suspense } from "react";
import { FolderOpen } from "lucide-react";
import { DocumentsList, type DocumentView } from "@/components/documents-list";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { listDocuments, type DocumentWithEvents } from "@/lib/db/documents";
import { formatDateTime, formatFileSize } from "@/lib/format";
import { baseMime, isDocxMime, isSpreadsheetMime } from "@/lib/materials/file-types";
import { getProjectContext } from "@/lib/projects/context";

export const metadata: Metadata = { title: "Documentos" };

export default function DocumentsPage({ params }: PageProps<"/obras/[projectId]/documentos">) {
  return (
    <>
      <SectionHeader title="Documentos" description="Notas, comprovantes e arquivos recebidos no grupo ou importados no app." />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <DocumentsContent params={params} />
      </Suspense>
    </>
  );
}

function fileType(document: DocumentWithEvents): DocumentView["kind"] {
  if (document.media_type === "image") return "photo";
  if (baseMime(document.mime_type) === "application/pdf") return "pdf";
  if (isDocxMime(document.mime_type)) return "word";
  if (isSpreadsheetMime(document.mime_type)) return "spreadsheet";
  return "other";
}

async function DocumentsContent({ params }: Pick<PageProps<"/obras/[projectId]/documentos">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const documents = await listDocuments(db, project.id);

  if (documents.length === 0) {
    return (
      <EmptyState icon={FolderOpen} title="Nenhum documento ainda">
        PDFs, documentos do Word, planilhas e fotos de notas e comprovantes enviados no grupo da obra ficam guardados aqui.
      </EmptyState>
    );
  }

  const views: DocumentView[] = documents.map((document) => ({
    id: document.id,
    href: `/obras/${project.id}/documentos/${document.id}`,
    name: document.file_name ?? `Foto de ${formatDateTime(document.created_at)}`,
    kind: fileType(document),
    sender: document.sender,
    createdAt: document.created_at,
    size: formatFileSize(document.size_bytes),
    events: document.events.map((event) => ({
      type: event.type,
      pending: event.status === "pending_review",
      text: event.text,
      amount: event.amount,
    })),
  }));

  return (
    <div className="lg:max-w-4xl">
      <DocumentsList documents={views} />
    </div>
  );
}
