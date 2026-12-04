"use client";

import { useParams } from "next/navigation";
import { JourneyEditorView } from "@/components/JourneyEditorView";
import { useWorkspace } from "@/components/workspace/WorkspaceContext";

export default function JourneyEditorPage() {
  const params = useParams<{ journeyId: string }>();
  const { state, loadState, notify, navigateTo } = useWorkspace();
  const journey = (state.journeys ?? []).find((j) => j.id === params.journeyId);

  if (!journey) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400">
        <p>Jornada não encontrada.</p>
      </div>
    );
  }

  return (
    <JourneyEditorView
      journey={journey}
      channels={state.channels}
      metaTemplates={state.metaTemplates}
      pipelines={state.pipelines}
      stages={state.stages}
      members={state.members}
      onRefreshState={loadState}
      onNotify={notify}
      onBack={() => navigateTo("journeys")}
    />
  );
}
