"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen, Cloud, FolderOpen, GraduationCap, LayoutGrid, Menu, MessageSquareText,
  Plus, Search, Settings, X,
} from "lucide-react";
import { useAppData } from "./app-data";
import { useUpload } from "./upload-manager";
import { CommandPalette } from "./command-palette";
import { SubjectIcon } from "./subject-icon";
import { Button, cn } from "./ui";

export const NAV = [
  { href: "/", label: "Tableau de bord", icon: LayoutGrid },
  { href: "/subjects", label: "Mes matières", icon: BookOpen },
  { href: "/documents", label: "Tous mes documents", icon: FolderOpen },
  { href: "/assistant", label: "Assistant IA", icon: MessageSquareText },
  { href: "/revisions", label: "Révisions", icon: GraduationCap },
  { href: "/drive", label: "Google Drive", icon: Cloud },
  { href: "/settings", label: "Paramètres", icon: Settings },
];

const MOBILE_TABS = [NAV[0], NAV[1], NAV[2], NAV[3], NAV[4]];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { subjects, profile } = useAppData();
  const { openUpload } = useUpload();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setDrawerOpen(false), [pathname]);

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 overflow-y-auto px-3 pb-4 pt-4">
      <div className="mb-3 flex items-center gap-2.5 px-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#0A84FF] to-[#5E5CE6] text-white shadow-soft">
          <GraduationCap className="h-[18px] w-[18px]" />
        </span>
        <div className="leading-tight">
          <p className="text-[14px] font-semibold tracking-tight">ISG Study Hub</p>
          <p className="max-w-[150px] truncate text-[11px] text-muted">{profile?.program ?? "Espace étudiant"}</p>
        </div>
      </div>
      <button
        onClick={() => setPaletteOpen(true)}
        className="mb-2 flex h-8 items-center gap-2 rounded-lg border border-line bg-elevated/70 px-2.5 text-[13px] text-muted transition hover:bg-elevated"
      >
        <Search className="h-3.5 w-3.5" /> Rechercher
        <kbd className="ml-auto rounded border border-line px-1 font-sans text-[10px]">⌘K</kbd>
      </button>
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition",
            isActive(pathname, href) ? "bg-active font-medium text-fg" : "text-fg/85 hover:bg-hover",
          )}
        >
          <Icon className={cn("h-4 w-4", isActive(pathname, href) ? "text-accent" : "text-muted")} strokeWidth={1.9} />
          {label}
        </Link>
      ))}
      {subjects.length > 0 && (
        <>
          <p className="mb-1 mt-5 px-2.5 text-[11px] font-semibold uppercase tracking-wide text-faint">Matières</p>
          {subjects.map((s) => (
            <Link
              key={s.id}
              href={`/subjects/${s.id}`}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-lg px-2 text-[13px] transition",
                pathname === `/subjects/${s.id}` ? "bg-active font-medium" : "text-fg/85 hover:bg-hover",
              )}
            >
              <SubjectIcon icon={s.icon} color={s.color} size="sm" />
              <span className="truncate">{s.name}</span>
            </Link>
          ))}
        </>
      )}
      <div className="mt-auto pt-4">
        <Button variant="primary" className="w-full justify-center" onClick={() => openUpload()}>
          <Plus className="h-4 w-4" /> Importer
        </Button>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 border-r border-line bg-sidebar backdrop-blur-xl md:block">
        {sidebar}
      </aside>

      {/* Tiroir mobile */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/30 animate-fade-in" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] border-r border-line bg-elevated shadow-pop animate-slide-up">
            <button
              className="absolute right-3 top-4 rounded-full p-1.5 text-muted hover:bg-hover"
              onClick={() => setDrawerOpen(false)}
              aria-label="Fermer le menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/80 px-3 backdrop-blur-xl md:hidden">
          <button className="rounded-lg p-2 hover:bg-hover" onClick={() => setDrawerOpen(true)} aria-label="Menu">
            <Menu className="h-5 w-5" />
          </button>
          <p className="flex-1 text-[15px] font-semibold">ISG Study Hub</p>
          <button className="rounded-lg p-2 hover:bg-hover" onClick={() => setPaletteOpen(true)} aria-label="Rechercher">
            <Search className="h-5 w-5" />
          </button>
          <button className="rounded-lg p-2 text-accent hover:bg-hover" onClick={() => openUpload()} aria-label="Importer">
            <Plus className="h-5 w-5" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8 lg:px-10">
          {children}
        </main>
      </div>

      {/* Barre d'onglets mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-elevated/85 backdrop-blur-xl md:hidden safe-bottom">
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium",
                isActive(pathname, href) ? "text-accent" : "text-muted",
              )}
            >
              <Icon className="h-[22px] w-[22px]" strokeWidth={1.8} />
              <span className="max-w-full truncate px-1">{label.replace("Tous mes ", "").replace("Mes ", "").replace("Tableau de bord", "Accueil").replace("Assistant IA", "Assistant")}</span>
            </Link>
          ))}
        </div>
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
