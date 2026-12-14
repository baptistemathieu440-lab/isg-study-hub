"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookMarked, FolderPlus, GraduationCap, Hash, MessageSquareText, Pencil, Plus, Trash2, Upload, X,
} from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useAsync } from "@/lib/client";
import { CATEGORIES } from "@/lib/constants";
import type { DocumentCategory } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { useDocumentsChanged, useUpload } from "@/components/upload-manager";
import { SubjectFormModal } from "@/components/subject-form";
import { SubjectIcon } from "@/components/subject-icon";
import { DOC_LIST_COLUMNS, DocumentList, type DocListItem } from "@/components/document-list";
import { Button, EmptyState, Input, Modal, Segmented, Spinner, cn } from "@/components/ui";

function SubjectInner({ id }: { id: string }) {
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const { subjectById, chapters, reload: reloadApp, loading: appLoading, user } = useAppData();
  const { openUpload } = useUpload();
  const { confirm, toast } = useFeedback();
  const subject = subjectById(id);
  const [category, setCategory] = useState<"all" | DocumentCategory>("all");
  const [chapterId, setChapterId] = useState<string | null>(params.get("chapter"));
  const [subcatId, setSubcatId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [chapterModal, setChapterModal] = useState<{ id?: string; name: string } | null>(null);
  const [subcatModal, setSubcatModal] = useState<string | null>(null);

  useEffect(() => setChapterId(params.get("chapter")), [params]);

  const { data, loading, reload } = useAsync(async () => {
    const [docs, favs, subcats] = await Promise.all([
      supabase.from("documents").select(DOC_LIST_COLUMNS).eq("subject_id", id).order("created_at", { ascending: false }),
      supabase.from("favorites").select("item_id").eq("item_type", "document"),
      supabase.from("subcategories").select("id,name,category").eq("subject_id", id).order("name"),
    ]);
    return {
      docs: (docs.data ?? []) as DocListItem[],
      favorites: new Set((favs.data ?? []).map((f) => f.item_id as string)),
      subcats: (subcats.data ?? []) as { id: string; name: string; category: DocumentCategory }[],
    };
  }, [id]);
  useDocumentsChanged(() => reload(true));

  // Rafraîchit tant que des documents sont en cours d'analyse
  const processing = data?.docs.some((d) => d.status === "uploaded" || d.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => reload(true), 3000);
    return () => clearInterval(t);
  }, [processing, reload]);

  if (appLoading) return <div className="flex justify-center py-20"><Spinner /></div>;
  if (!subject) {
    return (
      <EmptyState icon={<X className="h-5 w-5" />} title="Matière introuvable" action={<Link href="/subjects"><Button>Retour aux matières</Button></Link>} />
    );
  }

  const subjectChapters = chapters.filter((c) => c.subject_id === id);
  const docs = (data?.docs ?? []).filter(
    (d) =>
      (category === "all" || d.category === category) &&
      (!chapterId || d.chapter_id === chapterId) &&
      (!subcatId || d.subcategory_id === subcatId),
  );
  const countFor = (c: DocumentCategory) => data?.docs.filter((d) => d.category === c).length ?? 0;
  const visibleSubcats = (data?.subcats ?? []).filter((s) => category !== "all" && s.category === category);

  async function deleteSubject() {
    const ok = await confirm({
      title: `Supprimer « ${subject!.name} » ?`,
      message:
        "La matière et ses chapitres seront supprimés. Les documents ne sont pas effacés : ils passent dans « Non classé ».",
      confirmLabel: "Supprimer la matière",
      danger: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("subjects").delete().eq("id", id);
    if (error) return toast(error.message, "error");
    toast("Matière supprimée");
    await reloadApp();
    router.push("/subjects");
  }

  async function saveChapter() {
    if (!chapterModal?.name.trim()) return;
    const name = chapterModal.name.trim();
    const res = chapterModal.id
      ? await supabase.from("chapters").update({ name }).eq("id", chapterModal.id)
      : await supabase.from("chapters").insert({ user_id: user!.id, subject_id: id, name, position: subjectChapters.length });
    if (res.error) return toast(res.error.code === "23505" ? "Ce chapitre existe déjà." : res.error.message, "error");
    setChapterModal(null);
    await reloadApp();
  }

  async function deleteChapter(chId: string, name: string) {
    const ok = await confirm({
      title: `Supprimer le chapitre « ${name} » ?`,
      message: "Les documents de ce chapitre restent dans la matière, sans chapitre.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    await supabase.from("chapters").delete().eq("id", chId);
    if (chapterId === chId) setChapterId(null);
    await reloadApp();
    reload(true);
  }

  async function addSubcat(name: string) {
    if (category === "all" || !name.trim()) return;
    const { error } = await supabase.from("subcategories").insert({ user_id: user!.id, subject_id: id, category, name: name.trim() });
    if (error) return toast(error.code === "23505" ? "Cette sous-catégorie existe déjà." : error.message, "error");
    setSubcatModal(null);
    reload(true);
  }

  async function deleteSubcat(sid: string) {
    const ok = await confirm({ title: "Supprimer la sous-catégorie ?", message: "Les documents restent dans la catégorie.", confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    await supabase.from("subcategories").delete().eq("id", sid);
    if (subcatId === sid) setSubcatId(null);
    reload(true);
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <SubjectIcon icon={subject.icon} color={subject.color} size="lg" />
          <div className="min-w-0">
            <p className="text-xs text-muted"><Link href="/subjects" className="hover:text-accent">Mes matières</Link></p>
            <h1 className="truncate text-[26px] font-bold tracking-tight sm:text-[30px]">{subject.name}</h1>
            {subject.description && <p className="mt-0.5 text-sm text-muted">{subject.description}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => openUpload({ subject_id: id, category: category === "all" ? "cours" : category, chapter_id: chapterId })}>
            <Upload className="h-4 w-4" /> Importer ici
          </Button>
          <Button size="icon" onClick={() => setEditOpen(true)} aria-label="Modifier la matière"><Pencil className="h-4 w-4" /></Button>
          <Button size="icon" onClick={deleteSubject} aria-label="Supprimer la matière"><Trash2 className="h-4 w-4 text-danger" /></Button>
        </div>
      </div>

      <div className="mb-5 grid gap-2 sm:grid-cols-3">
        <Link href={`/assistant?subject=${id}`} className="flex items-center gap-3 rounded-[12px] border border-line bg-elevated px-4 py-3 text-sm font-medium shadow-soft transition hover:shadow-card">
          <MessageSquareText className="h-4 w-4 text-accent" /> Interroger Claude sur {subject.name}
        </Link>
        <Link href={`/revisions/new?subject=${id}${chapterId ? `&chapter=${chapterId}` : ""}`} className="flex items-center gap-3 rounded-[12px] border border-line bg-elevated px-4 py-3 text-sm font-medium shadow-soft transition hover:shadow-card">
          <BookMarked className="h-4 w-4 text-[#BF5AF2]" /> Générer une fiche ou des exercices
        </Link>
        <Link href={`/revisions/new?mode=quiz&subject=${id}${chapterId ? `&chapter=${chapterId}` : ""}`} className="flex items-center gap-3 rounded-[12px] border border-line bg-elevated px-4 py-3 text-sm font-medium shadow-soft transition hover:shadow-card">
          <GraduationCap className="h-4 w-4 text-success" /> Créer un QCM
        </Link>
      </div>

      <Segmented
        className="mb-4"
        value={category}
        onChange={(v) => {
          setCategory(v);
          setSubcatId(null);
        }}
        options={[
          { value: "all", label: `Tout (${data?.docs.length ?? 0})` },
          ...CATEGORIES.map((c) => ({ value: c.value, label: `${c.label} (${countFor(c.value)})` })),
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-muted">Chapitres</span>
        <button
          onClick={() => setChapterId(null)}
          className={cn("rounded-full border px-3 py-1 text-[13px] transition", !chapterId ? "border-accent bg-accent-soft text-accent" : "border-line hover:bg-hover")}
        >
          Tous
        </button>
        {subjectChapters.map((c) => (
          <span key={c.id} className={cn("group inline-flex items-center rounded-full border text-[13px] transition", chapterId === c.id ? "border-accent bg-accent-soft text-accent" : "border-line")}>
            <button onClick={() => setChapterId(c.id)} className="flex items-center gap-1 py-1 pl-3 pr-1">
              <Hash className="h-3 w-3 opacity-60" /> {c.name}
            </button>
            <button onClick={() => setChapterModal({ id: c.id, name: c.name })} className="p-1 opacity-50 hover:opacity-100" aria-label="Renommer">
              <Pencil className="h-3 w-3" />
            </button>
            <button onClick={() => deleteChapter(c.id, c.name)} className="py-1 pl-0.5 pr-2 opacity-50 hover:opacity-100" aria-label="Supprimer">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <button onClick={() => setChapterModal({ name: "" })} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-3 py-1 text-[13px] text-muted hover:text-fg">
          <Plus className="h-3 w-3" /> Chapitre
        </button>
      </div>

      {category !== "all" && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-muted">Sous-catégories</span>
          {visibleSubcats.map((s) => (
            <span key={s.id} className={cn("inline-flex items-center rounded-full border text-[13px]", subcatId === s.id ? "border-accent bg-accent-soft text-accent" : "border-line")}>
              <button className="py-1 pl-3 pr-1" onClick={() => setSubcatId(subcatId === s.id ? null : s.id)}>{s.name}</button>
              <button className="py-1 pl-0.5 pr-2 opacity-50 hover:opacity-100" onClick={() => deleteSubcat(s.id)} aria-label="Supprimer"><X className="h-3 w-3" /></button>
            </span>
          ))}
          <button onClick={() => setSubcatModal("")} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-3 py-1 text-[13px] text-muted hover:text-fg">
            <FolderPlus className="h-3 w-3" /> Sous-catégorie
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<Upload className="h-5 w-5" />}
          title="Aucun document ici"
          description="Glisse des fichiers sur la page ou utilise le bouton d'import : ils seront rangés directement dans cette matière."
          action={<Button variant="primary" onClick={() => openUpload({ subject_id: id, category: category === "all" ? "cours" : category, chapter_id: chapterId })}>Importer</Button>}
        />
      ) : (
        <DocumentList docs={docs} favorites={data!.favorites} onChanged={() => reload(true)} showSubject={false} />
      )}

      <SubjectFormModal open={editOpen} onClose={() => setEditOpen(false)} subject={subject} />
      <Modal
        open={Boolean(chapterModal)}
        onClose={() => setChapterModal(null)}
        title={chapterModal?.id ? "Renommer le chapitre" : "Nouveau chapitre"}
        size="sm"
        footer={<><Button onClick={() => setChapterModal(null)}>Annuler</Button><Button variant="primary" onClick={saveChapter}>Enregistrer</Button></>}
      >
        <Input
          value={chapterModal?.name ?? ""}
          onChange={(e) => setChapterModal((m) => (m ? { ...m, name: e.target.value } : m))}
          onKeyDown={(e) => e.key === "Enter" && saveChapter()}
          placeholder="Ex. Analyse financière"
          maxLength={200}
        />
      </Modal>
      <Modal
        open={subcatModal !== null}
        onClose={() => setSubcatModal(null)}
        title="Nouvelle sous-catégorie"
        size="sm"
        footer={<><Button onClick={() => setSubcatModal(null)}>Annuler</Button><Button variant="primary" onClick={() => addSubcat(subcatModal ?? "")}>Créer</Button></>}
      >
        <Input value={subcatModal ?? ""} onChange={(e) => setSubcatModal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addSubcat(subcatModal ?? "")} placeholder="Ex. TD corrigés" maxLength={120} />
      </Modal>
    </div>
  );
}

export default function SubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense>
      <SubjectInner id={id} />
    </Suspense>
  );
}
