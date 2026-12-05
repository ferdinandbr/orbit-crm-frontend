"use client";

import { AutomationListView } from "@/components/AutomationListView";
import { useWorkspace } from "@/components/workspace/WorkspaceContext";
import { collectKnownTags } from "@/lib/automation-tags";

export default function AutomacoesPage() {
  const { state, can, loadState, notify } = useWorkspace();
  return (
    <AutomationListView
      automations={state.automations ?? []}
      channels={state.channels}
      pipelines={state.pipelines}
      stages={state.stages}
      members={state.members}
      knownTags={collectKnownTags(state)}
      canCreate={can("broadcasts:send")}
      canDelete={can("broadcasts:delete")}
      onRefreshState={loadState}
      onNotify={notify}
    />
  );
}
