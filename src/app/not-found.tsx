import Link from "next/link";
import { SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-5 pt-16 text-center">
      <SearchX className="mx-auto size-9 text-lapis" strokeWidth={1.5} aria-hidden />
      <h1 className="mt-4 text-lg font-semibold">Página não encontrada</h1>
      <p className="mx-auto mt-1 max-w-[34ch] text-sm text-lapis">
        A obra não existe ou você não tem acesso a ela. Se alguém te convidou, abra o link do convite.
      </p>
      <Link
        href="/obras"
        className="mt-6 inline-flex h-11 items-center rounded-md bg-grafite px-5 text-sm font-semibold text-papel hover:bg-prumo"
      >
        Ver minhas obras
      </Link>
    </div>
  );
}
