/**
 * Platform console (/platform/:page). SUPER_ADMIN sees every tenant and is the only one who can
 * suspend by hand (reason MANUAL), lift that suspension or cancel. SUPPORT sees the same, read-only.
 * Every status change goes through the platform's transition rules; refused ones land in the audit log.
 */
import { useState } from 'react';
import { useLocation } from 'wouter';
import { Building2, CalendarClock, History, Lock, ShieldCheck } from 'lucide-react';
import { api, type PlatformOrg } from '../api';
import { LOCALE, errorText, formatDate, formatDay, formatTime, useT, type TKey } from '../i18n';
import { useApi } from '../shared/use-api';
import { Brand, ConfirmDialog, ErrorNote, Pill, PrototypeTag, StatTile, planName } from '../shared/ui';
import { Screen } from '../org/OrgSpace';
import { STATUS_TONE } from '../org/Plan';

type Page = 'organizations' | 'audit';
const PAGES: { page: Page; icon: typeof Building2 }[] = [
  { page: 'organizations', icon: Building2 },
  { page: 'audit', icon: History },
];

export function PlatformConsole({ page }: { page: string }) {
  const t = useT();
  const [, navigate] = useLocation();
  const scenario = useApi(() => api.prototype.scenario(), []);
  const role = scenario.data?.role;
  if (!role) return null;
  if (role !== 'SUPER_ADMIN' && role !== 'SUPPORT') {
    return <Screen eyebrowKey="platform.eyebrow" titleKey="platform.forbidden.title" textKey="platform.forbidden.text" />;
  }
  const current: Page = page === 'audit' ? 'audit' : 'organizations';
  const readOnly = role === 'SUPPORT';
  return (
    <div className="tenant-shell">
      <aside className="dash-sidebar">
        <Brand href="/platform" />
        <div className="sidebar-label">{t('platform.eyebrow')}</div>
        <nav className="tenant-links">
          {PAGES.map(({ page: p, icon: Icon }) => (
            <button key={p} className={current === p ? 'active' : ''} onClick={() => navigate(`/platform/${p}`)} data-testid={`platform-nav-${p}`}><Icon size={17} />{t(`platform.nav.${p}` as TKey)}</button>
          ))}
        </nav>
        <div className="sidebar-bottom"><div className="agent-card"><span className="agent-avatar">{readOnly ? 'SU' : 'SA'}</span><span><b>{t(`role.${role}` as TKey)}</b><small>{t('platform.allTenants')}</small></span></div></div>
      </aside>
      <main className="tenant-main">
        <header className="tenant-topbar">
          <div className="crumb"><span>{t('platform.eyebrow')}</span></div>
          <div className="topbar-right"><PrototypeTag /><span className="today-label">{new Date().toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
        </header>
        <section className="tenant-content">
          {readOnly && <div className="status-banner amber" data-testid="support-read-only"><Lock size={18} /><span>{t('platform.readOnly')}</span></div>}
          <div className="page-heading"><div><div className="label">{t('platform.eyebrow')}</div><h1>{t(`platform.nav.${current}` as TKey)}</h1></div></div>
          {current === 'organizations' ? <Organizations readOnly={readOnly} /> : <AuditLog />}
        </section>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- organizations

type Action = { kind: 'suspend' | 'lift' | 'cancel'; org: PlatformOrg };

function Organizations({ readOnly }: { readOnly: boolean }) {
  const t = useT();
  const orgs = useApi(() => api.organizations(), []);
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState<unknown>(null);
  const list = orgs.data ?? [];

  const run = () => {
    if (!action) return;
    const { kind, org } = action;
    setAction(null); setError(null);
    (kind === 'suspend' ? api.platformSuspend(org.id) : kind === 'lift' ? api.platformLift(org.id) : api.platformCancel(org.id)).catch(setError);
  };

  if (orgs.error) return <ErrorNote error={orgs.error} />;
  return (
    <>
      <div className="stat-grid">
        {(['ACTIVE', 'PAST_DUE', 'SUSPENDED', 'PENDING_PAYMENT'] as const).map(status => (
          <StatTile key={status} title={t(`status.${status}` as TKey)} value={String(list.filter(o => o.status === status).length)} icon={<Building2 size={18} />} />
        ))}
      </div>
      <ErrorNote error={error} />
      <div className="table-card soft-card">
        <div className="table-caption"><span>{t('platform.nav.organizations')}</span><span>{t('platform.count', { n: list.length })}</span></div>
        <table>
          <thead><tr><th>{t('platform.org')}</th><th>{t('platform.plan')}</th><th>{t('platform.status')}</th><th>{t('platform.sites')}</th><th>{t('platform.staff')}</th><th>{t('platform.due')}</th>{!readOnly && <th />}</tr></thead>
          <tbody>
            {list.map(o => (
              <tr key={o.id} data-testid={`platform-org-${o.id}`}>
                <td>{o.name}<small className="cell-sub">{t(`orgType.${o.type}` as TKey)}</small></td>
                <td>{planName(t, o.plan)}{o.pendingPlan && <small className="cell-sub">→ {planName(t, o.pendingPlan)}</small>}</td>
                <td><Pill tone={STATUS_TONE[o.status]}>{t(`status.${o.status}` as TKey)}</Pill>{o.suspensionReason && <small className="cell-sub">{t(`suspension.${o.suspensionReason}` as TKey)}</small>}</td>
                <td>{o.sites}</td>
                <td>{o.staff}</td>
                <td>{o.dueDate ? formatDay(o.dueDate) : '—'}</td>
                {!readOnly && (
                  <td className="row-actions">
                    {/* every button stays available so a refused transition can be seen in the audit log */}
                    {o.status === 'SUSPENDED' && o.suspensionReason === 'MANUAL'
                      ? <button className="text-link" onClick={() => setAction({ kind: 'lift', org: o })}>{t('platform.lift')}</button>
                      : <button className="text-link" onClick={() => setAction({ kind: 'suspend', org: o })}>{t('platform.suspend')}</button>}
                    <button className="text-link danger-link" onClick={() => setAction({ kind: 'cancel', org: o })}>{t('platform.cancel')}</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small-print"><ShieldCheck size={13} /> {t('platform.rules')}</p>
      <DailyJob />
      {action && (
        <ConfirmDialog
          title={t(`platform.${action.kind}.title` as TKey, { name: action.org.name })}
          message={t(`platform.${action.kind}.text` as TKey)}
          confirm={t(`platform.${action.kind}` as TKey)}
          onClose={() => setAction(null)}
          onConfirm={run}
        />
      )}
    </>
  );
}

/** PROTOTYPE: the daily job normally runs alone every night (Africa/Casablanca). */
function DailyJob() {
  const t = useT();
  const [result, setResult] = useState<{ date: string; changed: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = (when: 'today' | 'dueDate' | 'dueDatePlus3') => { setError(null); api.prototype.runDailyJob(when).then(setResult).catch(setError); };
  return (
    <section className="soft-card job-card" data-testid="daily-job">
      <div className="counter-section-head"><div><div className="label"><PrototypeTag /> {t('platform.job.eyebrow')}</div><h2><CalendarClock size={18} /> {t('platform.job.title')}</h2></div></div>
      <p className="muted">{t('platform.job.text')}</p>
      <div className="job-buttons">
        <button className="outline-action" onClick={() => run('today')}>{t('platform.job.today')}</button>
        <button className="outline-action" onClick={() => run('dueDate')}>{t('platform.job.dueDate')}</button>
        <button className="outline-action" onClick={() => run('dueDatePlus3')}>{t('platform.job.plus3')}</button>
      </div>
      {result && <p className="inline-confirm" role="status">{t('platform.job.result', { n: result.changed, date: formatDay(result.date) })}</p>}
      <ErrorNote error={error} />
    </section>
  );
}

// ---------------------------------------------------------------- audit log (all tenants)

function AuditLog() {
  const t = useT();
  const entries = useApi(() => api.platformAudit(), []);
  const [orgId, setOrgId] = useState('');
  const [onlyRefused, setOnlyRefused] = useState(false);
  if (entries.error) return <p className="safe-note" role="alert">{errorText(t, entries.error)}</p>;
  const all = entries.data ?? [];
  const orgs = [...new Map(all.map(e => [e.orgId, e.orgName])).entries()];
  const rows = all.filter(e => (!orgId || e.orgId === orgId) && (!onlyRefused || e.action === 'Transition refusée'));
  return (
    <>
      <div className="filter-bar soft-card">
        <select className="plain-select" value={orgId} onChange={e => setOrgId(e.target.value)} aria-label={t('platform.org')}>
          <option value="">{t('platform.audit.allOrgs')}</option>
          {orgs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <label className="choice-inline"><input type="checkbox" checked={onlyRefused} onChange={e => setOnlyRefused(e.target.checked)} /> {t('platform.audit.onlyRefused')}</label>
        <div className="filter-date">{t('platform.audit.count', { n: rows.length })}</div>
      </div>
      <div className="table-card soft-card">
        <table>
          <thead><tr><th>{t('org.audit.when')}</th><th>{t('platform.org')}</th><th>{t('org.audit.actor')}</th><th>{t('org.audit.action')}</th><th>{t('org.audit.detail')}</th></tr></thead>
          <tbody>
            {rows.length ? rows.map(a => (
              <tr key={a.id} className={a.action === 'Transition refusée' ? 'refused-row' : ''}>
                <td className="table-time">{formatDate(a.at, 'short')} {formatTime(a.at)}</td><td>{a.orgName}</td><td>{a.actor}</td><td>{a.action}</td><td>{a.detail}</td>
              </tr>
            )) : <tr><td colSpan={5} className="muted">{t('platform.audit.empty')}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted small-print">{t('platform.audit.note')}</p>
    </>
  );
}
