import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ProjectForm } from "@/components/project-form";
import { createProjectAction } from "../actions";

export const metadata: Metadata = { title: "Nova obra" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-md px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10 lg:pt-10">
      <Link href="/obras" className="-ml-1 inline-flex items-center gap-1 text-sm text-lapis hover:text-grafite">
        <ChevronLeft className="size-4" aria-hidden />
        Obras
      </Link>
      <h1 className="wide mt-3 text-[1.6rem] font-bold tracking-tight">Nova obra</h1>
      <p className="mt-1 mb-6 text-sm text-lapis">
        Depois de criar, você recebe um código para vincular o grupo do WhatsApp da obra.
      </p>
      <ProjectForm action={createProjectAction} submitLabel="Criar obra" />
    </div>
  );
}
