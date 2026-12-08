import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServiceDb } from "@/lib/db/client";
import { obraExists } from "@/lib/db/obras";
import type { TipoMidia } from "@/lib/extraction/schema";
import { processIncomingMessage } from "@/lib/ingestion/process";
import { tipoDocumento } from "@/lib/materiais/arquivo";

export const maxDuration = 60;

function tipoArquivo(file: File): { tipoMidia: Exclude<TipoMidia, "texto">; mimeType: string } | null {
  const base = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base.startsWith("audio/")) return { tipoMidia: "audio", mimeType: file.type };
  if (base.startsWith("image/")) return { tipoMidia: "imagem", mimeType: file.type };
  const documento = tipoDocumento(file.type, file.name);
  return documento ? { tipoMidia: "documento", mimeType: documento.mimeType } : null;
}

function formString(form: FormData, key: string): string | null {
  const value = form.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Harness local: executa o mesmo pipeline do webhook (`processIncomingMessage`)
 * sem depender da Evolution API. Disponível apenas com NODE_ENV=development.
 *
 * FormData: `obraId` (obrigatório), `text` (opcional), `file` (opcional: áudio, imagem, PDF ou planilha),
 * `remetente` (opcional), `messageId` (opcional; reutilize para testar idempotência).
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envie multipart/form-data ou x-www-form-urlencoded" }, { status: 400 });
  }

  const obraId = formString(form, "obraId");
  if (obraId === null || !(await obraExists(getServiceDb(), obraId).catch(() => false))) {
    return NextResponse.json({ error: "Informe 'obraId' de uma obra existente" }, { status: 400 });
  }

  const text = formString(form, "text");
  const remetente = formString(form, "remetente") ?? "Harness local";
  const messageId = formString(form, "messageId") ?? `harness-${randomUUID()}`;
  const fileEntry = form.get("file");
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (text === null && file === null) {
    return NextResponse.json({ error: "Informe 'text' e/ou 'file'" }, { status: 400 });
  }

  const arquivo = file ? tipoArquivo(file) : null;
  if (file && arquivo === null) {
    return NextResponse.json(
      { error: `Arquivo não suportado: '${file.type || file.name}' (use áudio, imagem, PDF, Word ou planilha)` },
      { status: 400 },
    );
  }
  const tipoMidia: TipoMidia = arquivo?.tipoMidia ?? "texto";

  try {
    const result = await processIncomingMessage({
      obraId,
      messageId,
      remetente,
      tipoMidia,
      text,
      fileName: file?.name ?? null,
      loadMedia:
        file && arquivo
          ? async () => ({
              base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
              mimeType: arquivo.mimeType,
            })
          : null,
    });
    return NextResponse.json({ messageId, ...result });
  } catch (error) {
    console.error("[harness/simulate] falha", error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ messageId, status: "error", error: message }, { status: 500 });
  }
}
