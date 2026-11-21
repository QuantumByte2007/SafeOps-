import type { PlatformAuditEntry } from '../api';

export type AuditFilter = { orgId: string; onlyRefused: boolean };

/** Filters on the stable action code, never on the sentence shown (which may change or be translated). */
export function filterAudit(entries: PlatformAuditEntry[], filter: AuditFilter): PlatformAuditEntry[] {
  return entries.filter(e => (!filter.orgId || e.orgId === filter.orgId) && (!filter.onlyRefused || e.code === 'TRANSITION_REFUSED'));
}
