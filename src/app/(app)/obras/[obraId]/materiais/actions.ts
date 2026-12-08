"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { insertEventos } from "@/lib/db/eventos";
import { guardarDocumento } from "@/lib/db/documentos";
import { DocxError, docxParaTexto } from "@/lib/documentos/docx";
import { setMaterialComprado } from "@/lib/db/materiais";
import { ExtractionError } from "@/lib/extraction/extract";
import { getGemini } from "@/lib/extraction/gemini";
import { extractListaDeMidia, extractListaDePlanilha } from "@/lib/extraction/lista";
import type { ListaMateriais, TipoMidia } from "@/lib/extraction/schema";
import { tipoDocumento } from "@/lib/materiais/arquivo";
import { baixarGoogleSheets, extractGoogleSheetsId, MAX_PLANILHA_BYTES } from "@/lib/materiais/google-sheets";
import { aprovarAutomaticamente } from "@/lib/ingestion/aprovacao-automatica";
import { importarPlanilha } from "@/lib/materiais/importar";
import { PlanilhaError } from "@/lib/materiais/planilha";
import { getObraContext } from "@/lib/obras/context";
import { requireUser } from "@/lib/supabase/server";

export type ImportState = { error: string | null };

const IdSchema = z.uuid();
const NAO_E_LISTA = "Não encontramos itens de material nesse arquivo. Confira se é a lista ou o orçamento de materiais.";

function erroDeImportacao(error: unknown): string {
  if (error instanceof PlanilhaError) {
    return error.motivo === "grande_demais"
      ? `${error.message} Divida em arquivos menores.`
      : error.motivo === "vazia"
        ? "A planilha está vazia."
        : "Não foi possível abrir a planilha. Salve como .xlsx ou .csv e tente de novo.";
  }
  if (error instanceof DocxError) {
    return error.motivo === "vazio" ? "O documento está vazio." : "Não foi possível abrir o documento. Salve como .docx e tente de novo.";
  }
  if (error instanceof ExtractionError) {
    return "A leitura pela IA falhou. Tente de novo em instantes.";
  }
  console.error("[materiais/importar] falha", error);
  return "A leitura automática está indisponível no momento. Tente de novo mais tarde.";
}

interface ArquivoImportado {
  bytes: Uint8Array;
  mimeType: string;
  nomeArquivo: string;
}

/**
 * Cria a proposta de lista e devolve para onde ir: Triagem, ou a aba Materiais quando a
 * obra aprova listas automaticamente e a lista já foi aplicada.
 */
async function registrarProposta(
  obraId: string,
  lista: ListaMateriais,
  resumo: string,
  tipoMidia: Extract<TipoMidia, "imagem" | "documento">,
  arquivo: ArquivoImportado,
): Promise<string> {
  const { db, user, obra } = await getObraContext(obraId);
  const { data: perfil } = await db.from("profiles").select("nome").eq("id", user.id).maybeSingle();
  const whatsappMessageId = `app:${randomUUID()}`;
  const remetente = perfil?.nome ?? user.email;
  // O arquivo importado também fica na aba Documentos (RLS: só `app-...` em obra da qual é membro).
  await guardarDocumento(db, { obraId, whatsappMessageId, remetente, tipoMidia, ...arquivo }, { sobrescrever: false });
  // RLS: o usuário só cria eventos 'lista_materiais' com id 'app:...' em obras de que é membro.
  const inseridos = await insertEventos(db, {
    obraId,
    whatsappMessageId,
    remetente,
    tipoMidia,
    eventos: [{ tipo_evento: "lista_materiais", dados: lista }],
    textoOriginalOuTranscricao: `${resumo}\nImportado no app.`,
  });
  const aplicada = await aprovarAutomaticamente(db, obraId, inseridos, new Set(obra.aprovacao_automatica));
  revalidatePath(`/obras/${obraId}`, "layout");
  return aplicada.length > 0 ? `/obras/${obraId}/materiais` : `/obras/${obraId}`;
}

export async function importarArquivoAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireUser();
  const obraId = IdSchema.safeParse(form.get("obraId"));
  if (!obraId.success) return { error: "Obra inválida." };
  await getObraContext(obraId.data);

  const entry = form.get("arquivo");
  const file = entry instanceof File && entry.size > 0 ? entry : null;
  if (file === null) return { error: "Escolha um arquivo." };
  if (file.size > MAX_PLANILHA_BYTES) return { error: "Arquivo acima de 10 MB." };

  const imagem = file.type.startsWith("image/");
  const documento = imagem ? null : tipoDocumento(file.type, file.name);
  if (!imagem && documento === null) {
    return { error: "Formato não aceito. Use .xlsx, .xls, .ods, .csv, .docx, PDF ou foto da lista." };
  }

  let destino: string;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const arquivo: ArquivoImportado = { bytes, mimeType: documento?.mimeType ?? file.type, nomeArquivo: file.name };
    const now = new Date();
    if (documento?.tipo === "planilha") {
      const importada = await importarPlanilha({ bytes, csv: documento.mimeType.includes("csv"), nomeArquivo: file.name, now });
      if (importada === null) return { error: NAO_E_LISTA };
      destino = await registrarProposta(obraId.data, importada.lista, importada.resumo, "documento", arquivo);
    } else if (documento?.tipo === "docx") {
      const { texto } = docxParaTexto(bytes);
      const { ai, model } = getGemini();
      const lista = await extractListaDePlanilha({ ai, model, blocos: [texto], nomeArquivo: file.name, now, origem: "texto" });
      if (lista === null) return { error: NAO_E_LISTA };
      const itens = lista.itens.length === 1 ? "1 item" : `${lista.itens.length} itens`;
      destino = await registrarProposta(obraId.data, lista, `Arquivo: ${file.name} (${itens})`, "documento", arquivo);
    } else {
      const { ai, model } = getGemini();
      const lista = await extractListaDeMidia({
        ai,
        model,
        media: { base64: Buffer.from(bytes).toString("base64"), mimeType: documento?.mimeType ?? file.type },
        nomeArquivo: file.name,
        now,
      });
      if (lista === null) return { error: NAO_E_LISTA };
      const itens = lista.itens.length === 1 ? "1 item" : `${lista.itens.length} itens`;
      destino = await registrarProposta(obraId.data, lista, `Arquivo: ${file.name} (${itens})`, imagem ? "imagem" : "documento", arquivo);
    }
  } catch (error) {
    return { error: erroDeImportacao(error) };
  }
  redirect(destino);
}

export async function importarLinkAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireUser();
  const obraId = IdSchema.safeParse(form.get("obraId"));
  if (!obraId.success) return { error: "Obra inválida." };
  await getObraContext(obraId.data);

  const link = form.get("link");
  const sheetsId = extractGoogleSheetsId(typeof link === "string" ? link : null);
  if (sheetsId === null) return { error: "Cole o link de uma planilha do Google Sheets (docs.google.com/spreadsheets/…)." };

  const download = await baixarGoogleSheets(sheetsId);
  if (!download.ok) {
    return {
      error:
        download.motivo === "nao_publica"
          ? "Não conseguimos abrir a planilha. No Google Sheets, compartilhe como \"Qualquer pessoa com o link\"."
          : download.motivo === "grande_demais"
            ? "Planilha acima de 10 MB."
            : "Não foi possível baixar a planilha agora. Tente de novo.",
    };
  }

  let destino: string;
  try {
    const importada = await importarPlanilha({ bytes: download.bytes, csv: false, nomeArquivo: "Google Sheets", now: new Date() });
    if (importada === null) return { error: NAO_E_LISTA };
    destino = await registrarProposta(obraId.data, importada.lista, importada.resumo, "documento", {
      bytes: download.bytes,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      nomeArquivo: "Google Sheets.xlsx",
    });
  } catch (error) {
    return { error: erroDeImportacao(error) };
  }
  redirect(destino);
}

export async function alternarCompradoAction(obraId: string, id: string, comprado: boolean): Promise<ImportState> {
  const { db } = await requireUser();
  const ids = z.object({ obraId: IdSchema, id: IdSchema }).safeParse({ obraId, id });
  if (!ids.success) return { error: "Item inválido." };
  const updated = await setMaterialComprado(db, ids.data.obraId, ids.data.id, comprado);
  revalidatePath(`/obras/${ids.data.obraId}/materiais`);
  return { error: updated ? null : "Item não encontrado." };
}
