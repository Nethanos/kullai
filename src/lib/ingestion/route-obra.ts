import "server-only";
import { getServiceDb } from "@/lib/db/client";
import { findObraByGroup, linkGroupByCode } from "@/lib/db/obras";
import { extractCodigoVinculo } from "@/lib/obras/codigo";

export type ObraResolution =
  | { kind: "obra"; obraId: string }
  | { kind: "linked"; obraId: string }
  | { kind: "skip"; reason: "obra_arquivada" | "unlinked_group" | "invalid_code" };

/**
 * Descobre a obra de uma mensagem pelo grupo de origem (1 grupo = 1 obra).
 * Grupo ainda sem obra: se a mensagem trouxer um código `OBRA-XXXXXX` válido,
 * o grupo é vinculado (e a mensagem não segue para a IA). Nada é enviado ao grupo.
 */
export async function resolveObra(groupJid: string, text: string | null): Promise<ObraResolution> {
  const db = getServiceDb();
  const obra = await findObraByGroup(db, groupJid);
  if (obra) {
    return obra.status === "ativa" ? { kind: "obra", obraId: obra.id } : { kind: "skip", reason: "obra_arquivada" };
  }

  const codigo = extractCodigoVinculo(text);
  if (codigo === null) return { kind: "skip", reason: "unlinked_group" };

  const obraId = await linkGroupByCode(db, codigo, groupJid);
  return obraId ? { kind: "linked", obraId } : { kind: "skip", reason: "invalid_code" };
}
