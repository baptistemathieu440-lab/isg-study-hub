"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BookOpen, Plus } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { useAsync } from "@/lib/client";
import { useAppData } from "@/components/app-data";
import { SubjectFormModal } from "@/components/subject-form";
import { SubjectIcon } from "@/components/subject-icon";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui";
import { CATEGORIES } from "@/lib/constants";

function SubjectsInner() {
  const supabase = getSupabaseBrowser();
  const params = useSearchParams();
  const { subjects, chapters, profile } = useAppData();
  const [formOpen, setFormOpen] = useState(false);
  useEffect(() => {
    if (params.get("new") === "1") setFormOpen(true);
  }, [params]);

  const { data: counts } = useAsync(async () => {
    const { data } = await supabase.from("documents").select("subject_id,category");
    const map = new Map<string, Record<string, number>>();
    for (const d of (data ?? []) as { subject_id: string | null; category: string | null }[]) {
      if (!d.subject_id) continue;
      const m = map.get(d.subject_id) ?? {};
      m[d.category ?? "cours"] = (m[d.category ?? "cours"] ?? 0) + 1;
      map.set(d.subject_id, m);
    }
    return map;
  }, [subjects.length]);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Mes matières"
        subtitle={profile?.program}
        actions={
          <Button variant="primary" onClick={() => setFormOpen(true)}>
            <Plus className="h-4 w-4" /> Nouvelle matière
          </Button>
        }
      />
      {subjects.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="Crée ta première matière"
          description="Chaque matière a son espace avec Cours, Exercices, Études de cas et Examens."
          action={<Button variant="primary" onClick={() => setFormOpen(true)}>Nouvelle matière</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s) => {
            const c = counts?.get(s.id) ?? {};
            const total = Object.values(c).reduce((a, b) => a + b, 0);
            return (
              <Link key={s.id} href={`/subjects/${s.id}`}>
                <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:shadow-card">
                  <div className="flex items-start gap-3">
                    <SubjectIcon icon={s.icon} color={s.color} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[16px] font-semibold">{s.name}</p>
                      <p className="line-clamp-1 text-[13px] text-muted">
                        {s.description || `${chapters.filter((ch) => ch.subject_id === s.id).length} chapitre(s)`}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-muted">{total}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-4 gap-1.5">
                    {CATEGORIES.map((cat) => (
                      <div key={cat.value} className="rounded-[9px] bg-subtle px-2 py-1.5 text-center">
                        <p className="text-[13px] font-semibold">{c[cat.value] ?? 0}</p>
                        <p className="truncate text-[10px] text-muted">{cat.short}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      <SubjectFormModal open={formOpen} onClose={() => setFormOpen(false)} />
    </div>
  );
}

export default function SubjectsPage() {
  return (
    <Suspense>
      <SubjectsInner />
    </Suspense>
  );
}
