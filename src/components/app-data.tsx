"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { api } from "@/lib/client";
import type { Chapter, Profile, Subject } from "@/lib/types";

interface IntegrationStatus {
  claude: boolean;
  googleDrive: boolean;
  serviceRole: boolean;
  embeddings?: { lastError: string | null };
}

interface AppData {
  user: User | null;
  profile: Profile | null;
  subjects: Subject[];
  chapters: Chapter[];
  status: IntegrationStatus | null;
  loading: boolean;
  reload: () => Promise<void>;
  subjectById: (id: string | null | undefined) => Subject | undefined;
  chapterById: (id: string | null | undefined) => Chapter | undefined;
}

const Ctx = createContext<AppData | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabaseBrowser();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const [{ data: s }, { data: c }, { data: p }] = await Promise.all([
      supabase.from("subjects").select("*").order("position").order("name"),
      supabase.from("chapters").select("*").order("position").order("created_at"),
      supabase.from("profiles").select("*").maybeSingle(),
    ]);
    setSubjects((s ?? []) as Subject[]);
    setChapters((c ?? []) as Chapter[]);
    setProfile((p ?? null) as Profile | null);
  }, [supabase]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!active) return;
      setUser(data.user);
      await reload();
      api<IntegrationStatus>("/api/status").then(setStatus).catch(() => setStatus(null));
      if (active) setLoading(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") window.location.href = "/login";
      setUser(session?.user ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, reload]);

  const subjectById = useCallback((id: string | null | undefined) => subjects.find((s) => s.id === id), [subjects]);
  const chapterById = useCallback((id: string | null | undefined) => chapters.find((c) => c.id === id), [chapters]);

  return (
    <Ctx.Provider value={{ user, profile, subjects, chapters, status, loading, reload, subjectById, chapterById }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppData hors AppDataProvider");
  return ctx;
}
