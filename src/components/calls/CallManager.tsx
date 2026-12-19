"use client";

// =============================================================================
// Ligações de voz (WhatsApp QR Code) — gerenciador global, montado no
// WorkspaceShell. Toca para o atendente da vez, atende/recusa, liga a partir da
// conversa ou pelo discador e conduz o áudio (WebRTC) com mudo e desligar.
// Visual: painel flutuante no canto inferior direito, no padrão do sistema,
// minimizável para uma barra compacta. O discador busca clientes por nome ou
// número; ligar cria a conversa no inbox (se não houver), já com o atendente
// e com a IA pausada (regra no backend: POST /calls/dial).
// Eventos chegam pelo socket; sem socket, um polling leve de /calls/active
// cobre o toque e o fim da ligação.
// =============================================================================

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  Bot,
  Delete,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { isRealtimeConnected, onRealtimeConnection, useRealtimeEvent } from "@/lib/realtime-socket";
import {
  CallAudioSession,
  startRingtone,
  unlockRingtone,
  type CallAudioState,
  type CallAudioStats,
} from "@/lib/webrtc-call";
import type { CallEventPayload, ChannelSession, DialContact } from "@/lib/types";
import { cn, getInitials } from "@/lib/utils";

interface CallsContextValue {
  /** Liga para o contato da conversa (botão "Ligar"). */
  startCall: (conversationId: string) => Promise<void>;
  /** Abre o discador. */
  openDialer: () => void;
  /** Há uma ligação em curso neste navegador. */
  inCall: boolean;
}

const CallsContext = createContext<CallsContextValue>({
  startCall: async () => {},
  openDialer: () => {},
  inCall: false,
});

export function useCalls(): CallsContextValue {
  return useContext(CallsContext);
}

interface ActiveCall {
  call: CallEventPayload;
  audio: CallAudioState;
  muted: boolean;
  peerMuted: boolean;
  /** Início da contagem do cronômetro (ms). */
  connectedAtMs: number | null;
  error: string | null;
  ended: boolean;
  endedLabel?: string;
}

const POLL_MS = 5000;

const KEYPAD: Array<{ key: string; sub: string }> = [
  { key: "1", sub: "" }, { key: "2", sub: "ABC" }, { key: "3", sub: "DEF" },
  { key: "4", sub: "GHI" }, { key: "5", sub: "JKL" }, { key: "6", sub: "MNO" },
  { key: "7", sub: "PQRS" }, { key: "8", sub: "TUV" }, { key: "9", sub: "WXYZ" },
  { key: "+", sub: "" }, { key: "0", sub: "" }, { key: "del", sub: "" },
];

function formatTimer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function endedLabel(call: CallEventPayload): string {
  switch (call.outcome) {
    case "answered":
    case "completed":
      return "Ligação encerrada";
    case "rejected":
      return "Ligação recusada";
    case "missed":
      return "Ligação perdida";
    case "not_answered":
      return "Não atendida";
    default:
      return "Ligação encerrada";
  }
}

export function CallProvider({
  children,
  enabled,
  currentUserId,
  notify,
  onRefresh,
  onOpenConversation,
  channels,
}: {
  children: React.ReactNode;
  /** Conexões QR Code conectadas (por onde o discador pode ligar). */
  channels: ChannelSession[];
  /** Usuário tem calls:use. */
  enabled: boolean;
  currentUserId: string;
  notify: (msg: string) => void;
  onRefresh: () => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
}) {
  const [ringing, setRinging] = useState<CallEventPayload[]>([]);
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [socketUp, setSocketUp] = useState(isRealtimeConnected());
  const [now, setNow] = useState(Date.now());
  // Painel: aberto (discador visível quando não há ligação), minimizado (barra).
  const [panelOpen, setPanelOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [dialNumber, setDialNumber] = useState("");
  const [dialChannelId, setDialChannelId] = useState<string>("");
  const [dialing, setDialing] = useState(false);
  const [silenced, setSilenced] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<DialContact[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<DialContact | null>(null);
  const [audioStats, setAudioStats] = useState<CallAudioStats | null>(null);

  // Busca de clientes do discador (debounce).
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const id = setTimeout(() => {
      apiClient
        .searchDialContacts(q)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(id);
  }, [search]);

  const sessionRef = useRef<CallAudioSession | null>(null);
  const activeRef = useRef<ActiveCall | null>(null);
  activeRef.current = active;
  const stopRingRef = useRef<(() => void) | null>(null);

  useEffect(() => onRealtimeConnection(setSocketUp), []);

  // Desbloqueio do áudio (autoplay) no primeiro gesto do usuário.
  useEffect(() => {
    const unlock = () => unlockRingtone();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // Toque sonoro enquanto houver ligação tocando e nenhuma em curso.
  useEffect(() => {
    const shouldRing = enabled && ringing.some((c) => !silenced.includes(c.callId)) && !active;
    if (shouldRing && !stopRingRef.current) stopRingRef.current = startRingtone();
    if (!shouldRing && stopRingRef.current) {
      stopRingRef.current();
      stopRingRef.current = null;
    }
  }, [enabled, ringing, silenced, active]);
  useEffect(
    () => () => {
      stopRingRef.current?.();
      sessionRef.current?.close();
    },
    [],
  );

  // Diagnóstico do áudio (transporte + bytes trafegados), a cada 2s.
  useEffect(() => {
    if (!active || active.ended) {
      setAudioStats(null);
      return;
    }
    const tick = async () => {
      const st = await sessionRef.current?.getStats();
      if (st) {
        setAudioStats(st);
        console.info("[calls] diagnóstico", st);
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 2000);
    return () => clearInterval(id);
  }, [active?.call.callId, active?.ended]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cronômetro.
  useEffect(() => {
    if (!active?.connectedAtMs || active.ended) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active?.connectedAtMs, active?.ended]);

  const removeRinging = useCallback((callId: string) => {
    setRinging((list) => list.filter((c) => c.callId !== callId));
  }, []);

  const finishActive = useCallback(
    (call: CallEventPayload | null, label?: string) => {
      sessionRef.current?.close();
      sessionRef.current = null;
      setActive((cur) => (cur ? { ...cur, ended: true, endedLabel: label ?? (call ? endedLabel(call) : "Ligação encerrada") } : cur));
      setTimeout(() => setActive((cur) => (cur?.ended ? null : cur)), 3500);
      void onRefresh();
    },
    [onRefresh],
  );

  const startAudio = useCallback(async (callId: string) => {
    sessionRef.current?.close();
    const session = new CallAudioSession((state, detail) => {
      setActive((cur) =>
        cur && cur.call.callId === callId
          ? { ...cur, audio: state, error: state === "failed" ? detail ?? "Falha no áudio." : cur.error }
          : cur,
      );
    });
    sessionRef.current = session;
    session.setMuted(activeRef.current?.muted ?? false);
    try {
      await session.start(
        async (sdpOffer) => (await apiClient.negotiateCallAudio(callId, sdpOffer)).sdpAnswer,
        apiClient.getCallAudioWsUrl(callId),
      );
    } catch (err) {
      setActive((cur) =>
        cur && cur.call.callId === callId
          ? {
              ...cur,
              audio: "failed",
              error: cur.error ?? (err instanceof Error ? err.message : "Falha ao conectar o áudio."),
            }
          : cur,
      );
    }
  }, []);

  // ─── Eventos em tempo real ───
  useRealtimeEvent<CallEventPayload>("call:incoming", (call) => {
    if (!enabled || call.direction !== "inbound" || call.video) return;
    setRinging((list) => (list.some((c) => c.callId === call.callId) ? list : [...list, call]));
    setPanelOpen(true);
    setMinimized(false);
  });
  useRealtimeEvent<CallEventPayload>("call:claimed", (call) => {
    removeRinging(call.callId);
    void onRefresh();
  });
  useRealtimeEvent<{ callId: string }>("call:rejected", (ev) => removeRinging(ev.callId));
  useRealtimeEvent<CallEventPayload>("call:status", (call) => {
    setActive((cur) =>
      cur && cur.call.callId === call.callId && call.status === "connected"
        ? { ...cur, call: { ...cur.call, ...call }, connectedAtMs: cur.connectedAtMs ?? Date.now() }
        : cur,
    );
    const cur = activeRef.current;
    if (cur && cur.call.callId === call.callId && call.status === "connected" && cur.audio === "failed") {
      void startAudio(call.callId);
    }
  });
  useRealtimeEvent<CallEventPayload>("call:ended", (call) => {
    removeRinging(call.callId);
    if (activeRef.current?.call.callId === call.callId) finishActive(call);
    else void onRefresh();
  });
  useRealtimeEvent<{ callId: string; muted: boolean }>("call:peer-mute", (ev) => {
    setActive((cur) => (cur && cur.call.callId === ev.callId ? { ...cur, peerMuted: ev.muted } : cur));
  });
  useRealtimeEvent<{ callId: string; reason: string }>("call:webrtc-failed", (ev) => {
    setActive((cur) =>
      cur && cur.call.callId === ev.callId
        ? { ...cur, error: "A conexão de áudio caiu. Verifique a rede (UDP liberado)." }
        : cur,
    );
  });

  // ─── Sincronização inicial e fallback sem socket ───
  const syncActive = useCallback(async () => {
    if (!enabled) return;
    try {
      const calls = await apiClient.getActiveCalls();
      setRinging(calls.filter((c) => c.direction === "inbound" && c.status === "ringing" && !c.video));
      const cur = activeRef.current;
      if (cur && !cur.ended && !calls.some((c) => c.callId === cur.call.callId)) {
        finishActive(null);
      } else if (!cur) {
        const mine = calls.find((c) => c.ownerUserId === currentUserId && c.status !== "ringing");
        if (mine) {
          setActive({
            call: mine,
            audio: "idle",
            muted: false,
            peerMuted: false,
            connectedAtMs: mine.connectedAt ? new Date(mine.connectedAt).getTime() : null,
            error: "Áudio desconectado (a página foi recarregada).",
            ended: false,
          });
        }
      }
    } catch {
      /* transitório */
    }
  }, [enabled, currentUserId, finishActive]);

  useEffect(() => {
    void syncActive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  useEffect(() => {
    if (!enabled || socketUp) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible" || activeRef.current) void syncActive();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [enabled, socketUp, syncActive]);

  // ─── Ações ───
  const accept = async (call: CallEventPayload) => {
    if (activeRef.current && !activeRef.current.ended) {
      notify("Encerre a ligação atual antes de atender outra.");
      return;
    }
    unlockRingtone();
    setBusy(call.callId);
    try {
      const claimed = await apiClient.acceptCall(call.callId);
      removeRinging(call.callId);
      setActive({
        call: { ...call, ...claimed },
        audio: "idle",
        muted: false,
        peerMuted: false,
        connectedAtMs: Date.now(),
        error: null,
        ended: false,
      });
      void startAudio(call.callId);
    } catch (err) {
      removeRinging(call.callId);
      notify(err instanceof Error ? err.message : "Não foi possível atender.");
    } finally {
      setBusy(null);
    }
  };

  const reject = async (call: CallEventPayload) => {
    setBusy(call.callId);
    try {
      await apiClient.rejectCall(call.callId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Não foi possível recusar.");
    } finally {
      removeRinging(call.callId);
      setBusy(null);
    }
  };

  const beginOutbound = useCallback(
    async (start: () => Promise<CallEventPayload>): Promise<boolean> => {
      if (!enabled) return false;
      if (activeRef.current && !activeRef.current.ended) {
        notify("Já existe uma ligação em andamento.");
        return false;
      }
      unlockRingtone();
      setPanelOpen(true);
      setMinimized(false);
      try {
        const call = await start();
        setActive({
          call,
          audio: "idle",
          muted: false,
          peerMuted: false,
          connectedAtMs: null,
          error: null,
          ended: false,
        });
        void startAudio(call.callId);
        void onRefresh();
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : "Não foi possível ligar.");
        return false;
      }
    },
    [enabled, notify, onRefresh, startAudio],
  );

  const startCall = useCallback(
    async (conversationId: string) => {
      await beginOutbound(() => apiClient.startCall(conversationId));
    },
    [beginOutbound],
  );

  const multiChannel = channels.length > 1;
  const dial = async () => {
    const number = dialNumber.trim();
    if (number.replace(/\D/g, "").length < 8) {
      notify("Digite um número válido, com DDD.");
      return;
    }
    if (multiChannel && !dialChannelId) {
      notify("Escolha por qual conexão ligar.");
      return;
    }
    setDialing(true);
    const ok = await beginOutbound(() => apiClient.dialCall(number, multiChannel ? dialChannelId : undefined));
    setDialing(false);
    if (ok) {
      setDialNumber("");
      setPicked(null);
      setSearch("");
    }
  };

  const pickContact = (c: DialContact) => {
    if (c.attendedBy === "other") {
      notify(`${c.name} está em atendimento com ${c.attendedByName ?? "outro atendente"}.`);
      return;
    }
    setPicked(c);
    setDialNumber(c.phone);
    setSearch("");
    setResults([]);
  };

  const openDialer = useCallback(() => {
    setPanelOpen(true);
    setMinimized(false);
  }, []);

  const toggleMute = async () => {
    const cur = activeRef.current;
    if (!cur) return;
    const next = !cur.muted;
    sessionRef.current?.setMuted(next);
    setActive({ ...cur, muted: next });
    try {
      await apiClient.muteCall(cur.call.callId, next);
    } catch {
      /* o mudo local já vale; o aviso ao contato é best-effort */
    }
  };

  const hangup = async () => {
    const cur = activeRef.current;
    if (!cur) return;
    if (cur.ended) {
      setActive(null);
      return;
    }
    try {
      await apiClient.hangupCall(cur.call.callId);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao desligar.");
    }
    finishActive(null, "Ligação encerrada");
  };

  const ctx = useMemo<CallsContextValue>(
    () => ({ startCall, openDialer, inCall: Boolean(active && !active.ended) }),
    [startCall, openDialer, active],
  );

  const statusLabel = (a: ActiveCall): string => {
    if (a.ended) return a.endedLabel ?? "Ligação encerrada";
    if (a.call.direction === "outbound" && !a.connectedAtMs) return "Chamando…";
    if (a.audio === "starting" || a.audio === "connecting") return "Conectando áudio…";
    if (a.connectedAtMs) return `Em ligação · ${formatTimer(now - a.connectedAtMs)}`;
    return "Em ligação";
  };

  const incoming = ringing.find((c) => c.callId !== active?.call.callId) ?? null;
  const extraRinging = ringing.filter((c) => c.callId !== active?.call.callId).length - 1;
  const mode: "incoming" | "active" | "dialer" = active ? "active" : incoming ? "incoming" : "dialer";
  const visible = enabled && (panelOpen || mode !== "dialer");

  // Ligação terminou (ou o toque sumiu): fecha o painel em vez de cair no discador.
  const prevModeRef = useRef(mode);
  useEffect(() => {
    if (prevModeRef.current !== "dialer" && mode === "dialer") {
      setPanelOpen(false);
      setMinimized(false);
    }
    prevModeRef.current = mode;
  }, [mode]);

  const toggleSilence = (callId: string) =>
    setSilenced((list) => (list.includes(callId) ? list.filter((id) => id !== callId) : [...list, callId]));

  const closePanel = () => {
    if (mode !== "dialer") {
      setMinimized(true);
      return;
    }
    setPanelOpen(false);
    setMinimized(false);
  };

  const headerTitle =
    mode === "incoming"
      ? `Chamada recebida${extraRinging > 0 ? ` (+${extraRinging})` : ""}`
      : mode === "active"
        ? "Chamada"
        : "Discador";

  const avatarEl = (p: { name: string; avatarUrl: string | null }, size: "lg" | "md" | "sm") => {
    const cls = size === "lg" ? "h-14 w-14 text-base" : size === "md" ? "h-9 w-9 text-xs" : "h-8 w-8 text-[11px]";
    return p.avatarUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={p.avatarUrl} alt={p.name} className={cn("flex-none rounded-full object-cover", cls)} />
    ) : (
      <div className={cn("flex flex-none items-center justify-center rounded-full bg-emerald-600 font-bold text-white", cls)}>
        {getInitials(p.name)}
      </div>
    );
  };

  const iconBtn = "rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700";
  const actionBtn =
    "inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition-colors disabled:opacity-50";

  const attendedTag = (c: DialContact) =>
    c.attendedBy === "other" ? (
      <span className="truncate text-[11px] font-semibold text-amber-600">Com {c.attendedByName}</span>
    ) : c.attendedBy === "ai" ? (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-violet-600">
        <Bot className="h-3 w-3" /> Com a IA
      </span>
    ) : c.attendedBy === "me" ? (
      <span className="text-[11px] font-semibold text-emerald-600">Seu atendimento</span>
    ) : null;

  return (
    <CallsContext.Provider value={ctx}>
      {children}

      {/* Botão flutuante do discador (painel fechado e sem ligação). */}
      {enabled && !visible && (
        <button
          type="button"
          onClick={openDialer}
          title="Discador"
          className="fixed bottom-5 right-5 z-[60] inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl transition hover:bg-emerald-700 active:scale-95"
        >
          <Phone className="h-5 w-5" />
        </button>
      )}

      {/* Barra minimizada. */}
      {visible && minimized && (
        <div
          className={cn(
            "fixed bottom-5 right-5 z-[60] flex w-[320px] items-center gap-2.5 rounded-2xl border bg-white py-2 pl-2.5 pr-2 shadow-2xl",
            mode === "incoming" ? "border-emerald-200 ring-4 ring-emerald-100" : "border-slate-200",
          )}
        >
          {mode === "dialer" ? (
            <>
              <div className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <Phone className="h-4 w-4" />
              </div>
              <button type="button" onClick={() => setMinimized(false)} className="flex-1 truncate text-left text-sm font-bold text-slate-900">
                Discador
              </button>
              <button type="button" title="Fechar" onClick={closePanel} className={iconBtn}>
                <X className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              {(() => {
                const c = mode === "incoming" ? incoming : active?.call;
                return c ? avatarEl({ name: c.contactName, avatarUrl: c.avatarUrl }, "sm") : null;
              })()}
              <button type="button" onClick={() => setMinimized(false)} className="min-w-0 flex-1 text-left" title="Expandir">
                <div className="truncate text-[13px] font-bold text-slate-900">
                  {(mode === "incoming" ? incoming : active?.call)?.contactName}
                </div>
                <div
                  className={cn(
                    "truncate text-[11px] tabular-nums",
                    mode === "incoming" ? "font-semibold text-emerald-700" : "text-slate-500",
                  )}
                >
                  {mode === "incoming" ? "Ligação recebida · tocando…" : active ? statusLabel(active) : ""}
                </div>
              </button>
              {mode === "incoming" && incoming && (
                <>
                  <button type="button" title="Recusar" disabled={busy === incoming.callId} onClick={() => void reject(incoming)}
                    className="rounded-lg bg-red-50 p-2 text-red-700 hover:bg-red-100 disabled:opacity-50">
                    <PhoneOff className="h-4 w-4" />
                  </button>
                  <button type="button" title="Atender" disabled={busy === incoming.callId} onClick={() => void accept(incoming)}
                    className="rounded-lg bg-emerald-600 p-2 text-white hover:bg-emerald-700 disabled:opacity-50">
                    {busy === incoming.callId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                  </button>
                </>
              )}
              {mode === "active" && active && !active.ended && (
                <>
                  <button type="button" title={active.muted ? "Ativar microfone" : "Mudo"} onClick={() => void toggleMute()}
                    className={cn("rounded-lg p-2", active.muted ? "bg-amber-500 text-slate-900" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                    {active.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                  <button type="button" title="Desligar" onClick={() => void hangup()} className="rounded-lg bg-red-600 p-2 text-white hover:bg-red-700">
                    <PhoneOff className="h-4 w-4" />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Painel completo. */}
      {visible && !minimized && (
        <div
          className={cn(
            "fixed bottom-5 right-5 z-[60] w-[320px] overflow-hidden rounded-2xl border bg-white shadow-2xl",
            mode === "incoming" ? "border-emerald-200 ring-4 ring-emerald-100" : "border-slate-200",
          )}
        >
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-lg",
                mode === "incoming" ? "bg-emerald-600 text-white" : mode === "active" ? "bg-slate-900 text-white" : "bg-emerald-50 text-emerald-600",
              )}
            >
              {mode === "incoming" ? <PhoneIncoming className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
            </div>
            <span className="flex-1 text-sm font-bold text-slate-900">{headerTitle}</span>
            <button type="button" title="Minimizar" onClick={() => setMinimized(true)} className={iconBtn}>
              <Minus className="h-4 w-4" />
            </button>
            {(mode === "dialer" || active?.ended) && (
              <button type="button" title="Fechar" onClick={() => (active?.ended ? setActive(null) : closePanel())} className={iconBtn}>
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Ligação recebida */}
          {mode === "incoming" && incoming && (
            <div className="p-4">
              <div className="flex flex-col items-center text-center">
                <div className="relative">
                  <span className="absolute inset-0 animate-ping rounded-full bg-emerald-300/60" />
                  <div className="relative">{avatarEl({ name: incoming.contactName, avatarUrl: incoming.avatarUrl }, "lg")}</div>
                </div>
                <div className="mt-3 max-w-full truncate text-sm font-bold text-slate-900">{incoming.contactName}</div>
                <div className="max-w-full truncate text-xs text-slate-500">{incoming.phone}</div>
                <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                  {silenced.includes(incoming.callId) ? "Toque silenciado" : "Ligação recebida (WhatsApp)"}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] gap-2">
                <button type="button" disabled={busy === incoming.callId} onClick={() => void reject(incoming)}
                  className={cn(actionBtn, "bg-red-50 text-red-700 hover:bg-red-100")}>
                  <PhoneOff className="h-4 w-4" /> Recusar
                </button>
                <button type="button" title={silenced.includes(incoming.callId) ? "Voltar a tocar" : "Silenciar toque"}
                  onClick={() => toggleSilence(incoming.callId)}
                  className={cn(actionBtn, "px-3", silenced.includes(incoming.callId) ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                  {silenced.includes(incoming.callId) ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                </button>
                <button type="button" disabled={busy === incoming.callId} onClick={() => void accept(incoming)}
                  className={cn(actionBtn, "bg-emerald-600 text-white hover:bg-emerald-700")}>
                  {busy === incoming.callId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                  Atender
                </button>
              </div>
            </div>
          )}

          {/* Ligação em curso */}
          {mode === "active" && active && (
            <div className="p-4">
              <div className="flex flex-col items-center text-center">
                {avatarEl({ name: active.call.contactName, avatarUrl: active.call.avatarUrl }, "lg")}
                <button type="button" onClick={() => onOpenConversation(active.call.conversationId)} title="Abrir conversa"
                  className="mt-3 flex max-w-full items-center gap-1 text-sm font-bold text-slate-900 hover:text-emerald-700">
                  <span className="truncate">{active.call.contactName}</span>
                  <ExternalLink className="h-3.5 w-3.5 flex-none text-slate-400" />
                </button>
                <div className="max-w-full truncate text-xs text-slate-500">{active.call.phone}</div>
                <div className={cn("mt-1.5 text-xs font-semibold tabular-nums", active.ended ? "text-slate-500" : "text-emerald-700")}>
                  {statusLabel(active)}
                </div>
              </div>

              {audioStats && !active.ended && (
                <div className="mt-2 text-center font-mono text-[10px] leading-snug text-slate-400" title={audioStats.route ?? undefined}>
                  {audioStats.transport === "webrtc" ? "WebRTC" : audioStats.transport === "websocket" ? "WebSocket" : "Conectando"}
                  {audioStats.iceState ? ` · ICE ${audioStats.iceState}` : ""}
                  {" · ↑ "}
                  {(audioStats.sentBytes / 1024).toFixed(0)} KB · ↓ {(audioStats.recvBytes / 1024).toFixed(0)} KB
                  {audioStats.recvLevel !== null ? ` · nível ${audioStats.recvLevel}%` : ""}
                  {audioStats.playback ? ` · som ${audioStats.playback === "playing" ? "tocando" : audioStats.playback === "blocked" ? "BLOQUEADO" : "aguardando"}` : ""}
                </div>
              )}
              {audioStats?.playback === "blocked" && !active.ended && (
                <button
                  type="button"
                  onClick={() => sessionRef.current?.resumePlayback()}
                  className="mt-2 w-full rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-700 hover:bg-amber-100"
                >
                  O navegador bloqueou o som — clique para ouvir o contato
                </button>
              )}

              {active.peerMuted && !active.ended && (
                <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-700">
                  <MicOff className="h-3 w-3" /> O contato está com o microfone desligado
                </div>
              )}
              {active.error && !active.ended && (
                <div className="mt-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-700">
                  {active.error}
                  {(active.audio === "failed" || active.audio === "idle") && (
                    <button type="button" className="ml-1.5 font-bold underline"
                      onClick={() => {
                        setActive((cur) => (cur ? { ...cur, error: null } : cur));
                        void startAudio(active.call.callId);
                      }}>
                      Tentar de novo
                    </button>
                  )}
                </div>
              )}

              {!active.ended && (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void toggleMute()}
                    className={cn(actionBtn, active.muted ? "bg-amber-500 text-slate-900" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}>
                    {active.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    {active.muted ? "Mudo ativado" : "Mudo"}
                  </button>
                  <button type="button" onClick={() => void hangup()} className={cn(actionBtn, "bg-red-600 text-white hover:bg-red-700")}>
                    <PhoneOff className="h-4 w-4" /> Desligar
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Discador */}
          {mode === "dialer" && (
            <div className="p-4">
              {channels.length === 0 ? (
                <div className="py-6 text-center text-xs leading-relaxed text-slate-500">
                  Nenhuma conexão QR Code conectada. Conecte uma em Canais para fazer ligações.
                </div>
              ) : (
                <>
                  {/* Busca de cliente */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar cliente por nome ou número..."
                      autoFocus
                      className="w-full rounded-xl border border-slate-200 bg-slate-100/80 py-2 pl-9 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                    {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />}
                  </div>

                  {search.trim().length >= 2 ? (
                    <div className="mt-2 max-h-[264px] overflow-y-auto">
                      {results.length === 0 && !searching ? (
                        <div className="py-6 text-center text-xs text-slate-500">Nenhum cliente encontrado.</div>
                      ) : (
                        results.map((c) => (
                          <button
                            key={c.contactId}
                            type="button"
                            onClick={() => pickContact(c)}
                            disabled={c.attendedBy === "other"}
                            title={c.attendedBy === "other" ? `Em atendimento com ${c.attendedByName}` : "Selecionar"}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {avatarEl(c, "md")}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-slate-900">{c.name}</div>
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs text-slate-500">{c.phone}</span>
                                {attendedTag(c)}
                              </div>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  ) : (
                    <>
                      {multiChannel && (
                        <select value={dialChannelId} onChange={(e) => setDialChannelId(e.target.value)}
                          className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none">
                          <option value="">Ligar pela conexão…</option>
                          {channels.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.displayName}{c.phoneNumber ? ` · ${c.phoneNumber}` : ""}
                            </option>
                          ))}
                        </select>
                      )}

                      {/* Cliente selecionado na busca */}
                      {picked && picked.phone === dialNumber && (
                        <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-2.5 py-2">
                          {avatarEl(picked, "sm")}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-slate-900">{picked.name}</div>
                            {attendedTag(picked)}
                          </div>
                          <button type="button" title="Limpar" onClick={() => { setPicked(null); setDialNumber(""); }} className={iconBtn}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="mt-3 flex items-center gap-1 rounded-xl border border-slate-200 px-2 py-1.5">
                        <UserRound className="h-4 w-4 flex-none text-slate-300" />
                        <input
                          value={dialNumber}
                          onChange={(e) => setDialNumber(e.target.value.replace(/[^\d+()\s-]/g, ""))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void dial();
                          }}
                          placeholder="Número com DDD"
                          inputMode="tel"
                          className="min-w-0 flex-1 bg-transparent text-center text-lg font-bold tabular-nums tracking-wide text-slate-900 outline-none placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400"
                        />
                        {dialNumber && (
                          <button type="button" title="Apagar" onClick={() => setDialNumber((n) => n.slice(0, -1))} className={iconBtn}>
                            <Delete className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-3 gap-1.5">
                        {KEYPAD.map(({ key, sub }) => (
                          <button key={key} type="button" title={key === "del" ? "Apagar" : undefined}
                            onClick={() =>
                              setDialNumber((n) => (key === "del" ? n.slice(0, -1) : key === "+" && n ? n : n + key))
                            }
                            className="flex h-11 flex-col items-center justify-center rounded-xl bg-slate-50 text-slate-800 transition-colors hover:bg-slate-100 active:bg-slate-200">
                            {key === "del" ? (
                              <Delete className="h-4 w-4 text-slate-500" />
                            ) : (
                              <span className="text-base font-bold leading-none">{key}</span>
                            )}
                            {sub && <span className="mt-0.5 text-[9px] font-semibold tracking-[.12em] text-slate-400">{sub}</span>}
                          </button>
                        ))}
                      </div>

                      <button type="button" disabled={dialing || !dialNumber.trim()} onClick={() => void dial()}
                        className={cn(actionBtn, "mt-3 w-full bg-emerald-600 text-white hover:bg-emerald-700")}>
                        {dialing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
                        Ligar
                      </button>
                      <p className="mt-2 text-center text-[10px] leading-snug text-slate-400">
                        Sem conversa no inbox, ela é criada com você e com a IA pausada.
                      </p>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </CallsContext.Provider>
  );
}
