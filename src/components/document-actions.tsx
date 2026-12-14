"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { api } from "@/lib/client";
import { CATEGORIES } from "@/lib/constants";
import type { DocumentCategory, DocumentRow } from "@/lib/types";
import { useAppData } from "./app-data";
import { useFeedback } from "./feedback";
import { Button, Input, Label, Modal, Select } from "./ui";

/** Modifier le classement / renommer / déplacer un document. */
export function DocumentEditModal({
  doc,
  open,
  onClose,
  onSaved,
}: {
  doc: Pick<DocumentRow, "id" | "title" | "subject_id" | "category" | "chapter_id" | "subcategory_id"> | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = getSupabaseBrowser();
  const { subjects, chapters, reload, user } = useAppData();
  const { toast } = useFeedback();
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string>("");
  const [category, setCategory] = useState<DocumentCategory>("cours");
  const [chapterId, setChapterId] = useState<string>("");
  const [newChapter, setNewChapter] = useState("");
  const [subcategoryId, setSubcategoryId] = useState<string>("");
  const [subcats, setSubcats] = useState<{ id: string; name: string; category: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !doc) return;
    setTitle(doc.title);
    setSubjectId(doc.subject_id ?? "");
    setCategory(doc.category ?? "cours");
    setChapterId(doc.chapter_id ?? "");
    setSubcategoryId(doc.subcategory_id ?? "");
    setNewChapter("");
  }, [open, doc]);

  useEffect(() => {
    if (!subjectId) {
      setSubcats([]);
      return;
    }
    supabase
      .from("subcategories")
      .select("id,name,category")
      .eq("subject_id", subjectId)
      .then(({ data }) => setSubcats(data ?? []));
  }, [subjectId, supabase]);

  async function save() {
    if (!doc || !title.trim()) return;
    setSaving(true);
    try {
      let chapter = chapterId || null;
      if (chapterId === "__new" && newChapter.trim() && subjectId) {
        const { data, error } = await supabase
          .from("chapters")
          .insert({ user_id: user!.id, subject_id: subjectId, name: newChapter.trim(), position: chapters.length })
          .select("id")
          .single();
        if (error) throw error;
        chapter = data.id;
        await reload();
      } else if (chapterId === "__new") chapter = null;
      const { error } = await supabase
        .from("documents")
        .update({
          title: title.trim(),
          subject_id: subjectId || null,
          category: subjectId ? category : null,
          chapter_id: subjectId ? chapter : null,
          subcategory_id: subjectId && subcategoryId ? subcategoryId : null,
          status: "ready",
          error_message: null,
        })
        .eq("id", doc.id);
      if (error) throw error;
      toast("Document mis à jour");
      onSaved();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erreur", "error");
    } finally {
      setSaving(false);
    }
  }

  const subjectChapters = chapters.filter((c) => c.subject_id === subjectId);
  const catSubcats = subcats.filter((s) => s.category === category);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Modifier le document"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={saving} onClick={save} disabled={!title.trim()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <label className="block">
          <Label>Titre</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} />
        </label>
        <label className="block">
          <Label>Matière</Label>
          <Select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setChapterId(""); setSubcategoryId(""); }}>
            <option value="">Non classé</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </label>
        {subjectId && (
          <>
            <label className="block">
              <Label>Catégorie</Label>
              <Select value={category} onChange={(e) => { setCategory(e.target.value as DocumentCategory); setSubcategoryId(""); }}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </Select>
            </label>
            {catSubcats.length > 0 && (
              <label className="block">
                <Label>Sous-catégorie</Label>
                <Select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)}>
                  <option value="">Aucune</option>
                  {catSubcats.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </label>
            )}
            <label className="block">
              <Label>Chapitre</Label>
              <Select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
                <option value="">Aucun</option>
                {subjectChapters.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
                <option value="__new">+ Nouveau chapitre…</option>
              </Select>
            </label>
            {chapterId === "__new" && (
              <Input autoFocus placeholder="Nom du chapitre" value={newChapter} onChange={(e) => setNewChapter(e.target.value)} />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export async function downloadDocument(doc: Pick<DocumentRow, "storage_path" | "original_filename">) {
  const supabase = getSupabaseBrowser();
  const { data, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.storage_path, 120, { download: doc.original_filename });
  if (error || !data) throw new Error("Téléchargement impossible");
  window.location.href = data.signedUrl;
}

export function useDeleteDocument() {
  const { confirm, toast } = useFeedback();
  return async (doc: Pick<DocumentRow, "id" | "title">) => {
    const ok = await confirm({
      title: "Supprimer ce document ?",
      message: `« ${doc.title} » et toutes ses versions seront définitivement supprimés de ta bibliothèque. Les fiches déjà générées sont conservées.`,
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return false;
    try {
      await api(`/api/documents/${doc.id}`, { method: "DELETE" });
      toast("Document supprimé");
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : "Suppression impossible", "error");
      return false;
    }
  };
}

export async function toggleFavorite(itemType: "document" | "sheet" | "quiz", itemId: string, isFav: boolean, userId: string) {
  const supabase = getSupabaseBrowser();
  if (isFav) {
    await supabase.from("favorites").delete().eq("item_type", itemType).eq("item_id", itemId);
  } else {
    await supabase.from("favorites").insert({ user_id: userId, item_type: itemType, item_id: itemId });
  }
}
