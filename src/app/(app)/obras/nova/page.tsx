import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ProjectForm } from "@/components/project-form";
import { createProjectAction } from "../actions";

export const metadata: Metadata = { title: "Nova obra" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-md px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10 lg:pt-10">
      <Link
        href="/obras"
        className="-ml-1.5 inline-flex min-h-11 items-center gap-1 pr-2 text-sm font-medium text-lapis hover:text-grafite"
      >
        <ChevronLeft className="size-5" aria-hidden />
        Obras
      </Link>
      <h1 className="wide mt-1 text-[1.6rem] font-bold tracking-tight">Nova obra</h1>
      <ol aria-label="Etapas" className="mt-4 grid grid-cols-2 gap-2 text-xs font-semibold">
        <li aria-current="step" className="text-grafite">
          <span aria-hidden className="mb-1.5 block h-1 rounded-full bg-grafite" />1 · Dados da obra
        </li>
        <li className="text-lapis">
          <span aria-hidden className="mb-1.5 block h-1 rounded-full bg-linha" />2 · Vincular o grupo
        </li>
      </ol>
      <p className="mt-4 mb-6 text-sm text-lapis">
        Depois de criar, você recebe um código para vincular o grupo do WhatsApp da obra.
      </p>
      <div className="rounded-lg border border-linha bg-papel p-4">
        <ProjectForm action={createProjectAction} submitLabel="Criar obra" />
      </div>
    </div>
  );
}
