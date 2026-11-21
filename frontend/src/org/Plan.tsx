import { useState } from 'react';
import { Check, CreditCard, ShieldCheck } from 'lucide-react';
import { ApiError, api, OPTIONAL_MODULES, type OrgStatus, type PlanChange, type PlanCode } from '../api';
import { formatDate, formatDay, formatTime, useT, type TKey } from '../i18n';
import { useApi } from '../shared/use-api';
import { Button, ErrorNote, LockedBadge, NotConnectedPanel, Pill, planName, type Tone } from '../shared/ui';
import { LockedPanel, hasModule, useOrg } from './OrgSpace';
import { canChangePlan, canPayNow } from './billing-rules';
import { DowngradeChoicePanel } from './DowngradeChoice';

export const STATUS_TONE: Record<OrgStatus, Tone> = { PENDING_PAYMENT: 'amber', ACTIVE: 'green', PAST_DUE: 'amber', SUSPENDED: 'red', CANCELLED: 'gray' };

/** Plan changes, payments after signup and the downgrade choice come with step 2B. */
const PLAN_CHANGES_CONNECTED = false;

export function PlanPage() {
  const t = useT();
  const { session, plans } = useOrg();
  const { org, plan } = session;
  const [error, setError] = useState<unknown>(null);
  const [change, setChange] = useState<PlanChange | null>(null);
  const [paying, setPaying] = useState(false);
  const blocked = !canChangePlan(org);
  const canPay = canPayNow(org);

  const choose = (code: PlanCode) => { setError(null); setChange(null); api.changePlan(code).then(setChange).catch(setError); };
  const pay = () => { setError(null); setPaying(true); api.payNow().catch(e => { setError(e); setPaying(false); }); };

  return (
    <>
      {PLAN_CHANGES_CONNECTED && org.status !== 'SUSPENDED' && <DowngradeChoicePanel />}
      <ErrorNote error={error} />
      <div className="offer-page">
        <div className="offer-card soft-card">
          <div className="offer-top"><div><div className="label">{t('org.plan.current')}</div><h2>{planName(t, plan.code)}</h2></div><Pill tone={STATUS_TONE[org.status]}>{t(`status.${org.status}` as TKey)}</Pill></div>
          <div className="offer-price">{plan.monthlyPrice === null ? t('plan.priceTbc') : t('plan.pricePerMonth', { price: plan.monthlyPrice })}</div>
          {org.dueDate && <p>{t('org.plan.dueDate', { date: formatDay(org.dueDate) })}</p>}
          {org.pendingPlan && <p className="muted">{t('org.plan.pending', { plan: planName(t, org.pendingPlan), date: org.dueDate ? formatDay(org.dueDate) : '' })}</p>}
          {org.status === 'SUSPENDED' && <p className="muted">{t(org.suspensionReason === 'MANUAL' ? 'org.banner.suspendedManual' : 'org.banner.suspendedUnpaid')}</p>}
          {PLAN_CHANGES_CONNECTED && canPay && <Button kind="teal" onClick={pay} disabled={paying}><CreditCard size={16} /> {paying ? t('org.plan.paying') : t('org.plan.payNow')}</Button>}
          <div className="quota-row"><div><b>{t('org.plan.sites')}</b><span>{plan.maxSites ?? t('common.unlimited')}</span></div></div>
          <div className="quota-row"><div><b>{t('org.plan.staff')}</b><span>{plan.maxStaff ?? t('common.unlimited')}</span></div></div>
          <ul className="module-list">
            {OPTIONAL_MODULES.map(m => (
              <li key={m}>{hasModule(session, m) ? <Check size={15} className="teal-text" /> : <span className="module-off">—</span>}{t(`module.${m}` as TKey)}{m === 'SMS' && <LockedBadge plan={null} />}</li>
            ))}
          </ul>
        </div>
        <div className="offer-note"><ShieldCheck size={18} /><span>{t('org.plan.rules')}</span></div>
      </div>
      <h2 className="sub-heading">{t('org.plan.change')}</h2>
      {!PLAN_CHANGES_CONNECTED && <NotConnectedPanel title={t('org.plan.changeLater')} />}
      {PLAN_CHANGES_CONNECTED && <>
      {blocked && <p className="safe-note">{t('error.PLAN_CHANGE_BLOCKED')}</p>}
      {change && <p className="inline-confirm" role="status">{t(change.effective === 'NOW' ? 'org.plan.changedNow' : 'org.plan.changedLater', { plan: planName(t, change.plan), date: formatDay(change.date) })}</p>}
      <div className="pricing-row compact-plans">
        {plans.map(p => (
          <article key={p.code} className={`plan-card ${p.code === plan.code ? 'plan-featured' : ''}`}>
            <h3>{planName(t, p.code)}</h3>
            <p>{t(`plan.${p.code}.tagline` as TKey)}</p>
            {p.code === plan.code
              ? <Pill>{t('org.plan.yourPlan')}</Pill>
              : <button className="btn-light" disabled={blocked} onClick={() => choose(p.code)}>{t(p.rank > plan.rank ? 'org.plan.upgrade' : 'org.plan.downgrade')}</button>}
          </article>
        ))}
      </div>
      </>}
    </>
  );
}

export function AuditPage() {
  const t = useT();
  const { session } = useOrg();
  const entries = useApi(() => api.audit(), [session.plan.code]);
  // the menu shows the page as locked, and the api refuses it on its own (403)
  if (!hasModule(session, 'AUDIT')) return <LockedPanel module="AUDIT" error={entries.error} />;
  if (entries.error instanceof ApiError && entries.error.code === 'NOT_CONNECTED') return <NotConnectedPanel title={t('org.nav.audit')} />;
  if (entries.error) return <LockedPanel module="AUDIT" error={entries.error} />;
  return (
    <div className="table-card soft-card">
      <div className="table-caption"><span>{t('org.nav.audit')}</span><span>{session.org.name}</span></div>
      <table>
        <thead><tr><th>{t('org.audit.when')}</th><th>{t('org.audit.actor')}</th><th>{t('org.audit.action')}</th><th>{t('org.audit.detail')}</th></tr></thead>
        <tbody>
          {(entries.data ?? []).map(a => <tr key={a.id}><td className="table-time">{formatDate(a.at, 'short')} {formatTime(a.at)}</td><td>{a.actor}</td><td>{t(`audit.${a.code}` as TKey)}</td><td>{a.detail}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}
