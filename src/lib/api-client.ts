import type {
  DialContact,
  AgentTurnResult,
  AudioTurnResult,
  AiAgentConfig,
  BroadcastCampaign,
  ChannelProvider,
  ChannelSession,
  ConversationStatus,
  DashboardSummary,
  WhatsAppAntiBanConfig,
  CallEventPayload,
  ChannelPairingView,
  Automation,
  AutomationAudience,
  AutomationStatus,
  AutomationSession,
  AutomationSessionsPage,
  AutomationStep,
  AutomationTriggerConfig,
  AutomationTriggerType,
  KnowledgeSource,
  Lead,
  LeadTask,
  Message,
  MetaTemplate,
  Organization,
  Pipeline,
  QuickReply,
  RoleDef,
  Stage,
  TeamMember,
  TemplateStatus,
  TenantStateResponse,
  UserRole,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

const TOKEN_STORAGE_KEY = "crm_orbit_token";

export interface AuthSession {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  activeOrganization: Organization;
  organizations: Organization[];
}

export interface MeResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  permissions: string[];
  activeOrganization: Organization;
  organizations: Organization[];
}

export class UnauthorizedError extends Error {
  status = 401;
  constructor(message = "Sessão expirada ou não autenticada.") {
    super(message);
  }
}

/** Erro HTTP da API com o status (ex.: 503 de redistribuição incompleta). */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Resultado de desativar/excluir um membro: redistribuição concluída (200),
 * parada porque o membro voltou a ficar ativo no meio (200, "stopped") ou ainda
 * em andamento em segundo plano (202).
 */
export interface MemberRedistributionResult {
  redistribution?:
    | { status: "done" }
    | { status: "stopped" }
    | { status: "in_progress"; pendingConversations: number };
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const json = (await res.json()) as { ok: boolean; data?: T; error?: string };
  if (
    res.status === 401 ||
    /Acesso bloqueado a esta organiza|Sess[aã]o expirada|organiza[cç][aã]o recriada/i.test(
      json.error ?? "",
    )
  ) {
    clearStoredToken();
    throw new UnauthorizedError(json.error ?? "Sessão expirada.");
  }
  if (!res.ok || !json.ok) {
    throw new ApiError(json.error ?? `HTTP ${res.status}`, res.status);
  }
  return json.data as T;
}

export interface StageInput {
  name: string;
  color: string;
  requiresHuman: boolean;
  /** A IA pode mover o card para esta etapa (só etapas comuns, só para frente). */
  aiCanMove: boolean;
  /** Campos do card exigidos para entrar na etapa: value | company | phone | owner. */
  requiredFields: string[];
  isWon: boolean;
  isLost: boolean;
  isFinal: boolean;
  requireLostReason: boolean;
  lostReasons: string[];
}

export const apiClient = {
  getHealth(): Promise<{
    ok: boolean;
    service: string;
    postgres?: { connected: boolean; dbMode: string; detail: string };
  }> {
    return fetch(`${API_BASE_URL}/health`, { cache: "no-store" }).then((r) => r.json());
  },

  async login(email: string, password: string): Promise<AuthSession> {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const json = (await res.json()) as { ok: boolean; data?: AuthSession; error?: string };
    if (!res.ok || !json.ok || !json.data) {
      throw new Error(json.error ?? "Falha ao fazer login.");
    }
    setStoredToken(json.data.token);
    return json.data;
  },

  getMe(): Promise<MeResponse> {
    return apiRequest<MeResponse>("/auth/me");
  },

  logout(): void {
    clearStoredToken();
  },

  getState(): Promise<TenantStateResponse> {
    return apiRequest<TenantStateResponse>("/state");
  },

  getDashboard(days = 7, pipelineId?: string): Promise<DashboardSummary> {
    const params = new URLSearchParams({ days: String(days) });
    if (pipelineId) params.set("pipelineId", pipelineId);
    return apiRequest<DashboardSummary>(`/dashboard?${params}`);
  },

  updateOrganization(
    targetOrgId: string,
    patch: Partial<Pick<Organization, "routingMode">>,
  ): Promise<void> {
    return apiRequest(`/organizations/${targetOrgId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  createConversation(payload: {
    contactName: string;
    contactPhone: string;
    contactEmail?: string;
    contactCompany?: string;
    channelSessionId: string;
    initialMessage?: string;
    createLead?: boolean;
    leadTitle?: string;
    valueCents?: number;
  }): Promise<{ conversationId: string }> {
    return apiRequest<{ conversationId: string }>("/conversations", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  deleteConversation(conversationId: string): Promise<void> {
    return apiRequest(`/conversations/${conversationId}`, { method: "DELETE" });
  },

  sendMessage(
    conversationId: string,
    payload: {
      body: string;
      direction: "inbound" | "outbound" | "internal_note" | "system";
      messageType?: "text" | "template" | "invoice" | "location";
      senderKind?: "contact" | "agent" | "ai" | "system";
      senderName?: string;
      metadata?: Message["metadata"];
    },
  ): Promise<Message> {
    return apiRequest<Message>(`/conversations/${conversationId}/messages`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /**
   * Assume a conversa. `expectedAssignedToUserId`: o responsável que a tela
   * mostrava — se outra pessoa assumiu nesse meio tempo, o servidor recusa (409).
   */
  claimConversation(conversationId: string, expectedAssignedToUserId?: string | null): Promise<void> {
    return apiRequest(`/conversations/${conversationId}/claim`, {
      method: "POST",
      body: JSON.stringify(expectedAssignedToUserId !== undefined ? { expectedAssignedToUserId } : {}),
    });
  },

  transferConversation(
    conversationId: string,
    targetUserId: string | null,
    kind: "user" | "ai",
  ): Promise<void> {
    return apiRequest(`/conversations/${conversationId}/transfer`, {
      method: "POST",
      body: JSON.stringify({ targetUserId, kind }),
    });
  },

  patchConversation(
    conversationId: string,
    patch: { status?: ConversationStatus; aiPaused?: boolean; tags?: string[] },
  ): Promise<void> {
    return apiRequest(`/conversations/${conversationId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  createQuickReply(payload: { shortcut: string; title: string; body: string }): Promise<QuickReply> {
    return apiRequest<QuickReply>("/quick-replies", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  deleteQuickReply(id: string): Promise<void> {
    return apiRequest(`/quick-replies/${id}`, { method: "DELETE" });
  },

  createPipeline(name: string): Promise<Pipeline> {
    return apiRequest<Pipeline>("/pipelines", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },

  deletePipeline(pipelineId: string): Promise<void> {
    return apiRequest(`/pipelines/${pipelineId}`, { method: "DELETE" });
  },

  updatePipeline(pipelineId: string, patch: { name: string }): Promise<void> {
    return apiRequest(`/pipelines/${pipelineId}`, { method: "PATCH", body: JSON.stringify(patch) });
  },

  /** Nova ordem das etapas (só etapas sem cards mudam de posição; finalização por último). */
  reorderStages(pipelineId: string, stageIds: string[]): Promise<void> {
    return apiRequest(`/pipelines/${pipelineId}/stages/order`, {
      method: "PUT",
      body: JSON.stringify({ stageIds }),
    });
  },

  createStage(payload: StageInput & { pipelineId: string }): Promise<Stage> {
    return apiRequest<Stage>("/stages", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateStage(stageId: string, patch: Partial<StageInput>): Promise<void> {
    return apiRequest(`/stages/${stageId}`, { method: "PATCH", body: JSON.stringify(patch) });
  },

  deleteStage(stageId: string): Promise<void> {
    return apiRequest(`/stages/${stageId}`, { method: "DELETE" });
  },

  createLead(payload: {
    pipelineId: string;
    stageId: string;
    title: string;
    contactName: string;
    contactPhone: string;
    company: string;
    valueCents: number;
    ownerUserId: string | null;
  }): Promise<Lead> {
    return apiRequest<Lead>("/leads", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  moveLeadStage(
    leadId: string,
    stageId: string,
    actorName: string,
    lostReason?: string,
  ): Promise<void> {
    return apiRequest(`/leads/${leadId}/stage`, {
      method: "PATCH",
      body: JSON.stringify({ stageId, actorName, lostReason }),
    });
  },

  patchLead(
    leadId: string,
    patch: { valueCents?: number; title?: string; notes?: string; tasks?: LeadTask[] },
  ): Promise<void> {
    return apiRequest(`/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  /** Dono do card: "manual" (deixa de seguir a conversa) ou "follow" (volta a seguir). */
  setLeadOwner(
    leadId: string,
    input:
      | { mode: "manual"; ownerKind: "user" | "ai" | null; ownerUserId: string | null }
      | { mode: "follow" },
  ): Promise<void> {
    return apiRequest(`/leads/${leadId}/owner`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  deleteLead(leadId: string): Promise<void> {
    return apiRequest(`/leads/${leadId}`, { method: "DELETE" });
  },

  runAiTurn(payload: {
    userMessage: string;
    contactName: string;
    conversationId?: string;
    currentStageId?: string;
    history?: Array<{ role: "user" | "assistant"; text: string }>;
  }): Promise<AgentTurnResult> {
    return apiRequest<AgentTurnResult>("/ai/turn", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  runAiAudioTurn(payload: {
    audioBase64: string;
    mimeType?: string;
    language?: string;
    contactName: string;
    conversationId?: string;
    currentStageId?: string;
    history?: Array<{ role: "user" | "assistant"; text: string }>;
  }): Promise<AudioTurnResult> {
    return apiRequest<AudioTurnResult>("/ai/audio-turn", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAiAgent(patch: Partial<AiAgentConfig>): Promise<void> {
    return apiRequest("/ai/agent", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  addKnowledgeSource(payload: {
    title: string;
    sourceType: "faq" | "pdf" | "policy" | "catalog";
    content: string;
  }): Promise<KnowledgeSource> {
    return apiRequest<KnowledgeSource>("/ai/knowledge", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  uploadKnowledgeDocument(payload: {
    title?: string;
    fileName: string;
    mimeType?: string;
    dataBase64: string;
  }): Promise<{ source: KnowledgeSource; flaggedCount: number; flaggedLines: string[] }> {
    return apiRequest("/ai/knowledge/upload", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  deleteKnowledgeSource(id: string): Promise<void> {
    return apiRequest(`/ai/knowledge/${id}`, { method: "DELETE" });
  },

  addTeamMember(payload: {
    name: string;
    email: string;
    password: string;
    role?: UserRole;
    roleId?: string;
  }): Promise<TeamMember> {
    return apiRequest<TeamMember>("/team", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateTeamMember(
    memberId: string,
    patch: {
      role?: UserRole;
      roleId?: string;
      presence?: TeamMember["presence"];
      isActive?: boolean;
      name?: string;
      email?: string;
      password?: string;
      avatarUrl?: string | null;
    },
  ): Promise<MemberRedistributionResult | undefined> {
    return apiRequest<MemberRedistributionResult | undefined>(`/team/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  deleteTeamMember(memberId: string): Promise<MemberRedistributionResult | undefined> {
    return apiRequest<MemberRedistributionResult | undefined>(`/team/${memberId}`, { method: "DELETE" });
  },

  createRole(payload: {
    name: string;
    description?: string;
    permissions: string[];
  }): Promise<RoleDef> {
    return apiRequest<RoleDef>("/roles", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateRole(
    roleId: string,
    patch: { name?: string; description?: string; permissions?: string[] },
  ): Promise<void> {
    return apiRequest(`/roles/${roleId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  deleteRole(roleId: string): Promise<void> {
    return apiRequest(`/roles/${roleId}`, { method: "DELETE" });
  },

  createChannel(payload: { provider: ChannelProvider; displayName: string }): Promise<ChannelSession> {
    return apiRequest<ChannelSession>("/channels", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateChannel(channelId: string, patch: Partial<ChannelSession>): Promise<void> {
    return apiRequest(`/channels/${channelId}`, {
      method: "PUT",
      body: JSON.stringify(patch),
    });
  },

  deleteChannel(channelId: string): Promise<void> {
    return apiRequest(`/channels/${channelId}`, { method: "DELETE" });
  },

  disconnectChannel(channelId: string): Promise<{ status: string }> {
    return apiRequest<{ status: string }>(`/channels/${channelId}/disconnect`, {
      method: "POST",
    });
  },

  /** Conexão QR Code: inicia o pareamento (QR pelo socket ou código pelo número). */
  connectQrChannel(
    channelId: string,
    payload: { mode: "qr" | "code"; phone?: string },
  ): Promise<ChannelPairingView> {
    return apiRequest<ChannelPairingView>(`/channels/${channelId}/connect`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /** Conexão QR Code: último QR/código e estado atual (fallback do socket). */
  getQrPairing(channelId: string): Promise<ChannelPairingView> {
    return apiRequest<ChannelPairingView>(`/channels/${channelId}/qr`);
  },

  /** Ressincroniza o secret do webhook da sessão Astra (Astra + banco). */
  resyncChannelWebhook(channelId: string): Promise<{ synced: boolean }> {
    return apiRequest<{ synced: boolean }>(`/channels/${channelId}/webhook/resync`, { method: "POST" });
  },

  // ─── Ligações de voz (QR Code) ───
  startCall(conversationId: string): Promise<CallEventPayload> {
    return apiRequest<CallEventPayload>(`/conversations/${conversationId}/call`, { method: "POST" });
  },

  /** Discador: busca contatos por nome ou telefone. */
  searchDialContacts(q: string): Promise<DialContact[]> {
    return apiRequest<DialContact[]>(`/calls/contacts?q=${encodeURIComponent(q)}`);
  },

  /** Discador: liga para um número digitado (acha/cria contato e conversa). */
  dialCall(phone: string, channelId?: string): Promise<CallEventPayload> {
    return apiRequest<CallEventPayload>("/calls/dial", {
      method: "POST",
      body: JSON.stringify(channelId ? { phone, channelId } : { phone }),
    });
  },

  getActiveCalls(): Promise<CallEventPayload[]> {
    return apiRequest<CallEventPayload[]>("/calls/active");
  },

  acceptCall(callId: string): Promise<CallEventPayload> {
    return apiRequest<CallEventPayload>(`/calls/${encodeURIComponent(callId)}/accept`, { method: "POST" });
  },

  rejectCall(callId: string): Promise<void> {
    return apiRequest(`/calls/${encodeURIComponent(callId)}/reject`, { method: "POST" });
  },

  muteCall(callId: string, muted: boolean): Promise<void> {
    return apiRequest(`/calls/${encodeURIComponent(callId)}/mute`, {
      method: "POST",
      body: JSON.stringify({ muted }),
    });
  },

  /** Troca de SDP (offer do navegador → answer do servidor), via backend. */
  negotiateCallAudio(callId: string, sdpOffer: string): Promise<{ sdpAnswer: string }> {
    return apiRequest<{ sdpAnswer: string }>(`/calls/${encodeURIComponent(callId)}/webrtc`, {
      method: "POST",
      body: JSON.stringify({ sdpOffer }),
    });
  },

  /** URL do proxy WebSocket (PCM16 16kHz) no backend para fallback quando WebRTC/UDP falha. */
  getCallAudioWsUrl(callId: string): string {
    const wsBase = API_BASE_URL.replace(/^https:\/\//i, "wss://").replace(/^http:\/\//i, "ws://");
    const token = getStoredToken() ?? "";
    return `${wsBase}/calls/${encodeURIComponent(callId)}/ws?token=${encodeURIComponent(token)}`;
  },

  hangupCall(callId: string): Promise<void> {
    return apiRequest(`/calls/${encodeURIComponent(callId)}`, { method: "DELETE" });
  },

  async testChannelConnection(
    payload: { provider: "meta_cloud"; phoneNumberId: string; wabaId: string; accessToken: string },
  ): Promise<{
    ok: boolean;
    mode?: string;
    status?: string;
    message?: string;
    error?: string;
    displayName?: string;
    phoneNumber?: string;
  }> {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE_URL}/channels/test-connection`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  addMetaTemplate(
    payload: Omit<MetaTemplate, "id" | "organizationId"> & { submitToMeta?: boolean; quickReplies?: string[] },
  ): Promise<MetaTemplate & { metaSyncStatus?: string }> {
    return apiRequest<MetaTemplate & { metaSyncStatus?: string }>("/meta-templates", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateMetaTemplate(
    id: string,
    patch: { status?: TemplateStatus; headerText?: string; bodyText?: string; footerText?: string },
  ): Promise<void> {
    return apiRequest(`/meta-templates/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  syncMetaTemplates(channelSessionId: string): Promise<{ imported: number }> {
    return apiRequest<{ imported: number }>("/meta-templates/sync", {
      method: "POST",
      body: JSON.stringify({ channelSessionId }),
    });
  },

  deleteMetaTemplate(id: string): Promise<void> {
    return apiRequest(`/meta-templates/${id}`, { method: "DELETE" });
  },


  createAutomation(payload: {
    name: string;
    description?: string;
    audience?: AutomationAudience;
    triggerType?: AutomationTriggerType;
    triggerConfig?: AutomationTriggerConfig;
  }): Promise<Automation> {
    return apiRequest<Automation>("/automations", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAutomation(
    automationId: string,
    patch: {
      name?: string;
      description?: string;
      status?: AutomationStatus;
      triggerType?: AutomationTriggerType;
      triggerConfig?: AutomationTriggerConfig;
      audience?: AutomationAudience;
    },
  ): Promise<{ enrolled?: number; warning?: string } | undefined> {
    return apiRequest(`/automations/${automationId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  deleteAutomation(automationId: string): Promise<void> {
    return apiRequest(`/automations/${automationId}`, { method: "DELETE" });
  },

  saveAutomationSteps(
    automationId: string,
    steps: Array<Partial<AutomationStep> & { type: string }>,
  ): Promise<AutomationStep[]> {
    return apiRequest<AutomationStep[]>(`/automations/${automationId}/steps`, {
      method: "PUT",
      body: JSON.stringify({ steps }),
    });
  },

  listAutomationSessions(
    automationId: string,
    params: { status?: string; stepId?: string; q?: string; page?: number; pageSize?: number } = {},
  ): Promise<AutomationSessionsPage> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
    const suffix = qs.toString() ? `?${qs}` : "";
    return apiRequest<AutomationSessionsPage>(`/automations/${automationId}/sessions${suffix}`);
  },

  getAutomationSession(automationId: string, sessionId: string): Promise<AutomationSession> {
    return apiRequest<AutomationSession>(`/automations/${automationId}/sessions/${sessionId}`);
  },

  actOnAutomationSession(automationId: string, sessionId: string, action: "cancel" | "retry"): Promise<{ count: number }> {
    return apiRequest<{ count: number }>(`/automations/${automationId}/sessions/${sessionId}/${action}`, { method: "POST" });
  },

  cancelAllAutomationSessions(automationId: string): Promise<{ count: number }> {
    return apiRequest<{ count: number }>(`/automations/${automationId}/sessions/cancel-all`, { method: "POST" });
  },

  resolveAutomationAudience(
    audience: AutomationAudience,
  ): Promise<{ estimatedCount: number; sample: Array<{ name: string; phone: string }> }> {
    return apiRequest("/automations/resolve-audience", {
      method: "POST",
      body: JSON.stringify({ audience }),
    });
  },

  updateProfileAvatar(avatarUrl: string | null): Promise<void> {
    return apiRequest("/profile/avatar", {
      method: "PATCH",
      body: JSON.stringify({ avatarUrl }),
    });
  },

  updateProfileEmail(email: string): Promise<void> {
    return apiRequest("/profile/email", {
      method: "PATCH",
      body: JSON.stringify({ email }),
    });
  },

  updateProfilePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<void> {
    return apiRequest("/profile/password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  markNotificationRead(notificationId: string): Promise<void> {
    return apiRequest(`/notifications/${notificationId}/read`, { method: "PATCH" });
  },

  markAllNotificationsRead(): Promise<void> {
    return apiRequest("/notifications/mark-all-read", { method: "POST" });
  },
};
