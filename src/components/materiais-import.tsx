"use client";

import { useActionState, useRef, useState } from "react";
import { FileSpreadsheet, Link2, LoaderCircle } from "lucide-react";
import {
  importarArquivoAction,
  importarLinkAction,
  type ImportState,
} from "@/app/(app)/obras/[obraId]/materiais/actions";

const INITIAL: ImportState = { error: null };

const ACCEPT = ".xlsx,.xls,.ods,.csv,.docx,.pdf,image/*";

/**
 * Importar a lista por arquivo ou link do Google Sheets. A lista lida vai para a Triagem,
 * onde as diferenças com a lista atual são revisadas antes de entrar.
 */
export function MateriaisImport({ obraId, temLista }: { obraId: string; temLista: boolean }) {
  const [arquivoState, importarArquivo, lendoArquivo] = useActionState(importarArquivoAction, INITIAL);
  const [linkState, importarLink, lendoLink] = useActionState(importarLinkAction, INITIAL);
  const [mostrarLink, setMostrarLink] = useState(false);
  const [ultima, setUltima] = useState<"arquivo" | "link">("arquivo");
  const formRef = useRef<HTMLFormElement>(null);
  const ocupado = lendoArquivo || lendoLink;
  const error = ultima === "arquivo" ? arquivoState.error : linkState.error;

  return (
    <section aria-label="Importar lista de materiais" className="mx-4 mt-3">
      <div className="grid grid-cols-2 gap-2">
        <form ref={formRef} action={importarArquivo} onSubmit={() => setUltima("arquivo")}>
          <input type="hidden" name="obraId" value={obraId} />
          <label
            className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-grafite px-3 text-sm font-semibold text-papel hover:bg-prumo has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-grafite ${
              ocupado ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {lendoArquivo ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <FileSpreadsheet className="size-4" aria-hidden />
            )}
            {temLista ? "Nova versão" : "Importar arquivo"}
            <input
              type="file"
              name="arquivo"
              accept={ACCEPT}
              // Sem `disabled` durante o envio: campo desabilitado sai do FormData. O label bloqueia novos cliques.
              className="sr-only"
              onChange={(event) => {
                if (event.target.files?.length) formRef.current?.requestSubmit();
              }}
            />
          </label>
        </form>
        <button
          type="button"
          aria-expanded={mostrarLink}
          aria-controls="importar-link"
          disabled={ocupado}
          onClick={() => setMostrarLink((value) => !value)}
          className="flex h-11 items-center justify-center gap-2 rounded-md border border-linha bg-papel px-3 text-sm font-semibold hover:border-grafite disabled:opacity-60"
        >
          <Link2 className="size-4" aria-hidden />
          Google Sheets
        </button>
      </div>

      {mostrarLink ? (
        <form id="importar-link" action={importarLink} onSubmit={() => setUltima("link")} className="mt-2 flex gap-2">
          <input type="hidden" name="obraId" value={obraId} />
          <label htmlFor="link-sheets" className="sr-only">
            Link da planilha do Google Sheets
          </label>
          <input
            id="link-sheets"
            name="link"
            type="url"
            inputMode="url"
            required
            placeholder="Cole o link da planilha"
            disabled={ocupado}
            className="h-11 min-w-0 flex-1 rounded-md border border-linha bg-papel px-3 text-[15px] focus:border-grafite focus:outline-none"
          />
          <button
            type="submit"
            disabled={ocupado}
            className="flex h-11 items-center gap-1.5 rounded-md bg-grafite px-4 text-sm font-semibold text-papel hover:bg-prumo disabled:opacity-60"
          >
            {lendoLink ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            Ler
          </button>
        </form>
      ) : null}

      <p className="mt-2 text-xs text-lapis" aria-live="polite">
        {ocupado
          ? "Lendo a lista. Planilhas grandes levam até um minuto."
          : "Planilha (.xlsx, .csv), Word, PDF ou foto da lista. Quem mandar a planilha no grupo da obra também atualiza a lista."}
      </p>
      {error ? (
        <p role="alert" className="mt-2 rounded bg-interdicao-claro px-3 py-2 text-sm text-interdicao">
          {error}
        </p>
      ) : null}
    </section>
  );
}
