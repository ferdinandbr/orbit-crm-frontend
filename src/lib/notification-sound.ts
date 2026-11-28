/**
 * Efeito sonoro de notificação (AC4).
 *
 * Estratégia de áudio: tenta tocar o asset `/notification.mp3` (se o operador o
 * adicionar em `frontend/public/`); se ele não existir ou o navegador bloquear,
 * cai para um beep sintetizado via WebAudio — assim o som NÃO depende de shippar um
 * binário e funciona out-of-the-box.
 *
 * Política de autoplay (R2): navegadores só permitem áudio após a 1ª interação do
 * usuário. Registramos um "unlock" único no primeiro gesto (click/keydown/touch)
 * para destravar/retomar o AudioContext. Se mesmo assim o navegador bloquear, a
 * falha é engolida silenciosamente (a notificação visual/persistida não quebra).
 */

let audioCtx: AudioContext | null = null;
let unlocked = false;
let htmlAudio: HTMLAudioElement | null = null;

const ASSET_URL = "/notification.mp3";

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

/** Beep sintetizado curto e discreto (duas notas), sem depender de asset. */
function playSynthBeep(): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1175, now + 0.12);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Silencioso: áudio é "nice to have".
  }
}

/** Toca o efeito sonoro de notificação. Nunca lança. */
export function playNotificationSound(): void {
  if (typeof window === "undefined") return;
  // Tenta o asset primeiro; se falhar (404/bloqueio), cai no beep sintetizado.
  try {
    if (!htmlAudio) {
      htmlAudio = new Audio(ASSET_URL);
      htmlAudio.preload = "auto";
    }
    htmlAudio.currentTime = 0;
    const p = htmlAudio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => playSynthBeep());
    }
  } catch {
    playSynthBeep();
  }
}

/**
 * Registra o unlock de áudio no primeiro gesto do usuário. Chame uma vez no load do
 * app. Idempotente.
 */
export function registerAudioUnlock(): void {
  if (typeof window === "undefined" || unlocked) return;
  const unlock = () => {
    unlocked = true;
    const ctx = getCtx();
    if (ctx && ctx.state === "suspended") void ctx.resume();
    window.removeEventListener("click", unlock);
    window.removeEventListener("keydown", unlock);
    window.removeEventListener("touchstart", unlock);
  };
  window.addEventListener("click", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
  window.addEventListener("touchstart", unlock, { once: true });
}
