"use client";

import { useActionState, useState } from "react";
import { Check, ChevronDown, LoaderCircle, Paperclip, X } from "lucide-react";
import { aprovarEventoAction, descartarEventoAction, type ActionState } from "@/app/(app)/obras/[obraId]/actions";
import type { EventoRow } from "@/lib/db/eventos";
import { CATEGORIAS_GASTO } from "@/lib/extraction/constants";
import { CATEGORIA_LABEL, formatDateTime, formatDecimalInput } from "@/lib/format";
import type { DiffLista } from "@/lib/materiais/diff";
import { MidiaIcon, TipoBadge } from "./evento-meta";
import { GastoItensField, type MaterialOpcao } from "./gasto-itens-field";
import { ListaMateriaisDiff } from "./lista-materiais-diff";

const INITIAL: ActionState = { error: null };

const inputClass =
  "w-full rounded-none border-0 border-b border-linha bg-transparent px-0 py-1.5 text-[15px] text-grafite placeholder:text-lapis/70 focus:border-grafite focus:ring-0 focus:outline-none";

/** Texto que pode ser longo (título, descrição): cresce com o conteúdo em vez de cortar. */
const textoLongoClass = `${inputClass} field-sizing-content min-h-[2.25rem] resize-none`;

/** Título e descrição são uma linha só: Enter não quebra linha (nem envia o card). */
function semQuebra(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key === "Enter") event.preventDefault();
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="block text-xs text-lapis">
        {label}
      </label>
      {children}
    </div>
  );
}

function PendenciaFields({ id, dados }: { id: string; dados: Extract<EventoRow, { tipo_evento: "pendencia" }>["dados_extraidos"] }) {
  const [trava, setTrava] = useState(dados.trava_etapa);
  return (
    <div className="space-y-3">
      <Field label="Título" htmlFor={`${id}-titulo`}>
        <textarea
          id={`${id}-titulo`}
          name="titulo"
          onKeyDown={semQuebra}
          defaultValue={dados.titulo}
          required
          rows={1}
          className={`${textoLongoClass} font-semibold`}
        />
      </Field>
      <div className="grid grid-cols-[1fr_9.5rem] gap-4">
        <Field label="Responsável" htmlFor={`${id}-responsavel`}>
          <input id={`${id}-responsavel`} name="responsavel" defaultValue={dados.responsavel} className={inputClass} />
        </Field>
        <Field label="Prazo" htmlFor={`${id}-prazo`}>
          <input id={`${id}-prazo`} name="prazo_data" type="date" defaultValue={dados.prazo_data ?? ""} className={inputClass} />
        </Field>
      </div>
      <div className="space-y-2">
        <label className="flex w-fit items-center gap-2 py-1 text-sm">
          <input
            type="checkbox"
            name="trava_etapa"
            checked={trava}
            onChange={(event) => setTrava(event.target.checked)}
            className="size-4 accent-interdicao"
          />
          Trava etapa
        </label>
        {trava ? (
          <div className="border-l-2 border-interdicao pl-3">
            <Field label="Etapa travada" htmlFor={`${id}-etapa`}>
              <input
                id={`${id}-etapa`}
                name="etapa_afetada"
                defaultValue={dados.etapa_afetada ?? ""}
                placeholder="Ex.: Elétrica"
                className={inputClass}
              />
            </Field>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function GastoFields({
  id,
  dados,
  materiais,
}: {
  id: string;
  dados: Extract<EventoRow, { tipo_evento: "gasto" }>["dados_extraidos"];
  materiais: ReadonlyArray<MaterialOpcao>;
}) {
  return (
    <div className="space-y-3">
      <Field label="Descrição" htmlFor={`${id}-descricao`}>
        <textarea
          id={`${id}-descricao`}
          name="descricao"
          onKeyDown={semQuebra}
          defaultValue={dados.descricao}
          required
          rows={1}
          className={`${textoLongoClass} font-semibold`}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Valor (R$)" htmlFor={`${id}-valor`}>
          <input
            id={`${id}-valor`}
            name="valor_total"
            inputMode="decimal"
            defaultValue={formatDecimalInput(dados.valor_total)}
            required
            className={`${inputClass} wide text-lg font-bold tabular-nums`}
          />
        </Field>
        <Field label="Pago em" htmlFor={`${id}-data`}>
          <input id={`${id}-data`} name="data_pagamento" type="date" defaultValue={dados.data_pagamento ?? ""} className={inputClass} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Categoria" htmlFor={`${id}-categoria`}>
          <select id={`${id}-categoria`} name="categoria" defaultValue={dados.categoria} className={inputClass}>
            {CATEGORIAS_GASTO.map((categoria) => (
              <option key={categoria} value={categoria}>
                {CATEGORIA_LABEL[categoria]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Fornecedor ou recebedor" htmlFor={`${id}-fornecedor`}>
          <input
            id={`${id}-fornecedor`}
            name="fornecedor_ou_recebedor"
            defaultValue={dados.fornecedor_ou_recebedor ?? ""}
            placeholder="Não informado"
            className={inputClass}
          />
        </Field>
      </div>
      {dados.categoria === "material" || dados.itens_sugeridos.length > 0 ? (
        <GastoItensField opcoes={materiais} sugeridos={dados.itens_sugeridos} />
      ) : null}
    </div>
  );
}

function DiarioFields({ id, dados }: { id: string; dados: Extract<EventoRow, { tipo_evento: "diario" }>["dados_extraidos"] }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Ambiente" htmlFor={`${id}-ambiente`}>
          <input id={`${id}-ambiente`} name="ambiente" defaultValue={dados.ambiente} required className={`${inputClass} font-semibold`} />
        </Field>
        <Field label="Equipe" htmlFor={`${id}-equipe`}>
          <input id={`${id}-equipe`} name="equipe_presente" defaultValue={dados.equipe_presente ?? ""} className={inputClass} />
        </Field>
      </div>
      <Field label="Avanço realizado" htmlFor={`${id}-avanco`}>
        <textarea
          id={`${id}-avanco`}
          name="avanco_realizado"
          defaultValue={dados.avanco_realizado}
          required
          rows={2}
          className={`${textoLongoClass} min-h-[3.75rem]`}
        />
      </Field>
    </div>
  );
}

function EditableFields({ evento, contexto }: { evento: EventoRow; contexto: TriagemContexto }) {
  switch (evento.tipo_evento) {
    case "pendencia":
      return <PendenciaFields id={evento.id} dados={evento.dados_extraidos} />;
    case "gasto":
      return <GastoFields id={evento.id} dados={evento.dados_extraidos} materiais={contexto.materiais} />;
    case "diario":
      return <DiarioFields id={evento.id} dados={evento.dados_extraidos} />;
    case "lista_materiais": {
      const diff = contexto.diffs[evento.id];
      return diff ? <ListaMateriaisDiff titulo={evento.dados_extraidos.titulo} diff={diff} /> : null;
    }
  }
}

/** Dados da obra que alguns cards precisam: itens da lista (gastos) e diffs já calculados no servidor (listas). */
export interface TriagemContexto {
  materiais: ReadonlyArray<MaterialOpcao>;
  diffs: Readonly<Record<string, DiffLista>>;
  /** Quantos itens na fila vieram de cada mensagem (`whatsapp_message_id`): um áudio pode tratar de vários assuntos. */
  itensPorMensagem: Readonly<Record<string, number>>;
  /** Link do arquivo guardado (nota, comprovante, documento) por mensagem. */
  arquivos: Readonly<Record<string, string>>;
}

export function TriagemCard({ evento, contexto }: { evento: EventoRow; contexto: TriagemContexto }) {
  const [approveState, approve, approving] = useActionState(aprovarEventoAction, INITIAL);
  const [discardState, discard, discarding] = useActionState(descartarEventoAction, INITIAL);
  const busy = approving || discarding;
  const error = approveState.error ?? discardState.error;
  const itensDaMensagem = contexto.itensPorMensagem[evento.whatsapp_message_id] ?? 1;
  const arquivo = contexto.arquivos[evento.whatsapp_message_id];

  return (
    <article className="rounded-lg border border-linha bg-papel" aria-busy={busy}>
      <form action={approve} className="p-4">
        <input type="hidden" name="id" value={evento.id} />
        <input type="hidden" name="obraId" value={evento.obra_id} />

        <div className="mb-3 flex items-center gap-2 text-sm">
          <TipoBadge tipo={evento.tipo_evento} />
          <span className="min-w-0 flex-1 truncate font-medium">{evento.remetente}</span>
          <MidiaIcon tipo={evento.tipo_midia} />
          <time dateTime={evento.created_at} className="shrink-0 text-xs text-lapis tabular-nums">
            {formatDateTime(evento.created_at)}
          </time>
        </div>
        {itensDaMensagem > 1 ? (
          <p className="-mt-1.5 mb-3 text-xs text-lapis">Esta mensagem gerou {itensDaMensagem} itens para revisar.</p>
        ) : null}

        <fieldset disabled={busy} className="min-w-0">
          <EditableFields evento={evento} contexto={contexto} />
        </fieldset>

        <details className="group mt-4 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-lapis hover:text-grafite">
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            Mensagem original
            {arquivo ? (
              <a
                href={arquivo}
                target="_blank"
                rel="noopener"
                onClick={(event) => event.stopPropagation()}
                className="ml-auto inline-flex items-center gap-1 font-medium text-grafite underline-offset-2 hover:underline"
              >
                <Paperclip className="size-4" aria-hidden />
                Ver arquivo
              </a>
            ) : null}
          </summary>
          <p className="mt-2 border-l-2 border-linha pl-3 whitespace-pre-line text-grafite/90">
            {evento.texto_original_ou_transcricao}
          </p>
        </details>

        {error ? (
          <p role="alert" className="mt-3 rounded bg-interdicao-claro px-3 py-2 text-sm text-interdicao">
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex gap-3">
          <button
            type="submit"
            formAction={discard}
            formNoValidate
            disabled={busy}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-linha text-sm font-semibold text-lapis hover:border-grafite hover:text-grafite disabled:opacity-50"
          >
            {discarding ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <X className="size-4" aria-hidden />}
            Descartar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex h-11 flex-[1.6] items-center justify-center gap-1.5 rounded-md bg-grafite text-sm font-semibold text-papel hover:bg-prumo disabled:opacity-50"
          >
            {approving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
            {evento.tipo_evento === "lista_materiais" ? "Atualizar lista" : "Aprovar"}
          </button>
        </div>
      </form>
    </article>
  );
}
