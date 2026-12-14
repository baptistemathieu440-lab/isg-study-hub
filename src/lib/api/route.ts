import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "@/lib/supabase/server";
import { claudeErrorMessage } from "@/lib/ai/anthropic";

/** Enveloppe les route handlers : erreurs converties en JSON lisible. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      if (err instanceof ZodError) {
        return NextResponse.json(
          { error: "Données invalides", details: err.issues.map((i) => i.message) },
          { status: 400 },
        );
      }
      console.error(err);
      return NextResponse.json({ error: claudeErrorMessage(err) }, { status: 500 });
    }
  };
}
