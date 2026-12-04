"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CircleDot,
  Clock,
  Edit3,
  FileEdit,
  Filter,
  Pause,
  Play,
  Plus,
  Route,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  ChannelSession,
  Journey,
  JourneyAudience,
  JourneyAudienceType,
  JourneyStatus,
  Pipeline,
  Stage,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface JourneyListViewProps {
  journeys: Journey[];
  channels: ChannelSession[];
  pipelines: Pipeline[];
  stages: Stage[];
  canCreate?: boolean;
  canDelete?: boolean;
  onRefreshState: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const STATUS_LABEL: Record<JourneyStatus, string> = {
  draft: "Rascunho",
  active: "Ativa",
  paused: "Pausada",
  archived: "Arquivada",
};

const STATUS_COLOR: Record<JourneyStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  active: "bg-green-100 text-green-700",
  paused: "bg-yellow-100 text-yellow-700",
  archived: "bg-red-100 text-red-700",
};

const TRIGGER_LABEL: Record<string, string> = {
  manual: "Manual",
  contact_created: "Novo contato",
  tag_added: "Tag adicionada",
  stage_changed: "Mudança de etapa",
  message_received: "Mensagem recebida",
};

const AUDIENCE_LABEL: Record<JourneyAudienceType, string> = {
  all_contacts: "Todos os contatos",
  lead_filter: "Filtro de leads",
  csv: "Importar CSV",
  manual: "Adicionar manualmente",
};

const AUDIENCE_DESC: Record<JourneyAudienceType, string> = {
  all_contacts: "Enviar para todos os contatos da organização",
  lead_filter: "Filtrar por status do lead (aberto, fechado, perdido), funil ou etapa",
  csv: "Importar lista de contatos via arquivo CSV (nome, telefone)",
  manual: "Digitar contatos um por um (nome e telefone)",
};

export function JourneyListView({
  journeys,
  channels,
  pipelines,
  stages,
  canCreate,
  canDelete,
  onRefreshState,
  onNotify,
}: JourneyListViewProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<JourneyStatus | "all">("all");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newAudienceType, setNewAudienceType] = useState<JourneyAudienceType>("lead_filter");
  const [newLeadStatuses, setNewLeadStatuses] = useState<("open" | "won" | "lost")[]>([]);
  const [newPipelineId, setNewPipelineId] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Journey | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = filter === "all" ? journeys : journeys.filter((j) => j.status === filter);

  const countByStatus = {
    all: journeys.length,
    draft: journeys.filter((j) => j.status === "draft").length,
    active: journeys.filter((j) => j.status === "active").length,
    paused: journeys.filter((j) => j.status === "paused").length,
    archived: journeys.filter((j) => j.status === "archived").length,
  };

  function resetCreateForm() {
    setNewName("");
    setNewDescription("");
    setNewAudienceType("lead_filter");
    setNewLeadStatuses([]);
    setNewPipelineId("");
  }

  async function handleCreate() {
    if (!newName.trim()) return;
    setCreating(true);
    const audience: JourneyAudience = { type: newAudienceType };
    if (newAudienceType === "lead_filter") {
      audience.filter = {
        source: "leads",
        leadStatus: newLeadStatuses.length > 0 ? newLeadStatuses : undefined,
        pipelineIds: newPipelineId ? [newPipelineId] : undefined,
      };
    }
    try {
      await apiClient.createJourney({ name: newName.trim(), description: newDescription.trim(), audience });
      setShowCreate(false);
      resetCreateForm();
      await onRefreshState();
      onNotify("Jornada criada com sucesso");
    } catch (err) {
      onNotify(`Erro ao criar jornada: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(journey: Journey) {
    const newStatus: JourneyStatus = journey.status === "active" ? "paused" : "active";
    try {
      await apiClient.updateJourney(journey.id, { status: newStatus });
      await onRefreshState();
      onNotify(newStatus === "active" ? "Jornada ativada" : "Jornada pausada");
    } catch (err) {
      onNotify(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.deleteJourney(deleteTarget.id);
      setDeleteTarget(null);
      await onRefreshState();
      onNotify("Jornada excluída");
    } catch (err) {
      onNotify(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-6 py-4">
        <div className="flex items-center gap-3">
          <Route className="h-5 w-5 text-green-600" />
          <h1 className="text-lg font-semibold text-slate-800">Campanhas & Jornadas</h1>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            {journeys.length}
          </span>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nova Jornada
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-0 border-b px-6">
        {(["all", "draft", "active", "paused", "archived"] as const).map((s) => {
          const count = countByStatus[s];
          const isActive = filter === s;
          const label = s === "all" ? "Todas" : STATUS_LABEL[s];
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={cn(
                "relative flex items-center gap-1.5 px-4 py-3 text-sm font-medium transition-colors",
                isActive
                  ? "text-green-700"
                  : "text-slate-500 hover:text-slate-700",
              )}
            >
              {s === "draft" && <FileEdit className="h-3.5 w-3.5" />}
              {label}
              {count > 0 && (
                <span className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                  isActive
                    ? "bg-green-100 text-green-700"
                    : s === "draft" && count > 0
                      ? "bg-amber-100 text-amber-700"
                      : "bg-slate-100 text-slate-500",
                )}>
                  {count}
                </span>
              )}
              {isActive && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-green-600" />
              )}
            </button>
          );
        })}
      </div>

      {/* Lista */}
      <div className="flex-1 overflow-y-auto p-6">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            {filter === "draft" ? (
              <>
                <FileEdit className="mb-4 h-12 w-12" />
                <p className="text-sm">Nenhum rascunho</p>
                <p className="mt-1 text-xs">Jornadas criadas são salvas automaticamente como rascunho</p>
              </>
            ) : (
              <>
                <Route className="mb-4 h-12 w-12" />
                <p className="text-sm">Nenhuma jornada encontrada</p>
                {canCreate && (
                  <p className="mt-1 text-xs">Crie sua primeira jornada automatizada</p>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid gap-4">
            {filtered.map((journey) => (
              <div
                key={journey.id}
                className={cn(
                  "group flex items-center justify-between rounded-xl border p-5 shadow-sm hover:shadow-md transition-shadow",
                  journey.status === "draft"
                    ? "border-amber-200 bg-amber-50/30"
                    : "border-slate-200 bg-white",
                )}
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-50">
                    <Route className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium text-slate-800">{journey.name}</h3>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", STATUS_COLOR[journey.status])}>
                        {STATUS_LABEL[journey.status]}
                      </span>
                    </div>
                    {journey.description && (
                      <p className="mt-0.5 text-xs text-slate-500">{journey.description}</p>
                    )}
                    <div className="mt-1.5 flex items-center gap-4 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Zap className="h-3 w-3" />
                        {TRIGGER_LABEL[journey.triggerType] ?? journey.triggerType}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {AUDIENCE_LABEL[journey.audience?.type ?? "manual"]}
                        {journey.audience?.estimatedCount != null && ` (${journey.audience.estimatedCount})`}
                      </span>
                      <span className="flex items-center gap-1">
                        <CircleDot className="h-3 w-3" />
                        {journey.steps.length} etapas
                      </span>
                      {journey.activeSessionsCount != null && journey.activeSessionsCount > 0 && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {journey.activeSessionsCount} em execução
                        </span>
                      )}
                      {journey.status === "draft" ? (
                        <span className="flex items-center gap-1 text-amber-500">
                          <FileEdit className="h-3 w-3" />
                          Rascunho salvo às {new Date(journey.updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(journey.createdAt).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => router.push(`/campanhas/${journey.id}`)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    title="Editar jornada"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  {journey.status !== "archived" && (
                    <button
                      onClick={() => handleToggleStatus(journey)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      title={journey.status === "active" ? "Pausar" : "Ativar"}
                    >
                      {journey.status === "active" ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => setDeleteTarget(journey)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-500"
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal criar jornada */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-slate-800">Nova Jornada</h2>
            <p className="mt-1 text-xs text-slate-500">
              Selecione a audiência e crie um fluxo automatizado com etapas de espera, condições e ações.
            </p>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nome da jornada *</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: Follow-up de qualificação"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Descrição</label>
                <textarea
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Descreva o objetivo desta jornada..."
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  rows={2}
                />
              </div>

              {/* Audiência */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-2">Audiência</label>
                <div className="grid grid-cols-2 gap-2">
                  {(["lead_filter", "all_contacts", "csv", "manual"] as JourneyAudienceType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewAudienceType(t)}
                      className={cn(
                        "flex items-start gap-2 rounded-lg border p-3 text-left transition-colors",
                        newAudienceType === t
                          ? "border-green-500 bg-green-50"
                          : "border-slate-200 hover:border-slate-300",
                      )}
                    >
                      <div className="mt-0.5">
                        {t === "lead_filter" && <Filter className="h-4 w-4 text-green-600" />}
                        {t === "all_contacts" && <Users className="h-4 w-4 text-blue-600" />}
                        {t === "csv" && <Upload className="h-4 w-4 text-orange-600" />}
                        {t === "manual" && <UserPlus className="h-4 w-4 text-violet-600" />}
                      </div>
                      <div>
                        <div className="text-xs font-medium text-slate-700">{AUDIENCE_LABEL[t]}</div>
                        <div className="text-[10px] text-slate-400 leading-tight mt-0.5">{AUDIENCE_DESC[t]}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Filtro de leads (condicional) */}
              {newAudienceType === "lead_filter" && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Status do lead</label>
                    <div className="flex gap-2">
                      {([
                        { value: "open" as const, label: "Em processo" },
                        { value: "won" as const, label: "Fechados (ganhos)" },
                        { value: "lost" as const, label: "Perdidos" },
                      ]).map((s) => (
                        <label key={s.value} className="flex items-center gap-1.5 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={newLeadStatuses.includes(s.value)}
                            onChange={(e) => {
                              const val = s.value;
                              setNewLeadStatuses((prev) =>
                                e.target.checked ? [...prev, val] : prev.filter((v) => v !== val),
                              );
                            }}
                            className="rounded border-slate-300"
                          />
                          {s.label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Funil (opcional)</label>
                    <select
                      value={newPipelineId}
                      onChange={(e) => setNewPipelineId(e.target.value)}
                      className="w-full rounded-lg border px-3 py-1.5 text-xs"
                    >
                      <option value="">Todos os funis</option>
                      {pipelines.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {newAudienceType === "csv" && (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
                  <Upload className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="mt-1 text-xs text-slate-500">Upload de CSV disponível no editor da jornada</p>
                  <p className="text-[10px] text-slate-400">Formato: nome, telefone (uma linha por contato)</p>
                </div>
              )}

              {newAudienceType === "manual" && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">
                    Adicione contatos manualmente no editor da jornada após criar.
                  </p>
                </div>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => { setShowCreate(false); resetCreateForm(); }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreate}
                disabled={!newName.trim() || creating}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {creating ? "Criando..." : "Criar Jornada"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmar exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100">
                <AlertTriangle className="h-5 w-5 text-red-600" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-800">Excluir jornada</h2>
                <p className="text-xs text-slate-500">Esta ação não pode ser desfeita</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-1">
              Tem certeza que deseja excluir a jornada <strong>&quot;{deleteTarget.name}&quot;</strong>?
            </p>
            {deleteTarget.activeSessionsCount != null && deleteTarget.activeSessionsCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 mt-3">
                <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                <p className="text-xs text-amber-700">
                  Esta jornada possui <strong>{deleteTarget.activeSessionsCount} sessão(ões) ativa(s)</strong> que serão interrompidas.
                </p>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Excluindo..." : "Excluir jornada"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
