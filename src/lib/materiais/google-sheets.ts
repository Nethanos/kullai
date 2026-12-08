/**
 * Links do Google Sheets: detecção no texto e download da planilha pública como .xlsx.
 * Só segue redirects para domínios do Google; limite de tamanho e tempo.
 */

const SHEETS_URL = /https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/;

export const MAX_PLANILHA_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Id da planilha do primeiro link do Google Sheets no texto, ou `null`. */
export function extractGoogleSheetsId(text: string | null): string | null {
  return SHEETS_URL.exec(text ?? "")?.[1] ?? null;
}

function isGoogleHost(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    url.protocol === "https:" &&
    (host === "docs.google.com" || host.endsWith(".googleusercontent.com") || host === "googleusercontent.com")
  );
}

export type DownloadSheets =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; motivo: "nao_publica" | "grande_demais" | "falha" };

async function lerComLimite(response: Response): Promise<Uint8Array | null> {
  const declarado = Number(response.headers.get("content-length") ?? "0");
  if (declarado > MAX_PLANILHA_BYTES) return null;
  if (!response.body) return new Uint8Array(await response.arrayBuffer());

  const reader = response.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PLANILHA_BYTES) {
      await reader.cancel();
      return null;
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const parte of partes) {
    bytes.set(parte, offset);
    offset += parte.byteLength;
  }
  return bytes;
}

/** Baixa a planilha (todas as abas) como .xlsx. Exige compartilhamento "qualquer pessoa com o link". */
export async function baixarGoogleSheets(id: string): Promise<DownloadSheets> {
  let url = new URL(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=xlsx`);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const response = await fetch(url, { redirect: "manual", signal });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return { ok: false, motivo: "falha" };
        const next = new URL(location, url);
        // Planilha privada redireciona para o login do Google.
        if (next.hostname === "accounts.google.com") return { ok: false, motivo: "nao_publica" };
        if (!isGoogleHost(next)) return { ok: false, motivo: "falha" };
        url = next;
        continue;
      }
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        return { ok: false, motivo: "nao_publica" };
      }
      if (!response.ok) return { ok: false, motivo: "falha" };
      if (!(response.headers.get("content-type") ?? "").startsWith(XLSX_MIME)) {
        return { ok: false, motivo: "nao_publica" };
      }
      const bytes = await lerComLimite(response);
      return bytes ? { ok: true, bytes } : { ok: false, motivo: "grande_demais" };
    }
    return { ok: false, motivo: "falha" };
  } catch {
    return { ok: false, motivo: "falha" };
  }
}
