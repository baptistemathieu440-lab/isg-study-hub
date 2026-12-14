"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BookMarked, GraduationCap, Loader2, Sparkles } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { api, streamNdjson, useAsync } from "@/lib/client";
import { SHEET_KINDS } from "@/lib/constants";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { Markdown } from "@/components/markdown";
import { Button, Card, Input, Label, PageHeader, Segmented, Select, cn } from "@/components/ui";

function NewInner() {
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const { subjects, chapters, status } = useAppData();
  const { toast } = useFeedback();
  const [mode, setMode] = useState<"sheet" | "quiz">(params.get("mode") === "quiz" ? "quiz" : "sheet");
  const [subjectId, setSubjectId] = useState(params.get("subject") ?? "");
  const [chapterId, setChapterId] = useState(params.get("chapter") ?? "");
  const [docIds, setDocIds] = useState<string[]>(params.get("document") ? [params.get("document")!] : []);
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState<string>(params.get("kind") ?? "synthetique");
  const [level, setLevel] = useState<"debutant" | "intermediaire" | "avance">("intermediaire");
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<"facile" | "moyen" | "difficile">("moyen");
  const [types, setTypes] = useState<("single" | "multiple" | "true_false")[]>(["single", "multiple", "true_false"]);
  const [isExam, setIsExam] = useState(params.get("exam") === "1");
  const [timeLimit, setTimeLimit] = useState(60);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState("");

  useEffect(() => {
    if (!subjectId && subjects[0] && !params.get("document")) setSubjectId(subjects[0].id);
  }, [subjects, subjectId, params]);

  const { data: docs } = useAsync(async () => {
    if (!subjectId) return [];
    let q = supabase.from("documents").select("id,title,chapter_id,category").eq("subject_id", subjectId).eq("status", "ready").order("title");
    if (chapterId) q = q.eq("chapter_id", chapterId);
    const { data } = await q;
    return (data ?? []) as { id: string; title: string; chapter_id: string | null; category: string | null }[];
  }, [subjectId, chapterId]);

  const subjectChapters = useMemo(() => chapters.filter((c) => c.subject_id === subjectId), [chapters, subjectId]);
  const scope = { subject_id: subjectId || null, chapter_id: chapterId || null, document_ids: docIds.length ? docIds : undefined, topic: topic.trim() || null };

  async function generate() {
    if (!subjectId && !docIds.length) return toast("Choisis une matière", "error");
    setRunning(true);
    setOutput("");
    try {
      if (mode === "quiz") {
        const res = await api<{ id: string; count: number }>("/api/generate/quiz", {
          method: "POST",
          json: { ...scope, count, difficulty, types, is_exam: isExam, time_limit_minutes: isExam ? timeLimit : null },
        });
        toast(`${res.count} questions générées`);
        router.push(`/revisions/quiz/${res.id}`);
        return;
      }
      let savedId: string | null = null;
      await streamNdjson("/api/generate/sheet", { ...scope, kind, level }, (e) => {
        if (e.type === "text") setOutput((o) => o + (e.text as string));
        if (e.type === "done") savedId = e.id as string;
        if (e.type === "error") throw new Error(e.error as string);
      });
      if (savedId) {
        toast("Fiche enregistrée dans tes révisions");
        router.push(`/revisions/sheets/${savedId}`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Génération impossible", "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader title="Générer avec Claude" subtitle="À partir de tes documents uniquement, avec les sources citées." />
      {status && !status.claude && (
        <Card className="mb-4 p-4 text-sm text-warning">La génération nécessite la clé API Claude côté serveur.</Card>
      )}
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="space-y-4 p-5 lg:col-span-2">
          <Segmented
            className="w-full [&>button]:flex-1"
            value={mode}
            onChange={setMode}
            options={[
              { value: "sheet", label: <span className="flex items-center justify-center gap-1.5"><BookMarked className="h-3.5 w-3.5" />Fiche / entraînement</span> },
              { value: "quiz", label: <span className="flex items-center justify-center gap-1.5"><GraduationCap className="h-3.5 w-3.5" />QCM / examen</span> },
            ]}
          />
          <label className="block">
            <Label>Matière</Label>
            <Select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setChapterId(""); setDocIds([]); }}>
              <option value="">Choisir…</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </label>
          <label className="block">
            <Label>Chapitre</Label>
            <Select value={chapterId} onChange={(e) => { setChapterId(e.target.value); setDocIds([]); }} disabled={!subjectId}>
              <option value="">Tous les chapitres</option>
              {subjectChapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </label>
          {docs && docs.length > 0 && (
            <div>
              <Label hint="(facultatif — sinon tous)">Documents</Label>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-[10px] border border-line p-2">
                {docs.map((d) => (
                  <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-hover">
                    <input
                      type="checkbox"
                      className="accent-[var(--accent)]"
                      checked={docIds.includes(d.id)}
                      onChange={(e) => setDocIds((ids) => (e.target.checked ? [...ids, d.id] : ids.filter((x) => x !== d.id)))}
                    />
                    <span className="truncate">{d.title}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {subjectId && docs?.length === 0 && <p className="text-xs text-warning">Aucun document prêt dans cette sélection.</p>}
          <label className="block">
            <Label hint="(facultatif)">Thème ou notion à privilégier</Label>
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Ex. ratios de rentabilité" />
          </label>

          {mode === "sheet" ? (
            <>
              <label className="block">
                <Label>Type de contenu</Label>
                <Select value={kind} onChange={(e) => setKind(e.target.value)}>
                  <optgroup label="Fiches de révision">
                    {SHEET_KINDS.filter((k) => k.group === "fiche").map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </optgroup>
                  <optgroup label="Entraînement">
                    {SHEET_KINDS.filter((k) => k.group === "entrainement").map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </optgroup>
                </Select>
              </label>
              <label className="block">
                <Label>Niveau</Label>
                <Segmented
                  value={level}
                  onChange={setLevel}
                  options={[
                    { value: "debutant", label: "Je découvre" },
                    { value: "intermediaire", label: "Intermédiaire" },
                    { value: "avance", label: "Approfondi" },
                  ]}
                />
              </label>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <Label>Questions</Label>
                  <Input type="number" min={3} max={40} value={count} onChange={(e) => setCount(Math.max(3, Math.min(40, Number(e.target.value) || 10)))} />
                </label>
                <label className="block">
                  <Label>Difficulté</Label>
                  <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}>
                    <option value="facile">Facile</option>
                    <option value="moyen">Moyen</option>
                    <option value="difficile">Difficile</option>
                  </Select>
                </label>
              </div>
              <div>
                <Label>Types de questions</Label>
                <div className="flex flex-wrap gap-1.5">
                  {([["single", "Choix unique"], ["multiple", "Choix multiples"], ["true_false", "Vrai / Faux"]] as const).map(([v, l]) => (
                    <button
                      key={v}
                      onClick={() => setTypes((t) => (t.includes(v) ? (t.length > 1 ? t.filter((x) => x !== v) : t) : [...t, v]))}
                      className={cn("rounded-full border px-3 py-1 text-[13px]", types.includes(v) ? "border-accent bg-accent-soft text-accent" : "border-line")}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-[var(--accent)]" checked={isExam} onChange={(e) => setIsExam(e.target.checked)} />
                Examen blanc (chronométré, correction à la fin)
              </label>
              {isExam && (
                <label className="block">
                  <Label>Durée (minutes)</Label>
                  <Input type="number" min={5} max={240} value={timeLimit} onChange={(e) => setTimeLimit(Math.max(5, Math.min(240, Number(e.target.value) || 60)))} />
                </label>
              )}
            </>
          )}
          <Button variant="primary" size="lg" className="w-full justify-center" loading={running} disabled={!status?.claude} onClick={generate}>
            <Sparkles className="h-4 w-4" /> Générer
          </Button>
        </Card>
        <Card className="min-h-[50vh] p-6 lg:col-span-3">
          {output ? (
            <Markdown content={output} />
          ) : running ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted">
              <Loader2 className="h-5 w-5 animate-spin text-accent" />
              {mode === "quiz" ? "Claude rédige les questions à partir de tes cours…" : "Claude lit tes documents…"}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-center text-sm text-muted">
              Le résultat s&apos;affichera ici et sera enregistré dans tes révisions.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function NewRevisionPage() {
  return (
    <Suspense>
      <NewInner />
    </Suspense>
  );
}
