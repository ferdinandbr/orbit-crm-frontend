import type { TenantStateResponse } from "./types";

/** Tags já usadas na organização (conversas e negócios), para sugestão. */
export function collectKnownTags(state: Pick<TenantStateResponse, "conversations" | "leads">): string[] {
  const seen = new Map<string, string>();
  for (const c of state.conversations ?? []) for (const t of c.tags ?? []) seen.set(t.toLowerCase(), t);
  for (const l of state.leads ?? []) for (const t of l.tags ?? []) seen.set(t.toLowerCase(), t);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
