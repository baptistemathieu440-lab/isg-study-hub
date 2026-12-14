"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CheckCircle2, Clock, RotateCcw, Star, Trash2, X, XCircle } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { formatDate, useAsync } from "@/lib/client";
import { isCorrect, scoreQuiz } from "@/lib/quiz";
import type { Quiz, QuizAttempt } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { toggleFavorite } from "@/components/document-actions";
import { Badge, Button, Card, EmptyState, ProgressBar, Segmented, Spinner, cn } from "@/components/ui";

type Phase = "intro" | "running" | "results";

export default function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const supabase = getSupabaseBrowser();
  const router = useRouter();
  const { user, subjectById } = useAppData();
  const { toast, confirm } = useFeedback();
  const [phase, setPhase] = useState<Phase>("intro");
  const [mode, setMode] = useState<"immediate" | "deferred">("immediate");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);

  const { data, loading, error, reload } = useAsync(async () => {
    const [{ data: quiz, error: e }, attempts, fav] = await Promise.all([
      supabase.from("quizzes").select("*").eq("id", id).single(),
      supabase.from("quiz_attempts").select("*").eq("quiz_id", id).order("completed_at", { ascending: false }),
      supabase.from("favorites").select("id").eq("item_type", "quiz").eq("item_id", id).maybeSingle(),
    ]);
    if (e || !quiz) throw new Error("QCM introuvable");
    return { quiz: quiz as Quiz, attempts: (attempts.data ?? []) as QuizAttempt[], favorite: Boolean(fav.data) };
  }, [id]);

  const quiz = data?.quiz;
  useEffect(() => {
    if (quiz?.is_exam) setMode("deferred");
  }, [quiz?.is_exam]);

  useEffect(() => {
    if (phase !== "running" || !deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase, deadline]);

  const result = useMemo(() => (quiz ? scoreQuiz(quiz.questions, answers) : null), [quiz, answers]);

  useEffect(() => {
    if (phase === "running" && deadline && now >= deadline) {
      toast("Temps écoulé : copie rendue automatiquement", "info");
      finish();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, deadline, phase]);

  if (loading) return <div className="flex justify-center py-24"><Spinner /></div>;
  if (error || !quiz) return <EmptyState icon={<X className="h-5 w-5" />} title="QCM introuvable" action={<Link href="/revisions?tab=quizzes"><Button>Retour</Button></Link>} />;

  const q = quiz.questions[index];
  const selected = answers[q?.id] ?? [];
  const isChecked = checked[q?.id];

  function start() {
    setAnswers({});
    setChecked({});
    setIndex(0);
    setDeadline(quiz!.is_exam && quiz!.time_limit_minutes ? Date.now() + quiz!.time_limit_minutes * 60_000 : null);
    setNow(Date.now());
    setPhase("running");
  }

  function choose(i: number) {
    if (mode === "immediate" && isChecked) return;
    setAnswers((a) => {
      const cur = a[q.id] ?? [];
      const next = q.type === "multiple" ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]) : [i];
      return { ...a, [q.id]: next };
    });
  }

  async function finish() {
    if (saving) return;
    setSaving(true);
    const r = scoreQuiz(quiz!.questions, answers);
    const { error } = await supabase.from("quiz_attempts").insert({
      quiz_id: id,
      user_id: user!.id,
      subject_id: quiz!.subject_id,
      answers,
      score: r.score,
      total: r.total,
      correction_mode: mode,
    });
    await supabase.from("activities").insert({
      user_id: user!.id,
      type: "quiz_attempt",
      label: `${quiz!.is_exam ? "Examen blanc" : "QCM"} « ${quiz!.title} » : ${r.score}/${r.total}`,
      item_type: "quiz",
      item_id: id,
    });
    setSaving(false);
    if (error) toast(error.message, "error");
    setPhase("results");
    reload(true);
  }

  async function remove() {
    const ok = await confirm({ title: "Supprimer ce QCM ?", message: "Le QCM et son historique de résultats seront supprimés.", confirmLabel: "Supprimer", danger: true });
    if (!ok) return;
    await supabase.from("favorites").delete().eq("item_type", "quiz").eq("item_id", id);
    await supabase.from("quizzes").delete().eq("id", id);
    router.push("/revisions?tab=quizzes");
  }

  const remaining = deadline ? Math.max(0, Math.round((deadline - now) / 1000)) : null;

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/revisions?tab=quizzes" className="flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Révisions
        </Link>
        {phase !== "running" && (
          <div className="flex gap-2">
            <Button size="icon" aria-label="Favori" onClick={async () => { await toggleFavorite("quiz", id, data!.favorite, user!.id); reload(true); }}>
              <Star className={cn("h-4 w-4", data!.favorite && "fill-[#FFD60A] text-[#FFD60A]")} />
            </Button>
            <Button size="icon" aria-label="Supprimer" onClick={remove}><Trash2 className="h-4 w-4 text-danger" /></Button>
          </div>
        )}
      </div>

      {phase === "intro" && (
        <>
          <Card className="p-6 sm:p-8">
            <div className="flex flex-wrap gap-2">
              {quiz.is_exam && <Badge tone="danger">Examen blanc</Badge>}
              <Badge>{quiz.questions.length} questions</Badge>
              <Badge>Difficulté : {quiz.difficulty}</Badge>
              {quiz.time_limit_minutes && <Badge><Clock className="h-3 w-3" /> {quiz.time_limit_minutes} min</Badge>}
            </div>
            <h1 className="mt-3 text-[24px] font-bold tracking-tight">{quiz.title}</h1>
            <p className="mt-1 text-sm text-muted">{subjectById(quiz.subject_id)?.name} · créé le {formatDate(quiz.created_at)}</p>
            {!quiz.is_exam && (
              <div className="mt-5">
                <p className="mb-2 text-[13px] font-medium text-muted">Correction</p>
                <Segmented
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "immediate", label: "Immédiate (après chaque question)" },
                    { value: "deferred", label: "Différée (à la fin)" },
                  ]}
                />
              </div>
            )}
            <Button variant="primary" size="lg" className="mt-6" onClick={start}>Commencer</Button>
          </Card>
          {data!.attempts.length > 0 && (
            <Card className="mt-4 p-5">
              <h2 className="mb-3 text-[15px] font-semibold">Historique</h2>
              <ul className="space-y-2">
                {data!.attempts.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 text-sm">
                    <span className="w-28 text-muted">{formatDate(a.completed_at, true)}</span>
                    <ProgressBar value={(a.score / Math.max(1, a.total)) * 100} className="flex-1" />
                    <span className="w-14 text-right font-semibold">{a.score}/{a.total}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {phase === "running" && q && (
        <Card className="p-6 sm:p-8">
          <div className="mb-4 flex items-center justify-between text-sm text-muted">
            <span>Question {index + 1} / {quiz.questions.length}</span>
            {remaining !== null && (
              <span className={cn("flex items-center gap-1 font-mono", remaining < 120 && "text-danger")}>
                <Clock className="h-3.5 w-3.5" /> {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
              </span>
            )}
          </div>
          <ProgressBar value={((index + 1) / quiz.questions.length) * 100} className="mb-5" />
          <p className="text-[17px] font-semibold leading-snug">{q.question}</p>
          <p className="mt-1 text-xs text-muted">{q.type === "multiple" ? "Plusieurs réponses possibles" : q.type === "true_false" ? "Vrai ou faux" : "Une seule réponse"}</p>
          <div className="mt-4 space-y-2">
            {q.options.map((opt, i) => {
              const picked = selected.includes(i);
              const showCorrect = mode === "immediate" && isChecked;
              const good = q.correct.includes(i);
              return (
                <button
                  key={i}
                  onClick={() => choose(i)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-[12px] border px-4 py-3 text-left text-sm transition",
                    !showCorrect && (picked ? "border-accent bg-accent-soft" : "border-line hover:bg-hover"),
                    showCorrect && good && "border-success bg-success-soft",
                    showCorrect && picked && !good && "border-danger bg-danger-soft",
                    showCorrect && !picked && !good && "border-line opacity-70",
                  )}
                >
                  <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border", q.type === "multiple" ? "rounded-md" : "rounded-full", picked ? "border-accent bg-accent text-white" : "border-line-strong")}>
                    {picked && <Check className="h-3 w-3" />}
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
          {mode === "immediate" && isChecked && (
            <div className={cn("mt-4 rounded-[12px] p-4 text-sm", isCorrect(q, selected) ? "bg-success-soft" : "bg-danger-soft")}>
              <p className="mb-1 flex items-center gap-1.5 font-semibold">
                {isCorrect(q, selected) ? <><CheckCircle2 className="h-4 w-4 text-success" /> Bonne réponse</> : <><XCircle className="h-4 w-4 text-danger" /> Ce n&apos;est pas tout à fait ça</>}
              </p>
              <p>{q.explanation}</p>
              {q.source && <p className="mt-1 text-xs text-muted">Source : {q.source}</p>}
            </div>
          )}
          <div className="mt-6 flex justify-between gap-2">
            <Button onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>Précédente</Button>
            {mode === "immediate" && !isChecked ? (
              <Button variant="primary" disabled={!selected.length} onClick={() => setChecked((c) => ({ ...c, [q.id]: true }))}>Valider</Button>
            ) : index < quiz.questions.length - 1 ? (
              <Button variant="primary" onClick={() => setIndex((i) => i + 1)}>Suivante</Button>
            ) : (
              <Button variant="primary" loading={saving} onClick={finish}>Terminer</Button>
            )}
          </div>
          {mode === "deferred" && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {quiz.questions.map((qq, i) => (
                <button
                  key={qq.id}
                  onClick={() => setIndex(i)}
                  className={cn("h-7 w-7 rounded-lg text-xs font-medium", i === index ? "bg-accent text-white" : answers[qq.id]?.length ? "bg-accent-soft text-accent" : "bg-subtle text-muted")}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      {phase === "results" && result && (
        <>
          <Card className="p-6 text-center sm:p-8">
            <p className="text-sm text-muted">Score final</p>
            <p className="mt-1 text-5xl font-bold tracking-tight">{result.score}<span className="text-2xl text-muted">/{result.total}</span></p>
            <p className={cn("mt-1 text-sm font-medium", result.percent >= 70 ? "text-success" : result.percent >= 50 ? "text-warning" : "text-danger")}>
              {result.percent} % · {result.percent >= 85 ? "Excellent !" : result.percent >= 70 ? "Très bien" : result.percent >= 50 ? "À consolider" : "À retravailler"}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button onClick={start}><RotateCcw className="h-4 w-4" /> Recommencer</Button>
              <Link href="/revisions?tab=results"><Button variant="primary">Voir ma progression</Button></Link>
            </div>
          </Card>
          <h2 className="mb-3 mt-6 text-[17px] font-semibold">Correction détaillée</h2>
          <div className="space-y-3">
            {quiz.questions.map((qq, i) => {
              const ok = isCorrect(qq, answers[qq.id]);
              return (
                <Card key={qq.id} className="p-5">
                  <p className="flex items-start gap-2 text-sm font-semibold">
                    {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
                    {i + 1}. {qq.question}
                  </p>
                  <ul className="mt-2 space-y-1 pl-6 text-sm">
                    {qq.options.map((o, j) => (
                      <li key={j} className={cn(qq.correct.includes(j) ? "font-medium text-success" : (answers[qq.id] ?? []).includes(j) ? "text-danger line-through" : "text-muted")}>
                        {qq.correct.includes(j) ? "✓ " : (answers[qq.id] ?? []).includes(j) ? "✗ " : "· "}{o}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 pl-6 text-sm">{qq.explanation}</p>
                  {qq.source && <p className="mt-1 pl-6 text-xs text-muted">Source : {qq.source}</p>}
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
