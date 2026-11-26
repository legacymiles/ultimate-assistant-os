"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSelectedProject, useStore } from "@/lib/store";
import { getRepo } from "@/lib/repo";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { forgetCurrentUser } from "@/lib/sync/identity";
import { Icon } from "./icons";
import { ProjectView } from "./ProjectView";
import { Sidebar } from "./Sidebar";
import { GameStylingView } from "./GameStylingView";
import { GAME_STYLING_FOLDER, isFolderId } from "@/lib/timeline/appEdits";

/**
 * `chromeless` fits the timeline inside Jarvis's Toolbox tab: the hub button
 * goes (the rail is the way back) and the shell stops claiming the whole
 * viewport, so its own sidebar and the rail sit side by side instead of the
 * page scrolling twice. The heights subtract Jarvis's chrome — its top bar
 * everywhere, plus the horizontal rail it folds into below md.
 */
export function AppShell({ chromeless = false }: { chromeless?: boolean } = {}) {
  const init = useStore((s) => s.init);
  const loading = useStore((s) => s.loading);
  const error = useStore((s) => s.error);
  const project = useSelectedProject();
  const selectedId = useStore((s) => s.selectedId);
  const folder = isFolderId(selectedId) ? GAME_STYLING_FOLDER : null;
  const [drawer, setDrawer] = useState(false);
  const [backend, setBackend] = useState<"local" | "supabase">("local");

  useEffect(() => {
    init();
    setBackend(getRepo().kind);
  }, [init]);

  return (
    <div
      className={`flex overflow-hidden ${
        chromeless ? "h-[calc(100dvh-90px)] md:h-[calc(100dvh-49px)]" : "h-dvh"
      }`}
    >
      {/* Desktop sidebar */}
      <aside className="hidden w-80 shrink-0 border-r border-line md:block">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden" onClick={() => setDrawer(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <aside
            className="animate-fade-in absolute left-0 top-0 h-full w-[84%] max-w-xs border-r border-line shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      {/* Main column */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top bar — hub link on all sizes, mobile menu on small screens */}
        <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-2.5 sm:px-4">
          {!chromeless && (
            <Link
              href="/" data-back
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink"
              aria-label="Back"
            >
              <Icon.ArrowLeft width={14} height={14} />
              <span className="hidden sm:inline">Back</span>
            </Link>
          )}
          <button
            onClick={() => setDrawer(true)}
            className="rounded-lg border border-line p-1.5 text-ink-muted md:hidden"
            aria-label="Open projects"
          >
            <Icon.Menu width={16} height={16} />
          </button>
          <span className="ml-1 truncate text-sm font-semibold text-ink">
            {folder?.name ?? project?.name ?? "Projects Timeline"}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <CenterMessage>Loading projects…</CenterMessage>
          ) : error ? (
            <CenterMessage>
              <span className="text-red-400">{error}</span>
            </CenterMessage>
          ) : folder ? (
            <GameStylingView />
          ) : project ? (
            <ProjectView project={project} />
          ) : (
            <EmptyState />
          )}
        </div>

        {/* Backend status */}
        <div className="flex items-center justify-center gap-2 border-t border-line bg-panel px-4 py-1.5 text-[10px] text-ink-faint">
          <Icon.Database width={11} height={11} />
          <button
            onClick={async () => {
              await fetch("/api/timeline-unlock", { method: "DELETE" });
              window.location.href = "/";
            }}
            className="font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline"
            title="Sign out of this private workspace"
          >
            Lock workspace
          </button>
          <span>·</span>
          {backend === "supabase" ? (
            <>
              <span>Connected to Supabase</span>
              <button
                onClick={async () => {
                  // Order matters: drop this account's local copy while the
                  // uid cookie is still readable, because forgetCurrentUser()
                  // needs it to know which keys are ours. Everything removed
                  // is already in app_state and returns on the next sign-in;
                  // what does not return is a readable copy left on a shared
                  // machine.
                  forgetCurrentUser();
                  const db = getSupabaseBrowserClient();
                  await db?.auth.signOut();
                  window.location.href = "/login";
                }}
                className="font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline"
              >
                Sign out
              </button>
            </>
          ) : (
            "Local demo mode — add Supabase keys to enable accounts & cloud storage"
          )}
        </div>
      </main>
    </div>
  );
}

function CenterMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-8 text-sm text-ink-faint">
      {children}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-panel-2 text-ink-faint">
        <Icon.Layers width={26} height={26} />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-ink">No project selected</h2>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        Pick a project from the sidebar, or create a new one to start building its timeline.
      </p>
    </div>
  );
}
