"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookMarked, CalendarDays, Check, GraduationCap, Lightbulb, Plus, Sparkles, Star, Trash2, TrendingUp,
} from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { formatDate, timeAgo, useAsync } from "@/lib/client";
import { sheetKindLabel } from "@/lib/constants";
import type { DifficultNotion, Quiz, QuizAttempt, RevisionSession, RevisionSheet } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useFeedback } from "@/components/feedback";
import { SubjectIcon } from "@/components/subject-icon";
import { Badge, Button, Card, EmptyState, Input, Label, Modal, PageHeader, ProgressBar, Segmented, Select, Spinner, Textarea, cn } from "@/components/ui";

type Tab = "sheets" | "quizzes" | "results" | "notions" | "favorites" | "sessions";

function RevisionsInner() {
  const supabase = getSupabaseBrowser();
  const params = useSearchParams();
  const router = useRouter();
  const { subjects, subjectById, user } = useAppData();
  const { toast, confirm } = useFeedback();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "sheets");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [notionModal, setNotionModal] = useState<Partial<DifficultNotion> | null>(null);
  const [sessionModal, setSessionModal] = useState<{ title: string; subject_id: string; planned_for: string; notes: string; items: RevisionSession["items"] } | null>(null);

  const { data, loading, reload } = useAsync(async () => {
    const [sheets, quizzes, attempts, progress, notions, favorites, sessions] = await Promise.all([
      supabase.from("revision_sheets").select("id,title,kind,subject_id,created_at").order("created_at", { ascending: false }),
      supabase.from("quizzes").select("id,title,subject_id,difficulty,is_exam,created_at,questions").order("created_at", { ascending: false }),
      supabase.from("quiz_attempts").select("*,quizzes(title)").order("completed_at", { ascending: false }).limit(50),
      supabase.rpc("subject_progress"),
      supabase.from("difficult_notions").select("*").order("created_at", { ascending: false }),
      supabase.from("favorites").select("*").order("created_at", { ascending: false }),
      supabase.from("revision_sessions").select("*").order("planned_for", { ascending: true, nullsFirst: false }),
    ]);
    return {
      sheets: (sheets.data ?? []) as Pick<RevisionSheet, "id" | "title" | "kind" | "subject_id" | "created_at">[],
      quizzes: (quizzes.data ?? []) as Quiz[],
      attempts: (attempts.data ?? []) as (QuizAttempt & { quizzes: { title: string } | null })[],
      progress: (progress.data ?? []) as { subject_id: string | null; attempts: number; avg_percent: number; last_attempt: string }[],
      notions: (notions.data ?? []) as DifficultNotion[],
      favorites: (favorites.data ?? []) as { id: string; item_type: string; item_id: string }[],
      sessions: (sessions.data ?? []) as RevisionSession[],
    };
  }, []);

  const { data: favDocs } = useAsync(async () => {
    const ids = (data?.favorites ?? []).filter((f) => f.item_type === "document").map((f) => f.item_id);
    if (!ids.length) return [];
    const { data: d } = await supabase.from("documents").select("id,title,subject_id").in("id", ids);
    return (d ?? []) as { id: string; title: string; subject_id: string | null }[];
  }, [data?.favorites.length]);

  const changeTab = (t: Tab) => {
    setTab(t);
    router.replace(`/revisions?tab=${t}`);
  };
  const bySubject = <T extends { subject_id: string | null }>(list: T[]) => (subjectFilter ? list.filter((x) => x.subject_id === subjectFilter) : list);

  async function saveNotion() {
    if (!notionModal?.term?.trim()) return;
    const payload = { term: notionModal.term.trim(), note: notionModal.note?.trim() || null, subject_id: notionModal.subject_id || null };
    const res = notionModal.id
      ? await supabase.from("difficult_notions").update(payload).eq("id", notionModal.id)
      : await supabase.from("difficult_notions").insert({ ...payload, user_id: user!.id });
    if (res.error) return toast(res.error.message, "error");
    setNotionModal(null);
    reload(true);
  }

  async function saveSession() {
    if (!sessionModal?.title.trim()) return;
    const { error } = await supabase.from("revision_sessions").insert({
      user_id: user!.id,
      title: sessionModal.title.trim(),
      subject_id: sessionModal.subject_id || null,
      planned_for: sessionModal.planned_for || null,
      notes: sessionModal.notes.trim() || null,
      items: sessionModal.items,
    });
    if (error) return toast(error.message, "error");
    setSessionModal(null);
    toast("Session de révision créée");
    reload(true);
  }

  async function updateSession(s: RevisionSession, patch: Partial<RevisionSession>) {
    await supabase.from("revision_sessions").update(patch).eq("id", s.id);
    reload(true);
  }

  const favItems = data
    ? [
        ...(favDocs ?? []).map((d) => ({ key: `d${d.id}`, href: `/documents/${d.id}`, title: d.title, type: "Document", subject_id: d.subject_id })),
        ...data.sheets.filter((s) => data.favorites.some((f) => f.item_type === "sheet" && f.item_id === s.id)).map((s) => ({ key: `s${s.id}`, href: `/revisions/sheets/${s.id}`, title: s.title, type: "Fiche", subject_id: s.subject_id })),
        ...data.quizzes.filter((q) => data.favorites.some((f) => f.item_type === "quiz" && f.item_id === q.id)).map((q) => ({ key: `q${q.id}`, href: `/revisions/quiz/${q.id}`, title: q.title, type: "QCM", subject_id: q.subject_id })),
      ]
    : [];

  const sessionCandidates = data
    ? [
        ...data.sheets.filter((s) => !sessionModal?.subject_id || s.subject_id === sessionModal.subject_id).map((s) => ({ type: "sheet" as const, id: s.id, title: s.title })),
        ...data.quizzes.filter((q) => !sessionModal?.subject_id || q.subject_id === sessionModal.subject_id).map((q) => ({ type: "quiz" as const, id: q.id, title: q.title })),
      ]
    : [];

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Révisions"
        subtitle="Fiches, QCM, examens blancs et suivi de ta progression."
        actions={
          <>
            <Link href="/revisions/new"><Button variant="primary"><Sparkles className="h-4 w-4" /> Générer une fiche</Button></Link>
            <Link href="/revisions/new?mode=quiz"><Button><GraduationCap className="h-4 w-4" /> QCM</Button></Link>
            <Link href="/revisions/new?mode=quiz&exam=1"><Button>Examen blanc</Button></Link>
          </>
        }
      />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          value={tab}
          onChange={changeTab}
          options={[
            { value: "sheets", label: "Fiches" },
            { value: "quizzes", label: "QCM" },
            { value: "results", label: "Progression" },
            { value: "notions", label: "Notions difficiles" },
            { value: "favorites", label: "Favoris" },
            { value: "sessions", label: "Sessions" },
          ]}
        />
        <Select className="sm:w-56" value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} aria-label="Matière">
          <option value="">Toutes les matières</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </div>

      {loading || !data ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : tab === "sheets" ? (
        bySubject(data.sheets).length === 0 ? (
          <EmptyState icon={<BookMarked className="h-5 w-5" />} title="Aucune fiche" description="Génère une fiche synthétique, détaillée, des définitions, des formules ou des exercices à partir de tes cours." action={<Link href="/revisions/new"><Button variant="primary">Générer une fiche</Button></Link>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bySubject(data.sheets).map((s) => {
              const subj = subjectById(s.subject_id);
              return (
                <Link key={s.id} href={`/revisions/sheets/${s.id}`}>
                  <Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-card">
                    <div className="mb-2 flex items-center gap-2">
                      {subj && <SubjectIcon icon={subj.icon} color={subj.color} size="sm" />}
                      <Badge tone="accent">{sheetKindLabel(s.kind)}</Badge>
                      {data.favorites.some((f) => f.item_id === s.id) && <Star className="ml-auto h-3.5 w-3.5 fill-[#FFD60A] text-[#FFD60A]" />}
                    </div>
                    <p className="line-clamp-2 text-sm font-semibold">{s.title}</p>
                    <p className="mt-1 text-xs text-muted">{subj?.name ?? "—"} · {timeAgo(s.created_at)}</p>
                  </Card>
                </Link>
              );
            })}
          </div>
        )
      ) : tab === "quizzes" ? (
        bySubject(data.quizzes).length === 0 ? (
          <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="Aucun QCM" description="Crée un QCM personnalisé ou un examen blanc à partir de tes documents." action={<Link href="/revisions/new?mode=quiz"><Button variant="primary">Créer un QCM</Button></Link>} />
        ) : (
          <Card className="divide-y divide-line">
            {bySubject(data.quizzes).map((q) => {
              const last = data.attempts.find((a) => a.quiz_id === q.id);
              return (
                <Link key={q.id} href={`/revisions/quiz/${q.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-hover">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{q.title}</p>
                    <p className="text-xs text-muted">
                      {subjectById(q.subject_id)?.name ?? "—"} · {q.questions.length} questions · {q.difficulty} · {formatDate(q.created_at)}
                    </p>
                  </div>
                  {q.is_exam && <Badge tone="danger">Examen</Badge>}
                  {last ? <Badge tone={last.score / last.total >= 0.7 ? "success" : "warning"}>{last.score}/{last.total}</Badge> : <Badge>Non fait</Badge>}
                </Link>
              );
            })}
          </Card>
        )
      ) : tab === "results" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><TrendingUp className="h-4 w-4 text-accent" /> Progression par matière</h2>
            <Card className="space-y-4 p-5">
              {data.progress.length === 0 && <p className="text-sm text-muted">Fais un premier QCM pour voir ta progression.</p>}
              {data.progress.map((p) => {
                const subj = subjectById(p.subject_id);
                return (
                  <div key={p.subject_id ?? "none"}>
                    <div className="mb-1.5 flex items-center gap-2 text-sm">
                      {subj && <SubjectIcon icon={subj.icon} color={subj.color} size="sm" />}
                      <span className="flex-1 font-medium">{subj?.name ?? "Sans matière"}</span>
                      <span className="text-xs text-muted">{p.attempts} essai{p.attempts > 1 ? "s" : ""}</span>
                      <span className="w-12 text-right font-semibold">{Math.round(p.avg_percent)} %</span>
                    </div>
                    <ProgressBar value={p.avg_percent} />
                  </div>
                );
              })}
            </Card>
          </section>
          <section>
            <h2 className="mb-3 text-[15px] font-semibold">Derniers résultats</h2>
            <Card className="divide-y divide-line">
              {data.attempts.length === 0 && <p className="p-5 text-sm text-muted">Aucun résultat.</p>}
              {bySubject(data.attempts).map((a) => (
                <Link key={a.id} href={`/revisions/quiz/${a.quiz_id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{a.quizzes?.title ?? "QCM"}</p>
                    <p className="text-xs text-muted">{formatDate(a.completed_at, true)}</p>
                  </div>
                  <span className={cn("text-sm font-semibold", a.score / Math.max(1, a.total) >= 0.7 ? "text-success" : "text-warning")}>{a.score}/{a.total}</span>
                </Link>
              ))}
            </Card>
          </section>
        </div>
      ) : tab === "notions" ? (
        <>
          <div className="mb-3 flex justify-end">
            <Button onClick={() => setNotionModal({ subject_id: subjectFilter || null })}><Plus className="h-4 w-4" /> Ajouter une notion</Button>
          </div>
          {bySubject(data.notions).length === 0 ? (
            <EmptyState icon={<Lightbulb className="h-5 w-5" />} title="Aucune notion difficile" description="Note ici les notions qui te posent problème, ou ajoute-les depuis une réponse de l'assistant." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {bySubject(data.notions).map((n) => (
                <Card key={n.id} className={cn("p-4", n.mastered && "opacity-60")}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm font-semibold", n.mastered && "line-through")}>{n.term}</p>
                      <p className="text-xs text-muted">{subjectById(n.subject_id)?.name ?? "—"}</p>
                    </div>
                    <button
                      onClick={async () => { await supabase.from("difficult_notions").update({ mastered: !n.mastered }).eq("id", n.id); reload(true); }}
                      className={cn("rounded-full border p-1", n.mastered ? "border-success bg-success text-white" : "border-line text-muted hover:text-success")}
                      aria-label="Maîtrisée"
                      title={n.mastered ? "Maîtrisée" : "Marquer comme maîtrisée"}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {n.note && <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-[13px] text-muted">{n.note}</p>}
                  <div className="mt-3 flex gap-2 text-xs">
                    <Link href={`/assistant?${n.subject_id ? `subject=${n.subject_id}` : ""}`} className="text-accent">Demander à Claude</Link>
                    <button className="text-muted hover:text-fg" onClick={() => setNotionModal(n)}>Modifier</button>
                    <button
                      className="ml-auto text-muted hover:text-danger"
                      onClick={async () => {
                        if (await confirm({ title: "Supprimer cette notion ?", message: n.term, confirmLabel: "Supprimer", danger: true })) {
                          await supabase.from("difficult_notions").delete().eq("id", n.id);
                          reload(true);
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : tab === "favorites" ? (
        favItems.length === 0 ? (
          <EmptyState icon={<Star className="h-5 w-5" />} title="Aucun favori" description="Ajoute des documents, fiches ou QCM importants à tes favoris avec l'étoile." />
        ) : (
          <Card className="divide-y divide-line">
            {bySubject(favItems).map((f) => (
              <Link key={f.key} href={f.href} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                <Star className="h-4 w-4 fill-[#FFD60A] text-[#FFD60A]" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{f.title}</span>
                <Badge>{f.type}</Badge>
              </Link>
            ))}
          </Card>
        )
      ) : (
        <>
          <div className="mb-3 flex justify-end">
            <Button onClick={() => setSessionModal({ title: "", subject_id: subjectFilter, planned_for: "", notes: "", items: [] })}>
              <Plus className="h-4 w-4" /> Nouvelle session
            </Button>
          </div>
          {bySubject(data.sessions).length === 0 ? (
            <EmptyState icon={<CalendarDays className="h-5 w-5" />} title="Aucune session de révision" description="Planifie une session : choisis une date, une matière, et les fiches ou QCM à travailler." />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {bySubject(data.sessions).map((s) => {
                const done = s.items.filter((i) => i.done).length;
                return (
                  <Card key={s.id} className="p-4">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.title}</p>
                        <p className="text-xs text-muted">
                          {s.planned_for ? `Prévue le ${formatDate(s.planned_for)}` : "Sans date"} · {subjectById(s.subject_id)?.name ?? "Toutes matières"}
                        </p>
                      </div>
                      <Select
                        className="h-8 w-auto text-xs"
                        value={s.status}
                        onChange={(e) => updateSession(s, { status: e.target.value as RevisionSession["status"] })}
                        aria-label="Statut"
                      >
                        <option value="planned">Prévue</option>
                        <option value="in_progress">En cours</option>
                        <option value="done">Terminée</option>
                      </Select>
                    </div>
                    {s.items.length > 0 && (
                      <>
                        <ProgressBar className="mt-3" value={(done / s.items.length) * 100} />
                        <ul className="mt-2 space-y-1">
                          {s.items.map((it, i) => (
                            <li key={`${it.type}${it.id}`} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="accent-[var(--accent)]"
                                checked={Boolean(it.done)}
                                onChange={() => updateSession(s, { items: s.items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })}
                              />
                              <Link href={it.type === "sheet" ? `/revisions/sheets/${it.id}` : it.type === "quiz" ? `/revisions/quiz/${it.id}` : `/documents/${it.id}`} className={cn("truncate hover:text-accent", it.done && "text-muted line-through")}>
                                {it.title}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {s.notes && <p className="mt-2 text-[13px] text-muted">{s.notes}</p>}
                    <button
                      className="mt-3 text-xs text-muted hover:text-danger"
                      onClick={async () => {
                        if (await confirm({ title: "Supprimer cette session ?", message: s.title, confirmLabel: "Supprimer", danger: true })) {
                          await supabase.from("revision_sessions").delete().eq("id", s.id);
                          reload(true);
                        }
                      }}
                    >
                      Supprimer
                    </button>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={Boolean(notionModal)}
        onClose={() => setNotionModal(null)}
        title={notionModal?.id ? "Modifier la notion" : "Nouvelle notion difficile"}
        footer={<><Button onClick={() => setNotionModal(null)}>Annuler</Button><Button variant="primary" onClick={saveNotion} disabled={!notionModal?.term?.trim()}>Enregistrer</Button></>}
      >
        <div className="space-y-3">
          <label className="block"><Label>Notion</Label><Input value={notionModal?.term ?? ""} onChange={(e) => setNotionModal((n) => n && { ...n, term: e.target.value })} /></label>
          <label className="block">
            <Label>Matière</Label>
            <Select value={notionModal?.subject_id ?? ""} onChange={(e) => setNotionModal((n) => n && { ...n, subject_id: e.target.value || null })}>
              <option value="">—</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </label>
          <label className="block"><Label hint="(facultatif)">Note</Label><Textarea rows={4} value={notionModal?.note ?? ""} onChange={(e) => setNotionModal((n) => n && { ...n, note: e.target.value })} /></label>
        </div>
      </Modal>

      <Modal
        open={Boolean(sessionModal)}
        onClose={() => setSessionModal(null)}
        title="Nouvelle session de révision"
        footer={<><Button onClick={() => setSessionModal(null)}>Annuler</Button><Button variant="primary" onClick={saveSession} disabled={!sessionModal?.title.trim()}>Créer</Button></>}
      >
        {sessionModal && (
          <div className="space-y-3">
            <label className="block"><Label>Titre</Label><Input value={sessionModal.title} onChange={(e) => setSessionModal({ ...sessionModal, title: e.target.value })} placeholder="Ex. Partiel de finance" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <Label>Matière</Label>
                <Select value={sessionModal.subject_id} onChange={(e) => setSessionModal({ ...sessionModal, subject_id: e.target.value, items: [] })}>
                  <option value="">Toutes</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </label>
              <label className="block"><Label>Date</Label><Input type="date" value={sessionModal.planned_for} onChange={(e) => setSessionModal({ ...sessionModal, planned_for: e.target.value })} /></label>
            </div>
            <div>
              <Label>Contenus à réviser</Label>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-[10px] border border-line p-2">
                {sessionCandidates.length === 0 && <p className="p-2 text-xs text-muted">Aucune fiche ni QCM pour cette matière.</p>}
                {sessionCandidates.map((c) => (
                  <label key={`${c.type}${c.id}`} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[13px] hover:bg-hover">
                    <input
                      type="checkbox"
                      className="accent-[var(--accent)]"
                      checked={sessionModal.items.some((i) => i.id === c.id)}
                      onChange={(e) =>
                        setSessionModal({
                          ...sessionModal,
                          items: e.target.checked ? [...sessionModal.items, c] : sessionModal.items.filter((i) => i.id !== c.id),
                        })
                      }
                    />
                    <Badge>{c.type === "sheet" ? "Fiche" : "QCM"}</Badge>
                    <span className="truncate">{c.title}</span>
                  </label>
                ))}
              </div>
            </div>
            <label className="block"><Label hint="(facultatif)">Notes</Label><Textarea rows={2} value={sessionModal.notes} onChange={(e) => setSessionModal({ ...sessionModal, notes: e.target.value })} /></label>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function RevisionsPage() {
  return (
    <Suspense>
      <RevisionsInner />
    </Suspense>
  );
}
