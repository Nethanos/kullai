"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Image as ImageIcon, type LucideIcon } from "lucide-react";
import type { TipoEventoAcionavel } from "@/lib/extraction/constants";
import { formatBRL, formatDateTime } from "@/lib/format";

export interface DocumentoView {
  id: string;
  href: string;
  nome: string;
  tipo: "foto" | "pdf" | "word" | "planilha" | "outro";
  remetente: string;
  createdAt: string;
  tamanho: string;
  eventos: ReadonlyArray<{ tipo: TipoEventoAcionavel; pendente: boolean; texto: string; valor: number | null }>;
}

type Filtro = "todos" | "notas" | "outros";

const FILTROS: ReadonlyArray<{ id: Filtro; label: string }> = [
  { id: "todos", label: "Todos" },
  { id: "notas", label: "Notas" },
  { id: "outros", label: "Outros" },
];

/** Nota ou comprovante (filtro "Notas"): arquivo que virou um gasto. */
const ehNota = (documento: DocumentoView) => documento.eventos.some((evento) => evento.tipo === "gasto");

const ICONE: Record<DocumentoView["tipo"], { icon: LucideIcon; label: string; className: string }> = {
  foto: { icon: ImageIcon, label: "Foto", className: "bg-concreto text-grafite" },
  pdf: { icon: FileText, label: "PDF", className: "bg-interdicao-claro text-interdicao" },
  word: { icon: FileText, label: "Word", className: "bg-concreto text-grafite" },
  planilha: { icon: FileSpreadsheet, label: "Planilha", className: "bg-prumo-claro text-prumo" },
  outro: { icon: FileText, label: "Arquivo", className: "bg-concreto text-grafite" },
};

const NOME_EVENTO: Record<TipoEventoAcionavel, string> = {
  gasto: "Gasto",
  pendencia: "Pendência",
  diario: "Diário",
  lista_materiais: "Lista de materiais",
};

export function DocumentosLista({ documentos }: { documentos: ReadonlyArray<DocumentoView> }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const passa = (documento: DocumentoView, id: Filtro) =>
    id === "todos" ? true : id === "notas" ? ehNota(documento) : !ehNota(documento);
  const visiveis = documentos.filter((documento) => passa(documento, filtro));

  return (
    <section aria-label="Documentos da obra">
      <div role="radiogroup" aria-label="Mostrar" className="mx-4 grid grid-cols-3 rounded-md bg-concreto p-1 ring-1 ring-linha">
        {FILTROS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={filtro === id}
            onClick={() => setFiltro(id)}
            className="rounded px-3 py-1.5 text-sm font-medium text-lapis aria-checked:bg-papel aria-checked:text-grafite aria-checked:shadow-sm"
          >
            {label} <span className="tabular-nums">{documentos.filter((documento) => passa(documento, id)).length}</span>
          </button>
        ))}
      </div>

      {visiveis.length === 0 ? (
        <p className="mx-5 mt-6 text-center text-sm text-lapis">
          {filtro === "notas" ? "Nenhuma nota ou comprovante ainda." : "Nenhum outro documento ainda."}
        </p>
      ) : (
        <ul className="mx-4 mt-4 divide-y divide-linha overflow-hidden rounded-lg border border-linha bg-papel">
          {visiveis.map((documento) => (
            <DocumentoItem key={documento.id} documento={documento} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DocumentoItem({ documento }: { documento: DocumentoView }) {
  const { icon: Icon, label, className } = ICONE[documento.tipo];
  return (
    <li>
      <a
        href={documento.href}
        target="_blank"
        rel="noopener"
        className="flex gap-3 px-4 py-3 hover:bg-concreto/60 focus-visible:bg-concreto/60 focus-visible:outline-none"
      >
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-md ${className}`}>
          <Icon className="size-5" aria-label={label} role="img" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{documento.nome}</span>
          <span className="block truncate text-sm text-lapis">
            {documento.remetente}, {formatDateTime(documento.createdAt)}, {documento.tamanho}
          </span>
          {documento.eventos.length > 0 ? (
            <span className="mt-1.5 block space-y-0.5">
              {documento.eventos.map((evento, indice) => (
                <span key={indice} className="flex items-baseline gap-1.5 text-sm">
                  <span className="shrink-0 font-medium">{NOME_EVENTO[evento.tipo]}</span>
                  <span className="min-w-0 flex-1 truncate text-lapis">{evento.texto}</span>
                  {evento.valor !== null ? <span className="shrink-0 font-semibold tabular-nums">{formatBRL(evento.valor)}</span> : null}
                </span>
              ))}
            </span>
          ) : null}
          {documento.eventos.some((evento) => evento.pendente) ? (
            <span className="mt-1.5 inline-block rounded bg-trena-claro px-1.5 py-0.5 text-xs font-semibold text-trena">
              Aguardando revisão na Triagem
            </span>
          ) : null}
        </span>
      </a>
    </li>
  );
}
