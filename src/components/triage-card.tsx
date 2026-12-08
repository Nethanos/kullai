"use client";

import { useActionState, useState } from "react";
import { Check, ChevronDown, LoaderCircle, Paperclip, X } from "lucide-react";
import { approveEventAction, discardEventAction, type ActionState } from "@/app/(app)/obras/[projectId]/actions";
import type { EventRow } from "@/lib/db/events";
import { EXPENSE_CATEGORIES } from "@/lib/extraction/constants";
import { CATEGORY_LABEL, formatDateTime, formatDecimalInput } from "@/lib/format";
import type { ListDiff } from "@/lib/materials/diff";
import { MediaIcon, TypeBadge } from "./event-meta";
import { ExpenseItemsField, type MaterialOption } from "./expense-items-field";
import { MaterialsListDiff } from "./materials-list-diff";

const INITIAL: ActionState = { error: null };

const inputClass =
  "w-full rounded-none border-0 border-b border-linha bg-transparent px-0 py-1.5 text-[15px] text-grafite placeholder:text-lapis/70 focus:border-grafite focus:ring-0 focus:outline-none";

/** Text that may be long (title, description): grows with the content instead of clipping. */
const longTextClass = `${inputClass} field-sizing-content min-h-[2.25rem] resize-none`;

/** Title and description are single-line: Enter does not break the line (nor submit the card). */
function noLineBreak(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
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

function TaskFields({ id, data }: { id: string; data: Extract<EventRow, { event_type: "task" }>["extracted_data"] }) {
  const [blocks, setBlocks] = useState(data.blocks_stage);
  return (
    <div className="space-y-3">
      <Field label="Título" htmlFor={`${id}-title`}>
        <textarea
          id={`${id}-title`}
          name="title"
          onKeyDown={noLineBreak}
          defaultValue={data.title}
          required
          rows={1}
          className={`${longTextClass} font-semibold`}
        />
      </Field>
      <div className="grid grid-cols-[1fr_9.5rem] gap-4">
        <Field label="Responsável" htmlFor={`${id}-assignee`}>
          <input id={`${id}-assignee`} name="assignee" defaultValue={data.assignee} className={inputClass} />
        </Field>
        <Field label="Prazo" htmlFor={`${id}-due`}>
          <input id={`${id}-due`} name="due_date" type="date" defaultValue={data.due_date ?? ""} className={inputClass} />
        </Field>
      </div>
      <div className="space-y-2">
        <label className="flex w-fit items-center gap-2 py-1 text-sm">
          <input
            type="checkbox"
            name="blocks_stage"
            checked={blocks}
            onChange={(event) => setBlocks(event.target.checked)}
            className="size-4 accent-interdicao"
          />
          Trava etapa
        </label>
        {blocks ? (
          <div className="border-l-2 border-interdicao pl-3">
            <Field label="Etapa travada" htmlFor={`${id}-stage`}>
              <input
                id={`${id}-stage`}
                name="affected_stage"
                defaultValue={data.affected_stage ?? ""}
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

function ExpenseFields({
  id,
  data,
  materials,
}: {
  id: string;
  data: Extract<EventRow, { event_type: "expense" }>["extracted_data"];
  materials: ReadonlyArray<MaterialOption>;
}) {
  return (
    <div className="space-y-3">
      <Field label="Descrição" htmlFor={`${id}-description`}>
        <textarea
          id={`${id}-description`}
          name="description"
          onKeyDown={noLineBreak}
          defaultValue={data.description}
          required
          rows={1}
          className={`${longTextClass} font-semibold`}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Valor (R$)" htmlFor={`${id}-amount`}>
          <input
            id={`${id}-amount`}
            name="total_amount"
            inputMode="decimal"
            defaultValue={formatDecimalInput(data.total_amount)}
            required
            className={`${inputClass} wide text-lg font-bold tabular-nums`}
          />
        </Field>
        <Field label="Pago em" htmlFor={`${id}-paid-on`}>
          <input id={`${id}-paid-on`} name="paid_on" type="date" defaultValue={data.paid_on ?? ""} className={inputClass} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Categoria" htmlFor={`${id}-category`}>
          <select id={`${id}-category`} name="category" defaultValue={data.category} className={inputClass}>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABEL[category]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Fornecedor ou recebedor" htmlFor={`${id}-payee`}>
          <input
            id={`${id}-payee`}
            name="payee"
            defaultValue={data.payee ?? ""}
            placeholder="Não informado"
            className={inputClass}
          />
        </Field>
      </div>
      {data.category === "material" || data.suggested_material_ids.length > 0 ? (
        <ExpenseItemsField options={materials} suggested={data.suggested_material_ids} />
      ) : null}
    </div>
  );
}

function DailyLogFields({ id, data }: { id: string; data: Extract<EventRow, { event_type: "daily_log" }>["extracted_data"] }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Ambiente" htmlFor={`${id}-area`}>
          <input id={`${id}-area`} name="area" defaultValue={data.area} required className={`${inputClass} font-semibold`} />
        </Field>
        <Field label="Equipe" htmlFor={`${id}-crew`}>
          <input id={`${id}-crew`} name="crew" defaultValue={data.crew ?? ""} className={inputClass} />
        </Field>
      </div>
      <Field label="Avanço realizado" htmlFor={`${id}-progress`}>
        <textarea
          id={`${id}-progress`}
          name="progress"
          defaultValue={data.progress}
          required
          rows={2}
          className={`${longTextClass} min-h-[3.75rem]`}
        />
      </Field>
    </div>
  );
}

function EditableFields({ event, context }: { event: EventRow; context: TriageContext }) {
  switch (event.event_type) {
    case "task":
      return <TaskFields id={event.id} data={event.extracted_data} />;
    case "expense":
      return <ExpenseFields id={event.id} data={event.extracted_data} materials={context.materials} />;
    case "daily_log":
      return <DailyLogFields id={event.id} data={event.extracted_data} />;
    case "materials_list": {
      const diff = context.diffs[event.id];
      return diff ? <MaterialsListDiff title={event.extracted_data.title} diff={diff} /> : null;
    }
  }
}

/** Project data some cards need: list items (expenses) and diffs already computed on the server (lists). */
export interface TriageContext {
  materials: ReadonlyArray<MaterialOption>;
  diffs: Readonly<Record<string, ListDiff>>;
  /** How many queued items came from each message (`whatsapp_message_id`): one audio may cover several topics. */
  itemsPerMessage: Readonly<Record<string, number>>;
  /** Link to the stored file (invoice, receipt, document) per message. */
  files: Readonly<Record<string, string>>;
}

export function TriageCard({ event, context }: { event: EventRow; context: TriageContext }) {
  const [approveState, approve, approving] = useActionState(approveEventAction, INITIAL);
  const [discardState, discard, discarding] = useActionState(discardEventAction, INITIAL);
  const busy = approving || discarding;
  const error = approveState.error ?? discardState.error;
  const messageItems = context.itemsPerMessage[event.whatsapp_message_id] ?? 1;
  const file = context.files[event.whatsapp_message_id];

  return (
    <article className="rounded-lg border border-linha bg-papel" aria-busy={busy}>
      <form action={approve} className="p-4">
        <input type="hidden" name="id" value={event.id} />
        <input type="hidden" name="projectId" value={event.project_id} />

        <div className="mb-3 flex items-center gap-2 text-sm">
          <TypeBadge type={event.event_type} />
          <span className="min-w-0 flex-1 truncate font-medium">{event.sender}</span>
          <MediaIcon type={event.media_type} />
          <time dateTime={event.created_at} className="shrink-0 text-xs text-lapis tabular-nums">
            {formatDateTime(event.created_at)}
          </time>
        </div>
        {messageItems > 1 ? (
          <p className="-mt-1.5 mb-3 text-xs text-lapis">Esta mensagem gerou {messageItems} itens para revisar.</p>
        ) : null}

        <fieldset disabled={busy} className="min-w-0">
          <EditableFields event={event} context={context} />
        </fieldset>

        <details className="group mt-4 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-lapis hover:text-grafite">
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            Mensagem original
            {file ? (
              <a
                href={file}
                target="_blank"
                rel="noopener"
                onClick={(clickEvent) => clickEvent.stopPropagation()}
                className="ml-auto inline-flex items-center gap-1 font-medium text-grafite underline-offset-2 hover:underline"
              >
                <Paperclip className="size-4" aria-hidden />
                Ver arquivo
              </a>
            ) : null}
          </summary>
          <p className="mt-2 border-l-2 border-linha pl-3 whitespace-pre-line text-grafite/90">
            {event.original_text}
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
            {event.event_type === "materials_list" ? "Atualizar lista" : "Aprovar"}
          </button>
        </div>
      </form>
    </article>
  );
}
