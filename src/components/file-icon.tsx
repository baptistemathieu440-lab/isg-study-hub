import { FileImage, FileSpreadsheet, FileText, FileType2, Presentation, type LucideIcon } from "lucide-react";
import { cn } from "./ui";

const MAP: Record<string, { icon: LucideIcon; color: string; label: string }> = {
  pdf: { icon: FileText, color: "#FF3B30", label: "PDF" },
  docx: { icon: FileType2, color: "#0A84FF", label: "Word" },
  pptx: { icon: Presentation, color: "#FF9F0A", label: "PowerPoint" },
  xlsx: { icon: FileSpreadsheet, color: "#30D158", label: "Excel" },
  txt: { icon: FileText, color: "#8E8E93", label: "Texte" },
  md: { icon: FileText, color: "#8E8E93", label: "Texte" },
};

export function fileTypeLabel(ext: string) {
  return MAP[ext]?.label ?? (["png", "jpg", "jpeg", "webp", "gif"].includes(ext) ? "Image" : ext.toUpperCase());
}

export function FileIcon({ ext, className }: { ext: string; className?: string }) {
  const entry = MAP[ext] ?? { icon: FileImage, color: "#BF5AF2" };
  const Icon = entry.icon;
  return (
    <span
      className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]", className)}
      style={{ backgroundColor: `${entry.color}1a`, color: entry.color }}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
    </span>
  );
}
