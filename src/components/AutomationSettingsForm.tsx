"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Filter,
  GitBranch,
  Loader2,
  MessageSquare,
  Play,
  Tag,
  UserPlus,
  Briefcase,
  Users,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  AutomationAudience,
  AutomationAudienceFilter,
  AutomationTriggerConfig,
  AutomationTriggerType,
  ChannelSession,
  Pipeline,
  Stage,
  TeamMember,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export interface AutomationSettingsValue {
  triggerType: AutomationTriggerType;
  triggerConfig: AutomationTriggerConfig;
  audience: AutomationAudience;
}

export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettingsValue = {
  triggerType: "manual",
  triggerConfig: {},
  audience: { type: "all_contacts" },
};

export const TRIGGER_META: Record<
  AutomationTriggerType,
  { label: string; description: string; icon: React.ElementType }
> = {
  manual: { label: "Ao ativar", description: "Toda a audiência entra quando a automação é ativada", icon: Play },
  contact_created: { label: "Novo contato", description: "Quando um contato é criado no CRM", icon: UserPlus },
  message_received: { label: "Mensagem recebida", description: "Quando o contato envia uma mensagem", icon: MessageSquare },
  tag_added: { label: "Tag adicionada", description: "Quando o contato ou a conversa recebe uma tag", icon: Tag },
  stage_changed: { label: "Mudança de etapa", description: "Quando um negócio entra em uma etapa do funil", icon: GitBranch },
  lead_created: { label: "Negócio criado", description: "Quando um novo negócio é criado no funil", icon: Briefcase },
};

const LEAD_STATUS_OPTIONS = [
  { value: "open", label: "Em aberto" },
  { value: "won", label: "Ganhos" },
  { value: "lost", label: "Perdidos" },
  { value: "finalized", label: "Finalizados" },
];

// ---------------------------------------------------------------------------
// Peças reutilizáveis
// ---------------------------------------------------------------------------

export function ChipMulti({
  options,
  value,
  onChange,
  emptyLabel,
}: {
  options: Array<{ value: string; label: string; hint?: string }>;
  value: string[] | undefined;
  onChange: (next: string[]) => void;
  emptyLabel?: string;
}) {
  const selected = value ?? [];
  if (options.length === 0) {
    return <p className="text-[11px] text-slate-400">{emptyLabel ?? "Nenhuma opção disponível."}</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const active = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            title={o.hint}
            onClick={() => onChange(active ? selected.filter((v) => v !== o.value) : [...selected, o.value])}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
              active
                ? "border-green-500 bg-green-50 text-green-700"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function TagPicker({
  value,
  onChange,
  suggestions,
  placeholder,
}: {
  value: string[] | undefined;
  onChange: (next: string[]) => void;
  suggestions: string[];
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  const tags = value ?? [];
  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const next = [...tags];
    for (const p of parts) if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft("");
  };
  const available = suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase())).slice(0, 12);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5">
        {tags.map((t) => (
          <span key={t} className="flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">
            {t}
            <button type="button" onClick={() => onChange(tags.filter((x) => x !== t))} className="hover:text-red-600">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === ",") && draft.trim()) {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={tags.length === 0 ? placeholder ?? "Digite e pressione Enter" : ""}
          className="min-w-[120px] flex-1 border-0 bg-transparent p-0.5 text-xs outline-none"
        />
      </div>
      {available.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {available.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[10px] text-slate-500 hover:border-orange-300 hover:text-orange-700"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StageMulti({
  pipelines,
  stages,
  pipelineFilter,
  value,
  onChange,
}: {
  pipelines: Pipeline[];
  stages: Stage[];
  pipelineFilter: string[] | undefined;
  value: string[] | undefined;
  onChange: (next: string[]) => void;
}) {
  const visible = pipelines.filter((p) => !pipelineFilter?.length || pipelineFilter.includes(p.id));
  return (
    <div className="space-y-2">
      {visible.map((p) => {
        const options = stages
          .filter((s) => s.pipelineId === p.id)
          .sort((a, b) => a.position - b.position)
          .map((s) => ({ value: s.id, label: s.name }));
        if (options.length === 0) return null;
        return (
          <div key={p.id}>
            {visible.length > 1 && <div className="mb-1 text-[10px] font-semibold text-slate-400">{p.name}</div>}
            <ChipMulti options={options} value={value} onChange={onChange} />
          </div>
        );
      })}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-slate-600 mb-1">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[10px] text-slate-400">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Resumos (para cards e cabeçalho)
// ---------------------------------------------------------------------------

export function describeAudience(audience: AutomationAudience | undefined): string {
  if (!audience || audience.type !== "filter" || !audience.filter) return "Todos os contatos";
  const f = audience.filter;
  const parts: string[] = [];
  if (f.pipelineIds?.length) parts.push(`${f.pipelineIds.length} funil(is)`);
  if (f.stageIds?.length) parts.push(`${f.stageIds.length} etapa(s)`);
  if (f.leadStatus?.length) parts.push(`status: ${f.leadStatus.length}`);
  if (f.tags?.length) parts.push(`tags: ${f.tags.join(", ")}`);
  if (f.excludeTags?.length) parts.push(`sem: ${f.excludeTags.join(", ")}`);
  if (f.ownerUserIds?.length) parts.push(`${f.ownerUserIds.length} responsável(is)`);
  if (f.channelIds?.length) parts.push(`${f.channelIds.length} canal(is)`);
  return parts.length ? `Filtro — ${parts.join(" · ")}` : "Todos os contatos";
}

// ---------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------

interface AutomationSettingsFormProps {
  value: AutomationSettingsValue;
  onChange: (value: AutomationSettingsValue) => void;
  pipelines: Pipeline[];
  stages: Stage[];
  channels: ChannelSession[];
  members: TeamMember[];
  knownTags: string[];
}

export function AutomationSettingsForm({
  value,
  onChange,
  pipelines,
  stages,
  channels,
  members,
  knownTags,
}: AutomationSettingsFormProps) {
  const { triggerType, triggerConfig, audience } = value;
  const filter = audience.filter ?? {};
  const setTrigger = (patch: Partial<AutomationTriggerConfig>) =>
    onChange({ ...value, triggerConfig: { ...triggerConfig, ...patch } });
  const setFilter = (patch: Partial<AutomationAudienceFilter>) =>
    onChange({ ...value, audience: { type: "filter", filter: { ...filter, ...patch } } });

  const channelOptions = channels.map((c) => ({
    value: c.id,
    label: `${c.displayName}${c.provider === "meta_cloud" ? " (Meta)" : ""}`,
  }));
  const pipelineOptions = pipelines.map((p) => ({ value: p.id, label: p.name }));
  const memberOptions = members.filter((m) => m.isActive).map((m) => ({ value: m.id, label: m.name }));

  // Estimativa da audiência (debounce)
  const [estimate, setEstimate] = useState<{ count: number; sample: string[] } | null>(null);
  const [estimating, setEstimating] = useState(false);
  const audienceKey = useMemo(() => JSON.stringify(audience), [audience]);
  useEffect(() => {
    let cancelled = false;
    setEstimating(true);
    const t = setTimeout(async () => {
      try {
        const res = await apiClient.resolveAutomationAudience(JSON.parse(audienceKey) as AutomationAudience);
        if (!cancelled) setEstimate({ count: res.estimatedCount, sample: res.sample.map((s) => s.name) });
      } catch {
        if (!cancelled) setEstimate(null);
      } finally {
        if (!cancelled) setEstimating(false);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [audienceKey]);

  const isEventTrigger = triggerType !== "manual";

  return (
    <div className="space-y-5">
      {/* Gatilho */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Gatilho — quando o contato entra</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.keys(TRIGGER_META) as AutomationTriggerType[]).map((t) => {
            const meta = TRIGGER_META[t];
            const Icon = meta.icon;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onChange({ ...value, triggerType: t, triggerConfig: { reentry: triggerConfig.reentry } })}
                className={cn(
                  "flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors",
                  triggerType === t ? "border-green-500 bg-green-50" : "border-slate-200 hover:border-slate-300",
                )}
              >
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", triggerType === t ? "text-green-600" : "text-slate-400")} />
                <span>
                  <span className="block text-xs font-medium text-slate-700">{meta.label}</span>
                  <span className="block text-[10px] leading-tight text-slate-400">{meta.description}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          {triggerType === "manual" && (
            <p className="text-[11px] text-slate-600">
              Ao <strong>ativar</strong>, todos os contatos da audiência abaixo entram no fluxo — uma vez por contato.
              Quem passar a fazer parte da audiência depois entra ao reativar a automação.
            </p>
          )}

          {(triggerType === "contact_created" || triggerType === "message_received") && (
            <Field label="Canais" hint="Nenhum selecionado = qualquer canal.">
              <ChipMulti options={channelOptions} value={triggerConfig.channelIds} onChange={(channelIds) => setTrigger({ channelIds })} />
            </Field>
          )}

          {triggerType === "message_received" && (
            <>
              <Field label="Palavras-chave (opcional)" hint="Separadas por vírgula. Vazio = qualquer mensagem.">
                <input
                  value={triggerConfig.keywords ?? ""}
                  onChange={(e) => setTrigger({ keywords: e.target.value })}
                  placeholder="preço, orçamento, quero comprar"
                  className="w-full rounded-lg border bg-white px-3 py-1.5 text-xs"
                />
              </Field>
              {(triggerConfig.keywords ?? "").trim() && (
                <select
                  value={triggerConfig.matchType ?? "contains"}
                  onChange={(e) => setTrigger({ matchType: e.target.value as AutomationTriggerConfig["matchType"] })}
                  className="w-full rounded-lg border bg-white px-3 py-1.5 text-xs"
                >
                  <option value="contains">Mensagem contém alguma palavra</option>
                  <option value="exact">Mensagem é exatamente uma das palavras</option>
                </select>
              )}
              <label className="flex items-center gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={!!triggerConfig.onlyNewConversation}
                  onChange={(e) => setTrigger({ onlyNewConversation: e.target.checked })}
                />
                Só a primeira mensagem de uma conversa nova
              </label>
            </>
          )}

          {triggerType === "tag_added" && (
            <Field label="Tags" hint="Dispara quando qualquer uma destas tags é adicionada. Vazio = qualquer tag.">
              <TagPicker value={triggerConfig.tags} onChange={(tags) => setTrigger({ tags })} suggestions={knownTags} />
            </Field>
          )}

          {(triggerType === "stage_changed" || triggerType === "lead_created") && (
            <>
              <Field label="Funis" hint="Nenhum selecionado = qualquer funil.">
                <ChipMulti options={pipelineOptions} value={triggerConfig.pipelineIds} onChange={(pipelineIds) => setTrigger({ pipelineIds })} />
              </Field>
              <Field
                label={triggerType === "stage_changed" ? "Entrou nas etapas" : "Criado nas etapas"}
                hint="Nenhuma selecionada = qualquer etapa."
              >
                <StageMulti
                  pipelines={pipelines}
                  stages={stages}
                  pipelineFilter={triggerConfig.pipelineIds}
                  value={triggerConfig.stageIds}
                  onChange={(stageIds) => setTrigger({ stageIds })}
                />
              </Field>
            </>
          )}

          {isEventTrigger && (
            <Field label="Reentrada">
              <select
                value={triggerConfig.reentry ?? "after_finish"}
                onChange={(e) => setTrigger({ reentry: e.target.value as AutomationTriggerConfig["reentry"] })}
                className="w-full rounded-lg border bg-white px-3 py-1.5 text-xs"
              >
                <option value="after_finish">Pode entrar de novo depois de terminar o fluxo</option>
                <option value="never">Só uma vez por contato</option>
              </select>
            </Field>
          )}
        </div>
      </section>

      {/* Audiência */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {isEventTrigger ? "Audiência — quem pode entrar" : "Audiência"}
          </h3>
          <span className="flex items-center gap-1 text-[11px] text-slate-500">
            {estimating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : estimate ? (
              <>
                <Users className="h-3 w-3" /> ≈ {estimate.count} contato(s) hoje
              </>
            ) : null}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {([
            { type: "all_contacts", label: "Todos os contatos", icon: Users },
            { type: "filter", label: "Filtrar contatos", icon: Filter },
          ] as const).map((o) => (
            <button
              key={o.type}
              type="button"
              onClick={() =>
                onChange({ ...value, audience: o.type === "filter" ? { type: "filter", filter } : { type: "all_contacts" } })
              }
              className={cn(
                "flex items-center gap-2 rounded-lg border p-2.5 text-xs font-medium transition-colors",
                audience.type === o.type ? "border-green-500 bg-green-50 text-green-700" : "border-slate-200 text-slate-600",
              )}
            >
              <o.icon className="h-4 w-4" />
              {o.label}
            </button>
          ))}
        </div>

        {audience.type === "filter" && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[10px] text-slate-500">
              Em cada filtro você pode escolher <strong>vários valores</strong> (vale qualquer um). Filtros diferentes se somam.
            </p>
            <Field label="Funis">
              <ChipMulti options={pipelineOptions} value={filter.pipelineIds} onChange={(pipelineIds) => setFilter({ pipelineIds })} />
            </Field>
            <Field label="Etapas">
              <StageMulti
                pipelines={pipelines}
                stages={stages}
                pipelineFilter={filter.pipelineIds}
                value={filter.stageIds}
                onChange={(stageIds) => setFilter({ stageIds })}
              />
            </Field>
            <Field label="Status do negócio">
              <ChipMulti
                options={LEAD_STATUS_OPTIONS}
                value={filter.leadStatus}
                onChange={(leadStatus) => setFilter({ leadStatus: leadStatus as AutomationAudienceFilter["leadStatus"] })}
              />
            </Field>
            <Field label="Responsável pelo negócio">
              <ChipMulti options={memberOptions} value={filter.ownerUserIds} onChange={(ownerUserIds) => setFilter({ ownerUserIds })} />
            </Field>
            <Field label="Com as tags">
              <TagPicker value={filter.tags} onChange={(tags) => setFilter({ tags })} suggestions={knownTags} />
              {(filter.tags?.length ?? 0) > 1 && (
                <select
                  value={filter.tagsMatch ?? "any"}
                  onChange={(e) => setFilter({ tagsMatch: e.target.value as AutomationAudienceFilter["tagsMatch"] })}
                  className="mt-1.5 w-full rounded-lg border bg-white px-3 py-1.5 text-xs"
                >
                  <option value="any">Tem qualquer uma das tags</option>
                  <option value="all">Tem todas as tags</option>
                </select>
              )}
            </Field>
            <Field label="Sem as tags">
              <TagPicker value={filter.excludeTags} onChange={(excludeTags) => setFilter({ excludeTags })} suggestions={knownTags} />
            </Field>
            <Field label="Canais">
              <ChipMulti options={channelOptions} value={filter.channelIds} onChange={(channelIds) => setFilter({ channelIds })} />
            </Field>
          </div>
        )}

        {estimate && estimate.sample.length > 0 && (
          <p className="text-[10px] text-slate-400">Ex.: {estimate.sample.slice(0, 5).join(", ")}</p>
        )}
        <p className="text-[10px] text-slate-400">Contatos que pediram para sair (opt-out) nunca entram.</p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Diálogo (editor): altera gatilho e audiência de uma automação existente
// ---------------------------------------------------------------------------

export function AutomationSettingsDialog({
  automation,
  onClose,
  onSaved,
  onNotify,
  ...formProps
}: Omit<AutomationSettingsFormProps, "value" | "onChange"> & {
  automation: { id: string; status: string; triggerType: AutomationTriggerType; triggerConfig: AutomationTriggerConfig; audience: AutomationAudience };
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [value, setValue] = useState<AutomationSettingsValue>({
    triggerType: automation.triggerType ?? "manual",
    triggerConfig: automation.triggerConfig ?? {},
    audience: automation.audience?.type === "filter" ? automation.audience : { type: "all_contacts" },
  });
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await apiClient.updateAutomation(automation.id, {
        triggerType: value.triggerType,
        triggerConfig: value.triggerConfig,
        audience: value.audience,
      });
      await onSaved();
      onNotify(
        automation.status === "active" && value.triggerType === "manual"
          ? "Configurações salvas. Novos contatos da audiência entram ao pausar e reativar."
          : "Gatilho e audiência atualizados",
      );
      onClose();
    } catch (err) {
      onNotify(`Erro ao salvar: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Gatilho e audiência</h2>
            <p className="mt-0.5 text-xs text-slate-500">Quando os contatos entram nesta automação e quem pode entrar.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="-mx-6 mt-4 flex-1 overflow-y-auto px-6">
          <AutomationSettingsForm value={value} onChange={setValue} {...formProps} />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
          >
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
