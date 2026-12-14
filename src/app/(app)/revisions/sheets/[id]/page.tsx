"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Printer, Star, Trash2, X } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { formatDate, useAsync } from "@/lib/client";
import { sheetKindLabel } from "@/lib/constants";
import type { RevisionSheet } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { toggleFavorite } from "@/components/document-actions";
import { Markdown } from "@/components/markdown";
import { SourcesList } from "@/components/chat-panel";
import { Badge, Button, Card, EmptyState, Spinner, Textarea, cn } from "@/components/ui";

export default function SheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const { subjectById, user } = useAppData();
  const { confirm, toast } = useFeedback();
  const [editing, setEditing] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsync(async () => {
    const [{ data: sheet, error: e }, fav] = await Promise.all([
      supabase.from("revision_sheets").select("*").eq("id", id).single(),
      supabase.from("favorites").select("id").eq("item_type", "sheet").eq("item_id", id).maybeSingle(),
    ]);
    if (e || !sheet) throw new Error("Fiche introuvable");
    return { sheet: sheet as RevisionSheet, favorite: Boolean(fav.data) };
  }, [id]);

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;
  if (error || !data) return <EmptyState icon={<X className="h-5 w-5" />} title="Fiche introuvable" action={<Link href="/revisions"><Button>Retour</Button></Link>} />;
  const { sheet } = data;
  const subject = subjectById(sheet.subject_id);

  async function save() {
    const { error } = await supabase.from("revision_sheets").update({ content: editing }).eq("id", id);
    if (error) return toast(error.message, "error");
    setEditing(null);
    toast("Fiche enregistrée");
    reload(true);
  }

  async function remove() {
    const ok = await confirm({ title: "Supprimer cette fiche ?", message: "Cette action est définitive.", confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    await supabase.from("favorites").delete().eq("item_type", "sheet").eq("item_id", id);
    await supabase.from("revision_sheets").delete().eq("id", id);
    toast("Fiche supprimée");
    router.push("/revisions?tab=sheets");
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/revisions?tab=sheets" className="flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Révisions
        </Link>
        <div className="flex gap-2">
          <Button
            size="icon"
            aria-label="Favori"
            onClick={async () => {
              await toggleFavorite("sheet", id, data.favorite, user!.id);
              reload(true);
            }}
          >
            <Star className={cn("h-4 w-4", data.favorite && "fill-[#FFD60A] text-[#FFD60A]")} />
          </Button>
          <Button size="icon" aria-label="Modifier" onClick={() => setEditing(sheet.content)}><Pencil className="h-4 w-4" /></Button>
          <Button size="icon" aria-label="Imprimer / PDF" onClick={() => window.print()}><Printer className="h-4 w-4" /></Button>
          <Button size="icon" aria-label="Supprimer" onClick={remove}><Trash2 className="h-4 w-4 text-danger" /></Button>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        <Badge tone="accent">{sheetKindLabel(sheet.kind)}</Badge>
        {subject && <Link href={`/subjects/${subject.id}`} className="hover:text-accent">{subject.name}</Link>}
        <span>· {formatDate(sheet.created_at, true)}</span>
      </div>
      <Card className="p-6 sm:p-10 print:border-0 print:shadow-none">
        {editing !== null ? (
          <>
            <Textarea rows={24} value={editing} onChange={(e) => setEditing(e.target.value)} className="font-mono text-[13px]" />
            <div className="mt-3 flex justify-end gap-2">
              <Button onClick={() => setEditing(null)}>Annuler</Button>
              <Button variant="primary" onClick={save}>Enregistrer</Button>
            </div>
          </>
        ) : (
          <Markdown content={sheet.content} sources={sheet.sources} />
        )}
        {sheet.sources.length > 0 && editing === null && (
          <div className="print:hidden">
            <SourcesList sources={sheet.sources} />
          </div>
        )}
      </Card>
    </div>
  );
}
