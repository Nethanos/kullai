"use client";

import { useActionState, useRef, useState } from "react";
import { FileSpreadsheet, Link2, LoaderCircle } from "lucide-react";
import {
  importFileAction,
  importLinkAction,
  type ImportState,
} from "@/app/(app)/obras/[projectId]/materiais/actions";

const INITIAL: ImportState = { error: null };

const ACCEPT = ".xlsx,.xls,.ods,.csv,.docx,.pdf,image/*";

/**
 * Import the list from a file or a Google Sheets link. The parsed list goes to Triage,
 * where the differences from the current list are reviewed before being applied.
 */
export function MaterialsImport({ projectId, hasList }: { projectId: string; hasList: boolean }) {
  const [fileState, importFile, readingFile] = useActionState(importFileAction, INITIAL);
  const [linkState, importLink, readingLink] = useActionState(importLinkAction, INITIAL);
  const [showLink, setShowLink] = useState(false);
  const [last, setLast] = useState<"file" | "link">("file");
  const formRef = useRef<HTMLFormElement>(null);
  const busy = readingFile || readingLink;
  const error = last === "file" ? fileState.error : linkState.error;

  return (
    <section aria-label="Importar lista de materiais" className="mx-4 mt-3">
      <div className="grid grid-cols-2 gap-2">
        <form ref={formRef} action={importFile} onSubmit={() => setLast("file")}>
          <input type="hidden" name="projectId" value={projectId} />
          <label
            className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md bg-grafite px-3 text-sm font-semibold text-papel hover:bg-prumo has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-grafite ${
              busy ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {readingFile ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <FileSpreadsheet className="size-4" aria-hidden />
            )}
            {hasList ? "Nova versão" : "Importar arquivo"}
            <input
              type="file"
              name="file"
              accept={ACCEPT}
              // No `disabled` while submitting: a disabled field is left out of FormData. The label blocks new clicks.
              className="sr-only"
              onChange={(event) => {
                if (event.target.files?.length) formRef.current?.requestSubmit();
              }}
            />
          </label>
        </form>
        <button
          type="button"
          aria-expanded={showLink}
          aria-controls="import-link"
          disabled={busy}
          onClick={() => setShowLink((value) => !value)}
          className="flex h-11 items-center justify-center gap-2 rounded-md border border-linha bg-papel px-3 text-sm font-semibold hover:border-grafite disabled:opacity-60"
        >
          <Link2 className="size-4" aria-hidden />
          Google Sheets
        </button>
      </div>

      {showLink ? (
        <form id="import-link" action={importLink} onSubmit={() => setLast("link")} className="mt-2 flex gap-2">
          <input type="hidden" name="projectId" value={projectId} />
          <label htmlFor="sheets-link" className="sr-only">
            Link da planilha do Google Sheets
          </label>
          <input
            id="sheets-link"
            name="link"
            type="url"
            inputMode="url"
            required
            placeholder="Cole o link da planilha"
            disabled={busy}
            className="h-11 min-w-0 flex-1 rounded-md border border-linha bg-papel px-3 text-[15px] focus:border-grafite focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="flex h-11 items-center gap-1.5 rounded-md bg-grafite px-4 text-sm font-semibold text-papel hover:bg-prumo disabled:opacity-60"
          >
            {readingLink ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            Ler
          </button>
        </form>
      ) : null}

      <p className="mt-2 text-xs text-lapis" aria-live="polite">
        {busy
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
