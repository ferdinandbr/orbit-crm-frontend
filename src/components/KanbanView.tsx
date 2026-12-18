"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { apiClient, type StageInput } from "@/lib/api-client";
import { useRealtimeRefresh } from "@/lib/realtime-socket";
import type { AiAgentConfig, Lead, Organization, Pipeline, Stage, TeamMember } from "@/lib/types";
import { cn, formatCurrencyBRL } from "@/lib/utils";
import {
  FinalMoveConfirmModal,
  LostReasonModal,
  RenamePipelineModal,
  STAGE_REQUIRED_FIELDS,
  StageFormModal,
} from "./KanbanModals";

interface KanbanViewProps {
  organization: Organization;
  pipelines: Pipeline[];
  stages: Stage[];
  leads: Lead[];
  members: TeamMember[];
  aiAgent: AiAgentConfig | undefined;
  currentUser: TeamMember;
  canCreateLeads?: boolean;
  canMoveLeads?: boolean;
  /** Pode trocar o dono do card (leads:edit). */
  canEditLeads?: boolean;
  canDeleteLeads?: boolean;
  canManagePipelines?: boolean;
  /** Pode retirar cards da etapa de finalização (registrado na auditoria). */
  canUnfinalizeLeads?: boolean;
  /** Pode excluir negócios finalizados (registrado na auditoria). */
  canDeleteFinalizedLeads?: boolean;
  canViewInbox?: boolean;
  onRefreshState: () => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
  onNotify: (msg: string) => void;
}

export function KanbanView({
  organization,
  pipelines,
  stages,
  leads,
  members,
  aiAgent,
  currentUser,
  canCreateLeads = true,
  canMoveLeads = true,
  canEditLeads = false,
  canDeleteLeads = true,
  canManagePipelines = true,
  canUnfinalizeLeads = false,
  canDeleteFinalizedLeads = false,
  canViewInbox = true,
  onRefreshState,
  onOpenConversation,
  onNotify,
}: KanbanViewProps) {
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(
    pipelines.find((p) => p.isDefault)?.id ?? pipelines[0]?.id ?? "",
  );
  // Tempo real: conversa assumida/transferida/encerrada (por outra pessoa, IA ou
  // automação) → recarrega na hora; o polling segue como reserva.
  useRealtimeRefresh("conversation:updated", onRefreshState);
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

  const [showNewLeadModal, setShowNewLeadModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContact, setNewContact] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newValueReais, setNewValueReais] = useState("");

  const [showNewPipelineModal, setShowNewPipelineModal] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState("");

  /** Modal de etapa: `{}` = criar; `{ stage }` = editar. */
  const [stageModal, setStageModal] = useState<{ stage?: Stage } | null>(null);
  const [renamingPipeline, setRenamingPipeline] = useState(false);

  /** Movimento aguardando confirmação (finalização) e/ou motivo da perda. */
  const [pendingMove, setPendingMove] = useState<{
    lead: Lead;
    target: Stage;
    step: "finalize" | "unfinalize" | "reason";
  } | null>(null);
  const [moving, setMoving] = useState(false);

  /**
   * Dono do card: "follow" volta a seguir o responsável da conversa; qualquer
   * outra escolha fixa o dono à mão (o card para de acompanhar a conversa).
   */
  const handleOwnerChange = async (lead: Lead, value: string) => {
    try {
      if (value === "follow") {
        await apiClient.setLeadOwner(lead.id, { mode: "follow" });
      } else if (value === "ai") {
        await apiClient.setLeadOwner(lead.id, { mode: "manual", ownerKind: "ai", ownerUserId: null });
      } else if (value === "none") {
        await apiClient.setLeadOwner(lead.id, { mode: "manual", ownerKind: null, ownerUserId: null });
      } else {
        await apiClient.setLeadOwner(lead.id, { mode: "manual", ownerKind: "user", ownerUserId: value });
      }
      await onRefreshState();
      onNotify(value === "follow" ? "O dono do negócio volta a seguir a conversa." : "Dono do negócio definido.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao trocar o dono do negócio.");
    }
  };

  const activePipeline = useMemo(
    () => pipelines.find((p) => p.id === selectedPipelineId) ?? pipelines[0],
    [pipelines, selectedPipelineId],
  );

  const pipelineStages = useMemo(
    () =>
      stages
        .filter((s) => s.pipelineId === activePipeline?.id)
        .sort((a, b) => a.position - b.position),
    [stages, activePipeline],
  );

  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (lead.pipelineId !== activePipeline?.id) return false;
      if (ownerFilter === "ai" && lead.ownerKind !== "ai") return false;
      if (ownerFilter !== "all" && ownerFilter !== "ai" && lead.ownerUserId !== ownerFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          lead.title.toLowerCase().includes(q) ||
          lead.contactName.toLowerCase().includes(q) ||
          lead.company.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [leads, activePipeline, ownerFilter, search]);

  // Valor em aberto (igual à dashboard): fora finalizados e perdidos.
  const totalPipelineCents = useMemo(() => {
    const closed = new Set(stages.filter((st) => st.isFinal || st.isLost).map((st) => st.id));
    return filteredLeads.filter((l) => !closed.has(l.stageId)).reduce((acc, l) => acc + l.valueCents, 0);
  }, [filteredLeads, stages]);

  const leadCountByStage = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of leads) map.set(l.stageId, (map.get(l.stageId) ?? 0) + 1);
    return map;
  }, [leads]);

  const doMove = async (lead: Lead, target: Stage, lostReason?: string) => {
    setMoving(true);
    try {
      await apiClient.moveLeadStage(lead.id, target.id, currentUser.name, lostReason);
      setPendingMove(null);
      await onRefreshState();
      onNotify(
        target.isFinal
          ? "Negócio finalizado."
          : stages.find((st) => st.id === lead.stageId)?.isFinal
            ? "Negócio retirado da finalização (registrado na auditoria)."
            : "Negócio movido no funil.",
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao mover o negócio.");
    } finally {
      setMoving(false);
    }
  };

  /** Segue para o próximo passo do movimento (motivo da perda) ou move. */
  const continueMove = (lead: Lead, target: Stage) => {
    if (target.isLost && target.requireLostReason) {
      setPendingMove({ lead, target, step: "reason" });
      return;
    }
    void doMove(lead, target);
  };

  const handleAttemptMove = (leadId: string, targetStageId: string) => {
    const lead = leads.find((l) => l.id === leadId);
    const target = pipelineStages.find((s) => s.id === targetStageId);
    if (!lead || !target || lead.stageId === target.id) return;
    const current = stages.find((st) => st.id === lead.stageId);
    if (current?.isFinal) {
      if (!canUnfinalizeLeads) {
        onNotify("Negócio finalizado não pode ser movido. Só um administrador pode retirá-lo.");
        return;
      }
      setPendingMove({ lead, target, step: "unfinalize" });
      return;
    }
    if (target.isFinal) {
      setPendingMove({ lead, target, step: "finalize" });
      return;
    }
    continueMove(lead, target);
  };

  const handleMoveStage = async (stage: Stage, direction: -1 | 1) => {
    const ids = pipelineStages.map((st) => st.id);
    const i = ids.indexOf(stage.id);
    const j = i + direction;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      await apiClient.reorderStages(stage.pipelineId, ids);
      await onRefreshState();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao reordenar etapas.");
    }
  };

  const handleSaveStage = async (input: StageInput) => {
    if (!activePipeline) return;
    if (stageModal?.stage) {
      await apiClient.updateStage(stageModal.stage.id, input);
      onNotify("Etapa atualizada.");
    } else {
      await apiClient.createStage({ ...input, pipelineId: activePipeline.id });
      onNotify("Etapa adicionada.");
    }
    setStageModal(null);
    await onRefreshState();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePipeline || pipelineStages.length === 0 || !newTitle.trim() || !newContact.trim()) return;
    const cents = Math.max(0, Math.round((Number(newValueReais.replace(",", ".")) || 0) * 100));
    await apiClient.createLead({
      pipelineId: activePipeline.id,
      stageId: pipelineStages[0].id,
      title: newTitle.trim(),
      contactName: newContact.trim(),
      contactPhone: newPhone.trim(),
      company: newCompany.trim(),
      valueCents: cents,
      ownerUserId: currentUser.id,
    });
    setShowNewLeadModal(false);
    setNewTitle("");
    setNewContact("");
    setNewPhone("");
    setNewCompany("");
    setNewValueReais("");
    await onRefreshState();
    onNotify("Novo negócio criado.");
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activePipeline?.id ?? ""}
            onChange={(e) => setSelectedPipelineId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
          >
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {canManagePipelines && (
            <>
              <button
                type="button"
                onClick={() => setShowNewPipelineModal(true)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                + Funil
              </button>

              <button
                type="button"
                onClick={() => setRenamingPipeline(true)}
                disabled={!activePipeline}
                title="Renomear funil"
                className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setStageModal({})}
                disabled={!activePipeline}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                + Etapa
              </button>

              {pipelines.length > 1 && activePipeline && !activePipeline.isDefault && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiClient.deletePipeline(activePipeline.id);
                      const remaining = pipelines.find((p) => p.id !== activePipeline.id);
                      setSelectedPipelineId(remaining?.id ?? "");
                      await onRefreshState();
                      onNotify("Funil excluído.");
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : "Erro ao excluir funil.");
                    }
                  }}
                  title="Excluir funil atual"
                  className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}

          <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            {filteredLeads.length} {organization.vocabulary.lead.toLowerCase()}(s) ·{" "}
            <span className="font-bold" title="Valor em aberto: sem finalizados e perdidos">
              {formatCurrencyBRL(totalPipelineCents)} em aberto
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar ${organization.vocabulary.lead.toLowerCase()}...`}
              className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="all">Todos responsáveis</option>
            <option value="ai">🤖 {aiAgent?.name ?? "Agente IA"}</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          {canCreateLeads && (
            <button
              type="button"
              onClick={() => setShowNewLeadModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Novo {organization.vocabulary.lead}
            </button>
          )}
        </div>
      </div>

      <div className="thin-scrollbar flex flex-1 gap-4 overflow-x-auto p-5">
        {pipelineStages.map((stage, stageIndex) => {
          const colLeads = filteredLeads.filter((l) => l.stageId === stage.id);
          // Reordenar: só etapas sem cards (contagem real, sem filtros) e nunca depois da finalização.
          const stageIsEmpty = (leadCountByStage.get(stage.id) ?? 0) === 0;
          const canReorder = canManagePipelines && stageIsEmpty && !stage.isFinal;
          const nextStage = pipelineStages[stageIndex + 1];
          const colSum = colLeads.reduce((acc, l) => acc + l.valueCents, 0);
          const isDropTarget = dragOverStageId === stage.id;

          return (
            <div
              key={stage.id}
              onDragOver={(e) => {
                if (!canMoveLeads) return;
                e.preventDefault();
                setDragOverStageId(stage.id);
              }}
              onDragLeave={() => {
                if (canMoveLeads) setDragOverStageId(null);
              }}
              onDrop={(e) => {
                if (!canMoveLeads) return;
                e.preventDefault();
                setDragOverStageId(null);
                if (draggingLeadId) {
                  handleAttemptMove(draggingLeadId, stage.id);
                  setDraggingLeadId(null);
                }
              }}
              className={cn(
                "flex w-80 shrink-0 flex-col rounded-2xl border bg-slate-100/80 transition",
                isDropTarget ? "border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-200" : "border-slate-200/90",
              )}
            >
              <div className="rounded-t-2xl border-b border-slate-200/80 bg-white/80 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
                    <h3 className="text-sm font-bold text-slate-900">
                      {stage.isWon
                        ? `${stage.name} (${organization.vocabulary.won})`
                        : stage.isLost
                          ? `${stage.name} (${organization.vocabulary.lost})`
                          : stage.name}
                    </h3>
                    {stage.isFinal && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800"
                        title="Etapa de finalização: cards não podem sair (só administrador)"
                      >
                        <Lock className="h-2.5 w-2.5" /> Final
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                      {colLeads.length}
                    </span>
                    {canReorder && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleMoveStage(stage, -1)}
                          disabled={stageIndex === 0}
                          className="text-slate-300 hover:text-slate-700 disabled:opacity-30"
                          title="Mover etapa para a esquerda"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStage(stage, 1)}
                          disabled={!nextStage || nextStage.isFinal}
                          className="text-slate-300 hover:text-slate-700 disabled:opacity-30"
                          title="Mover etapa para a direita"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    {canManagePipelines && (
                      <button
                        type="button"
                        onClick={() => setStageModal({ stage })}
                        className="text-slate-300 hover:text-slate-700"
                        title="Editar etapa"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canManagePipelines && !stage.isWon && !stage.isLost && stageIsEmpty && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiClient.deleteStage(stage.id);
                            await onRefreshState();
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : "Erro ao excluir etapa.");
                          }
                        }}
                        className="text-slate-300 hover:text-red-600"
                        title="Excluir etapa vazia"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">{formatCurrencyBRL(colSum)}</span>
                  {canManagePipelines && !stageIsEmpty && !stage.isFinal && (
                    <span className="text-[10px] text-slate-400" title="Só etapas sem cards podem mudar de posição">
                      posição fixa
                    </span>
                  )}
                </div>

                {stage.requiredFields.length > 0 && (
                  <div
                    className="mt-2 mr-1 inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800"
                    title="O card só entra nesta etapa com estes campos preenchidos"
                  >
                    Exige: {stage.requiredFields.map((f) => STAGE_REQUIRED_FIELDS[f] ?? f).join(", ")}
                  </div>
                )}

                {stage.aiCanMove && (
                  <div
                    className="mt-2 mr-1 inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800"
                    title="O agente de IA pode avançar cards para esta etapa"
                  >
                    IA pode mover
                  </div>
                )}

                {stage.requiresHuman && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3 text-amber-600" />
                    Exige atendente humano
                  </div>
                )}
              </div>

              <div className="thin-scrollbar flex-1 space-y-2.5 overflow-y-auto p-3">
                {colLeads.map((lead) => {
                  const ownerMember =
                    lead.ownerUserId && currentUser.id === lead.ownerUserId
                      ? currentUser
                      : members.find((m) => m.id === lead.ownerUserId);
                  const doneTasks = lead.tasks.filter((t) => t.done).length;
                  // Card finalizado só se move por quem pode retirá-lo da finalização.
                  const canMoveThis = canMoveLeads && (!stage.isFinal || canUnfinalizeLeads);

                  return (
                    <div
                      key={lead.id}
                      draggable={canMoveThis}
                      onDragStart={() => {
                        if (canMoveThis) setDraggingLeadId(lead.id);
                      }}
                      onDragEnd={() => {
                        setDraggingLeadId(null);
                        setDragOverStageId(null);
                      }}
                      className={cn(
                        "rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-emerald-300 hover:shadow",
                        canMoveThis && "cursor-grab active:cursor-grabbing",
                        stage.isFinal && "border-teal-200 bg-teal-50/40",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-400">{lead.company || "Contato"}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-emerald-700">
                            {formatCurrencyBRL(lead.valueCents)}
                          </span>
                          {canDeleteLeads && (!stage.isFinal || canDeleteFinalizedLeads) && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  stage.isFinal &&
                                  !window.confirm(
                                    "Excluir um negócio finalizado remove um ganho real. A exclusão fica registrada na auditoria. Continuar?",
                                  )
                                ) {
                                  return;
                                }
                                try {
                                  await apiClient.deleteLead(lead.id);
                                  await onRefreshState();
                                  onNotify(stage.isFinal ? "Negócio finalizado excluído (registrado na auditoria)." : "Negócio removido.");
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : "Erro ao excluir negócio.");
                                }
                              }}
                              className="text-slate-300 hover:text-red-600"
                              title="Excluir negócio"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <h4 className="mt-1 text-sm font-bold text-slate-900">{lead.title}</h4>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {lead.contactName} {lead.contactPhone ? `· ${lead.contactPhone}` : ""}
                      </p>

                      {lead.lostReason && stage.isLost && (
                        <p className="mt-1.5 rounded bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
                          Motivo: {lead.lostReason}
                        </p>
                      )}

                      {stage.isFinal && (
                        <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-teal-100 px-2 py-1 text-[11px] font-medium text-teal-800">
                          <Lock className="h-3 w-3" />
                          Finalizado
                          {lead.finalizedAt && ` em ${new Date(lead.finalizedAt).toLocaleDateString("pt-BR")}`}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                        <div className="flex items-center gap-1">
                          {lead.ownerKind === "ai" ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">
                              <Bot className="h-3 w-3" /> IA
                            </span>
                          ) : ownerMember ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                              <UserCheck className="h-3 w-3" /> {ownerMember.name.split(" ")[0]}
                            </span>
                          ) : (
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              Sem dono
                            </span>
                          )}
                          {lead.ownerSetManually && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400"
                              title="Dono definido manualmente: o card não acompanha o responsável da conversa"
                            >
                              <Pencil className="h-2.5 w-2.5" /> manual
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {lead.tasks.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-400">
                              <CheckSquare className="h-3 w-3" />
                              {doneTasks}/{lead.tasks.length}
                            </span>
                          )}

                          {lead.conversationId && canViewInbox && (
                            <button
                              type="button"
                              onClick={() => onOpenConversation(lead.conversationId!)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3 w-3" />
                              Chat
                            </button>
                          )}
                        </div>
                      </div>

                      {canEditLeads && !stage.isFinal && (
                        <select
                          value={
                            !lead.ownerSetManually
                              ? "follow"
                              : lead.ownerKind === "ai"
                                ? "ai"
                                : lead.ownerKind === "user" && lead.ownerUserId
                                  ? lead.ownerUserId
                                  : "none"
                          }
                          onChange={(e) => void handleOwnerChange(lead, e.target.value)}
                          className="mt-2 w-full rounded-lg border border-slate-100 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 focus:outline-none"
                          title="Dono do negócio"
                        >
                          <option value="follow">Dono: seguir a conversa</option>
                          <option value="ai">Dono: IA (manual)</option>
                          <option value="none">Dono: sem dono (manual)</option>
                          {members
                            .filter((m) => m.isActive || m.id === lead.ownerUserId)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                Dono: {m.name} (manual)
                              </option>
                            ))}
                        </select>
                      )}

                      {canMoveThis && (
                        <select
                          value={lead.stageId}
                          onChange={(e) => handleAttemptMove(lead.id, e.target.value)}
                          className="mt-2 w-full rounded-lg border border-slate-100 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 focus:outline-none"
                        >
                          {pipelineStages.map((st) => (
                            <option key={st.id} value={st.id}>
                              Mover para: {st.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Novo Negócio */}
      {showNewLeadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleCreateSubmit} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Novo {organization.vocabulary.lead}</h3>
              <button type="button" onClick={() => setShowNewLeadModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700">Título da Oportunidade *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Nome do Contato *</label>
                  <input
                    type="text"
                    required
                    value={newContact}
                    onChange={(e) => setNewContact(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">WhatsApp (com DDI)</label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+5511999999999"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Empresa</label>
                  <input
                    type="text"
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Valor (R$)</label>
                  <input
                    type="text"
                    value={newValueReais}
                    onChange={(e) => setNewValueReais(e.target.value)}
                    placeholder="0,00"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewLeadModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Criar no Funil
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Novo Funil */}
      {showNewPipelineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newPipelineName.trim()) return;
              const pip = await apiClient.createPipeline(newPipelineName);
              setShowNewPipelineModal(false);
              setNewPipelineName("");
              setSelectedPipelineId(pip.id);
              await onRefreshState();
              onNotify("Novo funil criado.");
            }}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900">Criar Novo Funil</h3>
            <input
              type="text"
              required
              value={newPipelineName}
              onChange={(e) => setNewPipelineName(e.target.value)}
              placeholder="Nome do funil"
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewPipelineModal(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Criar Funil
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal etapa (criar / editar) */}
      {stageModal && activePipeline && (
        <StageFormModal
          pipelineName={activePipeline.name}
          stage={stageModal.stage}
          stageCardCount={stageModal.stage ? leadCountByStage.get(stageModal.stage.id) ?? 0 : 0}
          pipelineHasFinal={pipelineStages.some((st) => st.isFinal && st.id !== stageModal.stage?.id)}
          wonLabel={organization.vocabulary.won}
          lostLabel={organization.vocabulary.lost}
          onClose={() => setStageModal(null)}
          onSubmit={handleSaveStage}
        />
      )}

      {renamingPipeline && activePipeline && (
        <RenamePipelineModal
          currentName={activePipeline.name}
          onClose={() => setRenamingPipeline(false)}
          onSubmit={async (name) => {
            try {
              await apiClient.updatePipeline(activePipeline.id, { name });
              setRenamingPipeline(false);
              await onRefreshState();
              onNotify("Funil renomeado.");
            } catch (err) {
              onNotify(err instanceof Error ? err.message : "Erro ao renomear funil.");
            }
          }}
        />
      )}

      {/* Confirmação de finalização / retirada */}
      {pendingMove && (pendingMove.step === "finalize" || pendingMove.step === "unfinalize") && (
        <FinalMoveConfirmModal
          lead={pendingMove.lead}
          mode={pendingMove.step}
          targetStageName={pendingMove.target.name}
          busy={moving}
          onCancel={() => setPendingMove(null)}
          onConfirm={() => continueMove(pendingMove.lead, pendingMove.target)}
        />
      )}

      {/* Motivo da perda */}
      {pendingMove && pendingMove.step === "reason" && (
        <LostReasonModal
          stage={pendingMove.target}
          lostLabel={organization.vocabulary.lost}
          busy={moving}
          onCancel={() => setPendingMove(null)}
          onConfirm={(reason) => void doMove(pendingMove.lead, pendingMove.target, reason)}
        />
      )}
    </div>
  );
}
