"use client";

import { useParams } from "next/navigation";
import { AutomationEditorView } from "@/components/AutomationEditorView";
import { useWorkspace } from "@/components/workspace/WorkspaceContext";
import { collectKnownTags } from "@/lib/automation-tags";

export default function AutomationEditorPage() {
  const params = useParams<{ automationId: string }>();
  const { state, can, loadState, notify, navigateTo, openConversation } = useWorkspace();
  const automation = (state.automations ?? []).find((j) => j.id === params.automationId);

  if (!automation) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400">
        <p>Automação não encontrada.</p>
      </div>
    );
  }

  return (
    <AutomationEditorView
      automation={automation}
      channels={state.channels}
      metaTemplates={state.metaTemplates}
      pipelines={state.pipelines}
      stages={state.stages}
      members={state.members}
      automations={state.automations ?? []}
      knownTags={collectKnownTags(state)}
      canManageSessions={can("automations:manage")}
      onOpenConversation={openConversation}
      onRefreshState={loadState}
      onNotify={notify}
      onBack={() => navigateTo("automations")}
    />
  );
}
