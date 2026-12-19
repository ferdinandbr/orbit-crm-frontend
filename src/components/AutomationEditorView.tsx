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
  useUpdateNodeInternals,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Bell,
  BotOff,
  Briefcase,
  CalendarClock,
  ChevronDown,
  CircleStop,
  Variable,
  Eraser,
  GitBranch,
  ListChecks,
  MessageSquareOff,
  Split,
  StickyNote,
  Trophy,
  UserPen,
  Webhook,
  Workflow,
  Loader2,
  MessageCircleReply,
  MessageSquare,
  MoveRight,
  Pause,
  Play,
  Plus,
  Save,
  Tag,
  Trash2,
  Bot,
  UserCheck,
  Users,
  X,
  Zap,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  ChannelSession,
  Automation,
  AutomationStep,
  AutomationStepType,
  MetaTemplate,
  Pipeline,
  Stage,
  TeamMember,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { AutomationSettingsDialog, TRIGGER_META, describeAudience } from "./AutomationSettingsForm";
import { AutomationSessionsPanel } from "./AutomationSessionsPanel";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface AutomationEditorViewProps {
  automation: Automation;
  channels: ChannelSession[];
  metaTemplates: MetaTemplate[];
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  /** Outras automações da organização (para "Entrar em automação"). */
  automations: Automation[];
  /** Tags já usadas na organização (sugestões). */
  knownTags: string[];
  /** Pode cancelar/retomar execuções. */
  canManageSessions?: boolean;
  onOpenConversation?: (conversationId: string) => void;
  onRefreshState: () => Promise<void>;
  onNotify: (msg: string) => void;
  onBack: () => void;
}

const STEP_META: Record<
  AutomationStepType,
  { label: string; icon: React.ElementType; color: string; bg: string }
> = {
  event: { label: "Evento", icon: Zap, color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
  wait: { label: "Espera", icon: Clock, color: "text-blue-600", bg: "bg-blue-50 border-blue-200" },
  wait_for_reply: { label: "Aguardar resposta", icon: MessageCircleReply, color: "text-teal-600", bg: "bg-teal-50 border-teal-200" },
  condition: { label: "Condição", icon: GitBranch, color: "text-purple-600", bg: "bg-purple-50 border-purple-200" },
  send_message: { label: "Enviar mensagem", icon: MessageSquare, color: "text-green-600", bg: "bg-green-50 border-green-200" },
  send_buttons: { label: "Enviar botões", icon: ListChecks, color: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200" },
  move_stage: { label: "Mover etapa", icon: MoveRight, color: "text-cyan-600", bg: "bg-cyan-50 border-cyan-200" },
  add_tag: { label: "Adicionar tag", icon: Tag, color: "text-orange-600", bg: "bg-orange-50 border-orange-200" },
  assign_user: { label: "Atribuir agente", icon: UserCheck, color: "text-indigo-600", bg: "bg-indigo-50 border-indigo-200" },
  ai_agent: { label: "Agente IA", icon: Bot, color: "text-violet-600", bg: "bg-violet-50 border-violet-200" },
  ab_split: { label: "Teste A/B", icon: Split, color: "text-fuchsia-600", bg: "bg-fuchsia-50 border-fuchsia-200" },
  wait_until: { label: "Esperar até", icon: CalendarClock, color: "text-blue-700", bg: "bg-blue-50 border-blue-200" },
  remove_tag: { label: "Remover tag", icon: Eraser, color: "text-orange-700", bg: "bg-orange-50 border-orange-200" },
  update_contact: { label: "Atualizar contato", icon: UserPen, color: "text-sky-600", bg: "bg-sky-50 border-sky-200" },
  create_deal: { label: "Criar negócio", icon: Briefcase, color: "text-cyan-700", bg: "bg-cyan-50 border-cyan-200" },
  set_lead_status: { label: "Ganho / perdido", icon: Trophy, color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
  close_conversation: { label: "Fechar conversa", icon: MessageSquareOff, color: "text-slate-600", bg: "bg-slate-50 border-slate-200" },
  set_ai: { label: "Pausar / ativar IA", icon: BotOff, color: "text-violet-700", bg: "bg-violet-50 border-violet-200" },
  internal_note: { label: "Nota interna", icon: StickyNote, color: "text-yellow-600", bg: "bg-yellow-50 border-yellow-200" },
  notify_user: { label: "Notificar usuário", icon: Bell, color: "text-rose-600", bg: "bg-rose-50 border-rose-200" },
  http_request: { label: "Webhook HTTP", icon: Webhook, color: "text-slate-700", bg: "bg-slate-50 border-slate-300" },
  start_automation: { label: "Entrar em automação", icon: Workflow, color: "text-green-700", bg: "bg-green-50 border-green-200" },
  set_variable: { label: "Variável", icon: Variable, color: "text-pink-600", bg: "bg-pink-50 border-pink-200" },
  end: { label: "Finalizar", icon: CircleStop, color: "text-red-600", bg: "bg-red-50 border-red-200" },
};

/** Grupos da paleta "Adicionar etapa". */
const PALETTE_GROUPS: Array<{ label: string; items: AutomationStepType[] }> = [
  { label: "Mensagens", items: ["send_message", "send_buttons", "internal_note"] },
  { label: "Esperas", items: ["wait", "wait_until", "wait_for_reply"] },
  { label: "Lógica", items: ["condition", "set_variable", "ab_split", "ai_agent", "start_automation", "end"] },
  { label: "Contato", items: ["add_tag", "remove_tag", "update_contact"] },
  { label: "Funil", items: ["create_deal", "move_stage", "set_lead_status"] },
  { label: "Atendimento", items: ["assign_user", "set_ai", "close_conversation", "notify_user"] },
  { label: "Integrações", items: ["http_request"] },
];

const WEEKDAY_OPTIONS = [
  { value: 1, label: "Seg" },
  { value: 2, label: "Ter" },
  { value: 3, label: "Qua" },
  { value: 4, label: "Qui" },
  { value: 5, label: "Sex" },
  { value: 6, label: "Sáb" },
  { value: 0, label: "Dom" },
];

function makeId() {
  return crypto.randomUUID();
}

function shortId() {
  return Math.random().toString(36).slice(2, 8);
}

// ---------------------------------------------------------------------------
// Saídas (handles) de cada passo
// ---------------------------------------------------------------------------

type OutputTone = "default" | "success" | "danger" | "info" | "muted";

interface StepOutput {
  handle: string;
  label: string;
  tone: OutputTone;
}

const TONE_STYLE: Record<OutputTone, { stroke: string; text: string; dot: string; bg: string }> = {
  default: { stroke: "#94a3b8", text: "text-slate-600", dot: "!bg-slate-400", bg: "#f8fafc" },
  success: { stroke: "#10b981", text: "text-emerald-600", dot: "!bg-emerald-500", bg: "#ecfdf5" },
  danger: { stroke: "#ef4444", text: "text-red-500", dot: "!bg-red-500", bg: "#fef2f2" },
  info: { stroke: "#3b82f6", text: "text-blue-600", dot: "!bg-blue-500", bg: "#eff6ff" },
  muted: { stroke: "#a855f7", text: "text-purple-600", dot: "!bg-purple-500", bg: "#faf5ff" },
};

interface ReplyRoute {
  id: string;
  label?: string;
  matchType?: "contains" | "exact";
  keywords?: string;
}

interface RuleDef {
  id: string;
  label?: string;
  match?: "all" | "any";
  conditions?: Array<Record<string, unknown>>;
}

interface VariantDef {
  id: string;
  label?: string;
  weight?: number;
}

interface ButtonOption {
  id: string;
  title: string;
  description?: string;
}

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

/**
 * Lista as saídas de um passo a partir do tipo e da configuração. É a mesma
 * convenção de `handle` que o executor do backend usa.
 */
function getStepOutputs(
  type: AutomationStepType,
  config: Record<string, unknown>,
  channels: ChannelSession[],
): StepOutput[] {
  switch (type) {
    case "condition": {
      const rules = asArray<RuleDef>(config.rules);
      return [
        ...rules.map((r, i) => ({ handle: `rule:${r.id}`, label: r.label?.trim() || `Regra ${i + 1}`, tone: "success" as const })),
        { handle: "else", label: "Caso contrário", tone: "danger" },
      ];
    }
    case "ab_split": {
      const variants = asArray<VariantDef>(config.variants);
      const total = variants.reduce((sum, v) => sum + (Number(v.weight) || 0), 0);
      return variants.map((v, i) => ({
        handle: `variant:${v.id}`,
        label: `${v.label?.trim() || String.fromCharCode(65 + i)} (${total > 0 ? Math.round(((Number(v.weight) || 0) / total) * 100) : 0}%)`,
        tone: "muted" as const,
      }));
    }
    case "http_request":
      return [
        { handle: "success", label: "Sucesso (2xx)", tone: "success" },
        { handle: "failed", label: "Falhou", tone: "danger" },
      ];
    case "end":
      return [];
    case "ai_agent":
      return [
        { handle: "yes", label: "Resolvido", tone: "success" },
        { handle: "no", label: "Não resolvido", tone: "danger" },
      ];
    case "wait_for_reply": {
      const routes = asArray<ReplyRoute>(config.routes);
      return [
        ...routes.map((r, i) => ({
          handle: `route:${r.id}`,
          label: r.label?.trim() || (r.keywords?.trim() ? `Contém: ${r.keywords.trim()}` : `Palavras-chave ${i + 1}`),
          tone: "success" as const,
        })),
        { handle: "any", label: routes.length > 0 ? "Outra resposta" : "Respondeu", tone: "info" },
        { handle: "no_reply", label: "Sem resposta", tone: "danger" },
      ];
    }
    case "send_message": {
      if (config.waitForOutcome !== true) {
        return [
          { handle: "next", label: "Enviada", tone: "default" },
          { handle: "failed", label: "Falhou", tone: "danger" },
        ];
      }
      const isMeta = channels.find((c) => c.id === config.channelId)?.provider === "meta_cloud";
      const buttons = asArray<string>(config.templateButtons);
      const out: StepOutput[] = buttons.map((b, i) => ({ handle: `btn:${i}`, label: `Clicou: ${b}`, tone: "success" }));
      out.push({ handle: "replied", label: "Respondeu (texto)", tone: "info" });
      if (isMeta) {
        out.push({ handle: "read_no_reply", label: "Leu, sem interação", tone: "muted" });
        out.push({ handle: "delivered_not_read", label: "Entregue, não leu", tone: "muted" });
        out.push({ handle: "not_delivered", label: "Não entregue", tone: "muted" });
      }
      out.push({ handle: "no_interaction", label: "Sem interação", tone: "danger" });
      out.push({ handle: "failed", label: "Falhou", tone: "danger" });
      return out;
    }
    case "send_buttons": {
      const options = asArray<ButtonOption>(config.options);
      return [
        ...options.map((o, i) => ({
          handle: `btn:${o.id}`,
          label: `Clicou: ${o.title?.trim() || `Opção ${i + 1}`}`,
          tone: "success" as const,
        })),
        { handle: "replied", label: "Respondeu (texto)", tone: "info" },
        { handle: "no_reply", label: "Sem resposta", tone: "danger" },
        { handle: "failed", label: "Falhou", tone: "danger" },
      ];
    }
    default:
      return [{ handle: "next", label: "", tone: "default" }];
  }
}

function isSingleOutput(outputs: StepOutput[]): boolean {
  return outputs.length === 1 && outputs[0].handle === "next";
}

function makeEdge(source: string, handle: string, target: string, output: StepOutput | undefined): Edge {
  const tone = TONE_STYLE[output?.tone ?? "default"];
  return {
    id: `e-${source}-${handle}-${target}`,
    source,
    sourceHandle: handle,
    target,
    type: "smoothstep",
    animated: true,
    label: output?.label || undefined,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    style: { strokeWidth: 2, stroke: tone.stroke },
    labelStyle: { fill: tone.stroke, fontWeight: 600, fontSize: 11 },
    labelBgStyle: { fill: tone.bg, fillOpacity: 0.9 },
  };
}

function defaultConfigForType(type: AutomationStepType): Record<string, unknown> {
  if (type === "wait_for_reply") return { timeoutDuration: 24, timeoutUnit: "hours", routes: [] };
  if (type === "send_message") return { messageType: "text", waitForOutcome: false, timeoutDuration: 24, timeoutUnit: "hours" };
  if (type === "send_buttons")
    return {
      mode: "buttons",
      timeoutDuration: 24,
      timeoutUnit: "hours",
      options: [
        { id: shortId(), title: "Sim" },
        { id: shortId(), title: "Não" },
      ],
    };
  if (type === "ai_agent") return { prompt: "", maxInteractions: 5, timeoutDuration: 24, timeoutUnit: "hours", exitClassifications: "interessado,indeciso,recusou" };
  if (type === "condition")
    return { rules: [{ id: shortId(), label: "", match: "all", conditions: [{ field: "", operator: "equals" }] }] };
  if (type === "ab_split")
    return {
      variants: [
        { id: shortId(), label: "A", weight: 50 },
        { id: shortId(), label: "B", weight: 50 },
      ],
    };
  if (type === "wait_until")
    return { mode: "business_hours", days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00", time: "09:00", timezone: DEFAULT_TZ };
  if (type === "update_contact") return { field: "email", value: "" };
  if (type === "create_deal") return { title: "Negócio de {{nome}}", owner: "conversation_assignee", skipIfOpen: true, value: 0 };
  if (type === "set_lead_status") return { status: "won" };
  if (type === "set_ai") return { mode: "pause" };
  if (type === "notify_user") return { target: "assignee", title: "Automação: {{nome}}", body: "" };
  if (type === "http_request") return { method: "POST", url: "", headers: [], body: "" };
  return {};
}

const BUTTON_TITLE_MAX = 20;
const LIST_TITLE_MAX = 24;

const DEFAULT_TZ = "America/Sao_Paulo";

function isConditionComplete(c: Record<string, unknown>): boolean {
  if (!c.field) return false;
  const op = OPERATORS.find((o) => o.value === String(c.operator ?? "equals"));
  if (!op?.needsValue) return true;
  if (op.value === "between") return String(c.valueFrom ?? "") !== "" && String(c.valueTo ?? "") !== "";
  return String(c.value ?? "") !== "";
}

function getStepMissingFields(type: AutomationStepType, config: Record<string, unknown>): string[] {
  const missing: string[] = [];
  switch (type) {
    case "wait":
      if (!config.duration) missing.push("Duração");
      break;
    case "wait_for_reply":
      if (!config.timeoutDuration) missing.push("Tempo limite");
      if (asArray<ReplyRoute>(config.routes).some((r) => !r.keywords?.trim())) missing.push("Palavras-chave");
      break;
    case "send_message":
      // Sem canal = "Canal da conversa do contato" (padrão). Template exige canal específico.
      if (config.messageType === "template") {
        if (!config.channelId) missing.push("Canal");
        else if (!config.templateName) missing.push("Template");
      } else if (!config.bodyText) {
        missing.push("Mensagem");
      }
      if (config.waitForOutcome === true && !config.timeoutDuration) missing.push("Tempo limite");
      break;
    case "send_buttons": {
      const options = asArray<ButtonOption>(config.options);
      const max = config.mode === "list" ? LIST_TITLE_MAX : BUTTON_TITLE_MAX;
      if (!String(config.bodyText ?? "").trim()) missing.push("Mensagem");
      if (options.length === 0) missing.push("Botões");
      else if (options.some((o) => !o.title?.trim() || o.title.length > max)) missing.push("Texto dos botões");
      if (!config.timeoutDuration) missing.push("Tempo limite");
      break;
    }
    case "ai_agent":
      if (!config.prompt) missing.push("Prompt");
      break;
    case "move_stage":
      if (!config.pipelineId) missing.push("Funil");
      if (!config.stageId) missing.push("Etapa");
      break;
    case "add_tag":
    case "remove_tag":
      if (!String(config.tag ?? "").trim()) missing.push("Tag");
      break;
    case "condition": {
      const rules = asArray<RuleDef>(config.rules);
      if (rules.length === 0) missing.push("Regras");
      else if (rules.some((r) => asArray<Record<string, unknown>>(r.conditions).length === 0 || asArray<Record<string, unknown>>(r.conditions).some((c) => !isConditionComplete(c))))
        missing.push("Condições");
      break;
    }
    case "ab_split": {
      const variants = asArray<VariantDef>(config.variants);
      if (variants.length < 2) missing.push("2+ variantes");
      else if (variants.reduce((sum, v) => sum + (Number(v.weight) || 0), 0) <= 0) missing.push("Pesos");
      break;
    }
    case "wait_until":
      if (config.mode === "datetime" && !config.datetime) missing.push("Data e hora");
      if (config.mode !== "datetime" && asArray<number>(config.days).length === 0) missing.push("Dias");
      break;
    case "update_contact":
      if (!config.field) missing.push("Campo");
      if (config.field === "name" && !String(config.value ?? "").trim()) missing.push("Valor");
      break;
    case "create_deal":
      if (!config.pipelineId) missing.push("Funil");
      if (!config.stageId) missing.push("Etapa");
      break;
    case "internal_note":
      if (!String(config.text ?? "").trim()) missing.push("Texto");
      break;
    case "notify_user":
      if (!config.target) missing.push("Destinatário");
      break;
    case "http_request":
      if (!/^https?:\/\/.+/i.test(String(config.url ?? "").trim())) missing.push("URL");
      break;
    case "start_automation":
      if (!config.automationId) missing.push("Automação");
      break;
    case "set_variable":
      if (!normalizeVariableName(config.variable)) missing.push("Nome da variável");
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

const TEXT_OPS = ["equals", "not_equals", "contains", "not_contains", "starts_with", "ends_with", "is_empty", "is_not_empty"];
const NUM_OPS = ["equals", "not_equals", "greater_than", "less_than", "greater_or_equal", "less_or_equal", "between"];

const CONDITION_FIELDS: ConditionFieldDef[] = [
  { value: "contact.tags", label: "Tags do contato", group: "Contato", operators: ["contains", "not_contains", "is_empty", "is_not_empty"] },
  { value: "contact.name", label: "Nome do contato", group: "Contato", operators: TEXT_OPS },
  { value: "contact.phone", label: "Telefone do contato", group: "Contato", operators: ["equals", "not_equals", "contains", "starts_with", "is_empty", "is_not_empty"] },
  { value: "contact.email", label: "E-mail do contato", group: "Contato", operators: TEXT_OPS },
  { value: "contact.company", label: "Empresa do contato", group: "Contato", operators: TEXT_OPS },
  { value: "lead.exists", label: "Tem negócio", group: "Negócio", operators: ["equals"] },
  { value: "lead.status", label: "Status do negócio", group: "Negócio", operators: ["equals", "not_equals"] },
  { value: "lead.stageId", label: "Etapa do funil", group: "Negócio", operators: ["equals", "not_equals"] },
  { value: "lead.pipelineId", label: "Funil", group: "Negócio", operators: ["equals", "not_equals"] },
  { value: "lead.value", label: "Valor do negócio (R$)", group: "Negócio", operators: NUM_OPS },
  { value: "lead.assignedToId", label: "Responsável pelo negócio", group: "Negócio", operators: ["equals", "not_equals", "is_empty", "is_not_empty"] },
  { value: "lead.tags", label: "Tags do negócio", group: "Negócio", operators: ["contains", "not_contains", "is_empty", "is_not_empty"] },
  { value: "conversation.status", label: "Status da conversa", group: "Conversa", operators: ["equals", "not_equals"] },
  { value: "conversation.assigneeKind", label: "Quem atende a conversa", group: "Conversa", operators: ["equals", "not_equals"] },
  { value: "conversation.windowOpen", label: "Janela de 24h aberta (Meta)", group: "Conversa", operators: ["equals"] },
  { value: "conversation.lastMessageAt", label: "Última mensagem (horas atrás)", group: "Conversa", operators: ["greater_than", "less_than"] },
  { value: "conversation.channel", label: "Canal da conversa", group: "Conversa", operators: ["equals", "not_equals"] },
  { value: "interaction.lastReply", label: "Última resposta do contato", group: "Interação", operators: TEXT_OPS },
  { value: "interaction.lastButton", label: "Último botão clicado", group: "Interação", operators: ["equals", "not_equals", "contains", "is_empty", "is_not_empty"] },
  { value: "ai.classification", label: "Classificação do agente IA", group: "Agente IA", operators: ["equals", "not_equals"] },
  { value: "time.dayOfWeek", label: "Dia da semana", group: "Tempo", operators: ["equals", "not_equals", "in_list"] },
  { value: "time.hour", label: "Hora atual", group: "Tempo", operators: ["equals", "greater_than", "less_than", "between"] },
  { value: "http.lastStatus", label: "Status do último webhook HTTP", group: "Integração", operators: NUM_OPS },
];

const FIXED_VALUE_OPTIONS: Record<string, Array<{ value: string; label: string }>> = {
  "lead.exists": [
    { value: "yes", label: "Sim" },
    { value: "no", label: "Não" },
  ],
  "lead.status": [
    { value: "open", label: "Aberto" },
    { value: "won", label: "Ganho" },
    { value: "lost", label: "Perdido" },
    { value: "finalized", label: "Finalizado" },
  ],
  "conversation.status": [
    { value: "new_request", label: "Nova solicitação" },
    { value: "open", label: "Aberta" },
    { value: "resolved", label: "Resolvida" },
  ],
  "conversation.assigneeKind": [
    { value: "ai", label: "Agente IA" },
    { value: "user", label: "Atendente humano" },
    { value: "none", label: "Ninguém (fila)" },
  ],
  "conversation.windowOpen": [
    { value: "yes", label: "Sim" },
    { value: "no", label: "Não" },
  ],
  "ai.classification": [
    { value: "interessado", label: "Interessado" },
    { value: "indeciso", label: "Indeciso" },
    { value: "recusou", label: "Recusou" },
  ],
  "time.dayOfWeek": [
    { value: "1", label: "Segunda" },
    { value: "2", label: "Terça" },
    { value: "3", label: "Quarta" },
    { value: "4", label: "Quinta" },
    { value: "5", label: "Sexta" },
    { value: "6", label: "Sábado" },
    { value: "0", label: "Domingo" },
  ],
};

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

/** Variáveis aceitam comparação numérica (contadores) e de texto. */
const VARIABLE_OPS = Array.from(new Set([...NUM_OPS, ...TEXT_OPS]));

/** Mesma regra do backend (lib/automation-variables.ts): "Tentativas Inválidas" → "tentativas_invalidas". */
function normalizeVariableName(raw: unknown): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

function getOperatorsForField(fieldValue: string): OperatorDef[] {
  if (fieldValue.startsWith("var.")) return OPERATORS.filter((op) => VARIABLE_OPS.includes(op.value));
  const field = CONDITION_FIELDS.find((f) => f.value === fieldValue);
  if (!field) return OPERATORS;
  return OPERATORS.filter((op) => field.operators.includes(op.value));
}

// ---------------------------------------------------------------------------
// Custom node — fluxo horizontal: entrada à esquerda, uma saída por linha à direita
// ---------------------------------------------------------------------------

interface StepNodeData {
  stepType: AutomationStepType;
  label: string;
  config: Record<string, unknown>;
  selected: boolean;
  missingFields: string[];
  outputs: StepOutput[];
  /** Contatos parados nesta etapa agora (execuções ativas). */
  activeCount?: number;
  onShowSessions?: (nodeId: string) => void;
  onSelect: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  [key: string]: unknown;
}

function StepNode({ id, data }: { id: string; data: StepNodeData }) {
  const meta = STEP_META[data.stepType];
  const Icon = meta.icon;
  const outputs = data.outputs ?? [];
  const single = isSingleOutput(outputs);
  const hasErrors = data.missingFields.length > 0;
  const updateNodeInternals = useUpdateNodeInternals();
  const handlesKey = outputs.map((o) => o.handle).join("|");

  // Saídas mudam com a configuração (ex.: novo botão) — o React Flow precisa recalcular.
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, handlesKey, updateNodeInternals]);

  return (
    <div
      className={cn(
        "relative min-w-[200px] max-w-[250px] rounded-xl border-2 p-3 shadow-sm cursor-pointer transition-all",
        hasErrors ? "border-red-400 bg-red-50" : meta.bg,
        data.selected ? "ring-2 ring-green-500 ring-offset-2" : "",
      )}
      onClick={() => data.onSelect(id)}
      title={hasErrors ? `Campos obrigatórios: ${data.missingFields.join(", ")}` : undefined}
    >
      <Handle type="target" position={Position.Left} className="!w-3.5 !h-3.5 !bg-slate-400 !border-2 !border-white" />

      {!!data.activeCount && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            data.onShowSessions?.(id);
          }}
          title="Contatos nesta etapa agora — clique para ver"
          className="absolute -top-3 right-3 flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white shadow hover:bg-blue-700"
        >
          <Users className="h-3 w-3" />
          {data.activeCount}
        </button>
      )}

      <div className="flex items-center gap-2">
        <div className={cn("rounded-lg p-1.5", hasErrors ? "text-red-500" : meta.color)}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wide">{meta.label}</div>
          <div className="text-sm font-medium text-slate-700 truncate">{data.label || meta.label}</div>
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

      {outputs.length === 0 ? null : single ? (
        <Handle type="source" position={Position.Right} id="next" className="!w-3 !h-3 !bg-slate-400" />
      ) : (
        <div className="mt-2 pt-2 border-t border-dashed border-slate-200 space-y-1">
          {outputs.map((o) => (
            <div key={o.handle} className="relative flex items-center gap-1.5 pr-2">
              <span className={cn("text-[10px] font-semibold flex-1 truncate", TONE_STYLE[o.tone].text)} title={o.label}>
                {o.label}
              </span>
              <span className="text-[9px] text-slate-300">→</span>
              <Handle
                type="source"
                position={Position.Right}
                id={o.handle}
                style={{ right: -14 }}
                className={cn("!w-3 !h-3 !border-2 !border-white", TONE_STYLE[o.tone].dot)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const nodeTypes: NodeTypes = {
  stepNode: StepNode,
};

// ---------------------------------------------------------------------------
// Steps ↔ React Flow nodes/edges
// ---------------------------------------------------------------------------

function stepsToNodes(
  steps: AutomationStep[],
  channels: ChannelSession[],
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
      selected: false,
      missingFields: getStepMissingFields(s.type, s.config),
      outputs: getStepOutputs(s.type, s.config, channels),
      onSelect,
      onDelete,
    },
  }));
}

function stepsToEdges(steps: AutomationStep[], channels: ChannelSession[]): Edge[] {
  const edges: Edge[] = [];
  for (const s of steps) {
    const outputs = getStepOutputs(s.type, s.config, channels);
    const byHandle = new Map(outputs.map((o) => [o.handle, o]));
    if (s.nextStepId) {
      edges.push(makeEdge(s.id, "next", s.nextStepId, byHandle.get("next")));
    }
    for (const b of s.branches) {
      if (b.nextStepId && byHandle.has(b.handle)) {
        edges.push(makeEdge(s.id, b.handle, b.nextStepId, byHandle.get(b.handle)));
      }
    }
  }
  return edges;
}

function nodesToSteps(
  nodes: Node[],
  edges: Edge[],
  existingSteps: AutomationStep[],
  channels: ChannelSession[],
): AutomationStep[] {
  const stepMap = new Map(existingSteps.map((s) => [s.id, s]));
  const nodeIds = new Set(nodes.map((n) => n.id));

  return nodes.map((n, i) => {
    const data = n.data as StepNodeData;
    const existing = stepMap.get(n.id);
    const config = existing?.config ?? data.config ?? {};
    const outputs = getStepOutputs(data.stepType, config, channels);
    const byHandle = new Map(outputs.map((o) => [o.handle, o]));

    let nextStepId: string | null = null;
    const branches: AutomationStep["branches"] = [];
    for (const e of edges) {
      if (e.source !== n.id || !nodeIds.has(e.target)) continue;
      const handle = e.sourceHandle ?? "next";
      const output = byHandle.get(handle);
      if (!output) continue; // saída que deixou de existir (ex.: botão removido)
      if (handle === "next") nextStepId = e.target;
      else branches.push({ handle, label: output.label, nextStepId: e.target });
    }

    return {
      id: n.id,
      automationId: "",
      type: data.stepType,
      label: existing?.label ?? data.label ?? "",
      position: i,
      positionX: Math.round(n.position.x),
      positionY: Math.round(n.position.y),
      config,
      nextStepId,
      branches,
    };
  });
}

// ---------------------------------------------------------------------------
// Step config panel
// ---------------------------------------------------------------------------

interface StepConfigPanelProps {
  step: AutomationStep;
  channels: ChannelSession[];
  metaTemplates: MetaTemplate[];
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  automations: Automation[];
  currentAutomationId: string;
  /** Variáveis definidas em nós "Variável" desta automação. */
  variableNames: string[];
  onChange: (patch: Partial<AutomationStep>) => void;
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

function DurationField({
  label,
  duration,
  unit,
  onDuration,
  onUnit,
}: {
  label: string;
  duration: unknown;
  unit: unknown;
  onDuration: (v: number) => void;
  onUnit: (v: string) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}<RequiredTag /></label>
      <div className="flex gap-2">
        <input
          type="number"
          min={1}
          value={Number(duration) || 24}
          onChange={(e) => onDuration(Math.max(1, Number(e.target.value) || 1))}
          className="w-20 rounded-lg border px-3 py-2 text-sm"
        />
        <select
          value={String(unit ?? "hours")}
          onChange={(e) => onUnit(e.target.value)}
          className="flex-1 rounded-lg border px-3 py-2 text-sm"
        >
          <option value="minutes">Minutos</option>
          <option value="hours">Horas</option>
          <option value="days">Dias</option>
        </select>
      </div>
    </div>
  );
}

function ConditionEditor({
  cond,
  onPatch,
  pipelines,
  stages,
  members,
  variableNames,
}: {
  cond: Record<string, unknown>;
  onPatch: (patch: Record<string, unknown>) => void;
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  /** Variáveis definidas em nós "Variável" desta automação. */
  variableNames: string[];
}) {
  // Inclui a variável já escolhida mesmo se o nó que a define foi removido.
  const currentVar = String(cond.field ?? "").startsWith("var.") ? String(cond.field).slice(4) : "";
  const varOptions = Array.from(new Set([...variableNames, ...(currentVar ? [currentVar] : [])])).sort();
  const set = (key: string, value: unknown) => onPatch({ [key]: value });
  return (
    <div className="space-y-2">
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Campo<RequiredTag /></label>
        <select
          value={String(cond.field ?? "")}
          onChange={(e) => {
            const newField = e.target.value;
            const availableOps = getOperatorsForField(newField);
            const currentOp = String(cond.operator ?? "");
            const opStillValid = availableOps.some((o) => o.value === currentOp);
            onPatch({
              field: newField,
              operator: opStillValid ? currentOp : availableOps[0]?.value ?? "equals",
              value: "",
              valueFrom: "",
              valueTo: "",
            });
          }}
          className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.field && "border-red-300")}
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
          {varOptions.length > 0 && (
            <optgroup label="Variáveis">
              {varOptions.map((v) => (
                <option key={v} value={`var.${v}`}>{v}</option>
              ))}
            </optgroup>
          )}
        </select>
        {varOptions.length === 0 && (
          <p className="text-[10px] text-slate-400 mt-1">
            Para comparar um contador, adicione antes um nó <strong>Variável</strong> no fluxo.
          </p>
        )}
        <MissingFieldHint show={!cond.field} message="Selecione o campo a avaliar" />
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Operador<RequiredTag /></label>
        <select
          value={String(cond.operator ?? "equals")}
          onChange={(e) => set("operator", e.target.value)}
          className="w-full rounded-lg border px-3 py-2 text-sm"
        >
          {getOperatorsForField(String(cond.field ?? "")).map((op) => (
            <option key={op.value} value={op.value}>{op.label}</option>
          ))}
        </select>
      </div>
      {(() => {
        const currentOp = OPERATORS.find((o) => o.value === String(cond.operator ?? "equals"));
        if (!currentOp?.needsValue) return null;

        const field = String(cond.field ?? "");

        const fixed = FIXED_VALUE_OPTIONS[field];
        if (fixed) {
          return (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Valor<RequiredTag /></label>
              <select
                value={String(cond.value ?? "")}
                onChange={(e) => set("value", e.target.value)}
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.value && "border-red-300")}
              >
                <option value="">Selecione...</option>
                {fixed.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <MissingFieldHint show={!cond.value} />
            </div>
          );
        }


        if (field === "lead.stageId") {
          return (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Etapa<RequiredTag /></label>
              <select
                value={String(cond.value ?? "")}
                onChange={(e) => set("value", e.target.value)}
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.value && "border-red-300")}
              >
                <option value="">Selecione...</option>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <MissingFieldHint show={!cond.value} />
            </div>
          );
        }

        if (field === "lead.pipelineId") {
          return (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Funil<RequiredTag /></label>
              <select
                value={String(cond.value ?? "")}
                onChange={(e) => set("value", e.target.value)}
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.value && "border-red-300")}
              >
                <option value="">Selecione...</option>
                {pipelines.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <MissingFieldHint show={!cond.value} />
            </div>
          );
        }

        if (field === "lead.assignedToId") {
          return (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Agente<RequiredTag /></label>
              <select
                value={String(cond.value ?? "")}
                onChange={(e) => set("value", e.target.value)}
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.value && "border-red-300")}
              >
                <option value="">Selecione...</option>
                {members.filter((m) => m.isActive).map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <MissingFieldHint show={!cond.value} />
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
                  value={String(cond.valueFrom ?? "")}
                  onChange={(e) => set("valueFrom", e.target.value)}
                  className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.valueFrom && "border-red-300")}
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">Até<RequiredTag /></label>
                <input
                  type="number"
                  value={String(cond.valueTo ?? "")}
                  onChange={(e) => set("valueTo", e.target.value)}
                  className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.valueTo && "border-red-300")}
                />
              </div>
            </div>
          );
        }

        return (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Valor<RequiredTag /></label>
            <input
              value={String(cond.value ?? "")}
              onChange={(e) => set("value", e.target.value)}
              placeholder="Valor para comparação..."
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !cond.value && "border-red-300")}
            />
            <MissingFieldHint show={!cond.value} />
          </div>
        );
      })()}
    </div>
  );
}

function RulesEditor({
  config,
  onChange,
  pipelines,
  stages,
  members,
  variableNames,
}: {
  config: Record<string, unknown>;
  onChange: (config: Record<string, unknown>) => void;
  pipelines: Pipeline[];
  stages: Stage[];
  members: TeamMember[];
  variableNames: string[];
}) {
  const rules = asArray<RuleDef>(config.rules);
  const setRules = (next: RuleDef[]) => onChange({ ...config, rules: next });
  const patchRule = (idx: number, patch: Partial<RuleDef>) =>
    setRules(rules.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-purple-50 border border-purple-200 p-3">
        <p className="text-xs text-purple-700">
          As regras são avaliadas em ordem: o contato segue pela <strong>primeira</strong> que for atendida. Se nenhuma for,
          segue por <strong className="text-red-600">Caso contrário</strong>.
        </p>
      </div>

      {rules.map((rule, idx) => {
        const conditions = asArray<Record<string, unknown>>(rule.conditions);
        const setConditions = (next: Array<Record<string, unknown>>) => patchRule(idx, { conditions: next });
        return (
          <div key={rule.id} className="rounded-lg border bg-white p-2.5 space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-purple-600 w-5">{idx + 1}.</span>
              <input
                value={rule.label ?? ""}
                onChange={(e) => patchRule(idx, { label: e.target.value })}
                placeholder={`Nome da saída (ex.: Lead quente)`}
                className="flex-1 rounded-md border px-2 py-1 text-xs"
              />
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => {
                  const next = [...rules];
                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                  setRules(next);
                }}
                className="rounded px-1 text-xs text-slate-400 hover:text-slate-700 disabled:opacity-30"
                title="Subir prioridade"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => setRules(rules.filter((_, i) => i !== idx))}
                className="rounded p-1 text-slate-300 hover:text-red-500"
                title="Remover regra"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {conditions.length > 1 && (
              <select
                value={rule.match ?? "all"}
                onChange={(e) => patchRule(idx, { match: e.target.value as RuleDef["match"] })}
                className="w-full rounded-md border px-2 py-1 text-xs"
              >
                <option value="all">Atender TODAS as condições (E)</option>
                <option value="any">Atender QUALQUER condição (OU)</option>
              </select>
            )}

            {conditions.map((cond, cIdx) => (
              <div key={cIdx} className="rounded-md bg-slate-50 border border-slate-200 p-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {cIdx === 0 ? "Se" : rule.match === "any" ? "Ou" : "E"}
                  </span>
                  {conditions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setConditions(conditions.filter((_, i) => i !== cIdx))}
                      className="text-slate-300 hover:text-red-500"
                      title="Remover condição"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <ConditionEditor
                  cond={cond}
                  onPatch={(patch) => setConditions(conditions.map((c, i) => (i === cIdx ? { ...c, ...patch } : c)))}
                  pipelines={pipelines}
                  stages={stages}
                  members={members}
                  variableNames={variableNames}
                />
              </div>
            ))}

            <button
              type="button"
              onClick={() => setConditions([...conditions, { field: "", operator: "equals" }])}
              className="flex items-center gap-1 text-[11px] font-medium text-purple-700 hover:text-purple-800"
            >
              <Plus className="h-3 w-3" /> Condição
            </button>
          </div>
        );
      })}

      <button
        type="button"
        onClick={() =>
          setRules([...rules, { id: shortId(), label: "", match: "all", conditions: [{ field: "", operator: "equals" }] }])
        }
        className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-purple-300 py-2 text-xs font-medium text-purple-700 hover:bg-purple-50"
      >
        <Plus className="h-3.5 w-3.5" /> Adicionar regra
      </button>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Fuso horário (para dia/hora)</label>
        <input
          value={String(config.timezone ?? DEFAULT_TZ)}
          onChange={(e) => onChange({ ...config, timezone: e.target.value })}
          className="w-full rounded-lg border px-3 py-2 text-xs"
        />
      </div>
    </div>
  );
}

function VariablesHint() {
  return (
    <p className="text-[10px] text-slate-400 mt-1">
      Variáveis: {"{{nome}}"}, {"{{primeiro_nome}}"}, {"{{telefone}}"}, {"{{email}}"}, {"{{empresa}}"}, {"{{ultima_resposta}}"},{" "}
      {"{{ultimo_botao}}"}, {"{{var.nome_da_variavel}}"}
    </p>
  );
}

function DaysPicker({ value, onChange }: { value: unknown; onChange: (days: number[]) => void }) {
  const days = asArray<number>(value);
  return (
    <div className="flex flex-wrap gap-1">
      {WEEKDAY_OPTIONS.map((d) => {
        const active = days.includes(d.value);
        return (
          <button
            key={d.value}
            type="button"
            onClick={() => onChange(active ? days.filter((x) => x !== d.value) : [...days, d.value])}
            className={cn(
              "rounded-md border px-2 py-1 text-[11px] font-medium",
              active ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500",
            )}
          >
            {d.label}
          </button>
        );
      })}
    </div>
  );
}

function StepConfigPanel({
  step,
  channels,
  metaTemplates,
  pipelines,
  stages,
  members,
  automations,
  currentAutomationId,
  variableNames,
  onChange,
  onClose,
}: StepConfigPanelProps) {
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

      {step.type === "wait_for_reply" && (() => {
        const routes = asArray<ReplyRoute>(step.config.routes);
        const setRoutes = (next: ReplyRoute[]) => updateConfig("routes", next);
        return (
          <div className="space-y-3">
            <div className="rounded-lg bg-teal-50 border border-teal-200 p-3">
              <p className="text-xs text-teal-700">
                Aguarda a resposta do contato (texto ou clique em botão). Crie grupos de palavras-chave para separar o fluxo
                por resposta; o que não se encaixar segue por <strong>Outra resposta</strong>. Sem resposta no prazo segue por{" "}
                <strong className="text-red-600">Sem resposta</strong>.
              </p>
            </div>
            <DurationField
              label="Tempo limite"
              duration={step.config.timeoutDuration}
              unit={step.config.timeoutUnit}
              onDuration={(v) => updateConfig("timeoutDuration", v)}
              onUnit={(v) => updateConfig("timeoutUnit", v)}
            />
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600">Saídas por palavra-chave</label>
                <button
                  type="button"
                  onClick={() => setRoutes([...routes, { id: shortId(), label: "", matchType: "contains", keywords: "" }])}
                  className="flex items-center gap-1 text-[11px] font-medium text-green-700 hover:text-green-800"
                >
                  <Plus className="h-3 w-3" /> Adicionar
                </button>
              </div>
              {routes.length === 0 && (
                <p className="text-[11px] text-slate-400">Nenhuma — qualquer resposta segue pela saída &quot;Respondeu&quot;.</p>
              )}
              <div className="space-y-2">
                {routes.map((r, idx) => (
                  <div key={r.id} className="rounded-lg border bg-white p-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={r.label ?? ""}
                        onChange={(e) => setRoutes(routes.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                        placeholder={`Nome da saída (ex.: Interessado)`}
                        className="flex-1 rounded-md border px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setRoutes(routes.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-slate-300 hover:text-red-500"
                        title="Remover"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={r.matchType ?? "contains"}
                      onChange={(e) =>
                        setRoutes(routes.map((x, i) => (i === idx ? { ...x, matchType: e.target.value as ReplyRoute["matchType"] } : x)))
                      }
                      className="w-full rounded-md border px-2 py-1 text-xs"
                    >
                      <option value="contains">Contém alguma das palavras</option>
                      <option value="exact">É exatamente uma das palavras</option>
                    </select>
                    <input
                      value={r.keywords ?? ""}
                      onChange={(e) => setRoutes(routes.map((x, i) => (i === idx ? { ...x, keywords: e.target.value } : x)))}
                      placeholder="sim, quero, tenho interesse"
                      className={cn("w-full rounded-md border px-2 py-1 text-xs", !r.keywords?.trim() && "border-red-300")}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {step.type === "send_message" && (() => {
        const selectedChannel = channels.find((c) => c.id === step.config.channelId);
        const isMeta = selectedChannel?.provider === "meta_cloud";
        const channelTemplates = metaTemplates.filter(
          (t) => t.channelSessionId === step.config.channelId && t.status === "APPROVED",
        );
        const effectiveType = isMeta
          ? "template"
          : step.config.channelId
            ? String(step.config.messageType ?? "text")
            : "text"; // canal da conversa: só texto (template depende do canal)
        const selectedTemplate = channelTemplates.find((t) => t.name === step.config.templateName);
        const templateButtons = asArray<string>(step.config.templateButtons);
        const waitForOutcome = step.config.waitForOutcome === true;

        return (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Canal</label>
              <select
                value={String(step.config.channelId ?? "")}
                onChange={(e) => {
                  const ch = channels.find((c) => c.id === e.target.value);
                  const isMetaCh = ch?.provider === "meta_cloud";
                  const keepTemplate = !!ch && (isMetaCh || step.config.messageType === "template");
                  onChange({
                    config: {
                      ...step.config,
                      channelId: e.target.value || undefined,
                      messageType: keepTemplate ? "template" : "text",
                      templateName: keepTemplate ? step.config.templateName : undefined,
                      templateButtons: keepTemplate ? step.config.templateButtons : [],
                    },
                  });
                }}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              >
                <option value="">Canal da conversa do contato (padrão)</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} {c.provider === "meta_cloud" ? "(Meta oficial)" : "(QR Code)"}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                {step.config.channelId
                  ? "Envia sempre por este número. Se o contato conversa por outro canal, abre uma conversa nova neste."
                  : "Responde pelo número em que o contato está conversando. Para usar template, escolha um canal específico."}
              </p>
            </div>

            {isMeta && (
              <div className="rounded-lg bg-blue-50 border border-blue-200 p-3">
                <p className="text-xs text-blue-700">
                  Canal oficial Meta: apenas mensagens com <strong>template aprovado</strong> podem iniciar conversas.
                </p>
              </div>
            )}

            {!isMeta && !!step.config.channelId && (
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
                        const quickReplies = (tpl?.buttons ?? []).filter((b) => b.type === "QUICK_REPLY").map((b) => b.text);
                        onChange({
                          config: {
                            ...step.config,
                            messageType: "template",
                            templateName: e.target.value,
                            templateLanguage: tpl?.language ?? "",
                            bodyText: tpl?.bodyText ?? "",
                            variablesCount: tpl?.variablesCount ?? 0,
                            templateButtons: quickReplies,
                            // Template com botões: já liga o modo "aguardar interação".
                            waitForOutcome: quickReplies.length > 0 ? true : step.config.waitForOutcome,
                          },
                        });
                      }}
                      className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.templateName && "border-red-300")}
                    >
                      <option value="">Selecione um template...</option>
                      {channelTemplates.map((t) => (
                        <option key={`${t.name}-${t.language}`} value={t.name}>
                          {t.name} ({t.language}) — {t.category}
                          {(t.buttons ?? []).length > 0 ? ` · ${(t.buttons ?? []).length} botão(ões)` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  <MissingFieldHint show={!!step.config.channelId && !step.config.templateName} message="Selecione um template" />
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
                    {(selectedTemplate.buttons ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {(selectedTemplate.buttons ?? []).map((b, i) => (
                          <span
                            key={i}
                            className={cn(
                              "rounded-md border bg-white px-2 py-0.5 text-[10px] font-medium",
                              b.type === "QUICK_REPLY" ? "text-emerald-700 border-emerald-200" : "text-slate-400",
                            )}
                            title={b.type === "QUICK_REPLY" ? "Resposta rápida — vira uma saída no fluxo" : "Botão de link/telefone — não gera saída"}
                          >
                            {b.text}
                          </span>
                        ))}
                      </div>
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
                <VariablesHint />
              </div>
            )}

            <div className="rounded-lg border bg-white p-3 space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={waitForOutcome}
                  onChange={(e) => updateConfig("waitForOutcome", e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-700">Aguardar resultado da mensagem</span>
                  <span className="block text-[11px] text-slate-500">
                    {isMeta
                      ? "Cria saídas para cada botão clicado, resposta em texto, leitura, entrega e falha."
                      : "Cria saídas para resposta em texto, sem interação e falha. (Cliques e leitura só no canal Meta.)"}
                  </span>
                </span>
              </label>
              {waitForOutcome && (
                <>
                  <DurationField
                    label="Tempo limite para interação"
                    duration={step.config.timeoutDuration}
                    unit={step.config.timeoutUnit}
                    onDuration={(v) => updateConfig("timeoutDuration", v)}
                    onUnit={(v) => updateConfig("timeoutUnit", v)}
                  />
                  {isMeta && templateButtons.length === 0 && effectiveType === "template" && step.config.templateName ? (
                    <p className="text-[11px] text-slate-400">Este template não tem botões de resposta rápida.</p>
                  ) : null}
                  <p className="text-[11px] text-slate-400">
                    Clique ou resposta seguem na hora. Ao fim do prazo, segue pelo resultado de entrega (lida / entregue / não
                    entregue) ou por <strong>Sem interação</strong> quando essa saída específica não estiver ligada.
                  </p>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {step.type === "send_buttons" && (() => {
        const buttonChannels = channels.filter((c) => c.provider === "meta_cloud" || c.provider === "astra");
        const options = asArray<ButtonOption>(step.config.options);
        const isList = step.config.mode === "list";
        const maxOptions = isList ? 10 : 3;
        const maxTitle = isList ? LIST_TITLE_MAX : BUTTON_TITLE_MAX;
        const setOptions = (next: ButtonOption[]) => updateConfig("options", next);

        return (
          <div className="space-y-3">
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3">
              <p className="text-xs text-emerald-800">
                Mensagem interativa do WhatsApp (canal Meta ou QR Code). Cada botão vira uma saída no fluxo. No canal Meta só
                pode ser enviada com a <strong>janela de 24h aberta</strong> — use depois de uma resposta do contato ou de um template; fora da janela
                segue por <strong className="text-red-600">Falhou</strong>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Canal</label>
              <select
                value={String(step.config.channelId ?? "")}
                onChange={(e) => updateConfig("channelId", e.target.value || undefined)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              >
                <option value="">Canal da conversa do contato (padrão)</option>
                {buttonChannels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} {c.provider === "meta_cloud" ? "(Meta oficial)" : "(QR Code)"}
                  </option>
                ))}
              </select>
              {buttonChannels.length === 0 ? (
                <p className="text-[11px] text-amber-600 mt-1">Nenhum canal Meta oficial ou QR Code conectado.</p>
              ) : (
                !step.config.channelId && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Se a conversa do contato for em outro tipo de canal, segue por <strong className="text-red-600">Falhou</strong>.
                  </p>
                )
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Formato</label>
              <select
                value={isList ? "list" : "buttons"}
                onChange={(e) => {
                  const mode = e.target.value;
                  onChange({
                    config: {
                      ...step.config,
                      mode,
                      options: mode === "buttons" ? options.slice(0, 3) : options,
                    },
                  });
                }}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              >
                <option value="buttons">Botões de resposta (até 3)</option>
                <option value="list">Lista de opções (até 10)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Cabeçalho (opcional)</label>
              <input
                value={String(step.config.headerText ?? "")}
                onChange={(e) => updateConfig("headerText", e.target.value)}
                maxLength={60}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mensagem<RequiredTag /></label>
              <textarea
                value={String(step.config.bodyText ?? "")}
                onChange={(e) => updateConfig("bodyText", e.target.value)}
                placeholder="Ex.: Você gostaria de agendar uma demonstração?"
                rows={3}
                maxLength={1024}
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !String(step.config.bodyText ?? "").trim() && "border-red-300")}
              />
              <VariablesHint />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Rodapé (opcional)</label>
              <input
                value={String(step.config.footerText ?? "")}
                onChange={(e) => updateConfig("footerText", e.target.value)}
                maxLength={60}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>

            {isList && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Texto do botão da lista</label>
                <input
                  value={String(step.config.listButtonText ?? "")}
                  onChange={(e) => updateConfig("listButtonText", e.target.value)}
                  placeholder="Ver opções"
                  maxLength={20}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600">
                  {isList ? "Opções" : "Botões"}<RequiredTag /> <span className="text-slate-400">({options.length}/{maxOptions})</span>
                </label>
                <button
                  type="button"
                  disabled={options.length >= maxOptions}
                  onClick={() => setOptions([...options, { id: shortId(), title: "" }])}
                  className="flex items-center gap-1 text-[11px] font-medium text-green-700 hover:text-green-800 disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" /> Adicionar
                </button>
              </div>
              <div className="space-y-1.5">
                {options.map((o, idx) => (
                  <div key={o.id} className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={o.title}
                        onChange={(e) => setOptions(options.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))}
                        placeholder={`Opção ${idx + 1}`}
                        maxLength={maxTitle}
                        className={cn("flex-1 rounded-md border px-2 py-1 text-xs", (!o.title.trim() || o.title.length > maxTitle) && "border-red-300")}
                      />
                      <span className="text-[10px] text-slate-400 w-8 text-right">{o.title.length}/{maxTitle}</span>
                      <button
                        type="button"
                        onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-slate-300 hover:text-red-500"
                        title="Remover"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {isList && (
                      <input
                        value={o.description ?? ""}
                        onChange={(e) => setOptions(options.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                        placeholder="Descrição (opcional)"
                        maxLength={72}
                        className="w-full rounded-md border px-2 py-1 text-[11px] text-slate-500"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <DurationField
              label="Tempo limite para resposta"
              duration={step.config.timeoutDuration}
              unit={step.config.timeoutUnit}
              onDuration={(v) => updateConfig("timeoutDuration", v)}
              onUnit={(v) => updateConfig("timeoutUnit", v)}
            />
          </div>
        );
      })()}

      {step.type === "ai_agent" && (
        <div className="space-y-3">
          <div className="rounded-lg bg-violet-50 border border-violet-200 p-3">
            <p className="text-xs text-violet-700">
              O agente de IA assume a conversa com o contato. Ao resolver (ou atingir o limite), segue pela saída <strong className="text-emerald-600">Resolvido</strong>. Se o contato parar de responder, segue por <strong className="text-red-600">Não resolvido</strong>.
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
                Instrução que o agente IA usará para conduzir a conversa neste ponto da automação.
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
        <RulesEditor
          config={step.config}
          onChange={(config) => onChange({ config })}
          pipelines={pipelines}
          stages={stages}
          members={members}
          variableNames={variableNames}
        />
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
                // Finalização só por pessoa (com confirmação) — fora das automações.
                .filter((s) => !s.isFinal && (!step.config.pipelineId || s.pipelineId === step.config.pipelineId))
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

      {step.type === "ab_split" && (() => {
        const variants = asArray<VariantDef>(step.config.variants);
        const total = variants.reduce((sum, v) => sum + (Number(v.weight) || 0), 0);
        const setVariants = (next: VariantDef[]) => updateConfig("variants", next);
        return (
          <div className="space-y-3">
            <div className="rounded-lg bg-fuchsia-50 border border-fuchsia-200 p-3">
              <p className="text-xs text-fuchsia-800">
                Divide os contatos aleatoriamente entre os caminhos, proporcional ao peso de cada um.
              </p>
            </div>
            {variants.map((v, idx) => (
              <div key={v.id} className="flex items-center gap-1.5">
                <input
                  value={v.label ?? ""}
                  onChange={(e) => setVariants(variants.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
                  placeholder={String.fromCharCode(65 + idx)}
                  className="flex-1 rounded-md border px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  value={Number(v.weight) || 0}
                  onChange={(e) =>
                    setVariants(variants.map((x, i) => (i === idx ? { ...x, weight: Math.max(0, Number(e.target.value) || 0) } : x)))
                  }
                  className="w-16 rounded-md border px-2 py-1.5 text-xs"
                />
                <span className="w-10 text-right text-[11px] text-slate-500">
                  {total > 0 ? Math.round(((Number(v.weight) || 0) / total) * 100) : 0}%
                </span>
                <button
                  type="button"
                  disabled={variants.length <= 2}
                  onClick={() => setVariants(variants.filter((_, i) => i !== idx))}
                  className="rounded p-1 text-slate-300 hover:text-red-500 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={variants.length >= 5}
              onClick={() => setVariants([...variants, { id: shortId(), label: String.fromCharCode(65 + variants.length), weight: 50 }])}
              className="flex items-center gap-1 text-[11px] font-medium text-fuchsia-700 disabled:opacity-40"
            >
              <Plus className="h-3 w-3" /> Variante
            </button>
          </div>
        );
      })()}

      {step.type === "wait_until" && (() => {
        const mode = String(step.config.mode ?? "business_hours");
        return (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Esperar até</label>
              <select
                value={mode}
                onChange={(e) => updateConfig("mode", e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              >
                <option value="business_hours">Horário comercial (janela)</option>
                <option value="time_of_day">Próximo horário do dia</option>
                <option value="datetime">Data e hora específicas</option>
              </select>
            </div>

            {mode === "business_hours" && (
              <>
                <p className="text-[11px] text-slate-500">
                  Se o contato chegar dentro da janela, segue na hora; senão, espera até a próxima abertura.
                </p>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Abre</label>
                    <input type="time" value={String(step.config.start ?? "09:00")} onChange={(e) => updateConfig("start", e.target.value)} className="w-full rounded-lg border px-2 py-1.5 text-sm" />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Fecha</label>
                    <input type="time" value={String(step.config.end ?? "18:00")} onChange={(e) => updateConfig("end", e.target.value)} className="w-full rounded-lg border px-2 py-1.5 text-sm" />
                  </div>
                </div>
              </>
            )}

            {mode === "time_of_day" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Horário</label>
                <input type="time" value={String(step.config.time ?? "09:00")} onChange={(e) => updateConfig("time", e.target.value)} className="w-full rounded-lg border px-2 py-1.5 text-sm" />
              </div>
            )}

            {mode !== "datetime" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Dias permitidos<RequiredTag /></label>
                <DaysPicker value={step.config.days} onChange={(days) => updateConfig("days", days)} />
              </div>
            )}

            {mode === "datetime" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Data e hora<RequiredTag /></label>
                <input
                  type="datetime-local"
                  value={String(step.config.datetime ?? "")}
                  onChange={(e) => updateConfig("datetime", e.target.value)}
                  className={cn("w-full rounded-lg border px-2 py-1.5 text-sm", !step.config.datetime && "border-red-300")}
                />
                <p className="text-[10px] text-slate-400 mt-1">Se a data já tiver passado, segue na hora.</p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Fuso horário</label>
              <input
                value={String(step.config.timezone ?? DEFAULT_TZ)}
                onChange={(e) => updateConfig("timezone", e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-xs"
              />
            </div>
          </div>
        );
      })()}

      {step.type === "remove_tag" && (
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Tag<RequiredTag /></label>
          <input
            value={String(step.config.tag ?? "")}
            onChange={(e) => updateConfig("tag", e.target.value)}
            placeholder="ex: aguardando-retorno"
            className={cn("w-full rounded-lg border px-3 py-2 text-sm", !String(step.config.tag ?? "").trim() && "border-red-300")}
          />
          <p className="text-[10px] text-slate-400 mt-1">Remove do contato e da conversa (sem diferenciar maiúsculas).</p>
        </div>
      )}

      {step.type === "update_contact" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Campo<RequiredTag /></label>
            <select
              value={String(step.config.field ?? "email")}
              onChange={(e) => updateConfig("field", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="name">Nome</option>
              <option value="email">E-mail</option>
              <option value="company">Empresa</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Novo valor</label>
            <input
              value={String(step.config.value ?? "")}
              onChange={(e) => updateConfig("value", e.target.value)}
              placeholder="ex: {{ultima_resposta}}"
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
            <VariablesHint />
            <p className="text-[10px] text-slate-400 mt-1">Vazio limpa o campo (exceto nome).</p>
          </div>
        </div>
      )}

      {step.type === "create_deal" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Funil<RequiredTag /></label>
            <select
              value={String(step.config.pipelineId ?? "")}
              onChange={(e) => onChange({ config: { ...step.config, pipelineId: e.target.value, stageId: "" } })}
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.pipelineId && "border-red-300")}
            >
              <option value="">Selecione...</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Etapa inicial<RequiredTag /></label>
            <select
              value={String(step.config.stageId ?? "")}
              onChange={(e) => updateConfig("stageId", e.target.value)}
              className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.stageId && "border-red-300")}
            >
              <option value="">Selecione...</option>
              {stages
                .filter((st) => st.pipelineId === step.config.pipelineId && !st.isFinal)
                .map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Título</label>
            <input
              value={String(step.config.title ?? "")}
              onChange={(e) => updateConfig("title", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
            <VariablesHint />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Valor (R$)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={Number(step.config.value) || 0}
              onChange={(e) => updateConfig("value", Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Responsável</label>
            <select
              value={String(step.config.owner ?? "conversation_assignee")}
              onChange={(e) => updateConfig("owner", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="conversation_assignee">Atendente da conversa</option>
              <option value="none">Ninguém</option>
              {members.filter((m) => m.isActive).map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={step.config.skipIfOpen !== false}
              onChange={(e) => updateConfig("skipIfOpen", e.target.checked)}
            />
            Não criar se o contato já tiver negócio aberto neste funil
          </label>
        </div>
      )}

      {step.type === "set_lead_status" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Marcar como</label>
            <select
              value={String(step.config.status ?? "won")}
              onChange={(e) => updateConfig("status", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="won">Ganho</option>
              <option value="lost">Perdido</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Funil (opcional)</label>
            <select
              value={String(step.config.pipelineId ?? "")}
              onChange={(e) => updateConfig("pipelineId", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="">Negócio aberto mais recente (qualquer funil)</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          {step.config.status === "lost" && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Motivo da perda</label>
              <input
                value={String(step.config.lostReason ?? "")}
                onChange={(e) => updateConfig("lostReason", e.target.value)}
                placeholder="ex: Sem resposta"
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
          )}
          <p className="text-[10px] text-slate-400">Move o negócio para a etapa de ganho/perda do funil.</p>
        </div>
      )}

      {step.type === "close_conversation" && (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Atendente da conversa</label>
          <select
            value={step.config.removeAssignee === true ? "remove" : "keep"}
            onChange={(e) => updateConfig("removeAssignee", e.target.value === "remove")}
            className="w-full rounded-lg border px-3 py-2 text-sm"
          >
            <option value="keep">Manter o atendente</option>
            <option value="remove">Remover o atendente</option>
          </select>
          <p className="rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
            Marca a conversa como resolvida e pausa a IA. Deixa uma nota privada na conversa com a ação e o nome da
            automação. Nenhuma mensagem é enviada ao contato.
          </p>
        </div>
      )}

      {step.type === "set_ai" && (
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Ação</label>
          <select
            value={String(step.config.mode ?? "pause")}
            onChange={(e) => updateConfig("mode", e.target.value)}
            className="w-full rounded-lg border px-3 py-2 text-sm"
          >
            <option value="pause">Pausar IA na conversa</option>
            <option value="resume">Ativar IA (devolve a conversa para a IA)</option>
          </select>
        </div>
      )}

      {step.type === "set_variable" && (() => {
        const operation = String(step.config.operation ?? "increment");
        const name = normalizeVariableName(step.config.variable);
        return (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nome da variável<RequiredTag /></label>
              <input
                type="text"
                list="automation-variable-names"
                value={String(step.config.variable ?? "")}
                onChange={(e) => updateConfig("variable", e.target.value)}
                onBlur={(e) => updateConfig("variable", normalizeVariableName(e.target.value))}
                placeholder="ex: tentativas"
                className={cn("w-full rounded-lg border px-3 py-2 text-sm", !name && "border-red-300")}
              />
              <datalist id="automation-variable-names">
                {variableNames.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
              <MissingFieldHint show={!name} message="Dê um nome à variável" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Ação</label>
              <select
                value={operation}
                onChange={(e) => updateConfig("operation", e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              >
                <option value="increment">Somar (contador +)</option>
                <option value="decrement">Subtrair (contador −)</option>
                <option value="set">Definir valor</option>
                <option value="reset">Zerar</option>
              </select>
            </div>
            {(operation === "increment" || operation === "decrement") && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Quantidade</label>
                <input
                  type="number"
                  min={1}
                  value={Number(step.config.amount) || 1}
                  onChange={(e) => updateConfig("amount", Math.max(1, Number(e.target.value) || 1))}
                  className="w-24 rounded-lg border px-3 py-2 text-sm"
                />
              </div>
            )}
            {operation === "set" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Valor</label>
                <input
                  type="text"
                  value={String(step.config.value ?? "")}
                  onChange={(e) => updateConfig("value", e.target.value)}
                  placeholder="ex: 0 ou {{ultima_resposta}}"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
                <VariablesHint />
              </div>
            )}
            <div className="rounded-lg bg-pink-50 border border-pink-200 p-3 space-y-1">
              <p className="text-xs text-pink-800">
                Vale durante esta execução do contato: o valor se mantém quando o fluxo volta a um passo anterior e
                recomeça quando o contato entra de novo na automação.
              </p>
              <p className="text-[11px] text-pink-700">
                Use numa <strong>Condição</strong> (grupo Variáveis{name ? ` → ${name}` : ""}) e nas mensagens como{" "}
                <code>{`{{var.${name || "nome"}}}`}</code>. Ex.: somar 1 a cada resposta inválida e, na Condição,
                “maior ou igual a 3” → Atribuir atendente.
              </p>
            </div>
          </div>
        );
      })()}

      {step.type === "internal_note" && (
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Texto da nota<RequiredTag /></label>
          <textarea
            value={String(step.config.text ?? "")}
            onChange={(e) => updateConfig("text", e.target.value)}
            rows={3}
            placeholder="ex: Cliente clicou em {{ultimo_botao}} — ligar até amanhã."
            className={cn("w-full rounded-lg border px-3 py-2 text-sm", !String(step.config.text ?? "").trim() && "border-red-300")}
          />
          <VariablesHint />
          <p className="text-[10px] text-slate-400 mt-1">Visível só para a equipe. Requer conversa existente.</p>
        </div>
      )}

      {step.type === "notify_user" && (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notificar<RequiredTag /></label>
            <select
              value={String(step.config.target ?? "assignee")}
              onChange={(e) => updateConfig("target", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="assignee">Responsável (conversa ou negócio)</option>
              <option value="all">Toda a equipe</option>
              {members.filter((m) => m.isActive).map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Título</label>
            <input
              value={String(step.config.title ?? "")}
              onChange={(e) => updateConfig("title", e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Mensagem</label>
            <textarea
              value={String(step.config.body ?? "")}
              onChange={(e) => updateConfig("body", e.target.value)}
              rows={2}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            />
            <VariablesHint />
          </div>
        </div>
      )}

      {step.type === "http_request" && (() => {
        const headers = asArray<{ key?: string; value?: string }>(step.config.headers);
        const setHeaders = (next: Array<{ key?: string; value?: string }>) => updateConfig("headers", next);
        const method = String(step.config.method ?? "POST");
        return (
          <div className="space-y-3">
            <div className="flex gap-2">
              <select
                value={method}
                onChange={(e) => updateConfig("method", e.target.value)}
                className="w-24 rounded-lg border px-2 py-2 text-xs"
              >
                {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <input
                value={String(step.config.url ?? "")}
                onChange={(e) => updateConfig("url", e.target.value)}
                placeholder="https://..."
                className={cn("flex-1 rounded-lg border px-3 py-2 text-xs", !/^https?:\/\/.+/i.test(String(step.config.url ?? "")) && "border-red-300")}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600">Cabeçalhos</label>
                <button
                  type="button"
                  onClick={() => setHeaders([...headers, { key: "", value: "" }])}
                  className="flex items-center gap-1 text-[11px] font-medium text-slate-700"
                >
                  <Plus className="h-3 w-3" /> Adicionar
                </button>
              </div>
              {headers.map((h, idx) => (
                <div key={idx} className="flex gap-1 mb-1">
                  <input
                    value={h.key ?? ""}
                    onChange={(e) => setHeaders(headers.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x)))}
                    placeholder="Authorization"
                    className="w-28 rounded-md border px-2 py-1 text-[11px]"
                  />
                  <input
                    value={h.value ?? ""}
                    onChange={(e) => setHeaders(headers.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))}
                    placeholder="Bearer ..."
                    className="flex-1 rounded-md border px-2 py-1 text-[11px]"
                  />
                  <button type="button" onClick={() => setHeaders(headers.filter((_, i) => i !== idx))} className="text-slate-300 hover:text-red-500">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            {method !== "GET" && method !== "DELETE" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Corpo (JSON, opcional)</label>
                <textarea
                  value={String(step.config.body ?? "")}
                  onChange={(e) => updateConfig("body", e.target.value)}
                  rows={4}
                  placeholder={'{"telefone": "{{telefone}}", "resposta": "{{ultima_resposta}}"}'}
                  className="w-full rounded-lg border px-3 py-2 font-mono text-[11px]"
                />
                <VariablesHint />
                <p className="text-[10px] text-slate-400 mt-1">Vazio envia um JSON padrão com contato, conversa e última interação.</p>
              </div>
            )}
            <p className="text-[10px] text-slate-400">
              Tempo limite de 10s. Resposta 2xx segue por <strong>Sucesso</strong>; erro, redirecionamento ou timeout por{" "}
              <strong>Falhou</strong>. O status fica disponível na condição &quot;Status do último webhook HTTP&quot;.
            </p>
          </div>
        );
      })()}

      {step.type === "start_automation" && (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Automação<RequiredTag /></label>
          <select
            value={String(step.config.automationId ?? "")}
            onChange={(e) => updateConfig("automationId", e.target.value)}
            className={cn("w-full rounded-lg border px-3 py-2 text-sm", !step.config.automationId && "border-red-300")}
          >
            <option value="">Selecione...</option>
            {automations
              .filter((a) => a.id !== currentAutomationId && a.status !== "archived")
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.status !== "active" ? " (inativa)" : ""}
                </option>
              ))}
          </select>
          <p className="text-[10px] text-slate-400">
            Inicia o contato na outra automação (precisa estar ativa) e continua este fluxo. Ignorado se o contato já estiver
            nela. Limite de 5 automações encadeadas.
          </p>
        </div>
      )}

      {step.type === "end" && (
        <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">Encerra a automação para o contato neste ponto.</p>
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

function StepPalette({ onPick }: { onPick: (type: AutomationStepType) => void }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-3">
      {PALETTE_GROUPS.map((group) => (
        <div key={group.label}>
          <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{group.label}</div>
          {group.items.map((type) => {
            const m = STEP_META[type];
            const ItemIcon = m.icon;
            return (
              <button
                key={type}
                type="button"
                onClick={() => onPick(type)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
              >
                <ItemIcon className={cn("h-3.5 w-3.5 shrink-0", m.color)} />
                {m.label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inner editor (needs ReactFlowProvider wrapper for useReactFlow)
// ---------------------------------------------------------------------------

function AutomationEditorInner({
  automation,
  channels,
  metaTemplates,
  pipelines,
  stages,
  members,
  automations,
  knownTags,
  canManageSessions = false,
  onOpenConversation,
  onRefreshState,
  onNotify,
  onBack,
}: AutomationEditorViewProps) {
  const reactFlowInstance = useReactFlow();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState<"flow" | "sessions">("flow");
  const [sessionStepFilter, setSessionStepFilter] = useState<string | null>(null);
  const [sessionSummary, setSessionSummary] = useState<{
    counts: Record<string, number>;
    stepCounts: Record<string, number>;
  } | null>(null);
  const showSessionsForStep = useCallback((nodeId: string) => {
    setSessionStepFilter(nodeId);
    setView("sessions");
  }, []);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const stepsRef = useRef<AutomationStep[]>(automation.steps);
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
    () => stepsToNodes(automation.steps, channels, onSelect, onDeleteNode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialEdges = useMemo(() => stepsToEdges(automation.steps, channels), []);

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
            outputs: getStepOutputs(d.stepType, config, channels),
            activeCount: sessionSummary?.stepCounts[n.id] ?? 0,
            onShowSessions: showSessionsForStep,
            onSelect,
            onDelete: onDeleteNode,
          },
        };
      }),
    [nodes, selectedNodeId, onSelect, onDeleteNode, channels, sessionSummary, showSessionsForStep],
  );

  // Contadores de execução (aba e badges dos nós). Na aba "Execuções" o painel
  // já atualiza o resumo; aqui só no modo fluxo.
  useEffect(() => {
    if (view !== "flow" || automation.status === "draft") return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await apiClient.listAutomationSessions(automation.id, { status: "active", pageSize: 1 });
        if (!cancelled) setSessionSummary({ counts: res.counts, stepCounts: res.stepCounts });
      } catch {
        /* contadores são informativos */
      }
    };
    void refresh();
    const t = setInterval(refresh, 20_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [view, automation.id, automation.status]);

  const stepLabel = useCallback(
    (stepId: string | null, stepType?: string) => {
      const node = stepId ? nodes.find((n) => n.id === stepId) : undefined;
      if (node) {
        const d = node.data as StepNodeData;
        return d.label || STEP_META[d.stepType]?.label || "Etapa";
      }
      const meta = stepType ? STEP_META[stepType as AutomationStepType] : undefined;
      return meta ? `${meta.label} (removida)` : "Etapa removida";
    },
    [nodes],
  );
  const handleSessionSummary = useCallback(
    (summary: { counts: Record<string, number>; stepCounts: Record<string, number> }) => setSessionSummary(summary),
    [],
  );
  const activeSessions = (sessionSummary?.counts.running ?? 0) + (sessionSummary?.counts.waiting ?? 0);

  const outputsFor = useCallback(
    (nodeId: string): StepOutput[] => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return [];
      const d = node.data as StepNodeData;
      const config = stepsRef.current.find((s) => s.id === nodeId)?.config ?? d.config;
      return getStepOutputs(d.stepType, config, channels);
    },
    [nodes, channels],
  );

  /** Liga uma saída a um passo; cada saída tem no máximo uma ligação. */
  const connectOutput = useCallback(
    (source: string, sourceHandle: string | null | undefined, target: string) => {
      if (source === target) return;
      const handle = sourceHandle ?? "next";
      const output = outputsFor(source).find((o) => o.handle === handle);
      setEdges((eds) => [
        ...eds.filter((e) => !(e.source === source && (e.sourceHandle ?? "next") === handle)),
        makeEdge(source, handle, target, output),
      ]);
      setDirty(true);
    },
    [outputsFor, setEdges],
  );

  // --- Manual connect (drag handle to existing node) ---
  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      connectOutput(connection.source, connection.sourceHandle, connection.target);
    },
    [connectOutput],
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
    (type: AutomationStepType) => {
      if (!ctxMenu) return;
      const id = makeId();
      const flowPos = reactFlowInstance.screenToFlowPosition({ x: ctxMenu.x, y: ctxMenu.y });

      const newStep: AutomationStep = {
        id,
        automationId: automation.id,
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
          outputs: getStepOutputs(type, newStep.config, channels),
          onSelect,
          onDelete: onDeleteNode,
        },
      };
      setNodes((nds) => [...nds, newNode]);

      // Auto-connect from the source that started the drag
      connectOutput(ctxMenu.sourceId, ctxMenu.sourceHandle, id);

      setSelectedNodeId(id);
      setCtxMenu(null);
      pendingConnectionRef.current = null;
      setDirty(true);
    },
    [ctxMenu, reactFlowInstance, nodes, automation.id, setNodes, connectOutput, onSelect, onDeleteNode, channels],
  );

  // --- Palette add (no auto-connect, free placement) ---
  const handleAddStep = useCallback(
    (type: AutomationStepType) => {
      const id = makeId();
      const maxX = nodes.reduce((max, n) => Math.max(max, n.position.x), 0);
      const avgY = nodes.length > 0 ? nodes.reduce((sum, n) => sum + n.position.y, 0) / nodes.length : 200;

      const newStep: AutomationStep = {
        id,
        automationId: automation.id,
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
          outputs: getStepOutputs(type, newStep.config, channels),
          onSelect,
          onDelete: onDeleteNode,
        },
      };
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(id);
      setDirty(true);
    },
    [nodes, automation.id, setNodes, onSelect, onDeleteNode, channels],
  );

  // Variáveis definidas nos nós "Variável" — oferecidas nas Condições.
  const variableNames = useMemo(
    () =>
      Array.from(
        new Set(
          nodes
            .filter((n) => (n.data as StepNodeData).stepType === "set_variable")
            .map((n) => normalizeVariableName((n.data as StepNodeData).config?.variable))
            .filter(Boolean),
        ),
      ).sort(),
    [nodes],
  );

  const handleStepChange = useCallback(
    (patch: Partial<AutomationStep>) => {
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
      // Saídas dependem da configuração: remove ligações de saídas que deixaram de
      // existir (ex.: botão removido) e atualiza os rótulos das demais.
      if (patch.config) {
        const node = nodes.find((n) => n.id === selectedNodeId);
        const stepType = node ? (node.data as StepNodeData).stepType : null;
        if (stepType) {
          const outputs = new Map(
            getStepOutputs(stepType, patch.config, channels).map((o) => [o.handle, o]),
          );
          setEdges((eds) =>
            eds
              .filter((e) => e.source !== selectedNodeId || outputs.has(e.sourceHandle ?? "next"))
              .map((e) =>
                e.source === selectedNodeId
                  ? makeEdge(e.source, e.sourceHandle ?? "next", e.target, outputs.get(e.sourceHandle ?? "next"))
                  : e,
              ),
          );
        }
      }
      setDirty(true);
    },
    [selectedNodeId, setNodes, setEdges, nodes, channels],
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
      automationId: automation.id,
      type: data.stepType,
      label: data.label,
      position: 0,
      positionX: Math.round(node.position.x),
      positionY: Math.round(node.position.y),
      config: data.config,
      nextStepId: null,
      branches: [],
    } as AutomationStep;
  }, [selectedNodeId, nodes, automation.id]);

  const handleSave = useCallback(async (silent = false) => {
    setSaving(true);
    try {
      const steps = nodesToSteps(nodes, edges, stepsRef.current, channels);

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
      const saved = await apiClient.saveAutomationSteps(automation.id, payload);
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
        console.warn("[automation auto-save]", msg);
      } else if (isValidation) {
        onNotify("Erro ao salvar: dados inválidos. Verifique se todas as etapas estão preenchidas corretamente.");
      } else {
        onNotify(`Erro ao salvar: ${msg}`);
      }
    } finally {
      setSaving(false);
    }
  }, [nodes, edges, automation.id, onRefreshState, onNotify, channels]);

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

  async function handleToggleStatus() {
    const activating = automation.status !== "active";
    setTogglingStatus(true);
    try {
      if (activating) {
        // Salva o fluxo antes de ativar para que a audiência entre na versão atual.
        if (dirty) await handleSave(false);
        if (stepsRef.current.length === 0) {
          onNotify("Adicione etapas ao fluxo antes de ativar.");
          return;
        }
        // Valida pela configuração atual (stepsRef), não pelo data dos nós: o
        // missingFields guardado no nó é o do momento em que ele foi criado/carregado.
        const incomplete = stepsRef.current.filter((s) => getStepMissingFields(s.type, s.config).length > 0);
        if (incomplete.length > 0) {
          onNotify(`Complete as ${incomplete.length} etapa(s) destacadas antes de ativar.`);
          return;
        }
      }
      const res = await apiClient.updateAutomation(automation.id, { status: activating ? "active" : "paused" });
      await onRefreshState();
      if (!activating) onNotify("Automação pausada — os contatos ficam parados até reativar");
      else if (res?.warning) onNotify(`Automação ativada. ${res.warning}`);
      else if (res?.enrolled != null) onNotify(`Automação ativada — ${res.enrolled} contato(s) entraram no fluxo`);
      else onNotify("Automação ativada — aguardando o gatilho");
    } catch (err) {
      onNotify(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTogglingStatus(false);
    }
  }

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
            <h1 className="text-base font-semibold text-slate-800">{automation.name}</h1>
            {automation.description && (
              <p className="text-xs text-slate-400">{automation.description}</p>
            )}
          </div>
          <div className="ml-2 flex rounded-lg bg-slate-100 p-0.5">
            {([
              { key: "flow", label: "Fluxo" },
              { key: "sessions", label: "Execuções" },
            ] as const).map((t) => (
              <button
                key={t.key}
                onClick={() => {
                  setView(t.key);
                  if (t.key === "flow") setSessionStepFilter(null);
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  view === t.key ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700",
                )}
              >
                {t.label}
                {t.key === "sessions" && activeSessions > 0 && (
                  <span className="rounded-full bg-blue-100 px-1.5 text-[10px] font-semibold text-blue-700">
                    {activeSessions}
                  </span>
                )}
              </button>
            ))}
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
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSettingsOpen(true)}
            title={describeAudience(automation.audience)}
            className="flex max-w-[320px] items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50"
          >
            <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="truncate">
              <strong className="font-medium text-slate-700">
                {TRIGGER_META[automation.triggerType]?.label ?? automation.triggerType}
              </strong>
              {" · "}
              {describeAudience(automation.audience)}
            </span>
          </button>
          {automation.status !== "archived" && (
            <button
              onClick={handleToggleStatus}
              disabled={togglingStatus}
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-50",
                automation.status === "active"
                  ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
                  : "border-green-200 bg-green-50 text-green-700 hover:bg-green-100",
              )}
            >
              {automation.status === "active" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {automation.status === "active" ? "Pausar" : "Ativar"}
            </button>
          )}
          <button
            onClick={() => handleSave(false)}
            disabled={saving || !dirty}
            className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar
          </button>
        </div>
      </div>
      {settingsOpen && (
        <AutomationSettingsDialog
          automation={automation}
          pipelines={pipelines}
          stages={stages}
          channels={channels}
          members={members}
          knownTags={knownTags}
          onClose={() => setSettingsOpen(false)}
          onSaved={onRefreshState}
          onNotify={onNotify}
        />
      )}

      {view === "sessions" && (
        <div className="flex-1 overflow-hidden">
          <AutomationSessionsPanel
            automationId={automation.id}
            steps={stepsRef.current}
            stepLabel={stepLabel}
            stepFilter={sessionStepFilter}
            onClearStepFilter={() => setSessionStepFilter(null)}
            canManage={canManageSessions}
            onOpenConversation={onOpenConversation}
            onNotify={onNotify}
            onSummary={handleSessionSummary}
          />
        </div>
      )}

      {/* Body (fica montado para preservar o canvas ao trocar de aba) */}
      <div className={cn("flex flex-1 overflow-hidden", view !== "flow" && "hidden")}>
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
              setPaletteOpen(false);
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

          {/* Adicionar etapa — menu agrupado */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20">
            <button
              type="button"
              onClick={() => setPaletteOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg backdrop-blur-sm hover:bg-slate-50"
            >
              <Plus className="h-4 w-4 text-green-600" />
              Adicionar etapa
              <ChevronDown className={cn("h-3.5 w-3.5 text-slate-400 transition-transform", paletteOpen && "rotate-180")} />
            </button>
            {paletteOpen && (
              <div className="absolute left-1/2 top-full mt-2 -translate-x-1/2 w-[560px] max-w-[calc(100vw-4rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                <StepPalette
                  onPick={(type) => {
                    handleAddStep(type);
                    setPaletteOpen(false);
                  }}
                />
              </div>
            )}
          </div>

          {/* Context menu — appears when dragging a handle to empty canvas */}
          {ctxMenu && (
            <div
              className="absolute z-50 w-[420px] max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
              style={{ left: ctxMenu.x, top: ctxMenu.y }}
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Criar etapa</span>
                <button type="button" onClick={() => setCtxMenu(null)} className="text-slate-300 hover:text-slate-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <StepPalette onPick={createNodeFromMenu} />
            </div>
          )}

          {/* Empty state */}
          {nodes.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className="rounded-2xl bg-white/90 border border-slate-200 p-8 shadow-sm text-center pointer-events-auto">
                <Zap className="mx-auto h-10 w-10 text-slate-300 mb-3" />
                <p className="text-sm font-medium text-slate-600">Fluxo vazio</p>
                <p className="text-xs text-slate-400 mt-1 mb-4">
                  Use o botão "Adicionar etapa" acima ou arraste de uma saída para o canvas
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
              automations={automations}
              currentAutomationId={automation.id}
              variableNames={variableNames}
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

export function AutomationEditorView(props: AutomationEditorViewProps) {
  return (
    <ReactFlowProvider>
      <AutomationEditorInner {...props} />
    </ReactFlowProvider>
  );
}
