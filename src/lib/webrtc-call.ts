"use client";

// =============================================================================
// Áudio da ligação: WebRTC (UDP/ICE-TCP) com fallback automático para
// WebSocket PCM16 (16 kHz mono) via proxy do backend quando o ICE não fecha
// (ex.: NAT/firewall/proxy reverso bloqueando UDP).
// Requer HTTPS (ou localhost) e permissão de microfone.
// =============================================================================

export type CallAudioState = "idle" | "starting" | "connecting" | "connected" | "failed" | "closed";

/** Diagnóstico do áudio (mostrado no painel da ligação). */
export interface CallAudioStats {
  transport: "webrtc" | "websocket" | null;
  /** Bytes de áudio enviados ao servidor (microfone). */
  sentBytes: number;
  /** Bytes de áudio recebidos do servidor (contato). */
  recvBytes: number;
  iceState: string | null;
  /** Par de candidatos em uso (ex.: "udp 192.168.0.10 ⇄ 5.189.173.72"). */
  route: string | null;
  /** Nível do áudio recebido (0–100) no último intervalo; null se indisponível. */
  recvLevel: number | null;
  /** Reprodução do áudio remoto: tocando, bloqueada pelo navegador ou aguardando trilha. */
  playback: "playing" | "blocked" | "waiting" | null;
}

// O widget oficial da Astra espera a coleta de ICE terminar sem limite; aqui
// fica um teto alto só para não travar se o navegador nunca disser "complete".
const ICE_GATHERING_TIMEOUT_MS = 10_000;
const ICE_FALLBACK_MS = 6000;
const WS_SAMPLE_RATE = 16_000;
const WS_FRAME_SAMPLES = 512;
const WS_JITTER_CUSHION_SEC = 0.06;

function waitIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", onChange);
      clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, ICE_GATHERING_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

function waitIceConnected(pc: RTCPeerConnection, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener("iceconnectionstatechange", onChange);
      resolve(ok);
    };
    const onChange = () => {
      const s = pc.iceConnectionState;
      if (s === "connected" || s === "completed") finish(true);
      else if (s === "failed" || s === "closed") finish(false);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    pc.addEventListener("iceconnectionstatechange", onChange);
    onChange();
  });
}

function float32ToInt16LE(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 32768 : s * 32767;
  }
  return out;
}

export class CallAudioSession {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private ws: WebSocket | null = null;
  private captureCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private playbackCtx: AudioContext | null = null;
  private playCursor = 0;
  private muted = false;
  private closed = false;
  private transport: CallAudioStats["transport"] = null;
  private wsSent = 0;
  private wsRecv = 0;
  private remoteStream: MediaStream | null = null;
  private playback: CallAudioStats["playback"] = null;
  private unlockListener: (() => void) | null = null;
  private lastEnergy: { energy: number; duration: number } | null = null;

  constructor(private readonly onState: (state: CallAudioState, detail?: string) => void) {}

  /**
   * Abre o microfone, tenta WebRTC e, se o ICE não conectar em 6s, alterna
   * automaticamente para WebSocket PCM16 (via proxy no backend).
   */
  async start(negotiate: (sdpOffer: string) => Promise<string>, wsUrl?: string): Promise<void> {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.onState("failed", "Este navegador não permite usar o microfone (use HTTPS).");
      throw new Error("getUserMedia indisponível");
    }
    this.onState("starting");
    // Cria e "destrava" o <audio> ainda dentro do clique do usuário (antes de
    // qualquer await): alguns navegadores bloqueiam play() fora de um gesto.
    this.ensureAudioElement();
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch {
      this.onState("failed", "Permissão de microfone negada ou microfone indisponível.");
      throw new Error("microfone indisponível");
    }

    if (this.closed) {
      this.stopLocalStream();
      return;
    }

    this.onState("connecting");

    try {
      const pc = await this.startWebRTC(negotiate);
      if (this.closed || !pc) return;
      const connected = await waitIceConnected(pc, ICE_FALLBACK_MS);
      if (this.closed) return;
      if (connected) {
        this.transport = "webrtc";
        this.bindPeerConnectionTerminalState(pc);
        this.onState("connected");
        return;
      }
      console.warn(`[calls] WebRTC ICE não conectou em ${ICE_FALLBACK_MS}ms — alternando para WebSocket PCM16`);
    } catch (err) {
      if (this.closed) return;
      if (!wsUrl) throw err;
      console.warn("[calls] WebRTC falhou ao negociar — alternando para WebSocket PCM16", err);
    }

    if (!wsUrl) {
      this.closePeerConnection();
      this.onState("failed", "Sem áudio: a rede bloqueou a conexão com o servidor de voz (UDP). Tente outra rede.");
      return;
    }

    await this.startWebSocket(wsUrl);
  }

  private async startWebRTC(negotiate: (sdpOffer: string) => Promise<string>): Promise<RTCPeerConnection | null> {
    if (!this.localStream) return null;
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;

    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this.muted;
      pc.addTrack(track, this.localStream);
    }
    pc.addTransceiver("audio", { direction: "recvonly" });

    this.playback = "waiting";
    pc.ontrack = (ev) => {
      if (ev.track.kind !== "audio") return;
      console.info("[calls] trilha remota recebida:", ev.track.kind, ev.track.readyState, "muted=", ev.track.muted);
      // Um MediaStream próprio com as trilhas recebidas (não depende do msid do servidor).
      if (!this.remoteStream) this.remoteStream = new MediaStream();
      if (!this.remoteStream.getTracks().includes(ev.track)) this.remoteStream.addTrack(ev.track);
      ev.track.onunmute = () => this.playRemote();
      const el = this.ensureAudioElement();
      if (el.srcObject !== this.remoteStream) el.srcObject = this.remoteStream;
      this.playRemote();
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIceGatheringComplete(pc);
    const localSdp = pc.localDescription?.sdp;
    if (!localSdp) throw new Error("SDP local vazio");

    const answer = await negotiate(localSdp);
    if (this.closed || pc.signalingState === "closed") return null;
    await pc.setRemoteDescription({ type: "answer", sdp: answer });
    return pc;
  }

  private ensureAudioElement(): HTMLAudioElement {
    if (this.audioEl) return this.audioEl;
    const el = document.createElement("audio");
    el.autoplay = true;
    el.muted = false;
    el.volume = 1;
    el.setAttribute("playsinline", "true");
    el.style.display = "none";
    document.body.appendChild(el);
    this.audioEl = el;
    return el;
  }

  /** Toca o áudio remoto; se o navegador bloquear, tenta de novo no próximo clique. */
  private playRemote(): void {
    const el = this.audioEl;
    if (!el || !el.srcObject || this.closed) return;
    el.muted = false;
    el.volume = 1;
    el.play().then(
      () => {
        this.playback = "playing";
        this.removeUnlockListener();
      },
      (err: unknown) => {
        console.warn("[calls] falha ao reproduzir áudio remoto:", err);
        this.playback = "blocked";
        if (!this.unlockListener) {
          this.unlockListener = () => this.playRemote();
          document.addEventListener("pointerdown", this.unlockListener, true);
          document.addEventListener("keydown", this.unlockListener, true);
        }
      },
    );
  }

  /** Reativa o som (botão do painel quando o navegador bloqueou a reprodução). */
  resumePlayback(): void {
    this.playRemote();
  }

  private removeUnlockListener(): void {
    if (!this.unlockListener) return;
    document.removeEventListener("pointerdown", this.unlockListener, true);
    document.removeEventListener("keydown", this.unlockListener, true);
    this.unlockListener = null;
  }

  private bindPeerConnectionTerminalState(pc: RTCPeerConnection): void {
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc || this.closed) return;
      const st = pc.connectionState;
      if (st === "connected") this.onState("connected");
      else if (st === "failed") {
        this.onState("failed", "Sem áudio: a conexão de voz caiu. Tente outra rede.");
      } else if (st === "closed") this.onState("closed");
    };
  }

  private async startWebSocket(wsUrl: string): Promise<void> {
    if (this.closed || !this.localStream) return;

    const ws = new WebSocket(wsUrl, ["pcm16"]);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => {
        if (this.closed) {
          ws.close(1000, "closed");
          resolve();
          return;
        }
        // Fecha o WebRTC antigo somente depois que o WS assumiu no servidor.
        this.closePeerConnection();
        this.transport = "websocket";
        console.info("[calls] áudio pelo WebSocket (fallback)");
        this.startWSCapture();
        this.onState("connected");
        resolve();
      };
      ws.onerror = () => {
        if (!this.closed) {
          this.onState("failed", "Não foi possível conectar o áudio via WebSocket.");
        }
        reject(new Error("WebSocket de áudio falhou"));
      };
      ws.onclose = () => {
        this.stopWSCapture();
        if (!this.closed) this.onState("closed");
      };
      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          this.wsRecv += ev.data.byteLength;
          this.playWSPcm(ev.data);
        }
      };
    });
  }

  private startWSCapture(): void {
    if (!this.localStream || !this.ws) return;
    const ctx = new AudioContext({ sampleRate: WS_SAMPLE_RATE });
    if (ctx.state === "suspended") void ctx.resume();
    this.captureCtx = ctx;
    this.sourceNode = ctx.createMediaStreamSource(this.localStream);
    this.processorNode = ctx.createScriptProcessor(WS_FRAME_SAMPLES, 1, 1);
    this.processorNode.onaudioprocess = (ev) => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      const float32 = ev.inputBuffer.getChannelData(0);
      const pcm = float32ToInt16LE(float32);
      this.ws.send(pcm.buffer);
      this.wsSent += pcm.byteLength;
    };
    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(ctx.destination);
  }

  private playWSPcm(buffer: ArrayBuffer): void {
    if (!this.playbackCtx) {
      this.playbackCtx = new AudioContext({ sampleRate: WS_SAMPLE_RATE });
    }
    const ctx = this.playbackCtx;
    if (ctx.state === "suspended") void ctx.resume();

    const int16 = new Int16Array(buffer);
    if (int16.length === 0) return;
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, WS_SAMPLE_RATE);
    audioBuffer.copyToChannel(float32, 0);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    if (this.playCursor < now + 0.005) {
      this.playCursor = now + WS_JITTER_CUSHION_SEC;
    }
    src.start(this.playCursor);
    this.playCursor += audioBuffer.duration;
  }

  private stopWSCapture(): void {
    try {
      this.processorNode?.disconnect();
      this.sourceNode?.disconnect();
    } catch {
      /* ignore */
    }
    void this.captureCtx?.close().catch(() => {});
    this.captureCtx = null;
    this.sourceNode = null;
    this.processorNode = null;
  }

  private closePeerConnection(): void {
    try {
      this.pc?.close();
    } catch {
      /* já fechada */
    }
    this.pc = null;
    this.removeUnlockListener();
    this.remoteStream = null;
    this.playback = null;
    this.lastEnergy = null;
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.srcObject = null;
      this.audioEl.remove();
      this.audioEl = null;
    }
  }

  private stopLocalStream(): void {
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
  }

  /** Diagnóstico: transporte em uso e volume de áudio trafegado. */
  async getStats(): Promise<CallAudioStats> {
    const base: CallAudioStats = {
      transport: this.transport,
      sentBytes: 0,
      recvBytes: 0,
      iceState: null,
      route: null,
      recvLevel: null,
      playback: this.transport === "websocket" ? "playing" : this.playback,
    };
    if (this.transport === "websocket") return { ...base, sentBytes: this.wsSent, recvBytes: this.wsRecv };
    const pc = this.pc;
    if (!pc) return base;
    base.iceState = pc.iceConnectionState;
    try {
      const report = await pc.getStats();
      const byId = new Map<string, Record<string, unknown>>();
      report.forEach((r: Record<string, unknown>) => byId.set(String(r.id), r));
      let energy = 0;
      let duration = 0;
      let level: number | null = null;
      report.forEach((r: Record<string, unknown>) => {
        if (r.type === "outbound-rtp" && r.kind === "audio") base.sentBytes += Number(r.bytesSent ?? 0);
        if (r.type === "inbound-rtp" && r.kind === "audio") {
          base.recvBytes += Number(r.bytesReceived ?? 0);
          energy += Number(r.totalAudioEnergy ?? 0);
          duration += Number(r.totalSamplesDuration ?? 0);
          if (typeof r.audioLevel === "number") level = Math.max(level ?? 0, r.audioLevel);
        }
        const nominated = r.type === "candidate-pair" && (r.nominated || r.selected) && r.state === "succeeded";
        if (nominated) {
          const l = byId.get(String(r.localCandidateId));
          const rm = byId.get(String(r.remoteCandidateId));
          base.route = `${l?.protocol ?? "?"} ${l?.address ?? l?.ip ?? "?"} ⇄ ${rm?.address ?? rm?.ip ?? "?"}:${rm?.port ?? "?"}`;
        }
      });
      // Nível médio (RMS) desde a última leitura; cai para audioLevel instantâneo.
      const prev = this.lastEnergy;
      this.lastEnergy = { energy, duration };
      if (prev && duration > prev.duration) {
        level = Math.sqrt(Math.max(0, energy - prev.energy) / (duration - prev.duration));
      }
      base.recvLevel = level === null ? null : Math.round(Math.min(1, level) * 100);
    } catch {
      /* stats indisponíveis */
    }
    return base;
  }

  /** Mudo local: desliga a trilha do microfone (o anúncio ao contato vai pelo backend). */
  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const track of this.localStream?.getAudioTracks() ?? []) track.enabled = !muted;
  }

  close(): void {
    this.closed = true;
    this.closePeerConnection();
    this.stopWSCapture();
    void this.playbackCtx?.close().catch(() => {});
    this.playbackCtx = null;
    this.playCursor = 0;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      try {
        this.ws.close(1000, "call ended");
      } catch {
        /* ignore */
      }
    }
    this.ws = null;
    this.stopLocalStream();
  }
}

// =============================================================================
// Toque (gerado com Web Audio — sem arquivo de áudio). Navegadores exigem um
// gesto prévio do usuário para tocar som; `unlockRingtone` é chamado no 1º clique.
// =============================================================================

let audioCtx: AudioContext | null = null;

export function unlockRingtone(): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch {
    /* sem áudio */
  }
}

/** Toca um "trim-trim" em loop até o retorno ser chamado. */
export function startRingtone(): () => void {
  unlockRingtone();
  const ctx = audioCtx;
  if (!ctx) return () => {};
  let stopped = false;
  const ringOnce = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.4]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now + offset);
      osc.frequency.setValueAtTime(480, now + offset + 0.15);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.36);
    }
  };
  ringOnce();
  const timer = setInterval(ringOnce, 2500);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
