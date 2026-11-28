"use client";

import { AlertTriangle } from "lucide-react";
import { InboxView } from "@/components/InboxView";
import { useWorkspace } from "@/components/workspace/WorkspaceContext";

export default function InboxPage() {
  const {
    state,
    currentUser,
    can,
    selectedConversationId,
    setSelectedConversationId,
    loadState,
    notify,
    navigateTo,
  } = useWorkspace();

  // AC7: sem nenhum canal ATIVO, o Inbox fica bloqueado com mensagem clara.
  const hasActiveChannel = state.channels.some((c) => c.isActive);
  if (!hasActiveChannel) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-50 p-8 text-center">
        <AlertTriangle className="h-7 w-7 text-amber-600" />
        <h2 className="text-base font-bold text-slate-800">Nenhum canal ativo</h2>
        <p className="max-w-md text-sm text-slate-500">
          Não há canais WhatsApp ativos nesta organização. Ative um canal em Configurações para
          receber e iniciar conversas.
        </p>
      </div>
    );
  }

  return (
    <InboxView
      vocabularyLead={state.activeOrganization.vocabulary.lead}
      currentUser={currentUser}
      members={state.members}
      channels={state.channels}
      metaTemplates={state.metaTemplates}
      conversations={state.conversations}
      messages={state.messages}
      assignmentEvents={state.assignmentEvents}
      leads={state.leads}
      stages={state.stages}
      pipelines={state.pipelines}
      aiAgent={state.aiAgent ?? undefined}
      quickReplies={state.quickReplies}
      selectedConversationId={selectedConversationId}
      canCreateConversation={can("conversations:create")}
      canDeleteConversation={can("conversations:delete")}
      canSend={can("inbox:send")}
      canClaim={can("inbox:claim")}
      canTransfer={can("inbox:transfer")}
      canManageQuickReplies={can("quickreplies:manage")}
      canViewLeads={can("leads:view")}
      canEditLeads={can("leads:edit")}
      canMoveLeads={can("leads:move")}
      canViewTasks={can("tasks:view")}
      canCreateTasks={can("tasks:create")}
      canEditTasks={can("tasks:edit")}
      canDeleteTasks={can("tasks:delete")}
      onSelectConversation={setSelectedConversationId}
      onOpenKanban={() => navigateTo("kanban")}
      onRefreshState={loadState}
      onNotify={notify}
    />
  );
}
