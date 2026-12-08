"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CircleDot,
  Clock,
  Edit3,
  FileEdit,
  Pause,
  Play,
  Plus,
  Workflow,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type { ChannelSession, Automation, AutomationStatus, Pipeline, Stage, TeamMember } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  AutomationSettingsForm,
  DEFAULT_AUTOMATION_SETTINGS,
  TRIGGER_META,
  describeAudience,
  type AutomationSettingsValue,
} from "./AutomationSettingsForm";

interface AutomationListViewProps {
  automations: Automation[];
  channels: ChannelSession[];
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  knownTags: string[];
  canCreate?: boolean;
  canDelete?: boolean;
  onRefreshState: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const STATUS_LABEL: Record<AutomationStatus, string> = {
  draft: "Rascunho",
  active: "Ativa",
  paused: "Pausada",
  archived: "Arquivada",
};

const STATUS_COLOR: Record<AutomationStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  active: "bg-green-100 text-green-700",
  paused: "bg-yellow-100 text-yellow-700",
  archived: "bg-red-100 text-red-700",
};

export function AutomationListView({
  automations,
  channels,
  pipelines,
  stages,
  members,
  knownTags,
  canCreate,
  canDelete,
  onRefreshState,
  onNotify,
}: AutomationListViewProps) {
  const router = useRouter();
  const [filter, setFilter] = useState<AutomationStatus | "all">("all");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newSettings, setNewSettings] = useState<AutomationSettingsValue>(DEFAULT_AUTOMATION_SETTINGS);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Automation | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = filter === "all" ? automations : automations.filter((j) => j.status === filter);

  const countByStatus = {
    all: automations.length,
    draft: automations.filter((j) => j.status === "draft").length,
    active: automations.filter((j) => j.status === "active").length,
    paused: automations.filter((j) => j.status === "paused").length,
    archived: automations.filter((j) => j.status === "archived").length,
  };

  function resetCreateForm() {
    setNewName("");
    setNewDescription("");
    setNewSettings(DEFAULT_AUTOMATION_SETTINGS);
  }

  async function handleCreate() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const created = await apiClient.createAutomation({
        name: newName.trim(),
        description: newDescription.trim(),
        triggerType: newSettings.triggerType,
        triggerConfig: newSettings.triggerConfig,
        audience: newSettings.audience,
      });
      setShowCreate(false);
      resetCreateForm();
      await onRefreshState();
      onNotify("Automação criada — monte o fluxo e ative quando estiver pronta");
      router.push(`/automacoes/${created.id}`);
    } catch (err) {
      onNotify(`Erro ao criar automação: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(automation: Automation) {
    const newStatus: AutomationStatus = automation.status === "active" ? "paused" : "active";
    try {
      if (newStatus === "active" && automation.steps.length === 0) {
        onNotify("Adicione etapas ao fluxo antes de ativar.");
        return;
      }
      const res = await apiClient.updateAutomation(automation.id, { status: newStatus });
      await onRefreshState();
      if (newStatus === "paused") onNotify("Automação pausada — os contatos ficam parados até reativar");
      else if (res?.warning) onNotify(`Automação ativada. ${res.warning}`);
      else if (res?.enrolled != null) onNotify(`Automação ativada — ${res.enrolled} contato(s) entraram no fluxo`);
      else onNotify("Automação ativada — aguardando o gatilho");
    } catch (err) {
      onNotify(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.deleteAutomation(deleteTarget.id);
      setDeleteTarget(null);
      await onRefreshState();
      onNotify("Automação excluída");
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
          <Workflow className="h-5 w-5 text-green-600" />
          <h1 className="text-lg font-semibold text-slate-800">Automações</h1>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            {automations.length}
          </span>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nova Automação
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
                <p className="mt-1 text-xs">Automações criadas são salvas automaticamente como rascunho</p>
              </>
            ) : (
              <>
                <Workflow className="mb-4 h-12 w-12" />
                <p className="text-sm">Nenhuma automação encontrada</p>
                {canCreate && (
                  <p className="mt-1 text-xs">Crie sua primeira automação</p>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid gap-4">
            {filtered.map((automation) => (
              <div
                key={automation.id}
                className={cn(
                  "group flex items-center justify-between rounded-xl border p-5 shadow-sm hover:shadow-md transition-shadow",
                  automation.status === "draft"
                    ? "border-amber-200 bg-amber-50/30"
                    : "border-slate-200 bg-white",
                )}
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-50">
                    <Workflow className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium text-slate-800">{automation.name}</h3>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", STATUS_COLOR[automation.status])}>
                        {STATUS_LABEL[automation.status]}
                      </span>
                    </div>
                    {automation.description && (
                      <p className="mt-0.5 text-xs text-slate-500">{automation.description}</p>
                    )}
                    <div className="mt-1.5 flex items-center gap-4 text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Zap className="h-3 w-3" />
                        {TRIGGER_META[automation.triggerType]?.label ?? automation.triggerType}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {describeAudience(automation.audience)}
                      </span>
                      <span className="flex items-center gap-1">
                        <CircleDot className="h-3 w-3" />
                        {automation.steps.length} etapas
                      </span>
                      {automation.activeSessionsCount != null && automation.activeSessionsCount > 0 && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          {automation.activeSessionsCount} em execução
                        </span>
                      )}
                      {automation.status === "draft" ? (
                        <span className="flex items-center gap-1 text-amber-500">
                          <FileEdit className="h-3 w-3" />
                          Rascunho salvo às {new Date(automation.updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(automation.createdAt).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => router.push(`/automacoes/${automation.id}`)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    title="Editar automação"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  {automation.status !== "archived" && (
                    <button
                      onClick={() => handleToggleStatus(automation)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                      title={automation.status === "active" ? "Pausar" : "Ativar"}
                    >
                      {automation.status === "active" ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => setDeleteTarget(automation)}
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

      {/* Modal criar automação */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-slate-800">Nova Automação</h2>
            <p className="mt-1 text-xs text-slate-500">
              Defina quando os contatos entram (gatilho) e quem pode entrar (audiência). Tudo pode ser alterado depois no editor.
            </p>
            <div className="-mx-6 mt-4 flex-1 overflow-y-auto px-6">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nome da automação *</label>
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
                  placeholder="Descreva o objetivo desta automação..."
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  rows={2}
                />
              </div>

              <AutomationSettingsForm
                value={newSettings}
                onChange={setNewSettings}
                pipelines={pipelines}
                stages={stages}
                channels={channels}
                members={members}
                knownTags={knownTags}
              />
            </div>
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
                {creating ? "Criando..." : "Criar Automação"}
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
                <h2 className="text-base font-semibold text-slate-800">Excluir automação</h2>
                <p className="text-xs text-slate-500">Esta ação não pode ser desfeita</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-1">
              Tem certeza que deseja excluir a automação <strong>&quot;{deleteTarget.name}&quot;</strong>?
            </p>
            {deleteTarget.activeSessionsCount != null && deleteTarget.activeSessionsCount > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 mt-3">
                <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                <p className="text-xs text-amber-700">
                  Esta automação possui <strong>{deleteTarget.activeSessionsCount} sessão(ões) ativa(s)</strong> que serão interrompidas.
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
                {deleting ? "Excluindo..." : "Excluir automação"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
