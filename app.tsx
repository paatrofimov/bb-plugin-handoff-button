import { useEffect, useState } from "react";
import {
  definePluginApp,
  useBbNavigate,
  useComposer,
  useRpc,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

const POPUP_ID = "handoff-models";

interface ModelOption {
  model: string;
  displayName: string;
  isDefault: boolean;
  defaultReasoningEffort: string | null;
}
interface ProviderGroup {
  providerId: string;
  displayName: string;
  models: ModelOption[];
}

// Providers of the thread's machine, as bb's own model picker lists them: a provider that is enabled but not
// installed there, or whose models fail to load, is left out rather than shown with its error.
function useModelGroups(environmentId: string | null): { groups: ProviderGroup[]; loading: boolean } {
  const sdk = useSdk();
  const [groups, setGroups] = useState<ProviderGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const where = environmentId === null ? {} : { environmentId };
    sdk.providers
      .list(where)
      .then((providers) =>
        Promise.all(
          providers
            .filter((provider) => provider.available)
            .map(async (provider): Promise<ProviderGroup | null> => {
              const result = await sdk.providers
                .models({ ...where, providerId: provider.id, preferCached: true })
                .catch(() => null);
              if (result === null || result.modelLoadError !== null || result.models.length === 0) return null;
              return {
                providerId: provider.id,
                displayName: provider.displayName,
                models: result.models.map((model) => ({
                  model: model.model,
                  displayName: model.displayName,
                  isDefault: model.isDefault,
                  defaultReasoningEffort: model.defaultReasoningEffort ?? null,
                })),
              };
            }),
        ),
      )
      .then(
        (next) => {
          if (cancelled) return;
          setGroups(next.filter((group): group is ProviderGroup => group !== null));
          setLoading(false);
        },
        () => {
          if (cancelled) return;
          setGroups([]);
          setLoading(false);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [environmentId, sdk]);

  return { groups, loading };
}

function HandoffButton() {
  const composer = useComposer();
  if (composer.scope.kind !== "thread") return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-7 gap-1 px-2 text-xs text-muted-foreground"
      aria-label="Hand off this draft to a new thread with a model you pick"
      onClick={() => composer.experimental_openPopup(POPUP_ID)}
    >
      <Icon name="MessageSquarePlus" className="size-3.5" />
      Handoff
    </Button>
  );
}

function HandoffPopup() {
  const composer = useComposer();
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const { groups, loading } = useModelGroups(composer.scope.kind === "thread" ? composer.scope.environmentId : null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scope = composer.scope;
  if (scope.kind !== "thread") return null;
  const current = composer.selection;
  const blocked = composer.isEmpty
    ? "Write the task first: it becomes the new thread's first message."
    : composer.attachmentCount > 0
      ? "Attachments are not carried over; remove them or use bb's own handoff."
      : null;

  const pick = async (providerId: string, option: ModelOption) => {
    if (blocked !== null || pending !== null) return;
    setPending(`${providerId}/${option.model}`);
    setError(null);
    const draft = composer.draft;
    try {
      const { threadId } = await rpc.call("handoff", {
        sourceThreadId: scope.threadId,
        providerId,
        model: option.model,
        reasoningLevel: option.defaultReasoningEffort ?? undefined,
        permissionMode: current?.permissionMode,
        text: draft.text,
        mentions: draft.mentions.map((mention) => ({ ...mention })),
      });
      composer.replace({ text: "", mentions: [] });
      composer.experimental_closePopup();
      navigate.toThread(threadId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setPending(null);
    }
  };

  return (
    <div className="flex max-h-80 w-72 flex-col overflow-y-auto p-1 text-sm">
      <div className="px-2 pb-1 pt-1.5 text-xs text-subtle-foreground">Handoff to new thread</div>
      {blocked !== null && <div className="px-2 py-1.5 text-xs text-muted-foreground">{blocked}</div>}
      {error !== null && <div className="px-2 py-1.5 text-xs text-destructive-text">{error}</div>}
      {loading && <div className="px-2 py-1.5 text-xs text-muted-foreground">Loading models…</div>}
      {!loading && groups.length === 0 && (
        <div className="px-2 py-1.5 text-xs text-muted-foreground">No models available on this thread's machine.</div>
      )}
      {groups.map((group) => (
        <div key={group.providerId} className="flex flex-col">
          <div className="px-2 pb-0.5 pt-2 text-xs font-medium text-subtle-foreground">{group.displayName}</div>
          {group.models.map((option) => {
            const id = `${group.providerId}/${option.model}`;
            const isCurrent = current?.providerId === group.providerId && current?.model === option.model;
            return (
              <button
                key={id}
                type="button"
                disabled={blocked !== null || pending !== null}
                onClick={() => void pick(group.providerId, option)}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-left hover:bg-state-hover",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                )}
              >
                <span className="min-w-0 truncate">{option.displayName}</span>
                <span className="shrink-0 text-xs text-subtle-foreground">
                  {pending === id ? "Starting…" : isCurrent ? "current" : option.isDefault ? "default" : ""}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export default definePluginApp((app) => {
  app.composer.customize({
    id: "handoff",
    scopes: ["thread"],
    actions: [{ id: "handoff-button", component: HandoffButton }],
    experimental_popups: [{ id: POPUP_ID, label: "Handoff to new thread", component: HandoffPopup }],
  });
});
