"use client";

import type { ReactNode } from "react";
import { AppDataProvider } from "@/components/app-data";
import { FeedbackProvider } from "@/components/feedback";
import { UploadProvider } from "@/components/upload-manager";
import { AppShell } from "@/components/app-shell";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <FeedbackProvider>
      <AppDataProvider>
        <UploadProvider>
          <AppShell>{children}</AppShell>
        </UploadProvider>
      </AppDataProvider>
    </FeedbackProvider>
  );
}
