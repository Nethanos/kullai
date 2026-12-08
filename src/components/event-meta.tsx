import { ClipboardList, FileText, Image as ImageIcon, ListTodo, MessageSquareText, Mic, NotebookPen, Receipt, type LucideIcon } from "lucide-react";
import type { ActionableEventType, MediaType } from "@/lib/extraction/constants";

const TYPE: Record<ActionableEventType, { label: string; icon: LucideIcon; className: string }> = {
  task: { label: "Pendência", icon: ListTodo, className: "bg-trena-claro text-trena" },
  expense: { label: "Gasto", icon: Receipt, className: "bg-prumo-claro text-prumo" },
  daily_log: { label: "Diário", icon: NotebookPen, className: "bg-concreto text-grafite" },
  materials_list: { label: "Lista de materiais", icon: ClipboardList, className: "bg-grafite text-papel" },
};

const MEDIA: Record<MediaType, { label: string; icon: LucideIcon }> = {
  text: { label: "Mensagem de texto", icon: MessageSquareText },
  audio: { label: "Áudio transcrito", icon: Mic },
  image: { label: "Imagem", icon: ImageIcon },
  document: { label: "Documento ou planilha", icon: FileText },
};

export function TypeBadge({ type }: { type: ActionableEventType }) {
  const { label, icon: Icon, className } = TYPE[type];
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold ${className}`}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

export function MediaIcon({ type }: { type: MediaType }) {
  const { label, icon: Icon } = MEDIA[type];
  return <Icon className="size-4 shrink-0 text-lapis" aria-label={label} role="img" />;
}
