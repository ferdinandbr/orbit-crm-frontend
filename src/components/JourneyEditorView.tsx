"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  ReactFlowProvider,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
  type OnConnect,
  Handle,
  Position,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  GitBranch,
  Loader2,
  MessageCircleReply,
  MessageSquare,
  MoveRight,
  Plus,
  Save,
  Tag,
  Trash2,
  Bot,
  UserCheck,
  X,
  Zap,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  ChannelSession,
  Journey,
  JourneyStep,
  JourneyStepType,
  MetaTemplate,
  Pipeline,
  Stage,
  TeamMember,
} from "@/lib/types";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface JourneyEditorViewProps {
  journey: Journey;
  channels: ChannelSession[];
  metaTemplates: MetaTemplate[];
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  onRefreshState: () => Promise<void>;
  onNotify: (msg: string) => void;
  onBack: () => void;
}

const STEP_META: Record<
  JourneyStepType,
  { label: string; icon: React.ElementType; color: string; bg: string }
> = {
  event: { label: "Evento", icon: Zap, color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
  wait: { label: "Espera", icon: Clock, color: "text-blue-600", bg: "bg-blue-50 border-blue-200" },
  wait_for_reply: { label: "Aguardar resposta", icon: MessageCircleReply, color: "text-teal-600", bg: "bg-teal-50 border-teal-200" },
  condition: { label: "Condição", icon: GitBranch, color: "text-purple-600", bg: "bg-purple-50 border-purple-200" },
  send_message: { label: "Enviar mensagem", icon: MessageSquare, color: "text-green-600", bg: "bg-green-50 border-green-200" },
  move_stage: { label: "Mover etapa", icon: MoveRight, color: "text-cyan-600", bg: "bg-cyan-50 border-cyan-200" },
  add_tag: { label: "Adicionar tag", icon: Tag, color: "text-orange-600", bg: "bg-orange-50 border-orange-200" },
  assign_user: { label: "Atribuir agente", icon: UserCheck, color: "text-indigo-600", bg: "bg-indigo-50 border-indigo-200" },
  ai_agent: { label: "Agente IA", icon: Bot, color: "text-violet-600", bg: "bg-violet-50 border-violet-200" },
};

const BRANCHING_TYPES = new Set<JourneyStepType>(["condition", "wait_for_reply", "ai_agent"]);

function makeId() {
  return crypto.randomUUID();
}

function branchLabels(stepType: JourneyStepType): { yes: string; no: string } {
  if (stepType === "wait_for_reply") return { yes: "Respondeu", no: "Sem resposta" };
  if (stepType === "ai_agent") return { yes: "Resolvido", no: "Não resolvido" };
  return { yes: "Sim", no: "Não" };
}

function defaultConfigForType(type: JourneyStepType): Record<string, unknown> {
  if (type === "wait_for_reply") return { timeoutDuration: 24, timeoutUnit: "hours", replyFilter: "any" };
  if (type === "ai_agent") return { prompt: "", maxInteractions: 5, timeoutDuration: 24, timeoutUnit: "hours", exitClassifications: "interessado,indeciso,recusou" };
  return {};
}

function getStepMissingFields(type: JourneyStepType, config: Record<string, unknown>): string[] {
  const missing: string[] = [];
  switch (type) {
    case "wait":
      if (!config.duration) missing.push("Duração");
      break;
    case "wait_for_reply":
      if (!config.timeoutDuration) missing.push("Tempo limite");
      if ((config.replyFilter === "contains_keyword" || config.replyFilter === "exact_match") && !config.replyValue)
        missing.push("Valor do filtro");
      break;
    case "send_message":
      if (!config.channelId) missing.push("Canal");
      else if (config.messageType === "template" || config.templateLanguage !== undefined) {
        if (!config.templateName) missing.push("Template");
      } else {
        if (!config.bodyText) missing.push("Mensagem");
      }
      break;
    case "ai_agent":
      if (!config.prompt) missing.push("Prompt");
      break;
    case "condition":
      if (!config.field) missing.push("Campo");
      break;
    case "move_stage":
      if (!config.pipelineId) missing.push("Funil");
      if (!config.stageId) missing.push("Etapa");
      break;
    case "add_tag":
      if (!config.tag) missing.push("Tag");
      break;
    case "assign_user":
      if (!config.userId) missing.push("Agente");
      break;
  }
  return missing;
}

// ---------------------------------------------------------------------------
// Condition field / operator definitions
// ---------------------------------------------------------------------------

interface ConditionFieldDef {
  value: string;
  label: string;
  group: string;
  operators: string[];
}

const CONDITION_FIELDS: ConditionFieldDef[] = [
  { value: "contact.tags", label: "Tags do contato", group: "Contato", operators: ["contains", "not_contains", "is_empty", "is_not_empty"] },
  { value: "contact.name", label: "Nome do contato", group: "Contato", operators: ["equals", "not_equals", "contains", "not_contains", "starts_with", "ends_with", "is_empty", "is_not_empty"] },
  { value: "contact.phone", label: "Telefone do contato", group: "Contato", operators: ["equals", "not_equals", "contains", "starts_with", "is_empty", "is_not_empty"] },
  { value: "lead.status", label: "Status do lead", group: "Lead", operators: ["equals", "not_equals", "in_list"] },
  { value: "lead.stageId", label: "Etapa do funil", group: "Lead", operators: ["equals", "not_equals", "in_list"] },
  { value: "lead.pipelineId", label: "Funil", group: "Lead", operators: ["equals", "not_equals"] },
  { value: "lead.value", label: "Valor do lead", group: "Lead", operators: ["equals", "not_equals", "greater_than", "less_than", "greater_or_equal", "less_or_equal"] },
  { value: "lead.assignedToId", label: "Responsável pelo lead", group: "Lead", operators: ["equals", "not_equals", "is_empty", "is_not_empty"] },
  { value: "conversation.status", label: "Status da conversa", group: "Conversa", operators: ["equals", "not_equals"] },
  { value: "conversation.lastMessageAt", label: "Última mensagem (horas atrás)", group: "Conversa", operators: ["greater_than", "less_than"] },
  { value: "conversation.channel", label: "Canal da conversa", group: "Conversa", operators: ["equals", "not_equals"] },
  { value: "time.dayOfWeek", label: "Dia da semana", group: "Tempo", operators: ["equals", "not_equals", "in_list"] },
  { value: "time.hour", label: "Hora atual", group: "Tempo", operators: ["equals", "greater_than", "less_than", "between"] },
  { value: "ai.classification", label: "Classificação do agente IA", group: "Agente IA", operators: ["equals", "not_equals"] },
];

interface OperatorDef {
  value: string;
  label: string;
  needsValue: boolean;
}

const OPERATORS: OperatorDef[] = [
  { value: "equals", label: "Igual a", needsValue: true },
  { value: "not_equals", label: "Diferente de", needsValue: true },
  { value: "contains", label: "Contém", needsValue: true },
  { value: "not_contains", label: "Não contém", needsValue: true },
  { value: "starts_with", label: "Começa com", needsValue: true },
  { value: "ends_with", label: "Termina com", needsValue: true },
  { value: "greater_than", label: "Maior que", needsValue: true },
  { value: "less_than", label: "Menor que", needsValue: true },
  { value: "greater_or_equal", label: "Maior ou igual a", needsValue: true },
  { value: "less_or_equal", label: "Menor ou igual a", needsValue: true },
  { value: "between", label: "Entre", needsValue: true },
  { value: "in_list", label: "Está na lista", needsValue: true },
  { value: "is_empty", label: "Está vazio", needsValue: false },
  { value: "is_not_empty", label: "Não está vazio", needsValue: false },
];

function getOperatorsForField(fieldValue: string): OperatorDef[] {
  const field = CONDITION_FIELDS.find((f) => f.value === fieldValue);
  if (!field) return OPERATORS;
  return OPERATORS.filter((op) => field.operators.includes(op.value));
}

// ---------------------------------------------------------------------------
// Custom nodes — horizontal flow: target=Left, source=Right
// Branching nodes: "yes"=Right (continues horizontal), "no"=Bottom (vertical branch)
// ---------------------------------------------------------------------------

interface StepNodeData {
  stepType: JourneyStepType;
  label: string;
  config: Record<string, unknown>;
  selected: boolean;
  missingFields: string[];
  onSelect: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  [key: string]: unknown;
}

function StepNode({ id, data }: { id: string; data: StepNodeData }) {
  const meta = STEP_META[data.stepType];
  const Icon = meta.icon;
  const isBranching = BRANCHING_TYPES.has(data.stepType);
  const hasErrors = data.missingFields.length > 0;

  return (
    <div
      className={cn(
        "min-w-[180px] max-w-[220px] rounded-xl border-2 p-3 shadow-sm cursor-pointer transition-all",
        hasErrors ? "border-red-400 bg-red-50" : meta.bg,
        data.selected ? "ring-2 ring-green-500 ring-offset-2" : "",
      )}
      onClick={() => data.onSelect(id)}
      title={hasErrors ? `Campos obrigatórios: ${data.missingFields.join(", ")}` : undefined}
    >
      <Handle type="target" position={Position.Left} className="!w-3.5 !h-3.5 !bg-slate-400 !border-2 !border-white" />

      <div className="flex items-center gap-2">
        <div className={cn("rounded-lg p-1.5", hasErrors ? "text-red-500" : meta.color)}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wide">{meta.label}</div>
          <div className="text-sm font-medium text-slate-700 truncate">
            {data.label || meta.label}
          </div>
        </div>
        {hasErrors && (
          <div
            className="flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold shrink-0"
            title={`Faltam: ${data.missingFields.join(", ")}`}
          >
            !
          </div>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            data.onDelete(id);
          }}
          className="rounded p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {hasErrors && (
        <div className="mt-1.5 pt-1.5 border-t border-red-200 text-[10px] text-red-600 font-medium truncate">
          Faltam: {data.missingFields.join(", ")}
        </div>
      )}

      {isBranching ? (
        <>
          {/* Branch labels along the edges of the node */}
          <div className="mt-2 pt-2 border-t border-dashed border-slate-200 space-y-1.5">
            {/* Yes → right */}
            <div className="flex items-center gap-1.5">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white text-[8px] font-bold shrink-0">✓</span>
              <span className="text-[10px] font-semibold text-emerald-600 flex-1">{branchLabels(data.stepType).yes}</span>
              <span className="text-[9px] text-emerald-400">→</span>
            </div>
            {/* No ↓ bottom */}
            <div className="flex items-center gap-1.5">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white text-[8px] font-bold shrink-0">✗</span>
              <span className="text-[10px] font-semibold text-red-500 flex-1">{branchLabels(data.stepType).no}</span>
              <span className="text-[9px] text-red-400">↓</span>
            </div>
          </div>
          {/* "Yes" handle — right side */}
          <Handle
            type="source"
            position={Position.Right}
            id="yes"
            style={{ top: "auto", bottom: 38 }}
            className="!w-3.5 !h-3.5 !bg-emerald-500 !border-2 !border-white"
          />
          {/* "No" handle — bottom */}
          <Handle
            type="source"
            position={Position.Bottom}
            id="no"
            className="!w-3.5 !h-3.5 !bg-red-500 !border-2 !border-white"
          />
        </>
      ) : (
        <Handle type="source" position={Position.Right} className="!w-3 !h-3 !bg-slate-400" />
      )}
    </div>
  );
}

const nodeTypes: NodeTypes = {
  stepNode: StepNode,
};

// ---------------------------------------------------------------------------
// Steps → React Flow nodes/edges
// ---------------------------------------------------------------------------

function stepsToNodes(
  steps: JourneyStep[],
  selectedNodeId: string | null,
  onSelect: (id: string) => void,
  onDelete: (id: string) => void,
): Node[] {
  return steps.map((s) => ({
    id: s.id,
    type: "stepNode",
    position: { x: s.positionX, y: s.positionY },
    data: {
      stepType: s.type,
      label: s.label,
      config: s.config,
      selected: s.id === selectedNodeId,
      missingFields: getStepMissingFields(s.type, s.config),
      onSelect,
      onDelete,
    },
  }));
}

function stepsToEdges(steps: JourneyStep[]): Edge[] {
  const edges: Edge[] = [];
  for (const s of steps) {
    const isBranching = BRANCHING_TYPES.has(s.type);

    if (s.nextStepId) {
      if (isBranching) {
        edges.push({
          id: `e-${s.id}-${s.nextStepId}-yes`,
          source: s.id,
          sourceHandle: "yes",
          target: s.nextStepId,
          type: "smoothstep",
          animated: true,
          label: branchLabels(s.type).yes,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { strokeWidth: 2, stroke: "#10b981" },
          labelStyle: { fill: "#10b981", fontWeight: 600, fontSize: 11 },
          labelBgStyle: { fill: "#ecfdf5", fillOpacity: 0.9 },
        });
      } else {
        edges.push({
          id: `e-${s.id}-${s.nextStepId}`,
          source: s.id,
          target: s.nextStepId,
          type: "smoothstep",
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { strokeWidth: 2, stroke: "#94a3b8" },
        });
      }
    }

    for (const b of s.branches) {
      if (b.nextStepId) {
        edges.push({
          id: `e-${s.id}-${b.nextStepId}-branch-${b.label}`,
          source: s.id,
          sourceHandle: "no",
          target: b.nextStepId,
          type: "smoothstep",
          animated: true,
          label: branchLabels(s.type).no,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          style: { strokeWidth: 2, stroke: "#ef4444" },
          labelStyle: { fill: "#ef4444", fontWeight: 600, fontSize: 11 },
          labelBgStyle: { fill: "#fef2f2", fillOpacity: 0.9 },
        });
      }
    }
  }
  return edges;
}

function nodesToSteps(nodes: Node[], edges: Edge[], existingSteps: JourneyStep[]): JourneyStep[] {
  const configMap = new Map<string, { config: Record<string, unknown>; branches: JourneyStep["branches"]; label: string }>();
  for (const s of existingSteps) {
    configMap.set(s.id, { config: s.config, branches: s.branches, label: s.label });
  }

  const nextMap = new Map<string, string>();
  const elseBranchMap = new Map<string, string>();

  for (const e of edges) {
    if (e.sourceHandle === "yes") {
      nextMap.set(e.source, e.target);
    } else if (e.sourceHandle === "no") {
      elseBranchMap.set(e.source, e.target);
    } else if (!e.id.includes("-branch-")) {
      nextMap.set(e.source, e.target);
    }
  }

  return nodes.map((n, i) => {
    const data = n.data as StepNodeData;
    const existing = configMap.get(n.id);
    const isBranching = BRANCHING_TYPES.has(data.stepType);

    const branches: JourneyStep["branches"] = [];
    if (isBranching) {
      const elseTarget = elseBranchMap.get(n.id);
      if (elseTarget) {
        branches.push({
          label: "no",
          condition: { type: "else" },
          nextStepId: elseTarget,
        });
      }
    } else if (existing?.branches) {
      branches.push(...existing.branches);
    }

    return {
      id: n.id,
      journeyId: "",
      type: data.stepType,
      label: existing?.label ?? data.label ?? "",
      position: i,
      positionX: Math.round(n.position.x),
      positionY: Math.round(n.position.y),
      config: existing?.config ?? data.config ?? {},
      nextStepId: nextMap.get(n.id) ?? null,
      branches,
    };
  });
}

// ---------------------------------------------------------------------------
// Step config panel
// ---------------------------------------------------------------------------

interface StepConfigPanelProps {
  step: JourneyStep;
  channels: ChannelSession[];
  metaTemplates: MetaTemplate[];
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  onChange: (patch: Partial<JourneyStep>) => void;
  onClose: () => void;
}

function RequiredTag() {
  return <span className="text-red-500 ml-0.5">*</span>;
}

function MissingFieldHint({ show, message }: { show: boolean; message?: string }) {
  if (!show) return null;
  return (
    <p className="text-[11px] text-red-500 mt-1 flex items-center gap-1">
      <AlertTriangle className="h-3 w-3 shrink-0" />
      {message ?? "Campo obrigatório"}
    </p>
  );
}

function StepConfigPanel({ step, channels, metaTemplates, pipelines, stages, members, onChange, onClose }: StepConfigPanelProps) {
  const meta = STEP_META[step.type];
  const Icon = meta.icon;

  const updateConfig = (key: string, value: unknown) => {
    onChange({ config: { ...step.config, [key]: value } });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className={cn("h-5 w-5", meta.color)} />
          <h3 className="font-semibold text-slate-800">{meta.label}</h3>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          title="Fechar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Nome do passo</label>
        <input
          value={step.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder={meta.label}
          className="w-full rounded-lg border px-3 py-2 text-sm"
        />
      </div>

      {step.type === "wait" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Duração<RequiredTag /></label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={Number(step.config.duration) || 1}
                onChange={(e) => updateConfig("duration", Number(e.target.value))}
                className="w-20 rounded-lg border px-3 py-2 text-sm"
              />
              <select
                value={String(step.config.unit ?? "hours")}
                onChange={(e) => updateConfig("unit", e.target.value)}
                className="flex-1 rounded-lg border px-3 py-2 text-sm"
              >
                <option value="minutes">Minutos</option>
                <option value="hours">Horas</option>
                <option value="days">Dias</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {step.type === "wait_for_reply" && (
        <div className="space-y-3">
          <div className="rounded-lg bg-teal-50 border border-teal-200 p-3">
            <p className="text-xs text-teal-700">
              Aguarda a resposta do contato. Se não responder dentro do tempo limite, segue pelo caminho <strong className="text-red-600">Sem resposta ↓</strong>.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tempo limite<RequiredTag /></label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={Number(step.config.timeoutDuration) || 24}
                onChange={(e) => updateConfig("timeoutDuration", Number(e.target.value))}
                className="w-20 rounded-lg border px-3 py-2 text-sm"
              />
              <select
                value={String(step.config.timeoutUnit ?? "hours")}
                onChange={(e) => updateConfig("timeoutUnit", e.target.value)}
                className="flex-1 rounded-lg border px-3 py-2 text-sm"
              >
                <option value="minutes">Minutos</option>
                <option value="hours">Horas</option>
                <option value="days">Dias</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Filtro de resposta (opcional)</label>
            <select
              value={String(step.config.replyFilter ?? "any")}
              onChange={(e) => updateConfig("replyFilter", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="any">Qualquer resposta</option>
              <option value="contains_keyword">Contém palavra-chave</option>
              <option value="exact_match">Resposta exata</option>
            </select>
          </div>
          {(step.config.replyFilter === "contains_keyword" || step.config.replyFilter === "exact_match") && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {step.config.replyFilter === "contains_keyword" ? "Palavras-chave (separadas por vírgula)" : "Resposta esperada"}<RequiredTag />
              </label>
              <input
                value={String(step.config.replyValue ?? "")}
                onChange={(e) => updateConfig("replyValue", e.target.value)}
                placeholder={step.config.replyFilter === "contains_keyword" ? "sim, confirmo, ok" : "sim"}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <MissingFieldHint show={!step.config.replyValue} />
            </div>
          )}
        </div>
      )}

      {step.type === "send_message" && (() => {
        const selectedChannel = channels.find((c) => c.id === step.config.channelId);
        const isMeta = selectedChannel?.provider === "meta_cloud";
        const channelTemplates = metaTemplates.filter(
          (t) => t.channelSessionId === step.config.channelId && t.status === "APPROVED",
        );
        const effectiveType = isMeta ? "template" : String(step.config.messageType ?? "text");
        const selectedTemplate = channelTemplates.find((t) => t.name === step.config.templateName);

        return (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Canal<RequiredTag /></label>
              <select
                value={String(step.config.channelId ?? "")}
                onChange={(e) => {
                  const ch = channels.find((c) => c.id === e.target.value);
                  const isMetaCh = ch?.provider === "meta_cloud";
                  onChange({
                    config: {
                      ...step.config,
                      channelId: e.target.value,
                      messageType: isMetaCh ? "template" : step.config.messageType ?? "text",
                      templateName: isMetaCh ? step.config.templateName : undefined,
                    },
                  });
                }}
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.channelId && "border-red-300")}
              >
                <option value="">Selecione...</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} {c.provider === "meta_cloud" ? "(Meta oficial)" : "(Evolution)"}
                  </option>
                ))}
              </select>
              <MissingFieldHint show={!step.config.channelId} message="Selecione um canal de envio" />
            </div>

            {isMeta && (
              <div className="space-y-2">
                <div className="rounded-lg bg-blue-50 border border-blue-200 p-3">
                  <p className="text-xs text-blue-700">
                    Canal oficial Meta: apenas mensagens com <strong>template aprovado</strong> podem iniciar conversas.
                  </p>
                </div>
                {!step.config.templateName && (
                  <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3">
                    <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                    <p className="text-xs text-amber-700">
                      Selecione um template abaixo — <strong>obrigatório</strong> para canais Meta.
                    </p>
                  </div>
                )}
              </div>
            )}

            {!isMeta && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tipo</label>
                <select
                  value={effectiveType}
                  onChange={(e) => updateConfig("messageType", e.target.value)}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                >
                  <option value="text">Texto livre</option>
                  <option value="template">Template</option>
                </select>
              </div>
            )}

            {effectiveType === "template" ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Template<RequiredTag /></label>
                  {channelTemplates.length === 0 && step.config.channelId ? (
                    <p className="text-xs text-amber-600">Nenhum template aprovado para este canal.</p>
                  ) : (
                    <select
                      value={String(step.config.templateName ?? "")}
                      onChange={(e) => {
                        const tpl = channelTemplates.find((t) => t.name === e.target.value);
                        onChange({
                          config: {
                            ...step.config,
                            templateName: e.target.value,
                            templateLanguage: tpl?.language ?? "",
                            bodyText: tpl?.bodyText ?? "",
                            variablesCount: tpl?.variablesCount ?? 0,
                          },
                        });
                      }}
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    >
                      <option value="">Selecione um template...</option>
                      {channelTemplates.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name} ({t.language}) — {t.category}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {selectedTemplate && (
                  <div className="rounded-lg bg-slate-100 border p-3 space-y-1">
                    {selectedTemplate.headerText && (
                      <p className="text-xs font-medium text-slate-700">{selectedTemplate.headerText}</p>
                    )}
                    <p className="text-xs text-slate-600 whitespace-pre-wrap">{selectedTemplate.bodyText}</p>
                    {selectedTemplate.footerText && (
                      <p className="text-[10px] text-slate-400">{selectedTemplate.footerText}</p>
                    )}
                    {selectedTemplate.variablesCount > 0 && (
                      <p className="text-[10px] text-amber-600 mt-2">
                        {selectedTemplate.variablesCount} variável(is) — serão preenchidas no envio
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Mensagem<RequiredTag /></label>
                <textarea
                  value={String(step.config.bodyText ?? "")}
                  onChange={(e) => updateConfig("bodyText", e.target.value)}
                  placeholder="Texto da mensagem..."
                  rows={3}
                  className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.bodyText && "border-red-300")}
                />
                <MissingFieldHint show={!step.config.bodyText} message="Digite o texto da mensagem" />
              </div>
            )}
          </div>
        );
      })()}

      {step.type === "ai_agent" && (
        <div className="space-y-3">
          <div className="rounded-lg bg-violet-50 border border-violet-200 p-3">
            <p className="text-xs text-violet-700">
              O agente de IA assume a conversa com o contato. Ao resolver (ou atingir o limite), segue pelo caminho <strong className="text-emerald-600">Resolvido →</strong>. Se o contato parar de responder, segue pelo <strong className="text-red-600">Não resolvido ↓</strong>.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Prompt de contexto<RequiredTag /></label>
            <textarea
              value={String(step.config.prompt ?? "")}
              onChange={(e) => updateConfig("prompt", e.target.value)}
              placeholder="Ex: Você está qualificando leads que receberam a oferta de plano premium. Identifique o interesse, responda dúvidas e classifique como: interessado, indeciso ou recusou."
              rows={4}
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.prompt && "border-red-300")}
            />
            {!step.config.prompt ? (
              <MissingFieldHint show message="Defina as instruções do agente IA" />
            ) : (
              <p className="text-[10px] text-slate-400 mt-1">
                Instrução que o agente IA usará para conduzir a conversa neste ponto da jornada.
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Máximo de interações</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={50}
                value={Number(step.config.maxInteractions) || 5}
                onChange={(e) => updateConfig("maxInteractions", Number(e.target.value))}
                className="w-20 rounded-lg border px-3 py-2 text-sm"
              />
              <span className="text-xs text-slate-500">mensagens antes de encerrar</span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tempo limite de inatividade</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={Number(step.config.timeoutDuration) || 24}
                onChange={(e) => updateConfig("timeoutDuration", Number(e.target.value))}
                className="w-20 rounded-lg border px-3 py-2 text-sm"
              />
              <select
                value={String(step.config.timeoutUnit ?? "hours")}
                onChange={(e) => updateConfig("timeoutUnit", e.target.value)}
                className="flex-1 rounded-lg border px-3 py-2 text-sm"
              >
                <option value="minutes">Minutos</option>
                <option value="hours">Horas</option>
                <option value="days">Dias</option>
              </select>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              Se o contato não responder neste tempo, segue pelo caminho "Não resolvido".
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Classificações de saída</label>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {["interessado", "indeciso", "recusou"].map((c) => (
                <span key={c} className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-medium text-violet-700">
                  {c}
                </span>
              ))}
            </div>
            <p className="text-[10px] text-slate-400 mt-2">
              Ao resolver, a IA classifica o contato. Use um nó de <strong>Condição</strong> em seguida com o campo &quot;Classificação do agente IA&quot; para ramificar o fluxo.
            </p>
          </div>
        </div>
      )}

      {step.type === "condition" && (
        <div className="space-y-3">
          <div className="rounded-lg bg-purple-50 border border-purple-200 p-3">
            <p className="text-xs text-purple-700">
              Contatos que atendem à condição seguem pelo caminho <strong className="text-emerald-600">Sim →</strong>. Os demais seguem pelo <strong className="text-red-600">Não ↓</strong>.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Campo<RequiredTag /></label>
            <select
              value={String(step.config.field ?? "")}
              onChange={(e) => {
                const newField = e.target.value;
                const availableOps = getOperatorsForField(newField);
                const currentOp = String(step.config.operator ?? "");
                const opStillValid = availableOps.some((o) => o.value === currentOp);
                onChange({
                  config: {
                    ...step.config,
                    field: newField,
                    operator: opStillValid ? currentOp : availableOps[0]?.value ?? "equals",
                    value: step.config.value,
                  },
                });
              }}
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.field && "border-red-300")}
            >
              <option value="">Selecione...</option>
              {(() => {
                const groups = new Map<string, ConditionFieldDef[]>();
                for (const f of CONDITION_FIELDS) {
                  if (!groups.has(f.group)) groups.set(f.group, []);
                  groups.get(f.group)!.push(f);
                }
                return Array.from(groups.entries()).map(([group, fields]) => (
                  <optgroup key={group} label={group}>
                    {fields.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </optgroup>
                ));
              })()}
            </select>
            <MissingFieldHint show={!step.config.field} message="Selecione o campo a avaliar" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Operador<RequiredTag /></label>
            <select
              value={String(step.config.operator ?? "equals")}
              onChange={(e) => updateConfig("operator", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              {getOperatorsForField(String(step.config.field ?? "")).map((op) => (
                <option key={op.value} value={op.value}>{op.label}</option>
              ))}
            </select>
          </div>
          {(() => {
            const currentOp = OPERATORS.find((o) => o.value === String(step.config.operator ?? "equals"));
            if (!currentOp?.needsValue) return null;

            const field = String(step.config.field ?? "");

            if (field === "lead.status") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Valor<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    <option value="open">Aberto</option>
                    <option value="won">Ganho</option>
                    <option value="lost">Perdido</option>
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (field === "lead.stageId") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Etapa<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (field === "lead.pipelineId") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Funil<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    {pipelines.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (field === "lead.assignedToId") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Agente<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    {members.filter((m) => m.isActive).map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (field === "time.dayOfWeek") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Dia<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    <option value="1">Segunda</option>
                    <option value="2">Terça</option>
                    <option value="3">Quarta</option>
                    <option value="4">Quinta</option>
                    <option value="5">Sexta</option>
                    <option value="6">Sábado</option>
                    <option value="0">Domingo</option>
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (field === "conversation.status") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Status<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    <option value="open">Aberta</option>
                    <option value="pending">Pendente</option>
                    <option value="closed">Fechada</option>
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (field === "ai.classification") {
              return (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Classificação<RequiredTag /></label>
                  <select
                    value={String(step.config.value ?? "")}
                    onChange={(e) => updateConfig("value", e.target.value)}
                    className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                  >
                    <option value="">Selecione...</option>
                    <option value="interessado">Interessado</option>
                    <option value="indeciso">Indeciso</option>
                    <option value="recusou">Recusou</option>
                  </select>
                  <MissingFieldHint show={!step.config.value} />
                </div>
              );
            }

            if (currentOp.value === "between") {
              return (
                <div className="flex gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">De<RequiredTag /></label>
                    <input
                      type="number"
                      value={String(step.config.valueFrom ?? "")}
                      onChange={(e) => updateConfig("valueFrom", e.target.value)}
                      className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.valueFrom && "border-red-300")}
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Até<RequiredTag /></label>
                    <input
                      type="number"
                      value={String(step.config.valueTo ?? "")}
                      onChange={(e) => updateConfig("valueTo", e.target.value)}
                      className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.valueTo && "border-red-300")}
                    />
                  </div>
                </div>
              );
            }

            return (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Valor<RequiredTag /></label>
                <input
                  value={String(step.config.value ?? "")}
                  onChange={(e) => updateConfig("value", e.target.value)}
                  placeholder="Valor para comparação..."
                  className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.value && "border-red-300")}
                />
                <MissingFieldHint show={!step.config.value} />
              </div>
            );
          })()}
        </div>
      )}

      {step.type === "move_stage" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Funil<RequiredTag /></label>
            <select
              value={String(step.config.pipelineId ?? "")}
              onChange={(e) => updateConfig("pipelineId", e.target.value)}
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.pipelineId && "border-red-300")}
            >
              <option value="">Selecione...</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <MissingFieldHint show={!step.config.pipelineId} message="Selecione o funil" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Etapa<RequiredTag /></label>
            <select
              value={String(step.config.stageId ?? "")}
              onChange={(e) => updateConfig("stageId", e.target.value)}
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.stageId && "border-red-300")}
            >
              <option value="">Selecione...</option>
              {stages
                .filter((s) => !step.config.pipelineId || s.pipelineId === step.config.pipelineId)
                .map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
            </select>
            <MissingFieldHint show={!step.config.stageId} message="Selecione a etapa" />
          </div>
        </div>
      )}

      {step.type === "add_tag" && (
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tag<RequiredTag /></label>
          <input
            value={String(step.config.tag ?? "")}
            onChange={(e) => updateConfig("tag", e.target.value)}
            placeholder="ex: follow-up-enviado"
            className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.tag && "border-red-300")}
          />
          <MissingFieldHint show={!step.config.tag} message="Digite a tag a adicionar" />
        </div>
      )}

      {step.type === "assign_user" && (
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Agente<RequiredTag /></label>
          <select
            value={String(step.config.userId ?? "")}
            onChange={(e) => updateConfig("userId", e.target.value)}
            className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.userId && "border-red-300")}
          >
            <option value="">Selecione...</option>
            <option value="round_robin">Round Robin (automático)</option>
            {members
              .filter((m) => m.isActive)
              .map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
          </select>
          <MissingFieldHint show={!step.config.userId} message="Selecione o agente responsável" />
        </div>
      )}

      <div className="pt-4 mt-4 border-t border-slate-200 flex gap-2">
        <button
          onClick={onClose}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </button>
        <button
          onClick={onClose}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors"
        >
          <Check className="h-4 w-4" />
          Aplicar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Context menu for edge-drop (drag handle → empty canvas → pick step)
// ---------------------------------------------------------------------------

interface ContextMenuState {
  x: number;
  y: number;
  sourceId: string;
  sourceHandle: string | null;
}

const PALETTE_ITEMS: JourneyStepType[] = [
  "send_message",
  "wait",
  "wait_for_reply",
  "condition",
  "ai_agent",
  "move_stage",
  "add_tag",
  "assign_user",
];

// ---------------------------------------------------------------------------
// Inner editor (needs ReactFlowProvider wrapper for useReactFlow)
// ---------------------------------------------------------------------------

function JourneyEditorInner({
  journey,
  channels,
  metaTemplates,
  pipelines,
  stages,
  members,
  onRefreshState,
  onNotify,
  onBack,
}: JourneyEditorViewProps) {
  const reactFlowInstance = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const stepsRef = useRef<JourneyStep[]>(journey.steps);
  const pendingConnectionRef = useRef<{ source: string; sourceHandle: string | null } | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onSelect = useCallback((nodeId: string) => setSelectedNodeId(nodeId), []);

  const onDeleteNode = useCallback((nodeId: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    stepsRef.current = stepsRef.current.filter((s) => s.id !== nodeId);
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    setDirty(true);
  }, [selectedNodeId]);

  const initialNodes = useMemo(
    () => stepsToNodes(journey.steps, selectedNodeId, onSelect, onDeleteNode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const initialEdges = useMemo(() => stepsToEdges(journey.steps), []);

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const nodesWithSelection = useMemo(
    () =>
      nodes.map((n) => {
        const d = n.data as StepNodeData;
        const ref = stepsRef.current.find((s) => s.id === n.id);
        const config = ref?.config ?? d.config;
        return {
          ...n,
          data: {
            ...d,
            config,
            selected: n.id === selectedNodeId,
            missingFields: getStepMissingFields(d.stepType, config),
            onSelect,
            onDelete: onDeleteNode,
          },
        };
      }),
    [nodes, selectedNodeId, onSelect, onDeleteNode],
  );

  // --- Manual connect (drag handle to existing node) ---
  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      const sourceNode = nodes.find((n) => n.id === connection.source);
      const sourceType = sourceNode ? (sourceNode.data as StepNodeData).stepType : null;
      const isBranching = sourceType && BRANCHING_TYPES.has(sourceType);
      const handleId = connection.sourceHandle;

      let stroke = "#94a3b8";
      let label: string | undefined;
      let labelStyle: Record<string, unknown> | undefined;
      let labelBgStyle: Record<string, unknown> | undefined;

      if (isBranching && sourceType && handleId === "yes") {
        stroke = "#10b981";
        label = branchLabels(sourceType).yes;
        labelStyle = { fill: "#10b981", fontWeight: 600, fontSize: 11 };
        labelBgStyle = { fill: "#ecfdf5", fillOpacity: 0.9 };
      } else if (isBranching && sourceType && handleId === "no") {
        stroke = "#ef4444";
        label = branchLabels(sourceType).no;
        labelStyle = { fill: "#ef4444", fontWeight: 600, fontSize: 11 };
        labelBgStyle = { fill: "#fef2f2", fillOpacity: 0.9 };
      }

      const edgeId = `e-${connection.source}-${connection.target}-${handleId ?? "default"}`;
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: edgeId,
            type: "smoothstep",
            animated: true,
            label,
            labelStyle,
            labelBgStyle,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
            style: { strokeWidth: 2, stroke },
          } as Edge,
          eds,
        ),
      );
      setDirty(true);
    },
    [nodes, setEdges],
  );

  // --- Track connection start for context menu ---
  const onConnectStart = useCallback(
    (_: unknown, params: { nodeId: string | null; handleId: string | null; handleType: string | null }) => {
      if (params.nodeId) {
        pendingConnectionRef.current = { source: params.nodeId, sourceHandle: params.handleId };
      }
    },
    [],
  );

  // --- Show context menu when dropping on empty canvas ---
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      if (!pendingConnectionRef.current) return;
      const target = event.target as HTMLElement;
      const isPane = target.classList.contains("react-flow__pane");
      if (!isPane) {
        pendingConnectionRef.current = null;
        return;
      }

      const clientX = "changedTouches" in event ? event.changedTouches[0].clientX : (event as MouseEvent).clientX;
      const clientY = "changedTouches" in event ? event.changedTouches[0].clientY : (event as MouseEvent).clientY;
      const bounds = wrapperRef.current?.getBoundingClientRect();
      if (!bounds) return;

      setCtxMenu({
        x: clientX - bounds.left,
        y: clientY - bounds.top,
        sourceId: pendingConnectionRef.current.source,
        sourceHandle: pendingConnectionRef.current.sourceHandle,
      });
    },
    [],
  );

  // --- Create node from context menu and auto-connect ---
  const createNodeFromMenu = useCallback(
    (type: JourneyStepType) => {
      if (!ctxMenu) return;
      const id = makeId();
      const flowPos = reactFlowInstance.screenToFlowPosition({ x: ctxMenu.x, y: ctxMenu.y });

      const newStep: JourneyStep = {
        id,
        journeyId: journey.id,
        type,
        label: "",
        position: nodes.length,
        positionX: Math.round(flowPos.x),
        positionY: Math.round(flowPos.y),
        config: defaultConfigForType(type),
        nextStepId: null,
        branches: [],
      };
      stepsRef.current = [...stepsRef.current, newStep];

      const newNode: Node = {
        id,
        type: "stepNode",
        position: { x: flowPos.x, y: flowPos.y },
        data: {
          stepType: type,
          label: "",
          config: newStep.config,
          selected: false,
          missingFields: getStepMissingFields(type, newStep.config),
          onSelect,
          onDelete: onDeleteNode,
        },
      };
      setNodes((nds) => [...nds, newNode]);

      // Auto-connect from the source that started the drag
      const sourceNode = nodes.find((n) => n.id === ctxMenu.sourceId);
      const sourceType = sourceNode ? (sourceNode.data as StepNodeData).stepType : null;
      const isBranching = sourceType && BRANCHING_TYPES.has(sourceType);
      const handleId = ctxMenu.sourceHandle;

      let stroke = "#94a3b8";
      let label: string | undefined;
      let labelStyle: Record<string, unknown> | undefined;
      let labelBgStyle: Record<string, unknown> | undefined;

      if (isBranching && sourceType && handleId === "yes") {
        stroke = "#10b981";
        label = branchLabels(sourceType).yes;
        labelStyle = { fill: "#10b981", fontWeight: 600, fontSize: 11 };
        labelBgStyle = { fill: "#ecfdf5", fillOpacity: 0.9 };
      } else if (isBranching && sourceType && handleId === "no") {
        stroke = "#ef4444";
        label = branchLabels(sourceType).no;
        labelStyle = { fill: "#ef4444", fontWeight: 600, fontSize: 11 };
        labelBgStyle = { fill: "#fef2f2", fillOpacity: 0.9 };
      }

      const edgeId = `e-${ctxMenu.sourceId}-${id}-${handleId ?? "default"}`;
      setEdges((eds) =>
        addEdge(
          {
            id: edgeId,
            source: ctxMenu.sourceId,
            sourceHandle: handleId,
            target: id,
            type: "smoothstep",
            animated: true,
            label,
            labelStyle,
            labelBgStyle,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
            style: { strokeWidth: 2, stroke },
          } as Edge,
          eds,
        ),
      );

      setSelectedNodeId(id);
      setCtxMenu(null);
      pendingConnectionRef.current = null;
      setDirty(true);
    },
    [ctxMenu, reactFlowInstance, nodes, journey.id, setNodes, setEdges, onSelect, onDeleteNode],
  );

  // --- Palette add (no auto-connect, free placement) ---
  const handleAddStep = useCallback(
    (type: JourneyStepType) => {
      const id = makeId();
      const maxX = nodes.reduce((max, n) => Math.max(max, n.position.x), 0);
      const avgY = nodes.length > 0 ? nodes.reduce((sum, n) => sum + n.position.y, 0) / nodes.length : 200;

      const newStep: JourneyStep = {
        id,
        journeyId: journey.id,
        type,
        label: "",
        position: nodes.length,
        positionX: Math.round(nodes.length > 0 ? maxX + 300 : 100),
        positionY: Math.round(avgY),
        config: defaultConfigForType(type),
        nextStepId: null,
        branches: [],
      };
      stepsRef.current = [...stepsRef.current, newStep];

      const newNode: Node = {
        id,
        type: "stepNode",
        position: { x: newStep.positionX, y: newStep.positionY },
        data: {
          stepType: type,
          label: "",
          config: newStep.config,
          selected: false,
          missingFields: getStepMissingFields(type, newStep.config),
          onSelect,
          onDelete: onDeleteNode,
        },
      };
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(id);
      setDirty(true);
    },
    [nodes, journey.id, setNodes, onSelect, onDeleteNode],
  );

  const handleStepChange = useCallback(
    (patch: Partial<JourneyStep>) => {
      if (!selectedNodeId) return;
      stepsRef.current = stepsRef.current.map((s) =>
        s.id === selectedNodeId ? { ...s, ...patch } : s,
      );
      setNodes((nds) =>
        nds.map((n) =>
          n.id === selectedNodeId
            ? {
                ...n,
                data: {
                  ...(n.data as StepNodeData),
                  label: patch.label ?? (n.data as StepNodeData).label,
                  config: patch.config ?? (n.data as StepNodeData).config,
                },
              }
            : n,
        ),
      );
      setDirty(true);
    },
    [selectedNodeId, setNodes],
  );

  const selectedStep = useMemo(() => {
    if (!selectedNodeId) return null;
    const ref = stepsRef.current.find((s) => s.id === selectedNodeId);
    if (ref) return ref;
    const node = nodes.find((n) => n.id === selectedNodeId);
    if (!node) return null;
    const data = node.data as StepNodeData;
    return {
      id: node.id,
      journeyId: journey.id,
      type: data.stepType,
      label: data.label,
      position: 0,
      positionX: Math.round(node.position.x),
      positionY: Math.round(node.position.y),
      config: data.config,
      nextStepId: null,
      branches: [],
    } as JourneyStep;
  }, [selectedNodeId, nodes, journey.id]);

  const handleSave = useCallback(async (silent = false) => {
    setSaving(true);
    try {
      const steps = nodesToSteps(nodes, edges, stepsRef.current);

      // Checar nós com campos faltando
      const incomplete: string[] = [];
      for (const s of steps) {
        const missing = getStepMissingFields(s.type, s.config);
        if (missing.length > 0) {
          const name = s.label || STEP_META[s.type].label;
          incomplete.push(`"${name}" (falta: ${missing.join(", ")})`);
        }
      }

      const payload = steps.map((s) => ({
        id: s.id,
        type: s.type,
        label: s.label,
        position: s.position,
        positionX: Number.isFinite(s.positionX) ? s.positionX : 0,
        positionY: Number.isFinite(s.positionY) ? s.positionY : 0,
        config: s.config,
        nextStepId: s.nextStepId ?? null,
        branches: s.branches,
      }));
      const saved = await apiClient.saveJourneySteps(journey.id, payload);
      stepsRef.current = saved;
      setDirty(false);
      setLastSavedAt(new Date());
      await onRefreshState();
      if (!silent) {
        if (incomplete.length > 0) {
          onNotify(`Rascunho salvo, mas ${incomplete.length} etapa(s) incompleta(s): ${incomplete.join("; ")}`);
        } else {
          onNotify("Fluxo salvo com sucesso");
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isValidation = /validation|invalid|parse/i.test(msg);
      if (silent) {
        console.warn("[journey auto-save]", msg);
      } else if (isValidation) {
        onNotify("Erro ao salvar: dados inválidos. Verifique se todas as etapas estão preenchidas corretamente.");
      } else {
        onNotify(`Erro ao salvar: ${msg}`);
      }
    } finally {
      setSaving(false);
    }
  }, [nodes, edges, journey.id, onRefreshState, onNotify]);

  // Auto-save a cada 30s quando houver alterações
  useEffect(() => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    if (!dirty) return;
    autoSaveTimerRef.current = setTimeout(() => {
      handleSave(true);
    }, 30_000);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [dirty, handleSave]);

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-base font-semibold text-slate-800">{journey.name}</h1>
            {journey.description && (
              <p className="text-xs text-slate-400">{journey.description}</p>
            )}
          </div>
          {dirty ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">
              Alterações não salvas
            </span>
          ) : lastSavedAt ? (
            <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
              <Check className="h-3 w-3" />
              Rascunho salvo às {lastSavedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </span>
          ) : null}
        </div>
        <button
          onClick={() => handleSave(false)}
          disabled={saving || !dirty}
          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar
        </button>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Canvas */}
        <div className="flex-1 relative" ref={wrapperRef}>
          <ReactFlow
            nodes={nodesWithSelection}
            edges={edges}
            onNodesChange={(changes) => {
              onNodesChange(changes);
              setDirty(true);
            }}
            onEdgesChange={(changes) => {
              onEdgesChange(changes);
              setDirty(true);
            }}
            onConnect={onConnect}
            onConnectStart={onConnectStart}
            onConnectEnd={onConnectEnd}
            onPaneClick={() => {
              setSelectedNodeId(null);
              setCtxMenu(null);
            }}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.6, maxZoom: 0.85 }}
            minZoom={0.2}
            defaultEdgeOptions={{
              type: "smoothstep",
              animated: true,
            }}
          >
            <Background gap={20} size={1} color="#e2e8f0" />
            <Controls position="bottom-left" />
            <MiniMap
              nodeColor={() => "#16a34a"}
              maskColor="rgba(0,0,0,0.08)"
              className="!bg-slate-50 !border-slate-200"
            />
          </ReactFlow>

          {/* Add step floating buttons */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-lg backdrop-blur-sm max-w-[calc(100%-2rem)] overflow-x-auto flex-nowrap">
            <span className="text-[10px] font-medium text-slate-400 px-1 whitespace-nowrap shrink-0">Adicionar:</span>
            {PALETTE_ITEMS.map((type) => {
              const m = STEP_META[type];
              const PaletteIcon = m.icon;
              return (
                <button
                  key={type}
                  onClick={() => handleAddStep(type)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0",
                    "text-slate-600 hover:bg-slate-100",
                  )}
                  title={m.label}
                >
                  <PaletteIcon className={cn("h-3.5 w-3.5 shrink-0", m.color)} />
                  <span className="hidden xl:inline">{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Context menu — appears when dragging a handle to empty canvas */}
          {ctxMenu && (
            <div
              className="absolute z-50 rounded-xl border border-slate-200 bg-white shadow-xl py-1 min-w-[180px]"
              style={{ left: ctxMenu.x, top: ctxMenu.y }}
            >
              <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                Criar etapa
              </div>
              {PALETTE_ITEMS.map((type) => {
                const m = STEP_META[type];
                const MenuIcon = m.icon;
                return (
                  <button
                    key={type}
                    onClick={() => createNodeFromMenu(type)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <MenuIcon className={cn("h-4 w-4", m.color)} />
                    {m.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Empty state */}
          {nodes.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="rounded-2xl bg-white/90 border border-slate-200 p-8 shadow-sm text-center pointer-events-auto">
                <Zap className="mx-auto h-10 w-10 text-slate-300 mb-3" />
                <p className="text-sm font-medium text-slate-600">Fluxo vazio</p>
                <p className="text-xs text-slate-400 mt-1 mb-4">
                  Adicione etapas usando a barra acima para construir o fluxo da jornada
                </p>
                <button
                  onClick={() => handleAddStep("send_message")}
                  className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 mx-auto"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar primeiro passo
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right panel: config */}
        {selectedStep && (
          <div className="w-80 flex-shrink-0 border-l bg-slate-50 overflow-y-auto p-4">
            <StepConfigPanel
              step={selectedStep}
              channels={channels}
              metaTemplates={metaTemplates}
              pipelines={pipelines}
              stages={stages}
              members={members}
              onChange={handleStepChange}
              onClose={() => setSelectedNodeId(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Exported wrapper (provides ReactFlowProvider)
// ---------------------------------------------------------------------------

export function JourneyEditorView(props: JourneyEditorViewProps) {
  return (
    <ReactFlowProvider>
      <JourneyEditorInner {...props} />
    </ReactFlowProvider>
  );
}
