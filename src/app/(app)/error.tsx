"use client";

import { useEffect } from "react";
import { RotateCw, ServerCrash } from "lucide-react";

function errorDigest(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string") {
    return error.digest;
  }
  return null;
}

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = errorDigest(error);

  return (
    <div className="mx-5 mt-[max(3rem,env(safe-area-inset-top))] rounded-lg border border-linha bg-papel px-6 py-10 text-center">
      <ServerCrash className="mx-auto size-8 text-interdicao" strokeWidth={1.5} aria-hidden />
      <p className="mt-3 font-semibold">Não foi possível carregar os dados da obra</p>
      <p className="mx-auto mt-1 max-w-[34ch] text-sm text-lapis">
        O banco de dados não respondeu. Verifique a conexão e tente de novo.
        {digest ? ` Código: ${digest}.` : null}
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-5 inline-flex h-11 items-center gap-2 rounded-md bg-grafite px-5 text-sm font-semibold text-papel hover:bg-prumo"
      >
        <RotateCw className="size-4" aria-hidden />
        Tentar de novo
      </button>
    </div>
  );
}
