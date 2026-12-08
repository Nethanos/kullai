"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Image as ImageIcon, type LucideIcon } from "lucide-react";
import type { ActionableEventType } from "@/lib/extraction/constants";
import { formatBRL, formatDateTime } from "@/lib/format";

export interface DocumentView {
  id: string;
  href: string;
  name: string;
  kind: "photo" | "pdf" | "word" | "spreadsheet" | "other";
  sender: string;
  createdAt: string;
  size: string;
  events: ReadonlyArray<{ type: ActionableEventType; pending: boolean; text: string; amount: number | null }>;
}

type Filter = "all" | "receipts" | "others";

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "receipts", label: "Notas" },
  { id: "others", label: "Outros" },
];

/** Invoice or receipt ("Notas" filter): a file that became an expense. */
const isReceipt = (document: DocumentView) => document.events.some((event) => event.type === "expense");

const ICON: Record<DocumentView["kind"], { icon: LucideIcon; label: string; className: string }> = {
  photo: { icon: ImageIcon, label: "Foto", className: "bg-concreto text-grafite" },
  pdf: { icon: FileText, label: "PDF", className: "bg-interdicao-claro text-interdicao" },
  word: { icon: FileText, label: "Word", className: "bg-concreto text-grafite" },
  spreadsheet: { icon: FileSpreadsheet, label: "Planilha", className: "bg-prumo-claro text-prumo" },
  other: { icon: FileText, label: "Arquivo", className: "bg-concreto text-grafite" },
};

const EVENT_NAME: Record<ActionableEventType, string> = {
  expense: "Gasto",
  task: "Pendência",
  daily_log: "Diário",
  materials_list: "Lista de materiais",
};

export function DocumentsList({ documents }: { documents: ReadonlyArray<DocumentView> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const matches = (document: DocumentView, id: Filter) =>
    id === "all" ? true : id === "receipts" ? isReceipt(document) : !isReceipt(document);
  const visible = documents.filter((document) => matches(document, filter));

  return (
    <section aria-label="Documentos da obra">
      <div role="radiogroup" aria-label="Mostrar" className="mx-4 grid grid-cols-3 rounded-md bg-concreto p-1 ring-1 ring-linha">
        {FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={filter === id}
            onClick={() => setFilter(id)}
            className="rounded px-3 py-1.5 text-sm font-medium text-lapis aria-checked:bg-papel aria-checked:text-grafite aria-checked:shadow-sm"
          >
            {label} <span className="tabular-nums">{documents.filter((document) => matches(document, id)).length}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="mx-5 mt-6 text-center text-sm text-lapis">
          {filter === "receipts" ? "Nenhuma nota ou comprovante ainda." : "Nenhum outro documento ainda."}
        </p>
      ) : (
        <ul className="mx-4 mt-4 divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-papel">
          {visible.map((document) => (
            <DocumentItem key={document.id} document={document} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DocumentItem({ document }: { document: DocumentView }) {
  const { icon: Icon, label, className } = ICON[document.kind];
  return (
    <li>
      <a
        href={document.href}
        target="_blank"
        rel="noopener"
        className="flex gap-3 px-4 py-3 hover:bg-concreto/60 focus-visible:bg-concreto/60 focus-visible:outline-none"
      >
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-md ${className}`}>
          <Icon className="size-5" aria-label={label} role="img" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{document.name}</span>
          <span className="block truncate text-sm text-lapis">
            {document.sender}, {formatDateTime(document.createdAt)}, {document.size}
          </span>
          {document.events.length > 0 ? (
            <span className="mt-1.5 block space-y-0.5">
              {document.events.map((event, index) => (
                <span key={index} className="flex items-baseline gap-1.5 text-sm">
                  <span className="shrink-0 font-medium">{EVENT_NAME[event.type]}</span>
                  <span className="min-w-0 flex-1 truncate text-lapis">{event.text}</span>
                  {event.amount !== null ? <span className="shrink-0 font-semibold tabular-nums">{formatBRL(event.amount)}</span> : null}
                </span>
              ))}
            </span>
          ) : null}
          {document.events.some((event) => event.pending) ? (
            <span className="mt-1.5 inline-block rounded bg-trena-claro px-1.5 py-0.5 text-xs font-semibold text-trena">
              Aguardando revisão na Triagem
            </span>
          ) : null}
        </span>
      </a>
    </li>
  );
}
