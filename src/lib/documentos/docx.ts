import { inflateRawSync } from "node:zlib";

/**
 * Texto de um documento do Word (.docx), extraído no servidor: o Gemini não lê .docx.
 * O .docx é um zip; o corpo está em `word/document.xml`. Lê só o necessário do zip
 * (diretório central → entrada → inflate) sem dependências, com limites contra zip bomb.
 */

/** Texto enviado à IA: o suficiente para atas, orçamentos e listas; o resto é cortado com aviso. */
export const MAX_DOCX_CARACTERES = 60_000;
const MAX_XML_BYTES = 50 * 1024 * 1024;

export class DocxError extends Error {
  constructor(
    readonly motivo: "ilegivel" | "vazio",
    message: string,
  ) {
    super(message);
    this.name = "DocxError";
  }
}

const ASSINATURA_FIM_DIRETORIO = 0x06054b50;
const ASSINATURA_DIRETORIO = 0x02014b50;
const ASSINATURA_LOCAL = 0x04034b50;

/** Conteúdo descomprimido de uma entrada do zip; `null` se não existir. Lança em zip corrompido. */
function lerEntradaZip(bytes: Uint8Array, nome: string): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = -1;
  // O registro de fim do diretório fica nos últimos 22 bytes + comentário (até 64 KB).
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === ASSINATURA_FIM_DIRETORIO) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new DocxError("ilegivel", "Arquivo não é um .docx válido.");

  const total = view.getUint16(fim + 10, true);
  let posicao = view.getUint32(fim + 16, true);
  const decoder = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (view.getUint32(posicao, true) !== ASSINATURA_DIRETORIO) {
      throw new DocxError("ilegivel", "Arquivo .docx corrompido.");
    }
    const metodo = view.getUint16(posicao + 10, true);
    const tamanhoComprimido = view.getUint32(posicao + 20, true);
    const tamanhoNome = view.getUint16(posicao + 28, true);
    const tamanhoExtra = view.getUint16(posicao + 30, true);
    const tamanhoComentario = view.getUint16(posicao + 32, true);
    const offsetLocal = view.getUint32(posicao + 42, true);
    const nomeEntrada = decoder.decode(bytes.subarray(posicao + 46, posicao + 46 + tamanhoNome));

    if (nomeEntrada === nome) {
      if (view.getUint32(offsetLocal, true) !== ASSINATURA_LOCAL) {
        throw new DocxError("ilegivel", "Arquivo .docx corrompido.");
      }
      const inicio = offsetLocal + 30 + view.getUint16(offsetLocal + 26, true) + view.getUint16(offsetLocal + 28, true);
      const dados = bytes.subarray(inicio, inicio + tamanhoComprimido);
      if (metodo === 0) return dados;
      if (metodo === 8) return new Uint8Array(inflateRawSync(dados, { maxOutputLength: MAX_XML_BYTES }));
      throw new DocxError("ilegivel", "Compressão do .docx não suportada.");
    }
    posicao += 46 + tamanhoNome + tamanhoExtra + tamanhoComentario;
  }
  return null;
}

const ENTIDADES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodificarEntidades(texto: string): string {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (original: string, entidade: string) => {
    if (!entidade.startsWith("#")) return ENTIDADES[entidade.toLowerCase()] ?? original;
    const codigo = entidade[1]?.toLowerCase() === "x" ? Number.parseInt(entidade.slice(2), 16) : Number.parseInt(entidade.slice(1), 10);
    return Number.isInteger(codigo) && codigo >= 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : original;
  });
}

/**
 * Converte o XML do corpo em texto: parágrafos em linhas, tabelas em linhas com células
 * separadas por " | " (preserva a estrutura de orçamentos e listas).
 */
export function docxXmlParaTexto(xml: string): string {
  let saida = "";
  let emTexto = false;
  let profundidadeCelula = 0;
  for (const match of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const [, fecha, tag, autoFecha, texto] = match;
    if (texto !== undefined) {
      if (emTexto) saida += decodificarEntidades(texto);
      continue;
    }
    if (tag === "w:t") {
      emTexto = fecha === "" && autoFecha === "";
    } else if (fecha === "/") {
      if (tag === "w:p") saida += profundidadeCelula > 0 ? " " : "\n";
      else if (tag === "w:tc") {
        profundidadeCelula = Math.max(0, profundidadeCelula - 1);
        saida += " | ";
      } else if (tag === "w:tr") saida += "\n";
    } else if (tag === "w:tc" && autoFecha === "") {
      profundidadeCelula += 1;
    } else if (tag === "w:tab") {
      saida += "\t";
    } else if (tag === "w:br" || tag === "w:cr") {
      saida += profundidadeCelula > 0 ? " " : "\n";
    }
  }
  return saida
    .split("\n")
    .map((linha) => linha.replace(/[ \t]+/g, " ").replace(/\s*\|\s*$/, "").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Texto do .docx, cortado em `MAX_DOCX_CARACTERES`. Lança `DocxError` se ilegível ou vazio. */
export function docxParaTexto(bytes: Uint8Array): { texto: string; cortado: boolean } {
  let xml: Uint8Array | null;
  try {
    xml = lerEntradaZip(bytes, "word/document.xml");
  } catch (error) {
    if (error instanceof DocxError) throw error;
    throw new DocxError("ilegivel", "Arquivo .docx corrompido.");
  }
  if (xml === null) throw new DocxError("ilegivel", "Arquivo não é um documento do Word.");

  const texto = docxXmlParaTexto(new TextDecoder().decode(xml));
  if (texto === "") throw new DocxError("vazio", "O documento está vazio.");
  return texto.length > MAX_DOCX_CARACTERES
    ? { texto: texto.slice(0, MAX_DOCX_CARACTERES), cortado: true }
    : { texto, cortado: false };
}
