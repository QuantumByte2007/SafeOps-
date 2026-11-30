import { useState } from 'react';
import { ArrowRight, Building2, MapPin, Plus } from 'lucide-react';
import { api, type Site, type SiteInput, type WeeklyHours } from '../api';
import { useT } from '../i18n';
import { ErrorNote, LockedBadge, Modal, Pill, lowestPlanWith } from '../shared/ui';
import { useApi } from '../shared/use-api';
import { PageTools, hasModule, useOrg } from './OrgSpace';

/** Sites of the organization. Their status is not here: only the platform changes a status. */
export function SitesPage() {
  const t = useT();
  const { sites, session, plans } = useOrg();
  const [schedule, setSchedule] = useState<Site | null>(null);
  const canEditSchedule = session.user.role === 'ORG_ADMIN' || session.user.role === 'MANAGER';
  const [editing, setEditing] = useState<Site | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const max = session.plan.maxSites;
  const branding = hasModule(session, 'BRANDING');
  const current = editing && editing !== 'new' ? editing : null;

  const save = (data: FormData) => {
    const text = (name: string) => String(data.get(name) ?? '');
    const input: SiteInput = {
      name: text('name'), city: text('city'), address: text('address'), shortName: text('shortName'), opensAt: text('opensAt'), closesAt: text('closesAt'),
      ...(data.get('color') ? { color: text('color'), tint: `${text('color')}22` } : {}),
    };
    setBusy(true); setError(null);
    (current ? api.updateSite(current.id, input) : api.createSite(input)).then(() => setEditing(null)).catch(setError).finally(() => setBusy(false));
  };

  return (
    <>
      <PageTools>
        <div className="filter-date"><Building2 size={15} /> {t('org.sites.usage', { used: sites.filter(s => !s.readOnly).length, max: max === null ? t('common.unlimited') : max })}</div>
        <button className="btn-teal" onClick={() => { setError(null); setEditing('new'); }}><Plus size={16} /> {t('org.sites.create')}</button>
      </PageTools>
      <div className="sites-grid">
        {sites.map(site => (
          <article className="site-card soft-card" key={site.id}>
            <div className="site-art" style={{ background: `linear-gradient(135deg,${site.tint},#f7f7f2)`, color: site.color }}><Building2 size={26} /></div>
            <div className="site-card-content">
              {site.readOnly && <Pill tone="amber">{t('org.readOnly')}</Pill>}
              <h2>{site.name}</h2>
              <p><MapPin size={14} /> {site.address}, {site.city}</p>
              <span>{t('org.sites.hours', { from: site.opensAt, to: site.closesAt })}</span>
              <div className="drawer-actions"><button className="text-link" disabled={site.readOnly} onClick={() => { setError(null); setEditing(site); }}>{t('org.sites.edit')} <ArrowRight size={14} /></button>
                {canEditSchedule && !site.readOnly && <button className="outline-action"
                  onClick={() => setSchedule(site)}>{t('org.sites.bookingSchedule')}</button>}
              </div>
            </div>
          </article>
        ))}
      </div>
      {schedule && <ScheduleEditor key={schedule.id} site={schedule} onClose={() => setSchedule(null)} />}
      {editing && (
        <Modal eyebrow={t('org.sites.eyebrow')} title={current ? t('org.sites.editTitle', { name: current.name }) : t('org.sites.create')} onClose={() => setEditing(null)} onSubmit={save} submitLabel={t('common.save')} busy={busy} error={error}>
          <label>{t('org.sites.name')}<input required name="name" defaultValue={current?.name ?? ''} /></label>
          <label>{t('org.sites.city')}<input required name="city" defaultValue={current?.city ?? ''} /></label>
          <label>{t('org.sites.address')}<input required name="address" defaultValue={current?.address ?? ''} /></label>
          <label>{t('org.sites.shortName')}<input name="shortName" maxLength={3} defaultValue={current?.shortName ?? ''} /></label>
          <label>{t('org.sites.opensAt')}<input required type="time" name="opensAt" defaultValue={current?.opensAt ?? '09:00'} /></label>
          <label>{t('org.sites.closesAt')}<input required type="time" name="closesAt" defaultValue={current?.closesAt ?? '17:00'} /></label>
          <label className="branding-field">{t('org.sites.color')}
            {branding ? <input type="color" name="color" defaultValue={current?.color ?? '#1fa38a'} /> : <LockedBadge plan={lowestPlanWith('BRANDING', plans)} />}
          </label>
        </Modal>
      )}
      <ErrorNote error={editing ? null : error} />
    </>
  );
}

function ScheduleEditor({ site, onClose }: { site: Site; onClose: () => void }) {
  const t = useT();
  const saved = useApi(() => api.siteHours(site.id), [site.id]);
  const [draft, setDraft] = useState<WeeklyHours[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const intervals = draft ?? saved.data ?? [];
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });

  async function save() {
    if (!saved.data) return;
    setBusy(true);
    setError(null);
    try {
      await api.saveSiteHours(site.id, intervals);
      onClose();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  function change(index: number, row: Partial<WeeklyHours>) {
    setDraft(intervals.map((value, position) => position === index ? { ...value, ...row } : value));
  }

  return <Modal eyebrow={site.name} title={t('org.sites.bookingSchedule')} onClose={onClose}
    onSubmit={save} submitLabel={t('common.save')} busy={busy || !saved.data} error={error ?? saved.error}>
    <p>{t('org.sites.bookingScheduleHelp')}</p>
    {saved.data && intervals.map((item, index) => (
      <fieldset key={index}>
        <label>{t('org.sites.weekday')}
          <select value={item.dayOfWeek} onChange={event => change(index, { dayOfWeek: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7].map(day => <option key={day} value={day}>
              {weekday.format(new Date(Date.UTC(2026, 0, 4 + day)))}
            </option>)}
          </select>
        </label>
        <label>{t('org.sites.opensAt')}<input type="time" value={item.opensAt} required
          onChange={event => change(index, { opensAt: event.target.value })} /></label>
        <label>{t('org.sites.closesAt')}<input type="time" value={item.closesAt} required
          onChange={event => change(index, { closesAt: event.target.value })} /></label>
        <button type="button" className="outline-action" onClick={() =>
          setDraft(intervals.filter((_, position) => position !== index))}>{t('common.delete')}</button>
      </fieldset>
    ))}
    <button type="button" className="btn-light" disabled={!saved.data || intervals.length >= 28} onClick={() =>
      setDraft([...intervals, { dayOfWeek: 1, opensAt: '09:00', closesAt: '17:00' }])}>{t('org.sites.addInterval')}</button>
  </Modal>;
}
