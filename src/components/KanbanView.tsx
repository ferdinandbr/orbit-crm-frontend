"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Building2,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  FileText,
  Flag,
  Loader2,
  MoreVertical,
  Mail,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Tag,
  ChevronDown,
  Trash2,
  Trophy,
  User,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  AiAgentConfig,
  ChannelSession,
  Conversation,
  Lead,
  LeadTask,
  Organization,
  Pipeline,
  Stage,
  TeamMember,
} from "@/lib/types";
import { cn, formatCurrencyBRL } from "@/lib/utils";

interface KanbanViewProps {
  organization: Organization;
  pipelines: Pipeline[];
  stages: Stage[];
  leads: Lead[];
  members: TeamMember[];
  conversations?: Conversation[];
  channels?: ChannelSession[];
  aiAgent: AiAgentConfig | undefined;
  currentUser: TeamMember;
  canCreateLeads?: boolean;
  canEditLeads?: boolean;
  canMoveLeads?: boolean;
  canDeleteLeads?: boolean;
  canManagePipelines?: boolean;
  canViewInbox?: boolean;
  canViewTasks?: boolean;
  canCreateTasks?: boolean;
  canEditTasks?: boolean;
  canDeleteTasks?: boolean;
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
  conversations = [],
  channels = [],
  aiAgent,
  currentUser,
  canCreateLeads = true,
  canEditLeads = true,
  canMoveLeads = true,
  canDeleteLeads = true,
  canManagePipelines = true,
  canViewInbox = true,
  canViewTasks = true,
  canCreateTasks = true,
  canEditTasks = true,
  canDeleteTasks = true,
  onRefreshState,
  onOpenConversation,
  onNotify,
}: KanbanViewProps) {
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(
    pipelines.find((p) => p.isDefault)?.id ?? pipelines[0]?.id ?? "",
  );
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
  const [newPipelineObjective, setNewPipelineObjective] = useState("");

  const [showNewStageModal, setShowNewStageModal] = useState(false);
  const [newStageName, setNewStageName] = useState("");
  const [newStageColor, setNewStageColor] = useState("#0EA5E9");
  const [newStageType, setNewStageType] = useState<"normal" | "entry" | "won" | "lost">("normal");
  const [newStageReqHuman, setNewStageReqHuman] = useState(false);
  const [newStageAdvanced, setNewStageAdvanced] = useState(false);
  const [newStageInsertAfter, setNewStageInsertAfter] = useState<string>("_end");

  // Edição de funil (nome/objetivo) e de etapa (nome/cor/tipo/exige humano).
  const [editPipeline, setEditPipeline] = useState<{ id: string; name: string; objective: string } | null>(null);
  const [editStage, setEditStage] = useState<{
    id: string;
    name: string;
    color: string;
    requiresHuman: boolean;
    stageType: "normal" | "entry" | "won" | "lost";
  } | null>(null);

  const [deleteTargetStage, setDeleteTargetStage] = useState<Stage | null>(null);
  const [isDeletingStage, setIsDeletingStage] = useState(false);

  const [pipelineMenuOpen, setPipelineMenuOpen] = useState(false);
  const [showDeletePipelineConfirm, setShowDeletePipelineConfirm] = useState(false);
  const [isDeletingPipeline, setIsDeletingPipeline] = useState(false);

  const [losePrompt, setLosePrompt] = useState<{ leadId: string; stageId: string } | null>(null);
  const [loseReason, setLoseReason] = useState("Preço / Orçamento");

  // Modal: Exclusão (soft delete)
  const [deleteTargetLead, setDeleteTargetLead] = useState<Lead | null>(null);
  const [isDeletingLead, setIsDeletingLead] = useState(false);

  const handleConfirmDeleteLead = async () => {
    if (!deleteTargetLead) return;
    setIsDeletingLead(true);
    try {
      await apiClient.deleteLead(deleteTargetLead.id);
      await onRefreshState();
      onNotify("Negócio excluído com sucesso.");
      setDeleteTargetLead(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao excluir negócio.");
    } finally {
      setIsDeletingLead(false);
    }
  };

  // Modal: Dossiê do Lead
  const [dossierLeadId, setDossierLeadId] = useState<string | null>(null);
  const dossierLead = useMemo(
    () => (dossierLeadId ? leads.find((l) => l.id === dossierLeadId) ?? null : null),
    [leads, dossierLeadId],
  );

  const linkedConv = useMemo(() => {
    return dossierLead?.conversationId
      ? conversations.find((c) => c.id === dossierLead.conversationId) ?? null
      : null;
  }, [conversations, dossierLead?.conversationId]);

  const linkedChannel = useMemo(() => {
    return linkedConv ? channels.find((ch) => ch.id === linkedConv.channelSessionId) ?? null : null;
  }, [channels, linkedConv]);

  const ownerMember = useMemo(() => {
    return dossierLead?.ownerUserId
      ? members.find((m) => m.id === dossierLead.ownerUserId) ?? null
      : null;
  }, [members, dossierLead?.ownerUserId]);

  const [dossierTasks, setDossierTasks] = useState<LeadTask[]>([]);
  const [dossierNotes, setDossierNotes] = useState("");
  const [dossierNewTaskTitle, setDossierNewTaskTitle] = useState("");
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  const [dossierTags, setDossierTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [dossierTitle, setDossierTitle] = useState("");
  const [editingValue, setEditingValue] = useState(false);
  const [dossierValueReais, setDossierValueReais] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Reinicializa os campos editáveis APENAS quando o lead aberto muda (id). NÃO
  // reagir às demais props do lead: elas ganham nova referência a cada refresh de
  // estado (polling/novas mensagens) e reinicializar aqui apagaria o que o usuário
  // está digitando no meio (bug de "reset da nota").
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (dossierLead) {
      setDossierTasks(dossierLead.tasks || []);
      setDossierNotes(dossierLead.notes || "");
      setDossierTags(dossierLead.tags || []);
      setDossierTitle(dossierLead.title || "");
      setDossierValueReais(
        dossierLead.valueCents ? (dossierLead.valueCents / 100).toFixed(2).replace(".", ",") : "0,00",
      );
      setEditingTitle(false);
      setEditingValue(false);
    }
  }, [dossierLead?.id]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
    onNotify(`${label} copiado.`);
  };

  const handleSaveTitle = async () => {
    if (!dossierLead || !canEditLeads || !dossierTitle.trim()) {
      setEditingTitle(false);
      return;
    }
    setEditingTitle(false);
    try {
      await apiClient.patchLead(dossierLead.id, { title: dossierTitle.trim() });
      await onRefreshState();
      onNotify("Título atualizado.");
    } catch {
      onNotify("Erro ao atualizar título.");
    }
  };

  const handleSaveValue = async () => {
    if (!dossierLead || !canEditLeads) {
      setEditingValue(false);
      return;
    }
    const cents = Math.round((Number(dossierValueReais.replace(/\./g, "").replace(",", ".")) || 0) * 100);
    setEditingValue(false);
    try {
      await apiClient.patchLead(dossierLead.id, { valueCents: cents });
      await onRefreshState();
      onNotify("Valor atualizado.");
    } catch {
      onNotify("Erro ao atualizar valor.");
    }
  };

  const handleAddDossierTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossierLead || !canEditLeads || !newTagInput.trim()) return;
    const tag = newTagInput.trim();
    if (dossierTags.includes(tag)) {
      setNewTagInput("");
      return;
    }
    const nextTags = [...dossierTags, tag];
    setDossierTags(nextTags);
    setNewTagInput("");
    try {
      await apiClient.patchLead(dossierLead.id, { tags: nextTags });
      await onRefreshState();
      onNotify("Etiqueta adicionada.");
    } catch {
      setDossierTags(dossierLead.tags || []);
      onNotify("Erro ao adicionar etiqueta.");
    }
  };

  const handleRemoveDossierTag = async (tagToRemove: string) => {
    if (!dossierLead || !canEditLeads) return;
    const nextTags = dossierTags.filter((t) => t !== tagToRemove);
    setDossierTags(nextTags);
    try {
      await apiClient.patchLead(dossierLead.id, { tags: nextTags });
      await onRefreshState();
      onNotify("Etiqueta removida.");
    } catch {
      setDossierTags(dossierLead.tags || []);
      onNotify("Erro ao remover etiqueta.");
    }
  };

  const handleAssignToMe = async () => {
    if (!dossierLead || !canEditLeads) return;
    try {
      await apiClient.patchLead(dossierLead.id, { ownerUserId: currentUser.id });
      await onRefreshState();
      onNotify(`Negócio atribuído a você (${currentUser.name}).`);
    } catch {
      onNotify("Erro ao atribuir negócio.");
    }
  };

  const handleDossierToggleTask = async (taskId: string) => {
    if (!dossierLead || !canEditTasks) return;
    const nextTasks = dossierTasks.map((t) =>
      t.id === taskId ? { ...t, done: !t.done } : t,
    );
    setDossierTasks(nextTasks);
    try {
      await apiClient.patchLead(dossierLead.id, { tasks: nextTasks });
      await onRefreshState();
    } catch (err) {
      setDossierTasks(dossierLead.tasks || []);
      onNotify(err instanceof Error ? err.message : "Erro ao atualizar tarefa.");
    }
  };

  const handleDossierAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossierLead || !canCreateTasks || !dossierNewTaskTitle.trim()) return;
    const newTask: LeadTask = {
      id: crypto.randomUUID(),
      title: dossierNewTaskTitle.trim(),
      done: false,
      dueDate: new Date().toLocaleDateString("pt-BR"),
    };
    const nextTasks = [...dossierTasks, newTask];
    setDossierTasks(nextTasks);
    setDossierNewTaskTitle("");
    try {
      await apiClient.patchLead(dossierLead.id, { tasks: nextTasks });
      await onRefreshState();
      onNotify("Tarefa adicionada.");
    } catch (err) {
      setDossierTasks(dossierLead.tasks || []);
      onNotify(err instanceof Error ? err.message : "Erro ao adicionar tarefa.");
    }
  };

  const handleDossierDeleteTask = async (taskId: string) => {
    if (!dossierLead || !canDeleteTasks) return;
    const nextTasks = dossierTasks.filter((t) => t.id !== taskId);
    setDossierTasks(nextTasks);
    try {
      await apiClient.patchLead(dossierLead.id, { tasks: nextTasks });
      await onRefreshState();
      onNotify("Tarefa removida.");
    } catch (err) {
      setDossierTasks(dossierLead.tasks || []);
      onNotify(err instanceof Error ? err.message : "Erro ao remover tarefa.");
    }
  };

  const handleSaveDossierNotes = async () => {
    if (!dossierLead || !canEditLeads) return;
    setIsSavingNotes(true);
    try {
      await apiClient.patchLead(dossierLead.id, { notes: dossierNotes });
      await onRefreshState();
      setNotesSavedToast(true);
      setTimeout(() => setNotesSavedToast(false), 2000);
      onNotify("Anotações salvas com sucesso.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao salvar anotações.");
    } finally {
      setIsSavingNotes(false);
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

  const totalPipelineCents = useMemo(
    () => filteredLeads.reduce((acc, l) => acc + l.valueCents, 0),
    [filteredLeads],
  );

  const STAGE_COLORS = [
    "#64748B", "#0EA5E9", "#8B5CF6", "#F59E0B", "#EF4444",
    "#16A34A", "#EC4899", "#14B8A6", "#F97316", "#6366F1",
  ];

  const handleMoveStage = async (stageId: string, direction: "left" | "right") => {
    const idx = pipelineStages.findIndex((s) => s.id === stageId);
    if (idx < 0) return;
    const newIdx = direction === "left" ? idx - 1 : idx + 1;
    if (newIdx < 0 || newIdx >= pipelineStages.length) return;
    const reordered = [...pipelineStages];
    [reordered[idx], reordered[newIdx]] = [reordered[newIdx], reordered[idx]];
    try {
      await apiClient.reorderStages(activePipeline!.id, reordered.map((s) => s.id));
      await onRefreshState();
      onNotify("Etapas reordenadas.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao reordenar etapas.");
    }
  };

  const handleConfirmDeleteStage = async () => {
    if (!deleteTargetStage) return;
    setIsDeletingStage(true);
    try {
      await apiClient.deleteStage(deleteTargetStage.id);
      await onRefreshState();
      onNotify("Etapa excluída.");
      setDeleteTargetStage(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao excluir etapa.");
    } finally {
      setIsDeletingStage(false);
    }
  };

  const handleConfirmDeletePipeline = async () => {
    if (!activePipeline) return;
    setIsDeletingPipeline(true);
    try {
      await apiClient.deletePipeline(activePipeline.id);
      const remaining = pipelines.find((p) => p.id !== activePipeline.id);
      setSelectedPipelineId(remaining?.id ?? "");
      await onRefreshState();
      onNotify("Funil excluído.");
      setShowDeletePipelineConfirm(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao excluir funil.");
    } finally {
      setIsDeletingPipeline(false);
    }
  };

  const [winConfirm, setWinConfirm] = useState<{ leadId: string; stageId: string } | null>(null);

  const handleAttemptMove = async (leadId: string, targetStageId: string) => {
    const targetStage = pipelineStages.find((s) => s.id === targetStageId);
    if (targetStage?.isLost) {
      setLosePrompt({ leadId, stageId: targetStageId });
      return;
    }
    if (targetStage?.isWon) {
      setWinConfirm({ leadId, stageId: targetStageId });
      return;
    }
    try {
      await apiClient.moveLeadStage(leadId, targetStageId, currentUser.name);
      await onRefreshState();
      onNotify("Negócio movido no funil.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erro ao mover negócio.");
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePipeline || pipelineStages.length === 0 || !newTitle.trim() || !newContact.trim()) return;
    const cents = Math.max(0, Math.round((Number(newValueReais.replace(",", ".")) || 0) * 100));
    await apiClient.createLead({
      pipelineId: activePipeline.id,
      stageId: pipelineStages.find((s) => s.isEntryStage)?.id ?? pipelineStages[0].id,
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
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3">
        {/* Esquerda: funil + menu + badge */}
        <div className="flex items-center gap-2">
          <select
            value={activePipeline?.id ?? ""}
            onChange={(e) => setSelectedPipelineId(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
          >
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {aiAgent?.isActive && activePipeline && (
            aiAgent.defaultPipelineId
              ? activePipeline.id === aiAgent.defaultPipelineId
              : activePipeline.isDefault
          ) && (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700"
              title="O assistente de IA atende neste funil"
            >
              <Bot className="h-3 w-3" />
              IA ativa
            </span>
          )}

          {canManagePipelines && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setPipelineMenuOpen(!pipelineMenuOpen)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-600 transition"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
              {pipelineMenuOpen && (
                <>
                  <button
                    type="button"
                    className="fixed inset-0 z-40"
                    onClick={() => setPipelineMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-full z-50 mt-1 min-w-[200px] rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setPipelineMenuOpen(false);
                        setShowNewStageModal(true);
                      }}
                      disabled={!activePipeline}
                      className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5 text-emerald-600" />
                      Adicionar etapa
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPipelineMenuOpen(false);
                        setShowNewPipelineModal(true);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5 text-blue-600" />
                      Criar novo funil
                    </button>

                    {activePipeline && (
                      <>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setPipelineMenuOpen(false);
                            setEditPipeline({
                              id: activePipeline.id,
                              name: activePipeline.name,
                              objective: activePipeline.objective ?? "",
                            });
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5 text-slate-500" />
                          Editar funil
                        </button>
                      </>
                    )}

                    {pipelines.length > 1 && activePipeline && !activePipeline.isDefault && (
                      <>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setPipelineMenuOpen(false);
                            setShowDeletePipelineConfirm(true);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir funil
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="hidden h-5 w-px bg-slate-200 sm:block" />

          <span className="hidden text-xs font-semibold text-emerald-700 sm:inline">
            {filteredLeads.length} {organization.vocabulary.lead.toLowerCase()}(s)
          </span>
          <span className="hidden text-xs font-bold text-emerald-800 sm:inline">
            {formatCurrencyBRL(totalPipelineCents)}
          </span>
        </div>

        {/* Direita: busca + filtro + botão novo */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar ${organization.vocabulary.lead.toLowerCase()}...`}
              className="h-8 w-44 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">Todos</option>
            <option value="ai">{aiAgent?.name ?? "IA"}</option>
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
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo {organization.vocabulary.lead}
            </button>
          )}
        </div>
      </div>

      <div className="thin-scrollbar flex flex-1 gap-4 overflow-x-auto p-5">
        {pipelineStages.map((stage) => {
          const colLeads = filteredLeads.filter((l) => l.stageId === stage.id);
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
                  </div>
                  <div className="flex items-center gap-0.5">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                      {colLeads.length}
                    </span>
                    {canManagePipelines && (
                      <>
                        {pipelineStages.indexOf(stage) > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMoveStage(stage.id, "left")}
                            className="text-slate-300 hover:text-emerald-600"
                            title="Mover para esquerda"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {pipelineStages.indexOf(stage) < pipelineStages.length - 1 && (
                          <button
                            type="button"
                            onClick={() => handleMoveStage(stage.id, "right")}
                            className="text-slate-300 hover:text-emerald-600"
                            title="Mover para direita"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditStage({
                              id: stage.id,
                              name: stage.name,
                              color: stage.color,
                              requiresHuman: stage.requiresHuman,
                              stageType: stage.isEntryStage ? "entry" : stage.isWon ? "won" : stage.isLost ? "lost" : "normal",
                            })
                          }
                          className="text-slate-300 hover:text-emerald-600"
                          title="Editar etapa"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={colLeads.length > 0}
                          onClick={() => colLeads.length === 0 && setDeleteTargetStage(stage)}
                          className={cn(
                            "text-slate-300",
                            colLeads.length > 0
                              ? "cursor-not-allowed opacity-30"
                              : "hover:text-red-600",
                          )}
                          title={colLeads.length > 0 ? "Mova os negócios antes de excluir" : "Excluir etapa"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-1.5 text-xs">
                  <span className="font-semibold text-slate-700">{formatCurrencyBRL(colSum)}</span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {!!stage.isEntryStage && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                      <Flag className="h-3 w-3 text-blue-600" />
                      Etapa inicial
                    </span>
                  )}
                  {stage.requiresHuman && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      <AlertTriangle className="h-3 w-3 text-amber-600" />
                      Exige atendente humano
                    </span>
                  )}
                </div>
              </div>

              <div className="thin-scrollbar flex-1 space-y-2.5 overflow-y-auto p-3">
                {colLeads.map((lead) => {
                  const ownerMember = members.find((m) => m.id === lead.ownerUserId);
                  const doneTasks = lead.tasks.filter((t) => t.done).length;

                  return (
                    <div
                      key={lead.id}
                      draggable={canMoveLeads}
                      onDragStart={() => {
                        if (canMoveLeads) setDraggingLeadId(lead.id);
                      }}
                      onDragEnd={() => {
                        setDraggingLeadId(null);
                        setDragOverStageId(null);
                      }}
                      onClick={() => setDossierLeadId(lead.id)}
                      className={cn(
                        "group cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-emerald-400 hover:shadow-md",
                        canMoveLeads && "cursor-grab active:cursor-grabbing",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-400">{lead.company || "Contato"}</span>
                        {canDeleteLeads && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTargetLead(lead);
                            }}
                            className="text-slate-300 transition hover:text-red-600"
                            title="Excluir negócio"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <h4 className="mt-1 text-sm font-bold text-slate-900 transition group-hover:text-emerald-700">{lead.title}</h4>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {lead.contactName} {lead.contactPhone ? `· ${lead.contactPhone}` : ""}
                      </p>

                      {/* Valor do negócio em destaque */}
                      <p className="mt-2 text-lg font-extrabold tracking-tight text-emerald-700">
                        {formatCurrencyBRL(lead.valueCents)}
                      </p>

                      {lead.lostReason && stage.isLost && (
                        <p className="mt-1.5 rounded bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
                          Motivo: {lead.lostReason}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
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
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenConversation(lead.conversationId!);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                            >
                              <MessageCircle className="h-3 w-3" />
                              Chat
                            </button>
                          )}
                        </div>
                      </div>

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
              const pip = await apiClient.createPipeline(newPipelineName, newPipelineObjective);
              setShowNewPipelineModal(false);
              setNewPipelineName("");
              setNewPipelineObjective("");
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
            <label className="mt-3 block text-xs font-semibold text-slate-700">
              Objetivo do funil <span className="text-red-400">*</span>
            </label>
            <textarea
              required
              value={newPipelineObjective}
              onChange={(e) => setNewPipelineObjective(e.target.value)}
              placeholder="Ex.: Vender planos e serviços para novos clientes"
              rows={3}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Descreva em uma frase para que serve este funil. O assistente usa isso para direcionar o contato ao lugar certo.
            </p>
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

      {/* Modal Nova Etapa */}
      {showNewStageModal && activePipeline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newStageName.trim()) return;
              await apiClient.createStage({
                pipelineId: activePipeline.id,
                name: newStageName,
                color: newStageColor,
                winProbability: 0,
                requiresHuman: newStageReqHuman,
                isWon: newStageType === "won",
                isLost: newStageType === "lost",
                isEntryStage: newStageType === "entry",
                insertAfterStageId: newStageInsertAfter === "_end" ? null : newStageInsertAfter,
              });
              setShowNewStageModal(false);
              setNewStageName("");
              setNewStageColor("#0EA5E9");
              setNewStageType("normal");
              setNewStageReqHuman(false);
              setNewStageAdvanced(false);
              setNewStageInsertAfter("_end");
              await onRefreshState();
              onNotify("Etapa adicionada.");
            }}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900">Nova Etapa em {activePipeline.name}</h3>
            <div className="mt-3 space-y-3">
              <input
                type="text"
                required
                value={newStageName}
                onChange={(e) => setNewStageName(e.target.value)}
                placeholder="Nome da etapa"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />

              <div>
                <label className="text-xs font-semibold text-slate-700">Cor</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {STAGE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewStageColor(c)}
                      className={cn(
                        "h-7 w-7 rounded-full border-2 transition",
                        newStageColor === c ? "border-slate-900 scale-110 ring-2 ring-slate-300" : "border-transparent hover:border-slate-300",
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Posição</label>
                <select
                  value={newStageInsertAfter}
                  onChange={(e) => setNewStageInsertAfter(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {pipelineStages.map((s) => (
                    <option key={s.id} value={s.id}>
                      Depois de "{s.name}"
                    </option>
                  ))}
                  <option value="_end">No final do funil</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setNewStageAdvanced(!newStageAdvanced)}
                className="flex w-full items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700"
              >
                <ChevronDown className={cn("h-3.5 w-3.5 transition", newStageAdvanced && "rotate-180")} />
                Configurações avançadas
              </button>

              {newStageAdvanced && (
                <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Tipo da etapa</label>
                    <select
                      value={newStageType}
                      onChange={(e) => setNewStageType(e.target.value as "normal" | "entry" | "won" | "lost")}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="normal">Normal</option>
                      <option value="entry">Etapa inicial — onde novos contatos chegam</option>
                      <option value="won">Vitória — negócio ganho</option>
                      <option value="lost">Perda — negócio perdido</option>
                    </select>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {newStageType === "entry" && "Novos contatos direcionados a este funil serão colocados nesta etapa."}
                      {newStageType === "won" && "Negócios movidos para cá serão marcados como ganhos."}
                      {newStageType === "lost" && "Negócios movidos para cá serão marcados como perdidos."}
                      {newStageType === "normal" && "Etapa padrão do funil."}
                    </p>
                  </div>
                  <div>
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={newStageReqHuman}
                        onChange={(e) => setNewStageReqHuman(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      Exige atendimento humano
                    </label>
                    <p className="ml-5 mt-0.5 text-[11px] text-slate-400">
                      O assistente transferirá a conversa para um atendente ao chegar nesta etapa.
                    </p>
                  </div>
                </div>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNewStageModal(false);
                  setNewStageName("");
                  setNewStageColor("#0EA5E9");
                  setNewStageType("normal");
                  setNewStageReqHuman(false);
                  setNewStageAdvanced(false);
                  setNewStageInsertAfter("_end");
                }}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Adicionar Etapa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Editar Funil (nome + objetivo) */}
      {editPipeline && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editPipeline.name.trim()) return;
              try {
                await apiClient.updatePipeline(editPipeline.id, {
                  name: editPipeline.name,
                  objective: editPipeline.objective,
                });
                setEditPipeline(null);
                await onRefreshState();
                onNotify("Funil atualizado.");
              } catch (err) {
                onNotify(err instanceof Error ? err.message : "Erro ao atualizar funil.");
              }
            }}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900">Editar Funil</h3>
            <input
              type="text"
              required
              value={editPipeline.name}
              onChange={(e) => setEditPipeline({ ...editPipeline, name: e.target.value })}
              placeholder="Nome do funil"
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <label className="mt-3 block text-xs font-semibold text-slate-700">
              Objetivo do funil <span className="text-red-400">*</span>
            </label>
            <textarea
              required
              value={editPipeline.objective}
              onChange={(e) => setEditPipeline({ ...editPipeline, objective: e.target.value })}
              placeholder="Ex.: Vender planos e serviços para novos clientes"
              rows={3}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Descreva em uma frase para que serve este funil. O assistente usa isso para direcionar o contato ao lugar certo.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditPipeline(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Editar Etapa */}
      {editStage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editStage.name.trim()) return;
              try {
                await apiClient.updateStage(editStage.id, {
                  name: editStage.name,
                  color: editStage.color,
                  requiresHuman: editStage.requiresHuman,
                  isWon: editStage.stageType === "won",
                  isLost: editStage.stageType === "lost",
                  isEntryStage: editStage.stageType === "entry",
                });
                setEditStage(null);
                await onRefreshState();
                onNotify("Etapa atualizada.");
              } catch (err) {
                onNotify(err instanceof Error ? err.message : "Erro ao atualizar etapa.");
              }
            }}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900">Editar Etapa</h3>
            <div className="mt-3 space-y-3">
              <input
                type="text"
                required
                value={editStage.name}
                onChange={(e) => setEditStage({ ...editStage, name: e.target.value })}
                placeholder="Nome da etapa"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />

              <div>
                <label className="text-xs font-semibold text-slate-700">Cor</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {STAGE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setEditStage({ ...editStage, color: c })}
                      className={cn(
                        "h-7 w-7 rounded-full border-2 transition",
                        editStage.color === c ? "border-slate-900 scale-110 ring-2 ring-slate-300" : "border-transparent hover:border-slate-300",
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700">Tipo da etapa</label>
                <select
                  value={editStage.stageType}
                  onChange={(e) => setEditStage({ ...editStage, stageType: e.target.value as "normal" | "entry" | "won" | "lost" })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="normal">Normal</option>
                  <option value="entry">Etapa inicial — onde novos contatos chegam</option>
                  <option value="won">Vitória — negócio ganho</option>
                  <option value="lost">Perda — negócio perdido</option>
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  {editStage.stageType === "entry" && "Novos contatos direcionados a este funil serão colocados nesta etapa."}
                  {editStage.stageType === "won" && "Negócios movidos para cá serão marcados como ganhos."}
                  {editStage.stageType === "lost" && "Negócios movidos para cá serão marcados como perdidos."}
                  {editStage.stageType === "normal" && "Etapa padrão do funil."}
                </p>
              </div>

              <div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={editStage.requiresHuman}
                    onChange={(e) => setEditStage({ ...editStage, requiresHuman: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  Exige atendimento humano
                </label>
                <p className="ml-5 mt-0.5 text-[11px] text-slate-400">
                  O assistente transferirá a conversa para um atendente ao chegar nesta etapa.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditStage(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Confirmação de Vitória */}
      {winConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Marcar como {organization.vocabulary.won}?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Este negócio será marcado como ganho. Deseja continuar?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWinConfirm(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiClient.moveLeadStage(winConfirm.leadId, winConfirm.stageId, currentUser.name);
                    await onRefreshState();
                    onNotify(`Negócio marcado como ${organization.vocabulary.won}!`);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : "Erro ao mover negócio.");
                  }
                  setWinConfirm(null);
                }}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Motivo de Perda */}
      {losePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Registrar Motivo de {organization.vocabulary.lost}</h3>
            <select
              value={loseReason}
              onChange={(e) => setLoseReason(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="Preço / Orçamento">Preço / Orçamento</option>
              <option value="Fechou com concorrente">Fechou com concorrente</option>
              <option value="Sem resposta (Follow-up)">Sem resposta (Follow-up)</option>
              <option value="Perfil fora do ICP">Perfil fora do ICP</option>
            </select>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLosePrompt(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiClient.moveLeadStage(losePrompt.leadId, losePrompt.stageId, currentUser.name, loseReason);
                  setLosePrompt(null);
                  await onRefreshState();
                }}
                className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirmar {organization.vocabulary.lost}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Dossiê Completo do Lead */}
      {dossierLead && (() => {
        const currentStage = stages.find((s) => s.id === dossierLead.stageId);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setDossierLeadId(null)}
              className="absolute inset-0 cursor-default"
            />
            <div className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              {/* Cabeçalho do Dossiê */}
              <div className="border-b border-slate-100 bg-slate-50/80 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    {/* Badges de topo */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canMoveLeads && pipelines.length > 1 ? (
                        <select
                          value={dossierLead.pipelineId}
                          onChange={async (e) => {
                            const pid = e.target.value;
                            if (pid === dossierLead.pipelineId) return;
                            try {
                              await apiClient.moveLeadPipeline(dossierLead.id, pid);
                              await onRefreshState();
                              onNotify("Negócio movido de funil.");
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : "Erro ao mover de funil.");
                            }
                          }}
                          title="Mover para outro funil"
                          className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none"
                        >
                          {pipelines.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          {pipelines.find((p) => p.id === dossierLead.pipelineId)?.name ?? "Funil"}
                        </span>
                      )}
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white shadow-2xs"
                        style={{ backgroundColor: currentStage?.color || "#10B981" }}
                      >
                        {currentStage?.name ?? "Etapa"}
                      </span>

                      {editingValue ? (
                        <div className="flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2 py-0.5">
                          <span className="text-xs font-bold text-emerald-700">R$</span>
                          <input
                            type="text"
                            value={dossierValueReais}
                            autoFocus
                            onChange={(e) => setDossierValueReais(e.target.value)}
                            onBlur={handleSaveValue}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveValue();
                              if (e.key === "Escape") setEditingValue(false);
                            }}
                            className="w-20 bg-transparent text-xs font-bold text-emerald-800 focus:outline-none"
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => canEditLeads && setEditingValue(true)}
                          title={canEditLeads ? "Clique para editar o valor" : undefined}
                          className={cn(
                            "inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full transition",
                            canEditLeads && "hover:bg-emerald-100 hover:border-emerald-300 cursor-pointer",
                          )}
                        >
                          <DollarSign className="h-3 w-3" />
                          {formatCurrencyBRL(dossierLead.valueCents)}
                          {canEditLeads && <Pencil className="h-2.5 w-2.5 opacity-60" />}
                        </button>
                      )}

                      <span className="rounded-full bg-slate-100 border border-slate-200/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        {formatCurrencyBRL(dossierLead.valueCents)}
                      </span>

                      {linkedChannel && (
                        <span className="rounded-full bg-emerald-100/70 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          {linkedChannel.displayName}
                        </span>
                      )}

                      {dossierLead.lostReason && (
                        <span className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full">
                          Perdido: {dossierLead.lostReason}
                        </span>
                      )}
                    </div>

                    {/* Cliente em destaque: avatar + nome como título principal */}
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="relative h-12 w-12 shrink-0">
                        {linkedConv?.avatarUrl ? (
                          <img
                            src={linkedConv.avatarUrl}
                            alt={dossierLead.contactName}
                            className="h-12 w-12 rounded-full object-cover shadow-sm ring-2 ring-emerald-500/20"
                          />
                        ) : (
                          <div
                            className="flex h-12 w-12 items-center justify-center rounded-full text-base font-bold text-white shadow-sm"
                            style={{ backgroundColor: linkedConv?.avatarBg || "#10B981" }}
                          >
                            {(dossierLead.contactName || "C")
                              .split(" ")
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join("")
                              .toUpperCase()}
                          </div>
                        )}
                        <span
                          className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white ring-1 ring-white"
                          title="Contato via WhatsApp"
                        >
                          <MessageSquare className="h-2 w-2" />
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-xl font-bold text-slate-900">
                          {dossierLead.contactName && dossierLead.contactName !== "-"
                            ? dossierLead.contactName
                            : "Contato sem nome informado"}
                        </h3>
                        {dossierLead.company && (
                          <p className="flex items-center gap-1 text-xs font-medium text-slate-500">
                            <Building2 className="h-3 w-3 text-slate-400" /> {dossierLead.company}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Negócio (título do lead) — secundário, editável */}
                    <div className="mt-2 flex items-center gap-2">
                      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Negócio:
                      </span>
                      {editingTitle ? (
                        <div className="flex flex-1 items-center gap-1.5">
                          <input
                            type="text"
                            value={dossierTitle}
                            autoFocus
                            onChange={(e) => setDossierTitle(e.target.value)}
                            onBlur={handleSaveTitle}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveTitle();
                              if (e.key === "Escape") setEditingTitle(false);
                            }}
                            className="flex-1 rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-sm font-semibold text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleSaveTitle}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Salvar
                          </button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span
                            onClick={() => canEditLeads && setEditingTitle(true)}
                            title={canEditLeads ? "Clique para editar o negócio" : undefined}
                            className={cn(
                              "truncate text-sm font-semibold text-slate-700",
                              canEditLeads &&
                                "cursor-pointer decoration-slate-300 decoration-dashed underline-offset-4 hover:underline",
                            )}
                          >
                            {dossierLead.title}
                          </span>
                          {canEditLeads && (
                            <button
                              type="button"
                              onClick={() => setEditingTitle(true)}
                              title="Editar negócio"
                              className="shrink-0 text-slate-400 transition hover:text-emerald-700"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <p className="mt-1.5 text-xs text-slate-500">
                      Criado em {dossierLead.createdAtLabel}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDossierLeadId(null)}
                    className="rounded-xl p-2 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600 transition"
                    title="Fechar dossiê"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* Conteúdo com Scroll */}
              <div className="thin-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
                {/* Contato — dados do cliente (largura total) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <User className="h-3.5 w-3.5 text-emerald-600" /> Dados do contato
                  </span>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <span className="text-[11px] text-slate-400">Telefone:</span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-800">
                          {dossierLead.contactPhone || "Não informado"}
                        </span>
                        {dossierLead.contactPhone && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(dossierLead.contactPhone, "Telefone")}
                              title="Copiar telefone"
                              className="rounded p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                            >
                              {copiedField === "Telefone" ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <a
                              href={`https://wa.me/${dossierLead.contactPhone.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 hover:bg-emerald-200 transition"
                            >
                              <MessageSquare className="h-3 w-3" /> WhatsApp <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    {linkedConv?.contactEmail && (
                      <div>
                        <span className="text-[11px] text-slate-400">E-mail:</span>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <a
                            href={`mailto:${linkedConv.contactEmail}`}
                            className="font-mono text-xs text-slate-700 hover:text-emerald-700 underline underline-offset-2"
                          >
                            {linkedConv.contactEmail}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopy(linkedConv.contactEmail, "E-mail")}
                            title="Copiar e-mail"
                            className="rounded p-0.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          >
                            {copiedField === "E-mail" ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Tags */}
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <span className="text-[11px] font-semibold text-slate-400">Etiquetas</span>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {dossierTags.length === 0 && (
                          <span className="text-xs italic text-slate-400">Nenhuma etiqueta atribuída</span>
                        )}
                        {dossierTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200/70"
                          >
                            <Tag className="h-2.5 w-2.5 text-slate-400" />
                            {tag}
                            {canEditLeads && (
                              <button
                                type="button"
                                onClick={() => handleRemoveDossierTag(tag)}
                                className="text-slate-400 hover:text-red-600 ml-0.5"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                      {canEditLeads && (
                        <form onSubmit={handleAddDossierTag} className="mt-2 flex gap-1.5">
                          <input
                            type="text"
                            value={newTagInput}
                            onChange={(e) => setNewTagInput(e.target.value)}
                            placeholder="Nova etiqueta..."
                            className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={!newTagInput.trim()}
                            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50 transition"
                          >
                            +
                          </button>
                        </form>
                      )}
                    </div>
                  </div>

                {/* Atendente + etapa — faixa de controles discreta */}
                <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400">Atendente</span>
                    {ownerMember ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "h-2 w-2 shrink-0 rounded-full",
                            ownerMember.presence === "online"
                              ? "bg-emerald-500"
                              : ownerMember.presence === "busy"
                              ? "bg-amber-500"
                              : "bg-slate-300",
                          )}
                          title={`Presença: ${ownerMember.presence}`}
                        />
                        <span className="truncate text-sm font-semibold text-slate-900">{ownerMember.name}</span>
                        {ownerMember.id === currentUser.id && (
                          <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            Você
                          </span>
                        )}
                      </span>
                    ) : dossierLead.ownerKind === "ai" ? (
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-800">
                        <Bot className="h-4 w-4" /> Agente de IA
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 text-sm font-medium text-amber-700">
                        <span className="inline-flex items-center gap-1">
                          <User className="h-4 w-4" /> Sem responsável
                        </span>
                        {canEditLeads && (
                          <button
                            type="button"
                            onClick={handleAssignToMe}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                          >
                            <UserPlus className="h-3 w-3" /> Assumir
                          </button>
                        )}
                      </span>
                    )}
                  </div>

                  {canEditLeads && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={dossierLead.ownerUserId ?? ""}
                        onChange={async (e) => {
                          const val = e.target.value || null;
                          await apiClient.patchLead(dossierLead.id, { ownerUserId: val });
                          await onRefreshState();
                          onNotify("Responsável atualizado.");
                        }}
                        title="Reatribuir atendente"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="">Sem responsável</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                            {m.presence === "online" ? " · online" : ""}
                          </option>
                        ))}
                      </select>
                      {canMoveLeads && (
                        <select
                          value={dossierLead.stageId}
                          onChange={(e) => handleAttemptMove(dossierLead.id, e.target.value)}
                          title="Mover de etapa"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
                        >
                          {pipelineStages.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} {st.requiresHuman ? "(Exige Atendente)" : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>

                {/* Linha 2: Card de Conversa no WhatsApp (se vinculado) */}
                {linkedConv && (
                  <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/40 p-4 shadow-2xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
                          <MessageCircle className="h-4 w-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-900">Conversa Ativa no WhatsApp</span>
                          <span className="text-[11px] text-slate-500 ml-1.5">
                            · Canal: {linkedChannel?.displayName ?? (linkedConv.provider === "evolution" ? "Evolution Go" : "Meta Cloud")}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase",
                            linkedConv.status === "open"
                              ? "bg-emerald-100 text-emerald-800"
                              : linkedConv.status === "new_request"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700",
                          )}
                        >
                          {linkedConv.status === "open"
                            ? "Em Atendimento"
                            : linkedConv.status === "new_request"
                            ? "Novo Pedido"
                            : "Resolvido"}
                        </span>
                        {canViewInbox && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenConversation(linkedConv.id);
                              setDossierLeadId(null);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 shadow-2xs transition"
                          >
                            Ver Chat <ExternalLink className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {linkedConv.lastMessagePreview && (
                      <div className="rounded-xl border border-emerald-100 bg-white p-3 text-xs shadow-2xs">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Última mensagem trocada:
                        </span>
                        <p className="mt-1 italic text-slate-700 line-clamp-2">“{linkedConv.lastMessagePreview}”</p>
                        <span className="mt-1 block text-[10px] text-slate-400 text-right">{linkedConv.lastMessageTime}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Linha 3: Dossiê & Anotações do Lead */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <FileText className="h-4 w-4 text-emerald-600" />
                      Dossiê & Anotações do Negócio
                    </div>
                    {canEditLeads && (
                      <button
                        type="button"
                        onClick={handleSaveDossierNotes}
                        disabled={isSavingNotes}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-2xs transition"
                      >
                        {isSavingNotes ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" /> Salvando...
                          </>
                        ) : notesSavedToast ? (
                          <>
                            <Check className="h-3 w-3" /> Salvo!
                          </>
                        ) : (
                          "Salvar anotações"
                        )}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    disabled={!canEditLeads}
                    value={dossierNotes}
                    onChange={(e) => setDossierNotes(e.target.value)}
                    placeholder="Registre preferências do cliente, pontos debatidos na proposta, acordos de preço, prazos e observações confidenciais..."
                    className="w-full resize-none rounded-xl border border-slate-200 p-3 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none disabled:bg-slate-50"
                  />
                </div>

                {/* Linha 4: Tarefas do Negócio */}
                {canViewTasks && (
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <CheckSquare className="h-4 w-4 text-emerald-600" />
                        Tarefas do Negócio ({dossierTasks.length})
                      </div>
                      {dossierTasks.length > 0 && (
                        <span className="text-xs font-semibold text-emerald-700">
                          {dossierTasks.filter((t) => t.done).length} de {dossierTasks.length} concluídas
                        </span>
                      )}
                    </div>

                    {/* Barra de progresso */}
                    {dossierTasks.length > 0 && (
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-300"
                          style={{
                            width: `${(dossierTasks.filter((t) => t.done).length / dossierTasks.length) * 100}%`,
                          }}
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {dossierTasks.length === 0 && (
                        <p className="text-xs italic text-slate-400 py-1">Nenhuma tarefa associada a este negócio.</p>
                      )}
                      {dossierTasks.map((task) => (
                        <div
                          key={task.id}
                          className="group flex items-center justify-between gap-2 rounded-xl p-2 transition hover:bg-slate-50"
                        >
                          <label className="flex flex-1 items-center gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!canEditTasks}
                              checked={task.done}
                              onChange={() => handleDossierToggleTask(task.id)}
                              className="h-4 w-4 rounded border-slate-300 accent-emerald-600 disabled:cursor-not-allowed cursor-pointer"
                            />
                            <span
                              className={cn(
                                "text-xs transition",
                                task.done ? "line-through text-slate-400" : "text-slate-800 font-medium",
                              )}
                            >
                              {task.title}
                            </span>
                          </label>

                          {canDeleteTasks && (
                            <button
                              type="button"
                              onClick={() => handleDossierDeleteTask(task.id)}
                              title="Excluir tarefa"
                              className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-red-600 transition"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {canCreateTasks && (
                      <form onSubmit={handleDossierAddTask} className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          value={dossierNewTaskTitle}
                          onChange={(e) => setDossierNewTaskTitle(e.target.value)}
                          placeholder="Adicionar nova tarefa para este negócio..."
                          className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!dossierNewTaskTitle.trim()}
                          className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                        >
                          + Adicionar
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* Rodapé / Ações */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 p-4">
                <div className="flex items-center gap-2">
                  {dossierLead.conversationId && canViewInbox && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenConversation(dossierLead.conversationId!);
                        setDossierLeadId(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 shadow-xs transition"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Abrir conversa no Inbox
                    </button>
                  )}
                  {canDeleteLeads && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTargetLead(dossierLead);
                        setDossierLeadId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 hover:border-red-200 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir negócio
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setDossierLeadId(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Confirmação de exclusão de funil */}
      {showDeletePipelineConfirm && activePipeline && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => !isDeletingPipeline && setShowDeletePipelineConfirm(false)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-100 text-red-600">
                <Trash2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Excluir funil</h3>
                <p className="text-xs text-slate-500">Confirmação de exclusão</p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Tem certeza que deseja excluir o funil <span className="font-semibold text-slate-900">"{activePipeline.name}"</span>?
              O funil só pode ser excluído se não possuir negócios ativos.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeletePipelineConfirm(false)}
                disabled={isDeletingPipeline}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePipeline}
                disabled={isDeletingPipeline}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 shadow-sm"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isDeletingPipeline ? "Excluindo..." : "Excluir funil"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de exclusão de etapa */}
      {deleteTargetStage && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => !isDeletingStage && setDeleteTargetStage(null)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-100 text-red-600">
                <Trash2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Excluir etapa</h3>
                <p className="text-xs text-slate-500">Confirmação de exclusão</p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Tem certeza que deseja excluir a etapa <span className="font-semibold text-slate-900">"{deleteTargetStage.name}"</span>?
              A etapa será removida permanentemente do funil.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetStage(null)}
                disabled={isDeletingStage}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStage}
                disabled={isDeletingStage}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 shadow-sm"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isDeletingStage ? "Excluindo..." : "Excluir etapa"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de exclusão de lead (soft delete) */}
      {deleteTargetLead && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4">
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => !isDeletingLead && setDeleteTargetLead(null)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-100 text-red-600">
                <Trash2 className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Excluir negócio</h3>
                <p className="text-xs text-slate-500">Confirmação de exclusão</p>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Tem certeza que deseja excluir o negócio <span className="font-semibold text-slate-900">“{deleteTargetLead.title}”</span> ({deleteTargetLead.contactName})?
              O registro será removido do funil mantendo o registro de auditoria.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetLead(null)}
                disabled={isDeletingLead}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteLead}
                disabled={isDeletingLead}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 shadow-sm"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isDeletingLead ? "Excluindo..." : "Excluir negócio"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
