"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { api } from "@/lib/client";
import { CATEGORIES } from "@/lib/constants";
import type { AiSuggestion, DocumentCategory, DocumentRow } from "@/lib/types";
import { findByName } from "@/lib/ai/classification-logic";
import { useAppData } from "./app-data";
import { useFeedback } from "./feedback";
import { FileIcon } from "./file-icon";
import { Badge, Button, Card, Input, Label, Select } from "./ui";

/** Confirmation (ou correction) du classement proposé par Claude. */
export function ReviewCard({
  doc,
  onDone,
}: {
  doc: Pick<DocumentRow, "id" | "title" | "file_ext" | "original_filename" | "ai_suggestion" | "error_message">;
  onDone: () => void;
}) {
  const { subjects, chapters, reload } = useAppData();
  const { toast } = useFeedback();
  const s = doc.ai_suggestion as AiSuggestion | null;
  const matched = s ? (s.subject_id ? subjects.find((x) => x.id === s.subject_id) : findByName(subjects, s.subject_name)) : undefined;
  const [subjectId, setSubjectId] = useState<string>(matched?.id ?? (s ? "__new" : ""));
  const [newSubject, setNewSubject] = useState(s?.subject_name ?? "");
  const [category, setCategory] = useState<DocumentCategory>(s?.category ?? "cours");
  const [chapter, setChapter] = useState(s?.chapter ?? "");
  const [title, setTitle] = useState(s?.title ?? doc.title);
  const [saving, setSaving] = useState(false);

  const existingChapters = chapters.filter((c) => c.subject_id === subjectId);

  async function confirm() {
    setSaving(true);
    try {
      await api(`/api/documents/${doc.id}/confirm`, {
        method: "POST",
        json: {
          subject_id: subjectId && subjectId !== "__new" ? subjectId : null,
          new_subject_name: subjectId === "__new" ? newSubject : null,
          category,
          chapter_name: chapter.trim() || null,
          title: title.trim() || doc.title,
        },
      });
      await reload();
      toast(`« ${title} » classé`);
      onDone();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erreur", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-4 animate-fade-in">
      <div className="flex items-start gap-3">
        <FileIcon ext={doc.file_ext} />
        <div className="min-w-0 flex-1">
          <Link href={`/documents/${doc.id}`} className="block truncate text-sm font-semibold hover:text-accent">
            {doc.original_filename}
          </Link>
          {s ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Suggestion de Claude
              <Badge tone={s.confidence >= 0.75 ? "success" : s.confidence >= 0.5 ? "warning" : "danger"}>
                confiance {Math.round(s.confidence * 100)} %
              </Badge>
              {s.reasoning && <span className="basis-full text-faint">{s.reasoning}</span>}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-muted">{doc.error_message ?? "Choisis où ranger ce document."}</p>
          )}
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <Label>Titre</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block">
          <Label>Matière</Label>
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <option value="" disabled>Choisir…</option>
            {subjects.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
            <option value="__new">+ Nouvelle matière…</option>
          </Select>
        </label>
        {subjectId === "__new" ? (
          <label className="block">
            <Label>Nom de la nouvelle matière</Label>
            <Input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} />
          </label>
        ) : (
          <label className="block">
            <Label>Catégorie</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
          </label>
        )}
        {subjectId === "__new" && (
          <label className="block">
            <Label>Catégorie</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </Select>
          </label>
        )}
        <label className="block">
          <Label hint="(facultatif)">Chapitre</Label>
          <Input value={chapter} onChange={(e) => setChapter(e.target.value)} list={`chapters-${doc.id}`} placeholder="Nom du chapitre" />
          <datalist id={`chapters-${doc.id}`}>
            {existingChapters.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </label>
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          variant="primary"
          loading={saving}
          disabled={!subjectId || (subjectId === "__new" && !newSubject.trim())}
          onClick={confirm}
        >
          <Check className="h-4 w-4" /> Confirmer le classement
        </Button>
      </div>
    </Card>
  );
}
