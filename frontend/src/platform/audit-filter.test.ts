/** Fix 4: the audit filter works on the action code, whatever the sentence shown. */
import { describe, expect, it } from 'vitest';
import type { PlatformAuditEntry } from '../api';
import { filterAudit } from './audit-filter';

const entry = (id: string, orgId: string, code: PlatformAuditEntry['code']): PlatformAuditEntry =>
  ({ id, orgId, orgName: orgId, at: '2026-11-21T10:00:00.000Z', actor: 'Plateforme', code, detail: '' });

const entries = [
  entry('1', 'a', 'TRANSITION_REFUSED'),
  entry('2', 'a', 'STATUS_CHANGED'),
  entry('3', 'b', 'TRANSITION_REFUSED'),
];

describe('filterAudit', () => {
  it('keeps only refused transitions, by code', () => {
    expect(filterAudit(entries, { orgId: '', onlyRefused: true }).map(e => e.id)).toEqual(['1', '3']);
  });

  it('combines organization and refused filters', () => {
    expect(filterAudit(entries, { orgId: 'a', onlyRefused: true }).map(e => e.id)).toEqual(['1']);
    expect(filterAudit(entries, { orgId: 'b', onlyRefused: false }).map(e => e.id)).toEqual(['3']);
  });

  it('does not depend on any text: an entry without the code is never "refused"', () => {
    const lookalike = { ...entry('4', 'a', 'STATUS_CHANGED'), detail: 'Transition refusée' };
    expect(filterAudit([lookalike], { orgId: '', onlyRefused: true })).toEqual([]);
  });
});
