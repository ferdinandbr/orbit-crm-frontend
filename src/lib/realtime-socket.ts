"use client";

// =============================================================================
// Conexão com o serviço de tempo real (realtime-service, socket.io).
// - Autentica com o mesmo token do login (auth.token no handshake).
// - Só RECEBE eventos (ligações, pareamento do QR Code e conversas alteradas);
//   ações seguem no REST.
// - Sem NEXT_PUBLIC_SOCKET_URL, nada conecta e as telas usam o polling.
// =============================================================================

import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import { getStoredToken } from "./api-client";

export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "";

export type RealtimeEventName =
  | "call:incoming"
  | "call:claimed"
  | "call:rejected"
  | "call:status"
  | "call:ended"
  | "call:peer-mute"
  | "call:webrtc-failed"
  | "channel:qr"
  | "channel:state"
  /** Responsável/status de uma conversa mudou (serviço de conversa). data: { conversationId } */
  | "conversation:updated";

type Handler = (data: unknown) => void;

let socket: Socket | null = null;
const handlers = new Map<RealtimeEventName, Set<Handler>>();
const connectionListeners = new Set<(connected: boolean) => void>();

const ALL_EVENTS: RealtimeEventName[] = [
  "call:incoming",
  "call:claimed",
  "call:rejected",
  "call:status",
  "call:ended",
  "call:peer-mute",
  "call:webrtc-failed",
  "channel:qr",
  "channel:state",
  "conversation:updated",
];

function notifyConnection(connected: boolean): void {
  for (const l of connectionListeners) l(connected);
}

/** Abre (ou reaproveita) a conexão do usuário logado. */
export function connectRealtime(): void {
  if (typeof window === "undefined" || !SOCKET_URL) return;
  const token = getStoredToken();
  if (!token) return;
  if (socket) {
    const currentToken = (socket.auth as { token?: string } | undefined)?.token;
    if (currentToken === token) return;
    socket.disconnect();
    socket = null;
  }
  const s = io(SOCKET_URL, {
    auth: { token },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15_000,
  });
  for (const ev of ALL_EVENTS) {
    s.on(ev, (data: unknown) => {
      for (const h of handlers.get(ev) ?? []) {
        try {
          h(data);
        } catch {
          /* handler de tela não derruba os demais */
        }
      }
    });
  }
  s.on("connect", () => notifyConnection(true));
  s.on("disconnect", () => notifyConnection(false));
  s.on("connect_error", () => notifyConnection(false));
  socket = s;
}

export function disconnectRealtime(): void {
  socket?.disconnect();
  socket = null;
  notifyConnection(false);
}

export function isRealtimeConnected(): boolean {
  return Boolean(socket?.connected);
}

export function onRealtime(event: RealtimeEventName, handler: Handler): () => void {
  let set = handlers.get(event);
  if (!set) {
    set = new Set();
    handlers.set(event, set);
  }
  set.add(handler);
  return () => {
    set!.delete(handler);
  };
}

export function onRealtimeConnection(listener: (connected: boolean) => void): () => void {
  connectionListeners.add(listener);
  return () => {
    connectionListeners.delete(listener);
  };
}

/** Hook: assina um evento enquanto o componente estiver montado. */
export function useRealtimeEvent<T>(event: RealtimeEventName, handler: (data: T) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => onRealtime(event, (d) => ref.current(d as T)), [event]);
}

export interface RefreshThrottle {
  /** Um evento chegou. */
  trigger(): void;
  /** A aba voltou a ficar visível: roda o que ficou pendente. */
  onVisible(): void;
  dispose(): void;
}

/**
 * Agrupa recarregamentos: o primeiro evento recarrega na hora (início da
 * janela) e no máximo um recarregamento começa a cada `intervalMs`. Eventos
 * dentro da janela, durante um recarregamento em andamento ou com a aba oculta
 * marcam "pendente"; o pendente roda uma vez quando a janela fecha, quando o
 * recarregamento em andamento termina ou quando a aba volta — nunca dois ao
 * mesmo tempo.
 */
export function createRefreshThrottle(opts: {
  intervalMs: number;
  run: () => Promise<void> | void;
  isHidden: () => boolean;
  now?: () => number;
}): RefreshThrottle {
  const now = opts.now ?? (() => Date.now());
  let lastStart = Number.NEGATIVE_INFINITY;
  let inFlight = false;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const fire = (): void => {
    if (disposed) return;
    if (opts.isHidden() || inFlight) {
      pending = true;
      return;
    }
    if (timer) return; // já agendado para o fim da janela
    const wait = lastStart + opts.intervalMs - now();
    if (wait > 0) {
      pending = true;
      timer = setTimeout(() => {
        timer = null;
        fire();
      }, wait);
      return;
    }
    pending = false;
    inFlight = true;
    lastStart = now();
    let result: Promise<void> | void;
    try {
      result = opts.run();
    } catch {
      result = undefined;
    }
    void Promise.resolve(result)
      .catch(() => {})
      .finally(() => {
        inFlight = false;
        if (pending) fire();
      });
  };

  return {
    trigger: fire,
    onVisible: () => {
      if (pending) fire();
    },
    dispose: () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/**
 * Hook: recarrega os dados quando o evento chega, no início da janela e no
 * máximo uma vez a cada `delayMs` (padrão 1,5 s), sem sobrepor recarregamentos
 * (`createRefreshThrottle`). Com a aba oculta o evento só marca "pendente" e o
 * recarregamento acontece quando a aba volta a ficar visível (o polling também
 * pausa com a aba oculta). O polling continua como reserva.
 */
export function useRealtimeRefresh(event: RealtimeEventName, refresh: () => Promise<void> | void, delayMs = 1500): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const throttle = useRef<RefreshThrottle | null>(null);

  useEffect(() => {
    const t = createRefreshThrottle({
      intervalMs: delayMs,
      run: () => refreshRef.current(),
      isHidden: isDocumentHidden,
    });
    throttle.current = t;
    const onVisibility = () => {
      if (!isDocumentHidden()) t.onVisible();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      t.dispose();
      if (throttle.current === t) throttle.current = null;
    };
  }, [delayMs]);

  useRealtimeEvent(event, () => throttle.current?.trigger());
}

function isDocumentHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}
