"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { aiUsageSink } from "@/lib/db/ai-usage";
import { getServiceDb } from "@/lib/db/client";
import { insertEvents } from "@/lib/db/events";
import { storeDocument } from "@/lib/db/documents";
import { DocxError, docxToText } from "@/lib/documents/docx";
import { setMaterialPurchased } from "@/lib/db/materials";
import { ExtractionError, UnsupportedMediaError } from "@/lib/extraction/extract";
import { getAiModels } from "@/lib/extraction/models";
import { withUsageSink } from "@/lib/extraction/usage";
import { extractListFromMedia, extractListFromSpreadsheet } from "@/lib/extraction/materials-list";
import type { MaterialsList, MediaType } from "@/lib/extraction/schema";
import { documentKind } from "@/lib/materials/file-types";
import { downloadGoogleSheets, extractGoogleSheetsId, MAX_SPREADSHEET_BYTES } from "@/lib/materials/google-sheets";
import { autoApprove } from "@/lib/ingestion/auto-approval";
import { importSpreadsheet } from "@/lib/materials/import";
import { SpreadsheetError } from "@/lib/materials/spreadsheet";
import { getProjectContext } from "@/lib/projects/context";
import { projectWriteError } from "@/lib/billing/access";
import { requireUser } from "@/lib/supabase/server";

export type ImportState = { error: string | null };

const IdSchema = z.uuid();
const NOT_A_LIST = "Não encontramos itens de material nesse arquivo. Confira se é a lista ou o orçamento de materiais.";

function importErrorMessage(error: unknown): string {
  if (error instanceof SpreadsheetError) {
    return error.reason === "too_large"
      ? `${error.message} Divida em arquivos menores.`
      : error.reason === "empty"
        ? "A planilha está vazia."
        : "Não foi possível abrir a planilha. Salve como .xlsx ou .csv e tente de novo.";
  }
  if (error instanceof DocxError) {
    return error.reason === "empty" ? "O documento está vazio." : "Não foi possível abrir o documento. Salve como .docx e tente de novo.";
  }
  if (error instanceof UnsupportedMediaError) {
    console.warn("[materials/import] unsupported by the AI model", error.message);
    return "Este formato não pode ser lido. Envie como PDF, JPG ou PNG.";
  }
  if (error instanceof ExtractionError) {
    return "A leitura pela IA falhou. Tente de novo em instantes.";
  }
  console.error("[materials/import] failed", error);
  return "A leitura automática está indisponível no momento. Tente de novo mais tarde.";
}

interface ImportedFile {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}

/**
 * Creates the list proposal and returns where to go next: Triage, or the Materials tab when the
 * project auto-approves lists and the list has already been applied.
 */
async function registerProposal(
  projectId: string,
  whatsappMessageId: string,
  list: MaterialsList,
  summary: string,
  mediaType: Extract<MediaType, "image" | "document">,
  file: ImportedFile,
): Promise<string> {
  const { db, user, project } = await getProjectContext(projectId);
  const { data: profile } = await db.from("profiles").select("name").eq("id", user.id).maybeSingle();
  const sender = profile?.name ?? user.email;
  // The imported file also goes to the Documents tab (RLS: only `app-...` in a project the user is a member of).
  await storeDocument(db, { projectId, whatsappMessageId, sender, mediaType, ...file }, { overwrite: false });
  // RLS: the user can only create 'materials_list' events with id 'app:...' in projects they are a member of.
  const inserted = await insertEvents(db, {
    projectId,
    whatsappMessageId,
    sender,
    mediaType,
    events: [{ event_type: "materials_list", data: list }],
    originalText: `${summary}\nImportado no app.`,
  });
  const applied = await autoApprove(db, projectId, inserted, new Set(project.auto_approve_types));
  revalidatePath(`/obras/${projectId}`, "layout");
  return applied.length > 0 ? `/obras/${projectId}/materiais` : `/obras/${projectId}`;
}

/** Runs the AI calls of an import with their usage stored in `ai_usage` (source "app"). */
function withAiUsage<T>(projectId: string, importId: string, mediaType: "image" | "document", fn: () => Promise<T>): Promise<T> {
  const sink = aiUsageSink(getServiceDb(), { projectId, messageId: importId, source: "app", mediaType });
  return withUsageSink(sink, fn);
}

export async function importFileAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireUser();
  const projectId = IdSchema.safeParse(form.get("projectId"));
  if (!projectId.success) return { error: "Obra inválida." };
  const { db } = await getProjectContext(projectId.data);
  const blocked = await projectWriteError(db, projectId.data);
  if (blocked) return { error: blocked };

  const entry = form.get("file");
  const file = entry instanceof File && entry.size > 0 ? entry : null;
  if (file === null) return { error: "Escolha um arquivo." };
  if (file.size > MAX_SPREADSHEET_BYTES) return { error: "Arquivo acima de 10 MB." };

  const isImage = file.type.startsWith("image/");
  const docType = isImage ? null : documentKind(file.type, file.name);
  if (!isImage && docType === null) {
    return { error: "Formato não aceito. Use .xlsx, .xls, .ods, .csv, .docx, PDF ou foto da lista." };
  }

  // Same id for the import's event, document and AI usage records.
  const importId = `app:${randomUUID()}`;
  const mediaType: "image" | "document" = isImage ? "image" : "document";
  let destination: string;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const imported: ImportedFile = { bytes, mimeType: docType?.mimeType ?? file.type, fileName: file.name };
    const now = new Date();
    if (docType?.kind === "spreadsheet") {
      const result = await withAiUsage(projectId.data, importId, mediaType, () =>
        importSpreadsheet({ bytes, csv: docType.mimeType.includes("csv"), fileName: file.name, now }),
      );
      if (result === null) return { error: NOT_A_LIST };
      destination = await registerProposal(projectId.data, importId, result.list, result.summary, "document", imported);
    } else if (docType?.kind === "docx") {
      const { text } = docxToText(bytes);
      const ai = getAiModels();
      const list = await withAiUsage(projectId.data, importId, mediaType, () =>
        extractListFromSpreadsheet({ ai, chunks: [text], fileName: file.name, now, source: "text" }),
      );
      if (list === null) return { error: NOT_A_LIST };
      const items = list.items.length === 1 ? "1 item" : `${list.items.length} itens`;
      destination = await registerProposal(projectId.data, importId, list, `Arquivo: ${file.name} (${items})`, "document", imported);
    } else {
      const ai = getAiModels();
      const list = await withAiUsage(projectId.data, importId, mediaType, () =>
        extractListFromMedia({
          ai,
          media: { base64: Buffer.from(bytes).toString("base64"), mimeType: docType?.mimeType ?? file.type },
          fileName: file.name,
          now,
        }),
      );
      if (list === null) return { error: NOT_A_LIST };
      const items = list.items.length === 1 ? "1 item" : `${list.items.length} itens`;
      destination = await registerProposal(projectId.data, importId, list, `Arquivo: ${file.name} (${items})`, mediaType, imported);
    }
  } catch (error) {
    return { error: importErrorMessage(error) };
  }
  redirect(destination);
}

export async function importLinkAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireUser();
  const projectId = IdSchema.safeParse(form.get("projectId"));
  if (!projectId.success) return { error: "Obra inválida." };
  const { db } = await getProjectContext(projectId.data);
  const blocked = await projectWriteError(db, projectId.data);
  if (blocked) return { error: blocked };

  const link = form.get("link");
  const sheetsId = extractGoogleSheetsId(typeof link === "string" ? link : null);
  if (sheetsId === null) return { error: "Cole o link de uma planilha do Google Sheets (docs.google.com/spreadsheets/…)." };

  const download = await downloadGoogleSheets(sheetsId);
  if (!download.ok) {
    return {
      error:
        download.reason === "not_public"
          ? "Não conseguimos abrir a planilha. No Google Sheets, compartilhe como \"Qualquer pessoa com o link\"."
          : download.reason === "too_large"
            ? "Planilha acima de 10 MB."
            : "Não foi possível baixar a planilha agora. Tente de novo.",
    };
  }

  const importId = `app:${randomUUID()}`;
  let destination: string;
  try {
    const result = await withAiUsage(projectId.data, importId, "document", () =>
      importSpreadsheet({ bytes: download.bytes, csv: false, fileName: "Google Sheets", now: new Date() }),
    );
    if (result === null) return { error: NOT_A_LIST };
    destination = await registerProposal(projectId.data, importId, result.list, result.summary, "document", {
      bytes: download.bytes,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileName: "Google Sheets.xlsx",
    });
  } catch (error) {
    return { error: importErrorMessage(error) };
  }
  redirect(destination);
}

export async function togglePurchasedAction(projectId: string, id: string, purchased: boolean): Promise<ImportState> {
  const { db } = await requireUser();
  const ids = z.object({ projectId: IdSchema, id: IdSchema }).safeParse({ projectId, id });
  if (!ids.success) return { error: "Item inválido." };
  const blocked = await projectWriteError(db, ids.data.projectId);
  if (blocked) return { error: blocked };
  const updated = await setMaterialPurchased(db, ids.data.projectId, ids.data.id, purchased);
  revalidatePath(`/obras/${ids.data.projectId}/materiais`);
  return { error: updated ? null : "Item não encontrado." };
}
