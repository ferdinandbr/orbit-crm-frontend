"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  MessageSquare,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  AutomationSession,
  AutomationSessionListItem,
  AutomationSessionLog,
  AutomationSessionsPage,
  AutomationSessionStatus,
  AutomationStep,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { TRIGGER_META } from "./AutomationSettingsForm";

type StatusFilter = "" | "active" | AutomationSessionStatus;

const STATUS_STYLE: Record<AutomationSessionStatus, { label: string; cls: string; icon: React.ElementType }> = {
  running: { label: "Executando", cls: "bg-blue-100 text-blue-700", icon: PlayCircle },
  waiting: { label: "Aguardando", cls: "bg-amber-100 text-amber-700", icon: Clock },
  completed: { label: "Concluída", cls: "bg-green-100 text-green-700", icon: CheckCircle2 },
  cancelled: { label: "Cancelada", cls: "bg-slate-100 text-slate-600", icon: Ban },
  error: { label: "Erro", cls: "bg-red-100 text-red-700", icon: AlertTriangle },
};

const ACTION_LABEL: Record<string, string> = {
  entered: "Entrou na etapa",
  executed: "Executou",
  branch_taken: "Seguiu pela saída",
  error: "Erro",
  skipped: "Ignorado",
  cancelled: "Cancelada manualmente",
  retried: "Retomada manualmente",
};

const HANDLE_LABEL: Record<string, string> = {
  next: "Próximo",
  yes: "Sim",
  no: "Não",
  else: "Senão",
  success: "Sucesso",
  failed: "Falhou",
  replied: "Respondeu",
  read_no_reply: "Leu e não respondeu",
  delivered_not_read: "Entregue, não lida",
  not_delivered: "Não entregue",
  no_interaction: "Sem interação",
  any: "Qualquer resposta",
  no_reply: "Sem resposta",
};

const dateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "—";

function relative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  return `há ${Math.round(h / 24)} d`;
}

interface AutomationSessionsPanelProps {
  automationId: string;
  steps: AutomationStep[];
  /** Nome legível da etapa (label ou tipo). */
  stepLabel: (stepId: string | null, stepType?: string) => string;
  stepFilter: string | null;
  onClearStepFilter: () => void;
  canManage: boolean;
  onOpenConversation?: (conversationId: string) => void;
  onNotify: (msg: string) => void;
  /** Avisa o editor das contagens (badges nos nós e na aba). */
  onSummary?: (summary: Pick<AutomationSessionsPage, "counts" | "stepCounts">) => void;
}

export function AutomationSessionsPanel({
  automationId,
  steps,
  stepLabel,
  stepFilter,
  onClearStepFilter,
  canManage,
  onOpenConversation,
  onNotify,
  onSummary,
}: AutomationSessionsPanelProps) {
  const [status, setStatus] = useState<StatusFilter>("active");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AutomationSessionsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AutomationSessionListItem | null>(null);
  const [confirmCancelAll, setConfirmCancelAll] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 350);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => setPage(1), [status, debouncedQuery, stepFilter]);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await apiClient.listAutomationSessions(automationId, {
          status: status || undefined,
          stepId: stepFilter ?? undefined,
          q: debouncedQuery || undefined,
          page,
          pageSize: 50,
        });
        setData(res);
        onSummary?.({ counts: res.counts, stepCounts: res.stepCounts });
      } catch (err) {
        if (!silent) onNotify(`Erro ao carregar execuções: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setLoading(false);
      }
    },
    [automationId, status, stepFilter, debouncedQuery, page, onNotify, onSummary],
  );

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(true), 15_000);
    return () => clearInterval(t);
  }, [load]);

  const counts = data?.counts;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  async function handleCancelAll() {
    setBusy(true);
    try {
      const res = await apiClient.cancelAllAutomationSessions(automationId);
      onNotify(`${res.count} execução(ões) cancelada(s)`);
      setConfirmCancelAll(false);
      await load(true);
    } catch (err) {
      onNotify(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  const cards: Array<{ key: StatusFilter; label: string; value: number; cls: string }> = [
    { key: "active", label: "Em andamento", value: (counts?.running ?? 0) + (counts?.waiting ?? 0), cls: "text-blue-700" },
    { key: "waiting", label: "Aguardando", value: counts?.waiting ?? 0, cls: "text-amber-700" },
    { key: "completed", label: "Concluídas", value: counts?.completed ?? 0, cls: "text-green-700" },
    { key: "error", label: "Com erro", value: counts?.error ?? 0, cls: "text-red-700" },
    { key: "cancelled", label: "Canceladas", value: counts?.cancelled ?? 0, cls: "text-slate-600" },
    {
      key: "",
      label: "Total",
      value: counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0,
      cls: "text-slate-800",
    },
  ];

  return (
    <div className="flex h-full overflow-hidden">
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Resumo por status */}
        <div className="grid grid-cols-3 gap-2 border-b p-4 md:grid-cols-6">
          {cards.map((c) => (
            <button
              key={c.key || "all"}
              onClick={() => setStatus(c.key)}
              className={cn(
                "rounded-lg border p-2.5 text-left transition-colors",
                status === c.key ? "border-green-500 bg-green-50" : "border-slate-200 hover:border-slate-300",
              )}
            >
              <div className={cn("text-lg font-semibold", c.cls)}>{c.value}</div>
              <div className="text-[11px] text-slate-500">{c.label}</div>
            </button>
          ))}
        </div>

        {/* Barra de ferramentas */}
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar contato (nome ou telefone)"
              className="w-full rounded-lg border py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
          {stepFilter && (
            <span className="flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-medium text-violet-700">
              Etapa: {stepLabel(stepFilter)}
              <button onClick={onClearStepFilter} className="hover:text-violet-900">
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => void load()}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
              title="Atualiza sozinho a cada 15 segundos"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              Atualizar
            </button>
            {canManage && (counts?.running ?? 0) + (counts?.waiting ?? 0) > 0 && (
              <button
                onClick={() => setConfirmCancelAll(true)}
                className="flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50"
              >
                <Ban className="h-3.5 w-3.5" />
                Cancelar todas em andamento
              </button>
            )}
          </div>
        </div>

        {/* Tabela */}
        <div className="flex-1 overflow-y-auto">
          {loading && !data ? (
            <div className="flex justify-center py-16 text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Users className="mb-3 h-10 w-10" />
              <p className="text-sm">Nenhuma execução {status === "active" ? "em andamento" : "encontrada"}</p>
              <p className="mt-1 text-xs">Os contatos aparecem aqui quando entram no fluxo pelo gatilho.</p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Contato</th>
                  <th className="px-4 py-2 font-medium">Etapa atual</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Entrou</th>
                  <th className="px-4 py-2 font-medium">Última atividade</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => {
                  const st = STATUS_STYLE[s.status];
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelected(s)}
                      className={cn(
                        "cursor-pointer border-b border-slate-100 hover:bg-slate-50",
                        selected?.id === s.id && "bg-green-50/60",
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-700">{s.contactName}</div>
                        <div className="text-[11px] text-slate-400">{s.contactPhone}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {s.currentStepId ? stepLabel(s.currentStepId) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium", st.cls)}>
                          <st.icon className="h-3 w-3" />
                          {st.label}
                        </span>
                        {s.status === "waiting" && s.waitUntil && (
                          <div className="mt-0.5 text-[10px] text-slate-400">até {dateTime(s.waitUntil)}</div>
                        )}
                        {s.status === "error" && s.error && (
                          <div className="mt-0.5 max-w-[220px] truncate text-[10px] text-red-500" title={s.error}>
                            {s.error}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">
                        {dateTime(s.startedAt)}
                        {s.trigger && (
                          <div className="text-[10px] text-slate-400">
                            {TRIGGER_META[s.trigger as keyof typeof TRIGGER_META]?.label ?? s.trigger}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">{relative(s.lastActivityAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginação */}
        {data && data.total > data.pageSize && (
          <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-slate-500">
            <span>
              {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} de {data.total}
            </span>
            <div className="flex items-center gap-1">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span>
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {selected && (
        <SessionDetail
          automationId={automationId}
          item={selected}
          steps={steps}
          stepLabel={stepLabel}
          canManage={canManage}
          onOpenConversation={onOpenConversation}
          onNotify={onNotify}
          onClose={() => setSelected(null)}
          onChanged={async () => {
            await load(true);
          }}
        />
      )}

      {confirmCancelAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-slate-800">Cancelar todas as execuções em andamento?</h2>
            <p className="mt-2 text-sm text-slate-600">
              {(counts?.running ?? 0) + (counts?.waiting ?? 0)} contato(s) sairão do fluxo agora. Mensagens já enviadas não
              são desfeitas.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmCancelAll(false)}
                disabled={busy}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Voltar
              </button>
              <button
                onClick={handleCancelAll}
                disabled={busy}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? "Cancelando..." : "Cancelar todas"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detalhe da sessão (linha do tempo)
// ---------------------------------------------------------------------------

function describeResult(log: AutomationSessionLog, steps: AutomationStep[]): string | null {
  const r = log.result ?? {};
  if (log.action === "branch_taken" && typeof r.handle === "string") {
    const step = steps.find((s) => s.id === log.stepId);
    const branchLabel = step?.branches?.find((b) => b.handle === r.handle)?.label;
    if (branchLabel) return branchLabel;
    if (r.handle.startsWith("btn:")) return `Botão ${typeof r.text === "string" ? `"${r.text}"` : r.handle.slice(4)}`;
    if (r.handle.startsWith("rule:")) return "Regra atendida";
    if (r.handle.startsWith("route:")) return "Rota de palavra-chave";
    if (r.handle.startsWith("variant:")) return "Variante do teste A/B";
    return HANDLE_LABEL[r.handle] ?? r.handle;
  }
  if (typeof r.error === "string") return r.error;
  if (typeof r.reason === "string") {
    if (r.reason === "evento_sem_saida_ligada") return "Evento sem saída ligada — continuou aguardando";
    if (r.reason === "delivery_failed") return "Falha na entrega da mensagem";
    if (r.reason === "already_in_window") return "Já estava dentro do horário";
    return r.reason;
  }
  if (typeof r.waitUntil === "string") return `Aguardar até ${dateTime(r.waitUntil)}`;
  if (typeof r.tag === "string") return `Tag "${r.tag}"`;
  if (typeof r.by === "string") return `por ${r.by}`;
  if (typeof r.notified === "number") return `${r.notified} usuário(s) notificado(s)`;
  if (typeof r.status === "number") return `HTTP ${r.status}`;
  return null;
}

function SessionDetail({
  automationId,
  item,
  steps,
  stepLabel,
  canManage,
  onOpenConversation,
  onNotify,
  onClose,
  onChanged,
}: {
  automationId: string;
  item: AutomationSessionListItem;
  steps: AutomationStep[];
  stepLabel: (stepId: string | null, stepType?: string) => string;
  canManage: boolean;
  onOpenConversation?: (conversationId: string) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [session, setSession] = useState<AutomationSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    try {
      setSession(await apiClient.getAutomationSession(automationId, item.id));
    } catch (err) {
      onNotify(`Erro ao carregar execução: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  }, [automationId, item.id, onNotify]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  async function act(action: "cancel" | "retry") {
    setActing(true);
    try {
      await apiClient.actOnAutomationSession(automationId, item.id, action);
      onNotify(action === "cancel" ? "Execução cancelada" : "Execução retomada — a etapa com erro será repetida");
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      onNotify(`Erro: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setActing(false);
    }
  }

  const status = (session?.status ?? item.status) as AutomationSessionStatus;
  const st = STATUS_STYLE[status];
  const logs = useMemo(() => [...(session?.logs ?? [])].reverse(), [session]);

  return (
    <div className="flex w-96 flex-shrink-0 flex-col border-l bg-slate-50">
      <div className="flex items-start justify-between border-b bg-white p-4">
        <div>
          <div className="text-sm font-semibold text-slate-800">{item.contactName}</div>
          <div className="text-[11px] text-slate-400">{item.contactPhone}</div>
          <span className={cn("mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium", st.cls)}>
            <st.icon className="h-3 w-3" />
            {st.label}
          </span>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-1.5 border-b bg-white px-4 pb-3 text-[11px] text-slate-500">
        <div>
          Entrou em <strong className="text-slate-700">{dateTime(item.startedAt)}</strong>
          {item.trigger && <> por {TRIGGER_META[item.trigger as keyof typeof TRIGGER_META]?.label ?? item.trigger}</>}
        </div>
        {(session?.currentStepId ?? item.currentStepId) && (
          <div>
            Etapa atual: <strong className="text-slate-700">{stepLabel(session?.currentStepId ?? item.currentStepId)}</strong>
          </div>
        )}
        {status === "waiting" && (session?.waitUntil ?? item.waitUntil) && (
          <div>Aguardando até {dateTime(session?.waitUntil ?? item.waitUntil)}</div>
        )}
        {session?.completedAt && <div>Finalizou em {dateTime(session.completedAt)}</div>}
        {status === "error" && (session?.error ?? item.error) && (
          <div className="rounded-md bg-red-50 p-2 text-red-600">{session?.error ?? item.error}</div>
        )}
        <div className="flex flex-wrap gap-2 pt-1.5">
          {item.conversationId && onOpenConversation && (
            <button
              onClick={() => onOpenConversation(item.conversationId!)}
              className="flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
            >
              <MessageSquare className="h-3 w-3" />
              Abrir conversa
            </button>
          )}
          {canManage && (status === "running" || status === "waiting") && (
            <button
              onClick={() => act("cancel")}
              disabled={acting}
              className="flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <Ban className="h-3 w-3" />
              Cancelar execução
            </button>
          )}
          {canManage && status === "error" && (session?.currentStepId ?? item.currentStepId) && (
            <button
              onClick={() => act("retry")}
              disabled={acting}
              className="flex items-center gap-1 rounded-lg border border-green-200 px-2.5 py-1 text-[11px] text-green-700 hover:bg-green-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Tentar de novo
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <h4 className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Linha do tempo</h4>
        {loading ? (
          <Loader2 className="mx-auto h-4 w-4 animate-spin text-slate-400" />
        ) : logs.length === 0 ? (
          <p className="text-[11px] text-slate-400">Nenhum registro ainda — a etapa inicial roda no próximo ciclo (até 10 s).</p>
        ) : (
          <ol className="relative space-y-3 border-l border-slate-200 pl-4">
            {logs.map((log) => {
              const detail = describeResult(log, steps);
              const isError = log.action === "error";
              return (
                <li key={log.id} className="relative">
                  <span
                    className={cn(
                      "absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white",
                      isError ? "bg-red-500" : log.action === "branch_taken" ? "bg-violet-500" : "bg-green-500",
                    )}
                  />
                  <div className="text-[10px] text-slate-400">{dateTime(log.createdAt)}</div>
                  <div className="text-xs font-medium text-slate-700">
                    {log.stepType === "manual" ? ACTION_LABEL[log.action] ?? log.action : stepLabel(log.stepId, log.stepType)}
                  </div>
                  {log.stepType !== "manual" && (
                    <div className={cn("text-[11px]", isError ? "text-red-600" : "text-slate-500")}>
                      {ACTION_LABEL[log.action] ?? log.action}
                      {detail && <>: {detail}</>}
                    </div>
                  )}
                  {log.stepType === "manual" && detail && <div className="text-[11px] text-slate-500">{detail}</div>}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
