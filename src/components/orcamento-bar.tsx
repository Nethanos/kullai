import { formatBRL } from "@/lib/format";
import type { UsoOrcamento } from "@/lib/obras/resumo";

/** Barra de consumo do orçamento. `tone="escuro"` para uso sobre o cartão grafite. */
export function OrcamentoBar({
  uso,
  orcamento,
  tone,
}: {
  uso: UsoOrcamento;
  orcamento: number;
  tone: "escuro" | "claro";
}) {
  const largura = Math.min(uso.percentual, 100);
  const trilho = tone === "escuro" ? "bg-papel/15" : "bg-concreto";
  const preenchimento = uso.estourado ? "bg-interdicao" : tone === "escuro" ? "bg-papel" : "bg-prumo";
  const secundario = tone === "escuro" ? "text-papel/70" : "text-lapis";

  return (
    <div>
      <div
        role="meter"
        aria-label="Orçamento consumido"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={largura}
        aria-valuetext={`${uso.percentual}% do orçamento`}
        className={`h-2 overflow-hidden rounded-full ${trilho}`}
      >
        <div className={`h-full rounded-full ${preenchimento}`} style={{ width: `${largura}%` }} />
      </div>
      <div className={`mt-1.5 flex justify-between gap-3 text-xs ${secundario}`}>
        <span>
          {uso.percentual}% de {formatBRL(orcamento)}
        </span>
        <span className={uso.estourado ? "font-semibold text-interdicao" : undefined}>
          {uso.estourado ? `Estourou ${formatBRL(-uso.saldo)}` : `Saldo ${formatBRL(uso.saldo)}`}
        </span>
      </div>
    </div>
  );
}
