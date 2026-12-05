"use client";

import React, { useState } from "react";
import { Lock, LockOpen, X } from "lucide-react";
import type { StageInput } from "@/lib/api-client";
import type { Lead, Stage } from "@/lib/types";
import { cn, formatCurrencyBRL } from "@/lib/utils";

export type StageKind = "normal" | "won" | "lost" | "final";

export function stageKindOf(stage: Pick<Stage, "isWon" | "isLost" | "isFinal">): StageKind {
  if (stage.isFinal) return "final";
  if (stage.isLost) return "lost";
  if (stage.isWon) return "won";
  return "normal";
}

const STAGE_COLORS = ["#64748B", "#8B5CF6", "#0EA5E9", "#F59E0B", "#16A34A", "#EF4444", "#0F766E", "#EC4899"];

/** Campos do card que a etapa pode exigir (mesmas chaves do backend). */
export const STAGE_REQUIRED_FIELDS: Record<string, string> = {
  value: "Valor",
  company: "Empresa",
  phone: "Telefone",
  owner: "Responsável",
};

export const DEFAULT_LOST_REASONS = [
  "Preço / Orçamento",
  "Fechou com concorrente",
  "Sem resposta (Follow-up)",
  "Perfil fora do ICP",
];

function Overlay({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">{children}</div>;
}

// ---------------------------------------------------------------------------
// Criar / editar etapa
// ---------------------------------------------------------------------------

export function StageFormModal({
  pipelineName,
  stage,
  stageCardCount,
  pipelineHasFinal,
  wonLabel,
  lostLabel,
  onClose,
  onSubmit,
}: {
  pipelineName: string;
  /** Ausente = criar. */
  stage?: Stage;
  stageCardCount: number;
  /** O funil já tem etapa de finalização (outra que não esta). */
  pipelineHasFinal: boolean;
  wonLabel: string;
  lostLabel: string;
  onClose: () => void;
  onSubmit: (input: StageInput) => Promise<void>;
}) {
  const [name, setName] = useState(stage?.name ?? "");
  const [color, setColor] = useState(stage?.color ?? "#0EA5E9");
  const [kind, setKind] = useState<StageKind>(stage ? stageKindOf(stage) : "normal");
  const [requiresHuman, setRequiresHuman] = useState(stage?.requiresHuman ?? false);
  const [requiredFields, setRequiredFields] = useState<string[]>(stage?.requiredFields ?? []);
  const [aiCanMove, setAiCanMove] = useState(stage?.aiCanMove ?? false);
  const [requireLostReason, setRequireLostReason] = useState(stage?.requireLostReason ?? true);
  const [reasons, setReasons] = useState<string[]>(
    stage?.isLost ? stage.lostReasons : DEFAULT_LOST_REASONS,
  );
  const [reasonDraft, setReasonDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasFinal = Boolean(stage?.isFinal);
  // Marcar/desmarcar finalização só com a etapa vazia.
  const finalLocked = stageCardCount > 0 && (wasFinal || kind === "final") && stage !== undefined;
  const kindOptions: Array<{ value: StageKind; label: string; hint: string; disabled?: boolean }> = [
    { value: "normal", label: "Comum", hint: "Etapa de trabalho do funil" },
    { value: "won", label: wonLabel, hint: "Pode ser movido; o valor conta como em aberto" },
    { value: "lost", label: lostLabel, hint: "Pode pedir o motivo da perda" },
    {
      value: "final",
      label: "Finalização",
      hint: pipelineHasFinal ? "Este funil já tem uma etapa de finalização" : "Trava o card; só ela conta como ganho real",
      disabled: pipelineHasFinal,
    },
  ];

  const addReason = () => {
    const t = reasonDraft.trim();
    if (t && !reasons.some((r) => r.toLowerCase() === t.toLowerCase())) setReasons([...reasons, t]);
    setReasonDraft("");
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name: name.trim(),
        color,
        requiresHuman,
        requiredFields,
        aiCanMove: kind === "normal" && aiCanMove,
        isWon: kind === "won",
        isLost: kind === "lost",
        isFinal: kind === "final",
        requireLostReason: kind === "lost" && requireLostReason,
        lostReasons: kind === "lost" ? reasons : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar a etapa.");
      setSaving(false);
    }
  }

  return (
    <Overlay>
      <form onSubmit={handleSubmit} className="flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">
            {stage ? `Editar etapa` : `Nova etapa em ${pipelineName}`}
          </h3>
          <button type="button" onClick={onClose}>
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto">
          <div>
            <label className="text-xs font-semibold text-slate-700">Nome *</label>
            <input
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              autoFocus
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Cor</label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {STAGE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={cn("h-6 w-6 rounded-full ring-offset-2", color === c && "ring-2 ring-slate-700")}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Tipo da etapa</label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {kindOptions.map((o) => {
                const disabled = o.disabled || (finalLocked && (o.value === "final") !== wasFinal);
                return (
                  <button
                    key={o.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => setKind(o.value)}
                    className={cn(
                      "rounded-xl border p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                      kind === o.value ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:border-slate-300",
                    )}
                  >
                    <span className="flex items-center gap-1 text-xs font-semibold text-slate-800">
                      {o.value === "final" && <Lock className="h-3 w-3 text-teal-700" />}
                      {o.label}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">{o.hint}</span>
                  </button>
                );
              })}
            </div>
            {finalLocked && (
              <p className="mt-1.5 text-[11px] text-amber-700">
                A etapa tem cards: marcar ou desmarcar a finalização só com ela vazia.
              </p>
            )}
            {kind === "final" && (
              <p className="mt-1.5 rounded-lg bg-teal-50 p-2 text-[11px] text-teal-800">
                Cards finalizados não podem sair daqui (só um administrador, com registro na auditoria). Se o cliente
                voltar a falar, um card novo é criado na primeira etapa. A etapa fica sempre por último.
              </p>
            )}
          </div>

          {kind === "lost" && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={requireLostReason}
                  onChange={(e) => setRequireLostReason(e.target.checked)}
                  className="accent-emerald-600"
                />
                Pedir motivo da perda (obrigatório ao mover para cá)
              </label>
              {requireLostReason && (
                <>
                  <p className="text-[11px] text-slate-500">
                    Motivos disponíveis. A opção &quot;Outro&quot; (texto livre) aparece sempre.
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {reasons.map((r) => (
                      <span
                        key={r}
                        className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200"
                      >
                        {r}
                        <button type="button" onClick={() => setReasons(reasons.filter((x) => x !== r))}>
                          <X className="h-3 w-3 text-slate-400 hover:text-red-600" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={reasonDraft}
                      maxLength={80}
                      onChange={(e) => setReasonDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addReason();
                        }
                      }}
                      placeholder="Novo motivo"
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={addReason}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Adicionar
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-700">Campos obrigatórios para entrar nesta etapa</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {Object.entries(STAGE_REQUIRED_FIELDS).map(([key, label]) => {
                const on = requiredFields.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRequiredFields(on ? requiredFields.filter((f) => f !== key) : [...requiredFields, key])}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium",
                      on ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              O card só entra aqui com esses campos preenchidos (vale para pessoas, automações e IA).
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={requiresHuman}
              onChange={(e) => setRequiresHuman(e.target.checked)}
              className="accent-emerald-600"
            />
            Exige atendimento humano
          </label>

          {kind === "normal" && (
            <label className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={aiCanMove}
                onChange={(e) => setAiCanMove(e.target.checked)}
                className="mt-0.5 accent-emerald-600"
              />
              <span>
                IA pode mover para cá
                <span className="block text-[10px] text-slate-400">
                  O agente de IA só avança cards (nunca volta) e só para etapas marcadas.
                </span>
              </span>
            </label>
          )}

          {error && <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Salvando..." : stage ? "Salvar etapa" : "Adicionar etapa"}
          </button>
        </div>
      </form>
    </Overlay>
  );
}

// ---------------------------------------------------------------------------
// Confirmar entrada / saída da finalização
// ---------------------------------------------------------------------------

export function FinalMoveConfirmModal({
  lead,
  mode,
  targetStageName,
  busy,
  onCancel,
  onConfirm,
}: {
  lead: Lead;
  mode: "finalize" | "unfinalize";
  targetStageName: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const finalize = mode === "finalize";
  return (
    <Overlay>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className={cn("flex h-10 w-10 items-center justify-center rounded-full", finalize ? "bg-teal-100" : "bg-amber-100")}>
            {finalize ? <Lock className="h-5 w-5 text-teal-700" /> : <LockOpen className="h-5 w-5 text-amber-700" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">{finalize ? "Finalizar negócio?" : "Retirar da finalização?"}</h3>
            <p className="text-xs text-slate-500">
              {lead.title} · {formatCurrencyBRL(lead.valueCents)}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm text-slate-600">
          {finalize ? (
            <>
              O negócio vai para <strong>{targetStageName}</strong> e passa a contar como ganho real. Depois disso ele{" "}
              <strong>não poderá mais ser movido</strong> — só um administrador pode retirá-lo.
            </>
          ) : (
            <>
              O negócio volta para <strong>{targetStageName}</strong> e deixa de contar como ganho real. Esta ação fica{" "}
              <strong>registrada na auditoria</strong> com o seu nome.
            </>
          )}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              "rounded-xl px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50",
              finalize ? "bg-teal-700 hover:bg-teal-800" : "bg-amber-600 hover:bg-amber-700",
            )}
          >
            {busy ? "Salvando..." : finalize ? "Finalizar negócio" : "Retirar da finalização"}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

// ---------------------------------------------------------------------------
// Motivo da perda
// ---------------------------------------------------------------------------

const OTHER = "__other__";

export function LostReasonModal({
  stage,
  lostLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  stage: Stage;
  lostLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const options = stage.lostReasons;
  const [choice, setChoice] = useState<string>(options[0] ?? OTHER);
  const [other, setOther] = useState("");
  const reason = choice === OTHER ? other.trim() : choice;

  return (
    <Overlay>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <h3 className="text-base font-bold text-slate-900">Motivo de {lostLabel}</h3>
        <p className="mt-0.5 text-xs text-slate-500">Obrigatório para mover para &quot;{stage.name}&quot;.</p>
        <div className="mt-3 space-y-1.5">
          {[...options, OTHER].map((opt) => (
            <label key={opt} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              <input type="radio" name="lost-reason" checked={choice === opt} onChange={() => setChoice(opt)} className="accent-red-600" />
              {opt === OTHER ? "Outro" : opt}
            </label>
          ))}
        </div>
        {choice === OTHER && (
          <textarea
            value={other}
            maxLength={200}
            onChange={(e) => setOther(e.target.value)}
            placeholder="Descreva o motivo"
            rows={2}
            className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            autoFocus
          />
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => reason && onConfirm(reason)}
            disabled={busy || !reason}
            className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            Confirmar {lostLabel}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

// ---------------------------------------------------------------------------
// Renomear funil
// ---------------------------------------------------------------------------

export function RenamePipelineModal({
  currentName,
  onClose,
  onSubmit,
}: {
  currentName: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(currentName);
  const [saving, setSaving] = useState(false);
  return (
    <Overlay>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (name.trim().length < 2) return;
          setSaving(true);
          try {
            await onSubmit(name.trim());
          } finally {
            setSaving(false);
          }
        }}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
      >
        <h3 className="text-base font-bold text-slate-900">Renomear funil</h3>
        <input
          required
          minLength={2}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          autoFocus
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            Salvar
          </button>
        </div>
      </form>
    </Overlay>
  );
}
