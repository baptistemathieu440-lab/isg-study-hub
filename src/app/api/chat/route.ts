import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { handler } from "@/lib/api/route";
import { HttpError, requireUser } from "@/lib/supabase/server";
import { FALLBACK_BETA, claudeErrorMessage, claudeModel, getClaude } from "@/lib/ai/anthropic";
import { TUTOR_SYSTEM_PROMPT, citedSources, retrieveContext } from "@/lib/ai/rag";
import type { ChatScope, SourceRef } from "@/lib/types";

export const maxDuration = 300;

const ScopeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("all") }),
  z.object({
    type: z.literal("subject"),
    subject_id: z.string().uuid(),
    category: z.enum(["cours", "exercices", "etudes_de_cas", "examens"]).nullable().optional(),
  }),
  z.object({ type: z.literal("document"), document_id: z.string().uuid() }),
]);

const Body = z.object({
  conversation_id: z.string().uuid().nullable().optional(),
  message: z.string().trim().min(1).max(8000),
  scope: ScopeSchema,
});

/** Conversation avec Claude, enrichie par le RAG. Réponse en flux NDJSON. */
export const POST = handler(async (req: Request) => {
  const { supabase, user } = await requireUser();
  const body = Body.parse(await req.json());
  const scope = body.scope as ChatScope;
  const client = getClaude();

  let conversationId = body.conversation_id ?? null;
  if (conversationId) {
    const { data } = await supabase.from("conversations").select("id").eq("id", conversationId).single();
    if (!data) throw new HttpError(404, "Conversation introuvable");
    await supabase.from("conversations").update({ scope }).eq("id", conversationId);
  } else {
    const title = body.message.length > 60 ? body.message.slice(0, 57) + "…" : body.message;
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: user.id, title, scope })
      .select("id")
      .single();
    if (error || !data) throw new HttpError(500, error?.message ?? "Création impossible");
    conversationId = data.id;
  }

  const { data: history } = await supabase
    .from("messages")
    .select("role,content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(20);

  await supabase.from("messages").insert({
    conversation_id: conversationId,
    user_id: user.id,
    role: "user",
    content: body.message,
  });

  const ctx = await retrieveContext(supabase, body.message, scope);
  const scopeLabel = await describeScope(supabase, scope);

  const documentsBlock = ctx.contextText
    ? `<documents>\n${ctx.contextText}\n</documents>`
    : "<documents>\n(aucun extrait pertinent trouvé dans les documents de l'étudiant)\n</documents>";

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...(history ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    {
      role: "user",
      content: `${documentsBlock}\n\nPérimètre de recherche : ${scopeLabel}\n\nQuestion de l'étudiant :\n${body.message}`,
    },
  ];

  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController, obj: unknown) =>
    controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

  const stream = new ReadableStream({
    async start(controller) {
      send(controller, { type: "meta", conversation_id: conversationId, sources: ctx.sources, mode: ctx.mode });
      let answer = "";
      try {
        const s = client.beta.messages.stream({
          model: claudeModel(),
          max_tokens: 32000,
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          output_config: { effort: "medium" },
          system: [{ type: "text", text: TUTOR_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
          messages,
        });
        for await (const event of s) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            answer += event.delta.text;
            send(controller, { type: "text", text: event.delta.text });
          }
        }
        const final = await s.finalMessage();
        if (final.stop_reason === "refusal") {
          const note = "\n\n_Claude n'a pas pu répondre à cette demande._";
          answer += note;
          send(controller, { type: "text", text: note });
        }
        const used: SourceRef[] = citedSources(answer, ctx.sources);
        const { data: saved } = await supabase
          .from("messages")
          .insert({ conversation_id: conversationId, user_id: user.id, role: "assistant", content: answer, sources: used })
          .select("id")
          .single();
        await supabase.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
        send(controller, { type: "done", message_id: saved?.id, sources: used });
      } catch (err) {
        send(controller, { type: "error", error: claudeErrorMessage(err) });
        if (answer) {
          await supabase.from("messages").insert({
            conversation_id: conversationId,
            user_id: user.id,
            role: "assistant",
            content: answer + "\n\n_(réponse interrompue)_",
            sources: citedSources(answer, ctx.sources),
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
});

async function describeScope(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"], scope: ChatScope) {
  if (scope.type === "all") return "tous les documents de l'étudiant";
  if (scope.type === "document") {
    const { data } = await supabase.from("documents").select("title").eq("id", scope.document_id).single();
    return `le document « ${data?.title ?? "?"} »`;
  }
  const { data } = await supabase.from("subjects").select("name").eq("id", scope.subject_id).single();
  return `la matière « ${data?.name ?? "?"} »${scope.category ? ` (catégorie ${scope.category})` : ""}`;
}
