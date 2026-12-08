import "server-only";
import type { Db } from "@/lib/db/client";
import { aprovarEvento, aprovarGasto, type EventoInserido } from "@/lib/db/eventos";
import { aplicarListaMateriais, listMateriais, toMaterialAtual } from "@/lib/db/materiais";
import type { TipoEventoAcionavel } from "@/lib/extraction/constants";
import { aplicacaoCompleta, diffLista } from "@/lib/materiais/diff";

/**
 * Aprova, sem passar pela Triagem, os eventos recém-gravados cujo tipo a obra marcou
 * como automático. Faz o mesmo que o botão Aprovar com os dados da IA: gasto liga os
 * itens sugeridos; lista aplica todas as mudanças (itens comprados nunca saem).
 * Um a um e em ordem, porque gasto e lista mexem nos mesmos materiais. Se uma
 * aprovação falhar, o evento continua em `pendente_revisao` e aparece na Triagem.
 * Devolve os tipos aprovados.
 */
export async function aprovarAutomaticamente(
  db: Db,
  obraId: string,
  inseridos: readonly EventoInserido[],
  automaticos: ReadonlySet<TipoEventoAcionavel>,
): Promise<TipoEventoAcionavel[]> {
  const aprovados: TipoEventoAcionavel[] = [];
  for (const { id, evento } of inseridos) {
    if (!automaticos.has(evento.tipo_evento)) continue;
    try {
      let ok: boolean;
      switch (evento.tipo_evento) {
        case "gasto":
          ok = await aprovarGasto(db, id, evento.dados, evento.dados.itens_sugeridos);
          break;
        case "lista_materiais": {
          const materiais = await listMateriais(db, obraId);
          const diff = diffLista(materiais.map(toMaterialAtual), evento.dados.itens);
          ok = await aplicarListaMateriais(db, id, aplicacaoCompleta(diff));
          break;
        }
        case "pendencia":
        case "diario":
          ok = await aprovarEvento(db, obraId, id, evento);
          break;
      }
      if (ok) aprovados.push(evento.tipo_evento);
    } catch (error) {
      console.warn(`[aprovação automática] ${evento.tipo_evento} ${id} ficou na Triagem`, error);
    }
  }
  return aprovados;
}
