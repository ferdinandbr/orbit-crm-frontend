"use client";

import { JourneyListView } from "@/components/JourneyListView";
import { useWorkspace } from "@/components/workspace/WorkspaceContext";

export default function CampanhasPage() {
  const { state, can, loadState, notify } = useWorkspace();
  return (
    <JourneyListView
      journeys={state.journeys ?? []}
      channels={state.channels}
      pipelines={state.pipelines}
      stages={state.stages}
      canCreate={can("broadcasts:send")}
      canDelete={can("broadcasts:delete")}
      onRefreshState={loadState}
      onNotify={notify}
    />
  );
}
