export type UserRole = "developer" | "admin" | "manager" | "agent" | "viewer";
export type PresenceStatus = "online" | "busy" | "offline";
export type RoutingMode = "round_robin" | "manual_queue" | "ai_first";
export type ChannelProvider = "astra" | "meta_cloud";
export type ChannelStatus = "connected" | "scan_qr" | "disconnected" | "error";
export type TemplateStatus = "APPROVED" | "PENDING" | "REJECTED";
export type TemplateCategory = "UTILITY" | "MARKETING" | "AUTHENTICATION";
export type ConversationStatus = "new_request" | "open" | "resolved";
export type AssigneeKind = "user" | "ai" | null;
export type MessageDirection = "inbound" | "outbound" | "internal_note" | "system";
export type MessageType = "text" | "template" | "interactive" | "invoice" | "location" | "audio" | "call";
export type DeliveryStatus = "sent" | "delivered" | "read" | "failed";
export type AssignmentReason = "claim" | "transfer" | "release" | "routing" | "handoff";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  niche: string;
  routingMode: RoutingMode;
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
  /** Tempo médio de resposta humana (últimos 30 dias); null = sem respostas no período. */
  avgResponseMinutes: number | null;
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

export interface WhatsAppAntiBanConfig {
  throttleMinMs: number;
  throttleMaxMs: number;
  dailyCap: number;
  sentToday: number;
  warmupEnabled: boolean;
  businessHoursOnly: boolean;
  stopOptOutEnabled: boolean;
  /** Envio "humanizado" (QR Code): visto -> digitando (proporcional) -> enviar. */
  humanizeSend?: boolean;
  /** Marca a última mensagem recebida como lida (visto) antes de responder. */
  markSeen?: boolean;
  /** Milissegundos de "digitando" por caractere do texto. */
  typingMsPerChar?: number;
  /** Piso/teto da janela de "digitando" (ms). */
  typingMinMs?: number;
  typingMaxMs?: number;
}

export interface ChannelSession {
  id: string;
  organizationId: string;
  provider: ChannelProvider;
  displayName: string;
  phoneNumber: string;
  status: ChannelStatus;
  webhookPathToken: string;
  aiEnabledByDefault: boolean;
  /** Canal QR Code: já existe sessão criada no servidor de WhatsApp. */
  qrSessionCreated?: boolean;
  antiBan?: WhatsAppAntiBanConfig;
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
  buttons?: MetaTemplateButton[];
}

export interface MetaTemplateButton {
  type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "COPY_CODE" | "OTHER";
  text: string;
}

/** Clique de botão / seleção de lista recebido do WhatsApp (Meta). */
export interface MessageInteraction {
  kind: "template_button" | "button_reply" | "list_reply";
  /** id do botão interativo / da linha da lista, ou payload do botão de template. */
  id?: string;
  text: string;
  /** wamid da mensagem original em que o botão foi clicado. */
  contextExternalId?: string;
}

/** Botões / lista enviados numa mensagem interativa (Meta). */
export interface InteractivePayload {
  mode: "buttons" | "list";
  headerText?: string;
  footerText?: string;
  /** Texto do botão que abre a lista (modo list). */
  listButtonText?: string;
  options: Array<{ id: string; title: string; description?: string }>;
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
  /** Ligações de voz do WhatsApp pelo navegador. */
  voiceCalls: boolean;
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
  minutesSinceLastMsg: number;
  metaWindowExpiresAt: string | null;
  lastMessagePreview: string;
  lastMessageTime: string;
  sentimentScore: number;
  tags: string[];
}

export interface AiTurnTrace {
  provider: string;
  model: string;
  ragSourcesUsed: string[];
  mcpToolsCalled: Array<{ tool: string; summary: string }>;
  handoffTriggered: boolean;
  handoffTriggerCode?:
    | "G1_EXPLICIT_HUMAN"
    | "G2_NEGATIVE_SENTIMENT"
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
    aiTrace?: AiTurnTrace;
    /** Atendente que enviou (gravado pelo servidor; tempo de resposta por atendente). */
    senderUserId?: string;
    /** Evento da conversa registrado nesta mensagem ("resolved" = encerrada). */
    conversationEvent?: "resolved";
    // Áudio transcrito (igual à visualização do WhatsApp)
    audioTranscript?: string;
    audioDurationSeconds?: number;
    transcriptionStatus?: "processing" | "done" | "error" | "skipped";
    transcriptionError?: string;
    audioUrl?: string;
    /** Inbound: clique de botão / seleção de lista. */
    interaction?: MessageInteraction;
    /** Outbound: botões/lista de uma mensagem interativa. */
    interactive?: InteractivePayload;
    /** Mensagem enviada pelo próprio número fora do CRM (celular/WhatsApp Web). */
    sentFromPhone?: boolean;
    /** Registro de ligação de voz (messageType "call"). */
    call?: CallRecordMeta;
  };
}

/** Registro de uma ligação de voz (messages.metadata.call). */
export interface CallRecordMeta {
  callId: string;
  channelId: string;
  direction: "inbound" | "outbound";
  status: "ringing" | "calling" | "answered" | "connected" | "ended";
  outcome?: "answered" | "missed" | "rejected" | "completed" | "not_answered" | "failed";
  ownerUserId?: string | null;
  ownerName?: string | null;
  rejectedByUserId?: string | null;
  rejectedByName?: string | null;
  peerPhone: string;
  peerName?: string | null;
  video?: boolean;
  offeredAt: string;
  connectedAt?: string | null;
  endedAt?: string | null;
  durationSeconds?: number | null;
  endReason?: string | null;
}

/** Ligação como chega pelo socket / rotas de ligação (campos em whitelist). */
export interface CallEventPayload {
  callId: string;
  channelId: string;
  conversationId: string;
  direction: "inbound" | "outbound";
  status: CallRecordMeta["status"];
  outcome: CallRecordMeta["outcome"] | null;
  contactName: string;
  phone: string;
  avatarUrl: string | null;
  video: boolean;
  ownerUserId: string | null;
  ownerName: string | null;
  offeredAt: string;
  connectedAt: string | null;
  durationSeconds: number | null;
  endReason: string | null;
}

/** Resultado da busca de contatos do discador. */
export interface DialContact {
  contactId: string;
  name: string;
  phone: string;
  avatarUrl: string | null;
  /** Quem atende a conversa do contato: eu, outro atendente, a IA ou ninguém. */
  attendedBy: "me" | "other" | "ai" | null;
  attendedByName: string | null;
}

/** Estado do pareamento do canal QR Code (GET /channels/:id/qr e POST /connect). */
export interface ChannelPairingView {
  status: ChannelStatus;
  state: string | null;
  /** Conteúdo do QR (texto) — renderizado no navegador. */
  qr: string | null;
  /** Código de pareamento (8 caracteres) quando conectado por número. */
  code: string | null;
  phoneNumber: string;
  warnings: Array<{ code: string; level: string; title: string; detail: string }>;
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
  isDefault: boolean;
}

export interface Stage {
  id: string;
  organizationId: string;
  pipelineId: string;
  name: string;
  position: number;
  color: string;
  isWon: boolean;
  isLost: boolean;
  /** Etapa de finalização (uma por funil, sempre a última). Só ela conta como ganho real. */
  isFinal: boolean;
  /** Etapa de perda: exige motivo ao mover para cá. */
  requireLostReason: boolean;
  /** A IA pode mover o card para esta etapa (só para frente). */
  aiCanMove: boolean;
  /** Motivos cadastrados (além de "Outro", texto livre). */
  lostReasons: string[];
  requiresHuman: boolean;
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
  /** Dono definido à mão no Kanban: o card não segue o responsável da conversa. */
  ownerSetManually?: boolean;
  tags: string[];
  lostReason?: string;
  /** ISO — quando entrou na etapa de finalização. */
  finalizedAt?: string | null;
  notes: string;
  tasks: LeadTask[];
  createdAtLabel: string;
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
    negativeSentimentThreshold: number;
    lowRagConfidenceHandoff: boolean;
    stageRequiresHuman: boolean;
  };
  guardrails: AiGuardrails;
  mcpToolsEnabled: string[];
  monthlyBudgetCents: number;
  spentCents: number;
}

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
  antiBanSnapshot?: WhatsAppAntiBanConfig;
  createdAtLabel: string;
}

// ─── AUTOMAÇÕES ──────────────────────────────────────────

export type AutomationStatus = "draft" | "active" | "paused" | "archived";
export type AutomationTriggerType =
  | "manual"
  | "contact_created"
  | "tag_added"
  | "stage_changed"
  | "lead_created"
  | "message_received";
export type AutomationStepType =
  | "event"
  | "wait"
  | "wait_for_reply"
  | "condition"
  | "send_message"
  | "send_buttons"
  | "move_stage"
  | "add_tag"
  | "assign_user"
  | "ai_agent"
  // Etapa 2
  | "ab_split"
  | "wait_until"
  | "remove_tag"
  | "update_contact"
  | "create_deal"
  | "set_lead_status"
  | "close_conversation"
  | "set_ai"
  | "internal_note"
  | "notify_user"
  | "http_request"
  | "start_automation"
  | "set_variable"
  | "end";
export type AutomationSessionStatus = "running" | "waiting" | "completed" | "cancelled" | "error";
/** Audiência interna: todos os contatos ou contatos que atendem aos filtros. */
export type AutomationAudienceType = "all_contacts" | "filter";

/**
 * Filtros da audiência. Dentro de cada filtro, os valores escolhidos são
 * alternativos (OU); filtros diferentes se somam (E). Contatos bloqueados
 * (opt-out) nunca entram.
 */
export interface AutomationAudienceFilter {
  /** Negócio do contato em um destes funis. */
  pipelineIds?: string[];
  /** Negócio do contato em uma destas etapas. */
  stageIds?: string[];
  /** Status do negócio. */
  leadStatus?: ("open" | "won" | "lost" | "finalized")[];
  /** Responsável pelo negócio. */
  ownerUserIds?: string[];
  /** Tags (do contato ou de alguma conversa dele). */
  tags?: string[];
  /** "any" = tem alguma das tags; "all" = tem todas. */
  tagsMatch?: "any" | "all";
  /** Não tem nenhuma destas tags. */
  excludeTags?: string[];
  /** Tem conversa em um destes canais. */
  channelIds?: string[];
}

export interface AutomationAudience {
  type: AutomationAudienceType;
  filter?: AutomationAudienceFilter;
  estimatedCount?: number;
}

/**
 * Configuração do gatilho (`triggerConfig`). Listas vazias = qualquer valor.
 *  - manual            ao ativar, entra quem está na audiência (uma vez por contato)
 *  - contact_created   channelIds
 *  - tag_added         tags
 *  - stage_changed     pipelineIds, stageIds
 *  - lead_created      pipelineIds, stageIds
 *  - message_received  channelIds, keywords, matchType, onlyNewConversation
 */
export interface AutomationTriggerConfig {
  channelIds?: string[];
  tags?: string[];
  pipelineIds?: string[];
  stageIds?: string[];
  keywords?: string;
  matchType?: "contains" | "exact";
  onlyNewConversation?: boolean;
  /** "after_finish" (padrão): pode entrar de novo depois de terminar; "never": uma vez por contato. */
  reentry?: "after_finish" | "never";
}

/**
 * Saída nomeada de um passo. `handle` identifica a saída no editor e no executor:
 *  - "yes" | "no"                 condição / agente IA
 *  - "next" | "failed"            enviar mensagem (sem aguardar interação)
 *  - "btn:<id>"                   clique em botão (template ou interativo)
 *  - "replied"                    respondeu com texto livre
 *  - "read_no_reply"              leu e não interagiu (ao fim do tempo limite)
 *  - "delivered_not_read"         entregue e não lida (ao fim do tempo limite)
 *  - "not_delivered"              não entregue (ao fim do tempo limite)
 *  - "no_interaction"             sem interação (qualquer resultado acima não ligado)
 *  - "route:<id>"                 aguardar resposta: grupo de palavras-chave
 *  - "any" | "no_reply"           aguardar resposta: outra resposta / sem resposta
 *  - "rule:<id>" | "else"         condição (switch): regra que casou / caso contrário
 *  - "variant:<id>"               teste A/B
 *  - "success"                    webhook HTTP com resposta 2xx (falha usa "failed")
 */
export interface AutomationStepBranch {
  handle: string;
  label: string;
  nextStepId: string | null;
}

export interface AutomationStep {
  id: string;
  automationId: string;
  type: AutomationStepType;
  label: string;
  position: number;
  positionX: number;
  positionY: number;
  config: Record<string, unknown>;
  nextStepId: string | null;
  branches: AutomationStepBranch[];
}

export interface Automation {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  status: AutomationStatus;
  triggerType: AutomationTriggerType;
  triggerConfig: AutomationTriggerConfig;
  audience: AutomationAudience;
  steps: AutomationStep[];
  sessionsCount?: number;
  activeSessionsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationSessionLog {
  id: string;
  stepId: string | null;
  stepType: string;
  action: string;
  result: Record<string, unknown>;
  createdAt: string;
}

export interface AutomationSession {
  id: string;
  automationId: string;
  contactId: string;
  conversationId: string | null;
  currentStepId: string | null;
  status: AutomationSessionStatus;
  context: Record<string, unknown>;
  waitUntil: string | null;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
  logs?: AutomationSessionLog[];
}

export interface AppNotification {
  id: string;
  organizationId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  conversationId: string | null;
  automationId: string | null;
  read: boolean;
  createdAt: string;
}

/** Linha do painel de sessões. */
export interface AutomationSessionListItem {
  id: string;
  automationId: string;
  contactId: string;
  contactName: string;
  contactPhone: string;
  conversationId: string | null;
  currentStepId: string | null;
  status: AutomationSessionStatus;
  /** Gatilho que colocou o contato no fluxo (manual, tag_added, ...). */
  trigger: string | null;
  waitUntil: string | null;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
  lastActivityAt: string;
}

export interface AutomationSessionsPage {
  items: AutomationSessionListItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<AutomationSessionStatus, number>;
  /** Contatos ativos (em execução/aguardando) por etapa. */
  stepCounts: Record<string, number>;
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
  automations: Automation[];
  notifications: AppNotification[];
}

export interface DashboardSummary {
  canViewFinancials: boolean;
  roleSlug: string;
  pipelines: Array<{ id: string; name: string; isDefault: boolean }>;
  /** Funil exibido: o escolhido ou, na falta, o padrão. */
  selectedPipelineId: string | null;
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
    openConversationsCount: number;
    newRequestsCount: number;
    resolvedConversationsCount: number;
    aiActiveConversationsCount: number;
    averageSentimentPercent: number;
  };
  /** Performance de Chat: tempo médio de resposta humana no período. */
  chatPerformance: {
    /** team = equipe toda (visão executiva); mine = conversas do usuário. */
    scope: "team" | "mine";
    /** null = nenhuma resposta humana no período. */
    avgResponseSeconds: number | null;
    avgResponseFormatted: string | null;
    samplesCount: number;
    daily: Array<{ date: string; label: string; avgResponseSeconds: number | null }>;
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
    qrMessages: number;
    metaCloudMessages: number;
    aiMessages: number;
    qrDailySent: number;
    qrDailyCap: number;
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
    status: "finalized" | "won" | "lost" | "open";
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
  sentimentScore: number;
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
