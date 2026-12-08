import { ClipboardList, FileText, Image as ImageIcon, ListTodo, MessageSquareText, Mic, NotebookPen, Receipt, type LucideIcon } from "lucide-react";
import type { TipoEventoAcionavel, TipoMidia } from "@/lib/extraction/constants";

const TIPO: Record<TipoEventoAcionavel, { label: string; icon: LucideIcon; className: string }> = {
  pendencia: { label: "Pendência", icon: ListTodo, className: "bg-trena-claro text-trena" },
  gasto: { label: "Gasto", icon: Receipt, className: "bg-prumo-claro text-prumo" },
  diario: { label: "Diário", icon: NotebookPen, className: "bg-concreto text-grafite" },
  lista_materiais: { label: "Lista de materiais", icon: ClipboardList, className: "bg-grafite text-papel" },
};

const MIDIA: Record<TipoMidia, { label: string; icon: LucideIcon }> = {
  texto: { label: "Mensagem de texto", icon: MessageSquareText },
  audio: { label: "Áudio transcrito", icon: Mic },
  imagem: { label: "Imagem", icon: ImageIcon },
  documento: { label: "Documento ou planilha", icon: FileText },
};

export function TipoBadge({ tipo }: { tipo: TipoEventoAcionavel }) {
  const { label, icon: Icon, className } = TIPO[tipo];
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${className}`}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

export function MidiaIcon({ tipo }: { tipo: TipoMidia }) {
  const { label, icon: Icon } = MIDIA[tipo];
  return <Icon className="size-4 shrink-0 text-lapis" aria-label={label} role="img" />;
}
