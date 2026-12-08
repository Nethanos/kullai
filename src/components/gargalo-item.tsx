"use client";

import { useOptimistic, useState, useTransition } from "react";
import { CalendarClock, TriangleExclamationPoint, User } from "lucide-react";
import { alternarConcluidoAction } from "@/app/(app)/obras/[obraId]/actions";
import type { PendenciaRow } from "@/lib/db/eventos";
import { formatShortDate, prazoStatus, type PrazoStatus } from "@/lib/format";

const PRAZO_TONE: Record<PrazoStatus["tone"], string> = {
  atrasado: "text-interdicao font-semibold",
  hoje: "text-trena font-semibold",
  proximo: "text-trena",
  futuro: "text-lapis",
};

export function GargaloItem({ pendencia, today }: { pendencia: PendenciaRow; today: string }) {
  const [concluido, setConcluidoOtimista] = useOptimistic(pendencia.concluido);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const dados = pendencia.dados_extraidos;
  const travando = dados.trava_etapa && !concluido;
  const prazo = dados.prazo_data && !concluido ? prazoStatus(dados.prazo_data, today) : null;
  const checkboxId = `concluido-${pendencia.id}`;

  function toggle(next: boolean) {
    setError(null);
    startTransition(async () => {
      setConcluidoOtimista(next);
      const result = await alternarConcluidoAction(pendencia.obra_id, pendencia.id, next);
      if (result.error) setError(result.error);
    });
  }

  return (
    <li
      className={`relative flex overflow-hidden rounded-lg border bg-papel ${
        travando ? "border-interdicao" : "border-linha"
      } ${concluido ? "opacity-60" : ""}`}
    >
      {travando ? <span aria-hidden className="fita-zebrada w-2 shrink-0" /> : null}

      <div className="flex min-w-0 flex-1 gap-3 p-4">
        <input
          id={checkboxId}
          type="checkbox"
          checked={concluido}
          onChange={(event) => toggle(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-prumo"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={checkboxId} className={`block font-semibold ${concluido ? "line-through" : ""}`}>
            {dados.titulo}
          </label>

          {travando ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-interdicao">
              <TriangleExclamationPoint className="size-4 shrink-0" aria-hidden />
              {dados.etapa_afetada ? `Trava a etapa: ${dados.etapa_afetada}` : "Trava outra etapa da obra"}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-lapis">
            <span className="inline-flex items-center gap-1">
              <User className="size-3.5" aria-hidden />
              {dados.responsavel}
            </span>
            {dados.prazo_data ? (
              <span className={`inline-flex items-center gap-1 ${prazo ? PRAZO_TONE[prazo.tone] : ""}`}>
                <CalendarClock className="size-3.5" aria-hidden />
                <time dateTime={dados.prazo_data}>{formatShortDate(dados.prazo_data)}</time>
                {prazo ? <span>({prazo.label.toLowerCase()})</span> : null}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3.5" aria-hidden />
                Sem prazo
              </span>
            )}
          </div>

          {error ? (
            <p role="alert" className="mt-2 text-sm text-interdicao">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}
