import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServiceDb } from "@/lib/db/client";
import { projectExists } from "@/lib/db/projects";
import type { MediaType } from "@/lib/extraction/schema";
import { processIncomingMessage } from "@/lib/ingestion/process";
import { documentKind } from "@/lib/materials/file-types";

export const maxDuration = 60;

function fileMedia(file: File): { mediaType: Exclude<MediaType, "text">; mimeType: string } | null {
  const base = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base.startsWith("audio/")) return { mediaType: "audio", mimeType: file.type };
  if (base.startsWith("image/")) return { mediaType: "image", mimeType: file.type };
  const document = documentKind(file.type, file.name);
  return document ? { mediaType: "document", mimeType: document.mimeType } : null;
}

function formString(form: FormData, key: string): string | null {
  const value = form.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Local harness: runs the same pipeline as the webhook (`processIncomingMessage`)
 * without depending on the Evolution API. Only available with NODE_ENV=development.
 *
 * FormData: `projectId` (required), `text` (optional), `file` (optional: audio, image, PDF or spreadsheet),
 * `sender` (optional), `messageId` (optional; reuse it to test idempotency).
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

  const projectId = formString(form, "projectId");
  if (projectId === null || !(await projectExists(getServiceDb(), projectId).catch(() => false))) {
    return NextResponse.json({ error: "Informe 'projectId' de uma obra existente" }, { status: 400 });
  }

  const text = formString(form, "text");
  const sender = formString(form, "sender") ?? "Harness local";
  const messageId = formString(form, "messageId") ?? `harness-${randomUUID()}`;
  const fileEntry = form.get("file");
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (text === null && file === null) {
    return NextResponse.json({ error: "Informe 'text' e/ou 'file'" }, { status: 400 });
  }

  const media = file ? fileMedia(file) : null;
  if (file && media === null) {
    return NextResponse.json(
      { error: `Arquivo não suportado: '${file.type || file.name}' (use áudio, imagem, PDF, Word ou planilha)` },
      { status: 400 },
    );
  }
  const mediaType: MediaType = media?.mediaType ?? "text";

  try {
    const result = await processIncomingMessage({
      projectId,
      messageId,
      sender,
      mediaType,
      text,
      fileName: file?.name ?? null,
      loadMedia:
        file && media
          ? async () => ({
              base64: Buffer.from(await file.arrayBuffer()).toString("base64"),
              mimeType: media.mimeType,
            })
          : null,
    });
    return NextResponse.json({ messageId, ...result });
  } catch (error) {
    console.error("[harness/simulate] failed", error);
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ messageId, status: "error", error: message }, { status: 500 });
  }
}
