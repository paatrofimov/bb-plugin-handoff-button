import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

// Draft mentions arrive as composer ranges ({ from, to, kind, label, ... }); bb validates the resource itself.
const mentionSchema = z
  .object({ from: z.number().int().min(0), to: z.number().int().min(0), kind: z.string(), label: z.string() })
  .passthrough();

type SpawnInput = NonNullable<Parameters<BbPluginApi["sdk"]["threads"]["spawn"]>[0]["input"]>[number];
type SpawnMention = NonNullable<Extract<SpawnInput, { type: "text" }>["mentions"]>[number];

export const rpcContract = defineRpcContract({
  handoff: {
    input: z.object({
      sourceThreadId: z.string().regex(/^thr_[a-z0-9]+$/),
      providerId: z.string().min(1),
      model: z.string().min(1),
      reasoningLevel: z.string().min(1).optional(),
      permissionMode: z.enum(["accept-edits", "auto", "full"]).optional(),
      text: z.string().trim().min(1).max(200_000),
      mentions: z.array(mentionSchema).max(200),
    }),
    output: z.object({ threadId: z.string() }),
  },
});

export default async function plugin(bb: BbPluginApi) {
  bb.rpc.register(rpcContract, {
    handoff: async ({ sourceThreadId, providerId, model, reasoningLevel, permissionMode, text, mentions }) => {
      const source = await bb.sdk.threads.get({ threadId: sourceThreadId });
      if (source.environmentId === null) throw new Error("This thread has no environment to continue in.");

      // The same first message bb's own "Hand off to new thread" sends.
      const link = `@thread:${source.id}`;
      const prefix = `Continue from ${link}\n\n`;
      const start = "Continue from ".length;
      const shift = prefix.length;
      const draftMentions = mentions.map(
        ({ from, to, ...resource }): SpawnMention => ({
          start: from + shift,
          end: to + shift,
          resource: resource as SpawnMention["resource"],
        }),
      );

      const created = await bb.sdk.threads.spawn({
        projectId: source.projectId,
        environment: { type: "reuse", environmentId: source.environmentId },
        providerId,
        model,
        ...(reasoningLevel === undefined ? {} : { reasoningLevel }),
        ...(permissionMode === undefined ? {} : { permissionMode }),
        input: [
          {
            type: "text",
            text: prefix + text,
            mentions: [
              {
                start,
                end: start + link.length,
                resource: { kind: "thread", threadId: source.id, projectId: source.projectId, label: source.title ?? source.id },
              },
              ...draftMentions,
            ],
          },
        ],
      });

      // Nest the new thread under the source with parent notifications off so this plugin works standalone.
      try {
        await bb.sdk.threads.update({
          threadId: created.id,
          parentThreadId: source.id,
          parentNotifications: "off",
        });
      } catch (error) {
        bb.log.warn(`could not nest ${created.id} under ${source.id}: ${(error as Error).message}`);
      }

      bb.log.info(`handoff ${source.id} -> ${created.id} (${providerId} ${model})`);
      return { threadId: created.id };
    },
  });
  bb.log.info("loaded");
}
