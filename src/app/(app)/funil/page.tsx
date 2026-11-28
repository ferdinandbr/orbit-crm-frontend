"use client";

import { KanbanView } from "@/components/KanbanView";
import { useWorkspace } from "@/components/workspace/WorkspaceContext";

export default function FunilPage() {
  const { state, currentUser, can, loadState, notify, openConversation } = useWorkspace();
  return (
    <KanbanView
      organization={state.activeOrganization}
      pipelines={state.pipelines}
      stages={state.stages}
      leads={state.leads}
      members={state.members}
      conversations={state.conversations}
      channels={state.channels}
      aiAgent={state.aiAgent ?? undefined}
      currentUser={currentUser}
      canCreateLeads={can("leads:create")}
      canEditLeads={can("leads:edit")}
      canMoveLeads={can("leads:move")}
      canDeleteLeads={can("leads:delete")}
      canManagePipelines={can("pipelines:manage")}
      canViewInbox={can("inbox:view")}
      canViewTasks={can("tasks:view")}
      canCreateTasks={can("tasks:create")}
      canEditTasks={can("tasks:edit")}
      canDeleteTasks={can("tasks:delete")}
      onRefreshState={loadState}
      onOpenConversation={openConversation}
      onNotify={notify}
    />
  );
}
