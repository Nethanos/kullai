import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Inbox, Zap } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/list-skeleton";
import { SectionHeader } from "@/components/page-header";
import { TriageCard, type TriageContext } from "@/components/triage-card";
import { documentsByMessage } from "@/lib/db/documents";
import { listPendingReview } from "@/lib/db/events";
import { listMaterials, toCurrentMaterial } from "@/lib/db/materials";
import { diffList } from "@/lib/materials/diff";
import { formatQuantity } from "@/lib/materials/format";
import type { ActionableEventType } from "@/lib/extraction/constants";
import { getProjectContext } from "@/lib/projects/context";

const AUTO_LABEL: Record<ActionableEventType, string> = {
  task: "pendências",
  expense: "gastos",
  daily_log: "diário",
  materials_list: "listas de materiais",
};

/** `["expense", "daily_log"]` → `gastos e diário`. */
function listTypes(types: readonly ActionableEventType[]): string {
  const names = types.map((type) => AUTO_LABEL[type]);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

/** Reminds what skips Triage, with a shortcut to change it. */
function AutoApprovalNotice({ projectId, types }: { projectId: string; types: readonly ActionableEventType[] }) {
  if (types.length === 0) return null;
  return (
    <p className="mx-4 mb-3 flex items-start gap-2 rounded-md bg-concreto px-3 py-2 text-sm">
      <Zap className="mt-0.5 size-4 shrink-0 text-lapis" aria-hidden />
      <span>
        Aprovação automática: {listTypes(types)} não passam por aqui.{" "}
        <Link href={`/obras/${projectId}/configuracoes#aprovacao-automatica`} className="font-medium underline underline-offset-2">
          Alterar
        </Link>
      </span>
    </p>
  );
}

export const metadata: Metadata = { title: "Triagem" };

export default function TriagePage({ params }: PageProps<"/obras/[projectId]">) {
  return (
    <>
      <SectionHeader title="Triagem" description="Confira o que a IA entendeu de cada mensagem antes de registrar." />
      <Suspense fallback={<ListSkeleton />}>
        <TriageList params={params} />
      </Suspense>
    </>
  );
}

async function TriageList({ params }: Pick<PageProps<"/obras/[projectId]">, "params">) {
  const { projectId } = await params;
  const { db, project } = await getProjectContext(projectId);
  const events = await listPendingReview(db, project.id);
  const needsMaterials = events.some((event) => event.event_type === "expense" || event.event_type === "materials_list");
  const [materials, documents] = await Promise.all([
    needsMaterials ? listMaterials(db, project.id) : Promise.resolve([]),
    documentsByMessage(
      db,
      project.id,
      events.filter((event) => event.media_type === "image" || event.media_type === "document").map((event) => event.whatsapp_message_id),
    ),
  ]);
  const current = materials.map(toCurrentMaterial);
  const context: TriageContext = {
    materials: materials.map((material) => ({
      id: material.id,
      description: material.description,
      section: material.section,
      detail: formatQuantity(material.quantity, material.unit),
      purchased: material.purchased,
    })),
    diffs: Object.fromEntries(
      events.flatMap((event) =>
        event.event_type === "materials_list" ? [[event.id, diffList(current, event.extracted_data.items)]] : [],
      ),
    ),
    files: Object.fromEntries(
      Object.entries(documents).map(([messageId, documentId]) => [messageId, `/obras/${project.id}/documentos/${documentId}`]),
    ),
    itemsPerMessage: events.reduce<Record<string, number>>((count, event) => {
      count[event.whatsapp_message_id] = (count[event.whatsapp_message_id] ?? 0) + 1;
      return count;
    }, {}),
  };

  const notice = <AutoApprovalNotice projectId={project.id} types={project.auto_approve_types} />;

  if (events.length === 0) {
    return (
      <>
        {notice}
        <EmptyState icon={Inbox} title="Nada para revisar">
          Pendências, gastos, registros do diário e listas de materiais enviados no grupo da obra aparecem aqui para você aprovar.
        </EmptyState>
      </>
    );
  }

  return (
    <section aria-label="Eventos aguardando revisão" className="px-4">
      <div className="-mx-4">{notice}</div>
      <p className="mb-3 px-1 text-sm text-lapis">
        {events.length === 1 ? "1 evento aguardando revisão" : `${events.length} eventos aguardando revisão`}
      </p>
      <ul className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
        {events.map((event) => (
          <li key={event.id}>
            <TriageCard event={event} context={context} />
          </li>
        ))}
      </ul>
    </section>
  );
}
