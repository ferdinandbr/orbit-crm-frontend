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

/**
 * Hook: recarrega os dados quando o evento chega, agrupando rajadas: no máximo
 * um recarregamento por janela (`delayMs`, padrão 1,5 s). Com a aba oculta o
 * evento só marca "pendente" e o recarregamento acontece quando a aba volta a
 * ficar visível (o polling também pausa com a aba oculta). O polling continua
 * como reserva.
 */
export function useRealtimeRefresh(event: RealtimeEventName, refresh: () => Promise<void> | void, delayMs = 1500): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);

  const schedule = useRef(() => {});
  schedule.current = () => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (isDocumentHidden()) {
        pending.current = true;
        return;
      }
      pending.current = false;
      void refreshRef.current();
    }, delayMs);
  };

  useEffect(() => {
    const onVisibility = () => {
      if (!isDocumentHidden() && pending.current) schedule.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useRealtimeEvent(event, () => {
    if (isDocumentHidden()) {
      pending.current = true;
      return;
    }
    schedule.current();
  });
}

function isDocumentHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}
