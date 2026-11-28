export type UserRole = "developer" | "admin" | "manager" | "agent" | "viewer";
export type PresenceStatus = "online" | "busy" | "offline";

/**
 * Eventos do canal de presença em tempo real (serviço socket.io separado).
 * Mantenha coerente com `presence-service/src/types.ts`.
 */
export interface PresenceUpdateEvent {
  userId: string;
  online: boolean;
}
export interface PresenceSnapshotEvent {
  onlineUserIds: string[];
}

/**
 * Notificação em tempo real (REALTIME-NOTIFICATIONS). Espelha
 * `presence-service/src/types.ts` (`NotificationEvent`). Mantenha os dois lados
 * coerentes.
 */
export type NotificationType = "assignment" | "no_human_response";

export interface NotificationEvent {
  id: string;
  type: NotificationType;
  conversationId: string | null;
  contactId: string | null;
  title: string;
  body: string;
  /** ISO timestamp. */
  createdAt: string;
}

/** Item persistido (inclui estado de leitura), vindo de `GET /notifications`. */
export interface NotificationItem extends NotificationEvent {
  read: boolean;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
}
export type RoutingMode = "round_robin" | "manual_queue" | "ai_first";
export type ChannelProvider = "evolution" | "meta_cloud";
export type ChannelStatus = "connected" | "scan_qr" | "disconnected" | "error";
export type TemplateStatus = "APPROVED" | "PENDING" | "REJECTED";
export type TemplateCategory = "UTILITY" | "MARKETING" | "AUTHENTICATION";
export type ConversationStatus = "new_request" | "open" | "resolved";
export type AssigneeKind = "user" | "ai" | null;
export type MessageDirection = "inbound" | "outbound" | "internal_note" | "system";
export type MessageType =
  | "text"
  | "template"
  | "invoice"
  | "location"
  | "audio"
  | "image"
  | "document";
export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";
export type AssignmentReason =
  | "claim"
  | "transfer"
  | "release"
  | "routing"
  | "handoff"
  | "inatividade_finalizada"
  | "inatividade_handoff"
  | "finalizado_humano";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  niche: string;
  routingMode: RoutingMode;
  /**
   * Canal padrão da org (persistido em `settings.defaultChannelId` no backend):
   * usado para novas conversas iniciadas pelo sistema e como pré-seleção nos
   * disparos. Não filtra o Inbox. `null` quando não definido.
   */
  defaultChannelId: string | null;
  vocabulary: {
    lead: string;
    won: string;
    lost: string;
  };
}

export interface TeamMember {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: UserRole;
  roleId: string | null;
  roleName: string;
  isActive: boolean;
  presence: PresenceStatus;
  avatarBg: string;
  avatarUrl?: string | null;
  activeChatsCount: number;
  avgResponseMinutes: number;
}

export interface PermissionDef {
  key: string;
  label: string;
  group: string;
}

export interface RoleDef {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  membersCount: number;
}

export interface EvolutionAntiBanConfig {
  throttleMinMs: number;
  throttleMaxMs: number;
  dailyCap: number;
  sentToday: number;
  warmupEnabled: boolean;
  businessHoursOnly: boolean;
  stopOptOutEnabled: boolean;
}

export interface ChannelSession {
  id: string;
  organizationId: string;
  provider: ChannelProvider;
  displayName: string;
  phoneNumber: string;
  status: ChannelStatus;
  /**
   * Estado operacional (ativo/inativo), independente do `status` de CONEXÃO.
   * Canal inativo não inicia novas conversas nem entra como opção de disparo.
   */
  isActive: boolean;
  webhookPathToken: string;
  aiEnabledByDefault: boolean;
  evolutionBaseUrl?: string;
  evolutionInstanceName?: string;
  evolutionApiKey?: string;
  evolutionWebhookSecret?: string;
  evolutionWebhookSecretSet?: boolean;
  evolutionWebhookSecretExpiresAt?: string | null;
  antiBan?: EvolutionAntiBanConfig;
  metaWabaId?: string;
  metaPhoneNumberId?: string;
  metaAccessToken?: string;
  metaAppSecret?: string;
  metaVerifyToken?: string;
  webhookRegistered?: boolean;
}

export interface MetaTemplate {
  id: string;
  organizationId: string;
  channelSessionId: string;
  name: string;
  language: string;
  category: TemplateCategory;
  status: TemplateStatus;
  headerText?: string;
  bodyText: string;
  footerText?: string;
  metaTemplateId?: string;
  variablesCount: number;
}

export interface ChannelCapabilities {
  provider: ChannelProvider;
  label: string;
  freeformOutsideWindow: boolean;
  requiresTemplates: boolean;
  canManageTemplates: boolean;
  banRisk: boolean;
  minIntervalMs: number | null;
  voiceNote: "server-convert" | "opus-only";
  groups: "full" | "limited";
  costPerMessage: boolean;
  canEditSentMessage: boolean;
}

export interface Conversation {
  id: string;
  organizationId: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  contactCompany: string;
  avatarBg: string;
  avatarUrl?: string | null;
  channelSessionId: string;
  provider: ChannelProvider;
  status: ConversationStatus;
  assigneeKind: AssigneeKind;
  assignedToUserId: string | null;
  aiPaused: boolean;
  unreadCount: number;
  responseTimeMinutes: number;
  minutesSinceLastMsg: number;
  metaWindowExpiresAt: string | null;
  lastMessagePreview: string;
  lastMessageTime: string;
  tags: string[];
  deletedAt?: string | null;
  deletedByUserId?: string | null;
  deletedByName?: string | null;
}

export interface AiTurnTrace {
  provider: string;
  model: string;
  ragSourcesUsed: string[];
  mcpToolsCalled: Array<{ tool: string; summary: string }>;
  handoffTriggered: boolean;
  handoffTriggerCode?:
    | "G1_EXPLICIT_HUMAN"
    | "G3_LOW_RAG"
    | "G4_STAGE_REQUIRES_HUMAN"
    | "G5_LOW_CONFIDENCE"
    | "G6_BLOCKED_TOPIC";
  guardrailsPassed: boolean;
  ragTopScore?: number;
  latencyMs: number;
}

export type NoAnswerBehavior = "handoff" | "safe_reply" | "silent";

export interface AiGuardrails {
  groundingStrict: boolean;
  minRelevanceScore: number;
  noAnswerBehavior: NoAnswerBehavior;
  fallbackMessage: string;
  blockedTopics: string[];
}

export const DEFAULT_AI_GUARDRAILS: AiGuardrails = {
  groundingStrict: true,
  minRelevanceScore: 0.42,
  noAnswerBehavior: "handoff",
  fallbackMessage:
    "Não tenho essa informação por aqui, mas já vou chamar um atendente da equipe para te ajudar.",
  blockedTopics: [],
};

export interface Message {
  id: string;
  organizationId: string;
  conversationId: string;
  direction: MessageDirection;
  senderKind: "contact" | "agent" | "ai" | "system";
  senderName: string;
  messageType: MessageType;
  body: string;
  timestampLabel: string;
  deliveryStatus: DeliveryStatus;
  metadata?: {
    templateName?: string;
    templateLanguage?: string;
    templateVariables?: string[];
    invoiceAmountCents?: number;
    invoiceCode?: string;
    invoiceStatus?: "Aguardando pagamento" | "Pago";
    locationAddress?: string;
    locationLatitude?: number;
    locationLongitude?: number;
    locationName?: string;
    mediaUrl?: string;
    mediaType?: "image" | "document";
    mediaFileName?: string;
    mediaCaption?: string;
    aiTrace?: AiTurnTrace;
    // Áudio transcrito (igual à visualização do WhatsApp)
    audioTranscript?: string;
    audioDurationSeconds?: number;
    transcriptionStatus?: "processing" | "done" | "error" | "skipped";
    transcriptionError?: string;
    audioUrl?: string;
  };
  deletedAt?: string | null;
  deletedByUserId?: string | null;
  deletedByName?: string | null;
}

export interface AssignmentEvent {
  id: string;
  organizationId: string;
  conversationId: string;
  fromName: string;
  toName: string;
  changedByName: string;
  reason: AssignmentReason;
  timestampLabel: string;
}

export interface Pipeline {
  id: string;
  organizationId: string;
  name: string;
  objective: string | null;
  isDefault: boolean;
}

export interface Stage {
  id: string;
  organizationId: string;
  pipelineId: string;
  name: string;
  position: number;
  color: string;
  winProbability: number;
  isWon: boolean;
  isLost: boolean;
  requiresHuman: boolean;
  isEntryStage: boolean;
  requiredFields: string[];
}

export interface LeadTask {
  id: string;
  title: string;
  done: boolean;
  dueDate: string;
}

export interface Lead {
  id: string;
  organizationId: string;
  pipelineId: string;
  stageId: string;
  conversationId: string | null;
  contactName: string;
  contactPhone: string;
  company: string;
  title: string;
  valueCents: number;
  ownerUserId: string | null;
  ownerKind: AssigneeKind;
  tags: string[];
  lostReason?: string;
  notes: string;
  tasks: LeadTask[];
  createdAtLabel: string;
  deletedAt?: string | null;
  deletedByUserId?: string | null;
  deletedByName?: string | null;
}

export interface AiAgentConfig {
  id: string;
  organizationId: string;
  name: string;
  provider: "openai" | "anthropic" | "google" | "openrouter";
  model: string;
  apiKey?: string;
  systemPrompt: string;
  temperature: number;
  isActive: boolean;
  handoffRules: {
    explicitHumanRequest: boolean;
    lowRagConfidenceHandoff: boolean;
    stageRequiresHuman: boolean;
  };
  guardrails: AiGuardrails;
  mcpToolsEnabled: string[];
  monthlyBudgetCents: number;
  spentCents: number;
  /** Funil onde a IA atua. A IA só é acionada para leads neste funil. */
  defaultPipelineId: string | null;
  /** Política de finalização por inatividade do cliente. */
  inactivityPolicy: InactivityPolicy;
}

/** Ação tomada quando o cliente fica em silêncio além do tempo configurado. */
export type InactivityAction = "handoff" | "close";

/** Política de finalização por inatividade, configurada por agente. */
export interface InactivityPolicy {
  enabled: boolean;
  /** Minutos de silêncio até acionar. Faixa válida: 10..1440. */
  timeoutMinutes: number;
  onTimeout: InactivityAction;
  /** Mensagem de encerramento (modo close). Vazio = usa o texto padrão. */
  closingMessage: string;
}

/** Limites da política de inatividade (validados também no backend). */
export const INACTIVITY_TIMEOUT_MIN = 10;
export const INACTIVITY_TIMEOUT_MAX = 1440;

/** Texto padrão usado quando `closingMessage` está vazio. */
export const DEFAULT_INACTIVITY_CLOSING_MESSAGE =
  "Como não tivemos retorno por aqui, estou encerrando este atendimento. Qualquer coisa, é só chamar que retomamos.";

export const DEFAULT_INACTIVITY_POLICY: InactivityPolicy = {
  enabled: false,
  timeoutMinutes: 60,
  onTimeout: "handoff",
  closingMessage: "",
};

export interface KnowledgeSource {
  id: string;
  organizationId: string;
  title: string;
  sourceType: "faq" | "pdf" | "policy" | "catalog";
  content: string;
  chunksCount: number;
  indexed?: boolean;
  updatedAtLabel: string;
}

export interface QuickReply {
  id: string;
  organizationId: string;
  shortcut: string;
  title: string;
  body: string;
}

export interface BroadcastRecipientItem {
  name: string;
  phone: string;
  status:
    | "sent"
    | "saved_only"
    | "skipped_optout"
    | "skipped_daily_cap"
    | "skipped_business_hours"
    | "failed";
  detail: string;
  delayAppliedMs?: number;
  conversationId?: string;
}

export interface BroadcastStats {
  total: number;
  sent: number;
  skippedOptOut: number;
  skippedDailyCap: number;
  skippedBusinessHours: number;
  failed: number;
  avgDelayMs: number;
}

export interface BroadcastCampaign {
  id: string;
  organizationId: string;
  channelSessionId: string;
  provider: ChannelProvider;
  name: string;
  status: "completed" | "paused_antiban" | "failed";
  messageType: "text" | "template";
  bodyText: string;
  templateId?: string;
  templateName?: string;
  templateVariables: string[];
  recipients: BroadcastRecipientItem[];
  stats: BroadcastStats;
  antiBanSnapshot?: EvolutionAntiBanConfig;
  createdAtLabel: string;
}

export interface TenantStateResponse {
  dbMode: "postgres";
  organizations: Organization[];
  activeOrganization: Organization;
  currentUser?: TeamMember;
  members: TeamMember[];
  roles: RoleDef[];
  permissionCatalog: PermissionDef[];
  currentUserPermissions: string[];
  channels: ChannelSession[];
  metaTemplates: MetaTemplate[];
  conversations: Conversation[];
  messages: Message[];
  assignmentEvents: AssignmentEvent[];
  pipelines: Pipeline[];
  stages: Stage[];
  leads: Lead[];
  aiAgent: AiAgentConfig | null;
  knowledgeSources: KnowledgeSource[];
  quickReplies: QuickReply[];
  broadcastCampaigns: BroadcastCampaign[];
}

export interface DashboardSummary {
  canViewFinancials: boolean;
  roleSlug: string;
  myMetrics: {
    myAssignedConversationsCount: number;
    myResolvedConversationsCount: number;
    unassignedQueueCount: number;
    myOpenLeadsCount: number;
    myWonLeadsCount: number;
    onlineAgentsCount: number;
  };
  kpis: {
    pipelineValueCents: number | null;
    wonValueCents: number | null;
    totalLeadsCount: number;
    openLeadsCount: number;
    wonLeadsCount: number;
    lostLeadsCount: number;
    winRatePercent: number;
    avgResponseFormatted: string;
    avgResponseMinutes: number;
    openConversationsCount: number;
    newRequestsCount: number;
    resolvedConversationsCount: number;
    aiActiveConversationsCount: number;
  };
  dailyActivity: Array<{
    date: string;
    label: string;
    inboundMessages: number;
    outboundMessages: number;
    newLeads: number;
    broadcastSent: number;
  }>;
  channelBreakdown: {
    totalMessages: number;
    evolutionMessages: number;
    metaCloudMessages: number;
    aiMessages: number;
    evolutionDailySent: number;
    evolutionDailyCap: number;
  };
  stageBreakdown: Array<{
    id: string;
    name: string;
    color: string;
    leadsCount: number;
    valueCents: number | null;
  }>;
  recentDeals: Array<{
    id: string;
    code: string;
    title: string;
    contactName: string;
    contactPhone: string;
    company: string;
    provider: ChannelProvider | null;
    stageName: string;
    stageColor: string;
    valueCents: number | null;
    status: "won" | "lost" | "open";
    createdAtLabel: string;
    conversationId: string | null;
  }>;
}

export interface AgentTurnResult {
  replyText: string;
  shouldHandoff: boolean;
  handoffReason?: string;
  suppressReply?: boolean;
  smallTalk?: boolean;
  moveToStageId?: string;
  moveToStageName?: string;
  tagsToAdd: string[];
  trace: AiTurnTrace;
}

export interface AudioTurnResult {
  ok: boolean;
  transcript: string;
  durationSeconds: number;
  language: string | null;
  exceededAudioLimit: boolean;
  maxAudioSeconds: number;
  handoff: boolean;
  handoffReason?: string;
  replyText?: string;
  turn?: AgentTurnResult;
  error?: string;
  disabled?: boolean;
}
