"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { SUBJECT_COLORS, SUBJECT_ICONS } from "@/lib/constants";
import type { Subject } from "@/lib/types";
import { useAppData } from "./app-data";
import { useFeedback } from "./feedback";
import { SubjectIcon } from "./subject-icon";
import { Button, Input, Label, Modal, Textarea, cn } from "./ui";

export function SubjectFormModal({
  open,
  onClose,
  subject,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  subject?: Subject | null;
  onSaved?: (id: string) => void;
}) {
  const supabase = getSupabaseBrowser();
  const { subjects, reload, user } = useAppData();
  const { toast } = useFeedback();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(SUBJECT_COLORS[0]);
  const [icon, setIcon] = useState<string>("book");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(subject?.name ?? "");
    setDescription(subject?.description ?? "");
    setColor(subject?.color ?? SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]);
    setIcon(subject?.icon ?? "book");
  }, [open, subject, subjects.length]);

  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    const payload = { name: name.trim(), description: description.trim() || null, color, icon };
    const res = subject
      ? await supabase.from("subjects").update(payload).eq("id", subject.id).select("id").single()
      : await supabase
          .from("subjects")
          .insert({ ...payload, user_id: user!.id, position: subjects.length })
          .select("id")
          .single();
    setSaving(false);
    if (res.error) {
      toast(res.error.code === "23505" ? "Une matière porte déjà ce nom." : res.error.message, "error");
      return;
    }
    await supabase.from("activities").insert({
      user_id: user!.id,
      type: subject ? "subject_updated" : "subject_created",
      label: subject ? `Matière « ${payload.name} » modifiée` : `Matière « ${payload.name} » créée`,
      item_type: "subject",
      item_id: res.data.id,
    });
    toast(subject ? "Matière mise à jour" : "Matière créée");
    await reload();
    onSaved?.(res.data.id);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={subject ? "Modifier la matière" : "Nouvelle matière"}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" loading={saving} disabled={!name.trim()} onClick={save}>
            {subject ? "Enregistrer" : "Créer"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <SubjectIcon icon={icon} color={color} size="lg" />
          <label className="flex-1">
            <Label>Nom</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Finance d'entreprise" maxLength={120} />
          </label>
        </div>
        <label className="block">
          <Label hint="(facultatif)">Description</Label>
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Professeur, semestre, objectifs…" />
        </label>
        <div>
          <Label>Couleur</Label>
          <div className="flex flex-wrap gap-2">
            {SUBJECT_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={cn("h-7 w-7 rounded-full transition", color === c && "ring-2 ring-offset-2 ring-offset-elevated")}
                style={{ backgroundColor: c, ["--tw-ring-color" as string]: c }}
                aria-label={`Couleur ${c}`}
              />
            ))}
          </div>
        </div>
        <div>
          <Label>Icône</Label>
          <div className="flex flex-wrap gap-2">
            {SUBJECT_ICONS.map((i) => (
              <button
                key={i}
                onClick={() => setIcon(i)}
                className={cn("rounded-[12px] p-0.5 transition", icon === i ? "ring-2 ring-accent" : "opacity-70 hover:opacity-100")}
                aria-label={`Icône ${i}`}
              >
                <SubjectIcon icon={i} color={color} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
