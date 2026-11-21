import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { api } from '../api';
import { errorText, formatDay, useT, type TKey } from '../i18n';
import { useApi } from '../shared/use-api';
import { Brand, Pill, PrototypeTag, planName } from '../shared/ui';
import { STATUS_TONE } from '../org/Plan';

/**
 * Platform console (SUPER_ADMIN, SUPPORT). Read-only list for now; the platform actions
 * (manual suspension, audit viewer) come in a later pass.
 */
export function PlatformConsole() {
  const t = useT();
  const orgs = useApi(() => api.organizations(), []);
  return (
    <main className="decisions-page landing-bg">
      <header className="landing-nav pill-nav"><Brand /><PrototypeTag /><Link href="/" className="btn-light"><ArrowLeft size={15} /> {t('common.home')}</Link></header>
      <section className="decisions-content platform-content">
        <div className="label">{t('platform.eyebrow')}</div>
        <h1>{t('platform.title')}</h1>
        {orgs.error ? <p className="safe-note" role="alert">{errorText(t, orgs.error)} {t('platform.roleHint')}</p> : (
          <div className="table-card soft-card">
            <table>
              <thead><tr><th>{t('platform.org')}</th><th>{t('platform.type')}</th><th>{t('platform.plan')}</th><th>{t('platform.status')}</th><th>{t('platform.sites')}</th><th>{t('platform.staff')}</th><th>{t('platform.due')}</th></tr></thead>
              <tbody>
                {(orgs.data ?? []).map(o => (
                  <tr key={o.id}>
                    <td>{o.name}</td>
                    <td>{t(`orgType.${o.type}` as TKey)}</td>
                    <td>{planName(t, o.plan)}</td>
                    <td><Pill tone={STATUS_TONE[o.status]}>{t(`status.${o.status}` as TKey)}</Pill>{o.suspensionReason && <small className="cell-sub">{t(`suspension.${o.suspensionReason}` as TKey)}</small>}</td>
                    <td>{o.sites}</td>
                    <td>{o.staff}</td>
                    <td>{o.dueDate ? formatDay(o.dueDate) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
