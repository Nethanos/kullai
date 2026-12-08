import "server-only";
import { z } from "zod";
import { TIPOS_EVENTO, type TipoEventoAcionavel } from "@/lib/extraction/constants";
import { BUCKET_DOCUMENTOS, caminhoDocumento, limparNomeArquivo, type TipoMidiaGuardada } from "@/lib/documentos/guardar";
import type { Db } from "./client";
import { dbFail } from "./eventos";

/**
 * Repositório de `documentos` + arquivos no bucket privado. A ingestão grava com a
 * service role; a interface lê com o cliente do usuário (RLS em tabela e bucket).
 */

export interface NovoDocumento {
  obraId: string;
  /** Mesma chave dos eventos da mensagem (`app:<uuid>` para importação pelo app). */
  whatsappMessageId: string;
  remetente: string;
  tipoMidia: TipoMidiaGuardada;
  nomeArquivo: string | null;
  mimeType: string;
  bytes: Uint8Array;
}

/**
 * Envia o arquivo e registra o documento. Idempotente pela mensagem: a retentativa
 * sobrescreve o mesmo caminho (só a service role pode) e não duplica o registro.
 */
export async function guardarDocumento(db: Db, documento: NovoDocumento, { sobrescrever }: { sobrescrever: boolean }): Promise<void> {
  const nomeArquivo = limparNomeArquivo(documento.nomeArquivo);
  const storagePath = caminhoDocumento(documento.obraId, documento.whatsappMessageId, nomeArquivo, documento.mimeType);

  const upload = await db.storage.from(BUCKET_DOCUMENTOS).upload(storagePath, documento.bytes, {
    contentType: documento.mimeType,
    upsert: sobrescrever,
  });
  if (upload.error) dbFail("guardarDocumento (arquivo)", upload.error);

  const { error } = await db.from("documentos").upsert(
    {
      obra_id: documento.obraId,
      whatsapp_message_id: documento.whatsappMessageId,
      remetente: documento.remetente,
      tipo_midia: documento.tipoMidia,
      nome_arquivo: nomeArquivo,
      mime_type: documento.mimeType,
      tamanho_bytes: documento.bytes.byteLength,
      storage_path: storagePath,
    },
    { onConflict: "whatsapp_message_id", ignoreDuplicates: true },
  );
  if (error) dbFail("guardarDocumento (registro)", error);
}

// ---------------------------------------------------------------------------
// Leitura (interface)
// ---------------------------------------------------------------------------

const DocumentoRowSchema = z.object({
  id: z.string(),
  obra_id: z.string(),
  created_at: z.string(),
  whatsapp_message_id: z.string(),
  remetente: z.string(),
  tipo_midia: z.enum(["imagem", "documento"]),
  nome_arquivo: z.string().nullable(),
  mime_type: z.string(),
  tamanho_bytes: z.number(),
  storage_path: z.string(),
});
export type DocumentoRow = z.infer<typeof DocumentoRowSchema>;

const DOCUMENTO_COLUMNS =
  "id, obra_id, created_at, whatsapp_message_id, remetente, tipo_midia, nome_arquivo, mime_type, tamanho_bytes, storage_path";

function parseDocumentos(rows: readonly unknown[]): DocumentoRow[] {
  return rows.flatMap((row) => {
    const parsed = DocumentoRowSchema.safeParse(row);
    if (!parsed.success) console.error("[documentos] linha fora do contrato omitida", z.prettifyError(parsed.error));
    return parsed.success ? [parsed.data] : [];
  });
}

/** O que cada documento gerou, para a lista: "Gasto R$ 800,00", "Pendência: …". */
export interface EventoDoDocumento {
  tipo: TipoEventoAcionavel;
  status: "pendente_revisao" | "aprovado";
  /** Texto curto: descrição do gasto, título da pendência, ambiente do diário, título da lista. */
  texto: string;
  valor: number | null;
}

export type DocumentoComEventos = DocumentoRow & { eventos: EventoDoDocumento[] };

const EventoResumoSchema = z.object({
  whatsapp_message_id: z.string(),
  tipo_evento: z.enum(TIPOS_EVENTO),
  status: z.enum(["pendente_revisao", "aprovado"]),
  dados_extraidos: z.object({
    descricao: z.string().optional(),
    titulo: z.string().optional(),
    ambiente: z.string().optional(),
    valor_total: z.number().optional(),
  }),
});

export async function listDocumentos(db: Db, obraId: string): Promise<DocumentoComEventos[]> {
  const { data, error } = await db
    .from("documentos")
    .select(DOCUMENTO_COLUMNS)
    .eq("obra_id", obraId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) dbFail("listDocumentos", error);
  const documentos = parseDocumentos(data);
  if (documentos.length === 0) return [];

  const eventos = await db
    .from("eventos_obra")
    .select("whatsapp_message_id, tipo_evento, status, dados_extraidos")
    .eq("obra_id", obraId)
    .in("status", ["pendente_revisao", "aprovado"])
    .in(
      "whatsapp_message_id",
      documentos.map((documento) => documento.whatsapp_message_id),
    )
    .order("parte", { ascending: true });
  if (eventos.error) dbFail("listDocumentos (eventos)", eventos.error);

  const porMensagem = new Map<string, EventoDoDocumento[]>();
  for (const row of eventos.data) {
    const parsed = EventoResumoSchema.safeParse(row);
    if (!parsed.success) continue;
    const { whatsapp_message_id, tipo_evento, status, dados_extraidos: dados } = parsed.data;
    const evento: EventoDoDocumento = {
      tipo: tipo_evento,
      status,
      texto: dados.descricao ?? dados.titulo ?? dados.ambiente ?? "",
      valor: tipo_evento === "gasto" ? (dados.valor_total ?? null) : null,
    };
    porMensagem.set(whatsapp_message_id, [...(porMensagem.get(whatsapp_message_id) ?? []), evento]);
  }
  return documentos.map((documento) => ({ ...documento, eventos: porMensagem.get(documento.whatsapp_message_id) ?? [] }));
}

/** Documento por mensagem, para o link "Ver arquivo" na Triagem e no Financeiro. */
export async function documentosPorMensagem(
  db: Db,
  obraId: string,
  messageIds: readonly string[],
): Promise<Readonly<Record<string, string>>> {
  if (messageIds.length === 0) return {};
  const { data, error } = await db
    .from("documentos")
    .select("id, whatsapp_message_id")
    .eq("obra_id", obraId)
    .in("whatsapp_message_id", [...new Set(messageIds)]);
  if (error) dbFail("documentosPorMensagem", error);
  return Object.fromEntries(data.map((row) => [row.whatsapp_message_id, row.id]));
}

/**
 * Link temporário para abrir o arquivo (RLS do bucket confere a obra). `null` se o
 * documento não existe para este usuário.
 */
export async function linkDoDocumento(db: Db, obraId: string, id: string): Promise<string | null> {
  const { data, error } = await db
    .from("documentos")
    .select(DOCUMENTO_COLUMNS)
    .eq("id", id)
    .eq("obra_id", obraId)
    .limit(1);
  if (error) dbFail("linkDoDocumento", error);
  const documento = parseDocumentos(data)[0];
  if (!documento) return null;

  // PDF e imagem abrem no navegador; Word e planilha baixam com o nome original.
  const abreNoNavegador = documento.tipo_midia === "imagem" || documento.mime_type.startsWith("application/pdf");
  const signed = await db.storage
    .from(BUCKET_DOCUMENTOS)
    .createSignedUrl(documento.storage_path, 60, abreNoNavegador ? undefined : { download: documento.nome_arquivo ?? true });
  if (signed.error) dbFail("linkDoDocumento (url)", signed.error);
  return signed.data.signedUrl;
}
