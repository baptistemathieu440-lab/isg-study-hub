"use client";

import Link from "next/link";
import {
  AlertTriangle, ArrowRight, BookMarked, BookOpen, Clock, FileText, GraduationCap,
  MessageSquareText, Plus, Sparkles, Upload,
} from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { timeAgo, useAsync } from "@/lib/client";
import { categoryLabel } from "@/lib/constants";
import type { Activity, DocumentRow } from "@/lib/types";
import { useAppData } from "@/components/app-data";
import { useDocumentsChanged, useUpload } from "@/components/upload-manager";
import { SubjectIcon } from "@/components/subject-icon";
import { FileIcon } from "@/components/file-icon";
import { Button, Card, EmptyState, Spinner } from "@/components/ui";
import { DEFAULT_SUBJECTS } from "@/lib/constants";
import { useFeedback } from "@/components/feedback";
import { useState } from "react";

type DocLite = Pick<DocumentRow, "id" | "title" | "file_ext" | "category" | "subject_id" | "created_at" | "last_viewed_at" | "status">;

export default function DashboardPage() {
  const supabase = getSupabaseBrowser();
  const { subjects, profile, user, reload: reloadApp, subjectById, status } = useAppData();
  const { openUpload } = useUpload();
  const { toast } = useFeedback();
  const [seeding, setSeeding] = useState(false);

  const { data, loading, reload } = useAsync(async () => {
    const cols = "id,title,file_ext,category,subject_id,created_at,last_viewed_at,status";
    const [stats, recent, viewed, activities, counts] = await Promise.all([
      supabase.rpc("dashboard_stats").single(),
      supabase.from("documents").select(cols).order("created_at", { ascending: false }).limit(6),
      supabase.from("documents").select(cols).not("last_viewed_at", "is", null).order("last_viewed_at", { ascending: false }).limit(5),
      supabase.from("activities").select("*").order("created_at", { ascending: false }).limit(8),
      supabase.from("documents").select("subject_id"),
    ]);
    const perSubject = new Map<string, number>();
    for (const d of (counts.data ?? []) as { subject_id: string | null }[]) {
      if (d.subject_id) perSubject.set(d.subject_id, (perSubject.get(d.subject_id) ?? 0) + 1);
    }
    return {
      stats: stats.data as { subjects_count: number; documents_count: number; sheets_count: number; quizzes_count: number; pending_review: number } | null,
      recent: (recent.data ?? []) as DocLite[],
      viewed: (viewed.data ?? []) as DocLite[],
      activities: (activities.data ?? []) as Activity[],
      perSubject,
    };
  }, []);
  useDocumentsChanged(() => reload(true));

  const firstName = profile?.display_name || user?.email?.split("@")[0] || "";
  const hour = new Date().getHours();
  const greeting = hour < 6 ? "Bonne nuit" : hour < 18 ? "Bonjour" : "Bonsoir";

  async function seedSubjects() {
    setSeeding(true);
    const { error } = await supabase
      .from("subjects")
      .insert(DEFAULT_SUBJECTS.map((s, i) => ({ ...s, position: i, user_id: user!.id })));
    setSeeding(false);
    if (error) toast(error.message, "error");
    else {
      toast("Matières créées. Tu peux les personnaliser à tout moment.");
      await reloadApp();
      reload(true);
    }
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="text-[28px] font-bold tracking-tight sm:text-[32px]">
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => openUpload()}>
            <Upload className="h-4 w-4" /> Importer
          </Button>
          <Link href="/assistant">
            <Button>
              <MessageSquareText className="h-4 w-4" /> Assistant IA
            </Button>
          </Link>
          <Link href="/revisions">
            <Button>
              <GraduationCap className="h-4 w-4" /> Réviser
            </Button>
          </Link>
        </div>
      </div>

      {status && !status.claude && (
        <Card className="mb-5 flex items-start gap-3 border-warning/30 bg-warning-soft p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p>
            L&apos;API Claude n&apos;est pas encore configurée sur le serveur : l&apos;import et la recherche fonctionnent, mais le
            classement automatique, l&apos;assistant et la génération de fiches sont désactivés. Voir{" "}
            <Link href="/settings" className="font-medium text-accent">Paramètres</Link>.
          </p>
        </Card>
      )}

      {data?.stats && data.stats.pending_review > 0 && (
        <Link href="/documents?view=review">
          <Card className="mb-5 flex items-center gap-3 p-4 transition hover:shadow-card">
            <Sparkles className="h-5 w-5 text-accent" />
            <p className="flex-1 text-sm">
              <span className="font-semibold">{data.stats.pending_review} document{data.stats.pending_review > 1 ? "s" : ""}</span>{" "}
              attend{data.stats.pending_review > 1 ? "ent" : ""} la confirmation de leur classement.
            </p>
            <ArrowRight className="h-4 w-4 text-muted" />
          </Card>
        </Link>
      )}

      <div className="mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Matières", value: data?.stats?.subjects_count, icon: BookOpen, href: "/subjects", color: "#0A84FF" },
          { label: "Documents", value: data?.stats?.documents_count, icon: FileText, href: "/documents", color: "#FF9F0A" },
          { label: "Fiches", value: data?.stats?.sheets_count, icon: BookMarked, href: "/revisions?tab=sheets", color: "#BF5AF2" },
          { label: "QCM", value: data?.stats?.quizzes_count, icon: GraduationCap, href: "/revisions?tab=quizzes", color: "#30D158" },
        ].map((s) => (
          <Link key={s.label} href={s.href}>
            <Card className="p-4 transition hover:-translate-y-0.5 hover:shadow-card">
              <s.icon className="mb-3 h-5 w-5" style={{ color: s.color }} strokeWidth={1.9} />
              <p className="text-2xl font-bold tracking-tight">{loading ? "–" : (s.value ?? 0)}</p>
              <p className="text-[13px] text-muted">{s.label}</p>
            </Card>
          </Link>
        ))}
      </div>

      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold tracking-tight">Mes matières</h2>
          <Link href="/subjects" className="text-sm text-accent">Tout voir</Link>
        </div>
        {subjects.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="Aucune matière pour l'instant"
            description="Crée les matières de ton Bachelor (Marketing, Finance, Management, Droit, Gestion) en un clic, ou ajoute les tiennes."
            action={
              <div className="flex gap-2">
                <Button variant="primary" loading={seeding} onClick={seedSubjects}>
                  Créer les matières de base
                </Button>
                <Link href="/subjects?new=1"><Button><Plus className="h-4 w-4" />Personnaliser</Button></Link>
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {subjects.slice(0, 10).map((s) => (
              <Link key={s.id} href={`/subjects/${s.id}`}>
                <Card className="p-4 transition hover:-translate-y-0.5 hover:shadow-card">
                  <SubjectIcon icon={s.icon} color={s.color} />
                  <p className="mt-3 truncate text-[14px] font-semibold">{s.name}</p>
                  <p className="text-xs text-muted">{data?.perSubject.get(s.id) ?? 0} document{(data?.perSubject.get(s.id) ?? 0) > 1 ? "s" : ""}</p>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Derniers documents importés</h2>
          <Card className="divide-y divide-line">
            {loading && <div className="flex justify-center p-6"><Spinner /></div>}
            {!loading && data?.recent.length === 0 && (
              <div className="p-6 text-center text-sm text-muted">
                Aucun document. <button className="text-accent" onClick={() => openUpload()}>Importer tes premiers cours</button>
              </div>
            )}
            {data?.recent.map((d) => <DocLine key={d.id} d={d} subjectName={subjectById(d.subject_id)?.name} />)}
          </Card>

          <h2 className="mb-3 mt-7 text-[17px] font-semibold tracking-tight">Consultés récemment</h2>
          <Card className="divide-y divide-line">
            {!loading && data?.viewed.length === 0 && <p className="p-6 text-center text-sm text-muted">Les documents que tu ouvres apparaîtront ici.</p>}
            {data?.viewed.map((d) => <DocLine key={d.id} d={d} subjectName={subjectById(d.subject_id)?.name} viewed />)}
          </Card>
        </section>

        <section>
          <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Dernières activités</h2>
          <Card className="p-2">
            {!loading && data?.activities.length === 0 && <p className="p-4 text-center text-sm text-muted">Aucune activité.</p>}
            <ul>
              {data?.activities.map((a) => (
                <li key={a.id} className="flex gap-3 rounded-[10px] px-2.5 py-2">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" />
                  <div className="min-w-0">
                    {a.item_type === "document" && a.item_id ? (
                      <Link href={`/documents/${a.item_id}`} className="line-clamp-2 text-[13px] hover:text-accent">{a.label}</Link>
                    ) : a.item_type === "sheet" && a.item_id ? (
                      <Link href={`/revisions/sheets/${a.item_id}`} className="line-clamp-2 text-[13px] hover:text-accent">{a.label}</Link>
                    ) : a.item_type === "quiz" && a.item_id ? (
                      <Link href={`/revisions/quiz/${a.item_id}`} className="line-clamp-2 text-[13px] hover:text-accent">{a.label}</Link>
                    ) : (
                      <p className="line-clamp-2 text-[13px]">{a.label}</p>
                    )}
                    <p className="text-[11px] text-faint">{timeAgo(a.created_at)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </div>
  );
}

function DocLine({ d, subjectName, viewed }: { d: DocLite; subjectName?: string; viewed?: boolean }) {
  return (
    <Link href={`/documents/${d.id}`} className="flex items-center gap-3 px-4 py-3 transition first:rounded-t-[14px] last:rounded-b-[14px] hover:bg-hover">
      <FileIcon ext={d.file_ext} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{d.title}</p>
        <p className="truncate text-xs text-muted">
          {[subjectName ?? "Non classé", d.subject_id ? categoryLabel(d.category) : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className="shrink-0 text-xs text-faint">{timeAgo(viewed && d.last_viewed_at ? d.last_viewed_at : d.created_at)}</span>
    </Link>
  );
}
