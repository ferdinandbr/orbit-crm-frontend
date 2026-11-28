import { io, type Socket } from "socket.io-client";
import { getStoredToken } from "./api-client";
import type { NotificationEvent, PresenceSnapshotEvent, PresenceUpdateEvent } from "./types";

/**
 * Cliente do serviço de presença (socket.io separado). O front conecta DIRETO ao
 * serviço (`NEXT_PUBLIC_SOCKET_URL`), autenticando com o MESMO JWT da API no
 * payload `auth: { token }` do handshake. A presença recebida hidrata, em tempo
 * real, o estado dos membros (complementando o polling).
 */

export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "";

export interface PresenceSocketHandlers {
  onSnapshot: (ev: PresenceSnapshotEvent) => void;
  onUpdate: (ev: PresenceUpdateEvent) => void;
  /** REALTIME-NOTIFICATIONS: notificação direcionada ao usuário logado. */
  onNotification?: (ev: NotificationEvent) => void;
}

/** Decodifica o `exp` (epoch ms) do JWT caseiro; null se não for decodificável. */
function tokenExpMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "===".slice((b64.length + 3) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

/** Token presente e ainda não expirado (mesmo formato de `exp` do backend: ms). */
function isTokenUsable(token: string | null): token is string {
  if (!token) return false;
  const exp = tokenExpMs(token);
  return exp === null ? true : exp > Date.now();
}

/**
 * Abre a conexão de presença. Retorna o socket (ou null se a URL não estiver
 * configurada — nesse caso o app segue só com o polling, sem quebrar).
 *
 * R5: o token é lido do localStorage a CADA (re)conexão, então o serviço pode
 * derrubar sessões expiradas que o cliente religa com o token atual (renovado).
 * Se o token guardado também já expirou, paramos de reconectar (sem loop agressivo);
 * o shell reabre a conexão quando o usuário renovar o login.
 */
export function connectPresenceSocket(
  token: string,
  handlers: PresenceSocketHandlers,
): Socket | null {
  if (!SOCKET_URL) return null;

  const socket = io(SOCKET_URL, {
    auth: (cb) => cb({ token: getStoredToken() ?? token }),
    transports: ["websocket"],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on("presence:snapshot", handlers.onSnapshot);
  socket.on("presence:update", handlers.onUpdate);
  if (handlers.onNotification) socket.on("notification:new", handlers.onNotification);

  socket.on("connect_error", () => {
    // Handshake recusado (ex.: token expirado). Se não há token válido no storage,
    // encerra para não ficar num loop de reconexão com credencial inválida.
    if (!isTokenUsable(getStoredToken())) socket.disconnect();
  });

  return socket;
}
