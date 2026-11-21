/**
 * Public pages for customers. No account and no login: they are reached by the QR code of a queue
 * (/q/:code) or by a link (/t/:id for a ticket, /rdv/:token for an appointment). The page only
 * sends the code it was given; the organization and the site are found by the server.
 */
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowRight, CalendarDays, Check, CheckCircle2, Clock3, MapPin, ShieldCheck, Ticket as TicketIcon, Users } from 'lucide-react';
import { api, type OrgType, type Ticket } from '../api';
import { VocabularyProvider, errorText, formatDate, formatTime, useT } from '../i18n';
import { useApi } from '../shared/use-api';
import { Brand, ConfirmDialog, ErrorNote, Pill, PrototypeTag } from '../shared/ui';

function CustomerShell({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="client-app">
      <header className="client-top"><Brand /><PrototypeTag /></header>
      <main className="client-main customer-main">{children}</main>
      <footer className="customer-foot">{t('customer.footer')}</footer>
    </div>
  );
}

/** Same neutral page whatever the reason (suspended, not paid, closed account). */
function Unavailable() {
  const t = useT();
  return <CustomerShell><div className="empty-state" data-testid="service-unavailable"><div className="empty-icon"><Clock3 size={24} /></div><h1>{t('customer.unavailable.title')}</h1><p className="muted">{t('customer.unavailable.text')}</p></div></CustomerShell>;
}

function Loading({ error }: { error: unknown }) {
  const t = useT();
  return <CustomerShell><div className="empty-state"><p className="muted">{error ? errorText(t, error) : t('common.loading')}</p></div></CustomerShell>;
}

function WithVocabulary({ type, children }: { type: OrgType; children: ReactNode }) {
  return <VocabularyProvider type={type}>{children}</VocabularyProvider>;
}

// ---------------------------------------------------------------- queue page (from the QR code)

export function PublicQueuePage({ code }: { code: string }) {
  const queue = useApi(() => api.publicQueue(code), [code]);
  if (!queue.data) return <Loading error={queue.error} />;
  if (!queue.data.available) return <WithVocabulary type={queue.data.orgType}><Unavailable /></WithVocabulary>;
  return <WithVocabulary type={queue.data.orgType}><QueueContent code={code} /></WithVocabulary>;
}

function QueueContent({ code }: { code: string }) {
  const t = useT();
  const [, navigate] = useLocation();
  const { data: q } = useApi(() => api.publicQueue(code), [code]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!q) return null;
  const take = () => {
    setBusy(true); setError(null);
    api.takeTicket(code, name).then(ticket => navigate(`/t/${ticket.id}`)).catch(e => { setError(e); setBusy(false); });
  };
  return (
    <CustomerShell>
      <div className="detail-hero soft-card">
        <div className="detail-org-top">
          <span className="org-mark large" style={{ background: q.tint, color: q.color }}>{q.shortName}</span>
          <div><Pill tone={q.open ? 'green' : 'amber'}>{q.open ? t('customer.queue.openHours', { from: q.opensAt, to: q.closesAt }) : t('customer.queue.closed')}</Pill><h1>{q.siteName}</h1><p>{q.queueName}</p></div>
        </div>
        <div className="detail-address"><MapPin size={15} />{q.address}, {q.city}</div>
        <div className="detail-queue-stats">
          <div><small>{t('customer.queue.waiting')}</small><b>{t('customer.queue.people', { n: q.waiting })}</b></div>
          <div><small>{t('customer.queue.estimate')}</small><b>{t('common.minutes', { n: q.estimatedWaitMinutes })}</b></div>
        </div>
      </div>
      <div className="detail-columns">
        <section className="soft-card queue-picker">
          <div className="label">{t('customer.queue.joinEyebrow')}</div>
          <h2>{t('customer.queue.joinTitle')}</h2>
          <label className="appointment-field">{t('customer.queue.nameLabel')}<input value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder={t('customer.queue.namePlaceholder')} /></label>
          {!q.open && <p className="safe-note" role="alert">{t('error.QUEUE_CLOSED')}</p>}
          <ErrorNote error={error} />
          <button className="btn-dark full-width" data-testid="take-ticket" disabled={busy || !q.open} onClick={take}>{busy ? t('common.wait') : t('customer.queue.take')} <ArrowRight size={16} /></button>
          <p className="safe-note"><ShieldCheck size={14} /> {t('customer.queue.noAccount')}</p>
        </section>
        <section className="soft-card book-card">
          <div className="label">{t('customer.queue.bookEyebrow')}</div>
          <h2>{t('customer.queue.bookTitle')}</h2>
          <p className="muted">{t('customer.queue.bookText')}</p>
          <Link href={`/q/${code}/rdv`} className="btn-light full-width"><CalendarDays size={16} /> {t('customer.queue.book')}</Link>
        </section>
      </div>
    </CustomerShell>
  );
}

// ---------------------------------------------------------------- ticket tracking (link /t/:id)

export function TicketPage({ id }: { id: string }) {
  const ticket = useApi(() => api.ticket(id), [id]);
  if (!ticket.data) return <Loading error={ticket.error} />;
  return <WithVocabulary type={ticket.data.orgType}><TicketContent ticket={ticket.data} /></WithVocabulary>;
}

function TicketContent({ ticket }: { ticket: Ticket }) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const live = ticket.status === 'WAITING' || ticket.status === 'CALLED';
  const state = ticket.status === 'CALLED' ? 'turn' : ticket.status === 'WAITING' && ticket.position <= 2 ? 'near' : 'waiting';
  const cancel = () => { setConfirm(false); api.cancelTicket(ticket.id).catch(setError); };

  if (!live) {
    const key = ticket.status === 'SERVED' ? 'customer.ticket.served' : ticket.status === 'NO_SHOW' ? 'customer.ticket.noShow' : 'customer.ticket.cancelled';
    return <CustomerShell><div className="empty-state"><div className="empty-icon"><TicketIcon size={25} /></div><div className="label">{ticket.code}</div><h1>{t(key)}</h1><p className="muted">{ticket.siteName} · {ticket.queueName}</p></div></CustomerShell>;
  }
  return (
    <CustomerShell>
      <div className="ticket-page-head"><div><div className="label">{t('customer.ticket.eyebrow')}</div><h1>{t('customer.ticket.title')}</h1></div></div>
      {ticket.readOnly && <div className="offline-alert"><Clock3 size={17} /><div><b>{t('customer.unavailable.title')}</b><span>{t('customer.ticket.readOnly')}</span></div></div>}
      <article className={`live-ticket soft-card ${state === 'near' ? 'near' : state === 'turn' ? 'turn' : ''}`}>
        <div className="live-ticket-top">
          <span className="ticket-org"><span className="org-mark tiny" style={{ background: ticket.tint, color: ticket.color }}>{ticket.shortName}</span><span><b>{ticket.siteName}</b><small>{ticket.queueName}</small></span></span>
          <Pill tone={state === 'near' ? 'amber' : 'green'}>{t(state === 'turn' ? 'customer.ticket.turn' : state === 'near' ? 'customer.ticket.near' : 'customer.ticket.inProgress')}</Pill>
        </div>
        <div className="ticket-number-area">
          <div><small>{t('customer.ticket.number')}</small><strong data-testid="ticket-code">{ticket.code}</strong><span>{t('customer.ticket.takenAt', { time: formatTime(ticket.createdAt) })}</span></div>
          <div className={`progress-ring ${state === 'turn' ? 'complete' : ''}`}><div><b>{state === 'turn' ? '✓' : ticket.position}</b><small>{t('customer.ticket.position')}</small></div></div>
        </div>
        <div className="ticket-status-message">
          {state === 'turn'
            ? <><CheckCircle2 size={19} /> {t('customer.ticket.goTo', { counter: ticket.counter })}</>
            : <><Clock3 size={18} /> <span>{t('customer.ticket.waitLine', { position: ticket.position, minutes: ticket.estimatedWaitMinutes })}</span></>}
        </div>
        <ErrorNote error={error} />
        {!ticket.readOnly && <button className="cancel-link" onClick={() => setConfirm(true)}>{t('customer.ticket.cancel')}</button>}
      </article>
      <div className="ticket-help soft-card"><div className="help-icon"><Users size={17} /></div><div><b>{t('customer.ticket.keepLinkTitle')}</b><p>{t('customer.ticket.keepLinkText')}</p></div></div>
      <button className="proto-action" onClick={() => api.prototype.simulateCall(ticket.id)}>{t('proto.simulateCall')}</button>
      {confirm && <ConfirmDialog title={t('customer.ticket.cancelTitle')} message={t('customer.ticket.cancelText')} confirm={t('customer.ticket.cancelConfirm')} onClose={() => setConfirm(false)} onConfirm={cancel} />}
    </CustomerShell>
  );
}

// ---------------------------------------------------------------- appointment by email (/q/:code/rdv)

const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '14:00', '14:30', '15:00'];
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function BookingPage({ code }: { code: string }) {
  const queue = useApi(() => api.publicQueue(code), [code]);
  if (!queue.data) return <Loading error={queue.error} />;
  if (!queue.data.available) return <WithVocabulary type={queue.data.orgType}><Unavailable /></WithVocabulary>;
  return <WithVocabulary type={queue.data.orgType}><BookingContent code={code} siteName={queue.data.siteName} queueName={queue.data.queueName} /></WithVocabulary>;
}

function BookingContent({ code, siteName, queueName }: { code: string; siteName: string; queueName: string }) {
  const t = useT();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const [day, setDay] = useState(localDay(tomorrow));
  const [slot, setSlot] = useState(SLOTS[1]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [link, setLink] = useState<string | null>(null);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    api.bookAppointment(code, {
      email: String(data.get('email') ?? ''), name: String(data.get('name') ?? ''), reason: String(data.get('reason') ?? ''),
      startsAt: new Date(`${day}T${slot}:00`).toISOString(),
    }).then(booking => setLink(booking.manageLink)).catch(setError).finally(() => setBusy(false));
  };
  if (link) {
    return (
      <CustomerShell>
        <div className="success-wrap">
          <div className="success-icon"><Check size={28} /></div>
          <div className="label">{t('customer.booking.doneEyebrow')}</div>
          <h1>{t('customer.booking.doneTitle')}</h1>
          <p className="muted">{t('customer.booking.doneText')}</p>
          <div className="proto-note"><PrototypeTag /> {t('customer.booking.protoLink')}</div>
          <Link href={link} className="btn-dark" data-testid="manage-link">{t('customer.booking.open')} <ArrowRight size={16} /></Link>
        </div>
      </CustomerShell>
    );
  }
  return (
    <CustomerShell>
      <Link href={`/q/${code}`} className="back-link">{t('customer.booking.back')}</Link>
      <form className="soft-card book-card booking-form" onSubmit={submit}>
        <div className="label">{siteName} · {queueName}</div>
        <h2>{t('customer.booking.title')}</h2>
        <p className="muted">{t('customer.booking.text')}</p>
        <label className="appointment-field">{t('customer.booking.date')}<input type="date" min={localDay(new Date())} value={day} onChange={e => setDay(e.target.value)} required /></label>
        <div className="slots-row">{SLOTS.map(time => <button type="button" key={time} onClick={() => setSlot(time)} className={`slot ${slot === time ? 'selected' : ''}`}>{time}</button>)}</div>
        <label className="appointment-field">{t('customer.booking.name')}<input name="name" required maxLength={60} /></label>
        <label className="appointment-field">{t('customer.booking.email')}<input name="email" type="email" required placeholder={t('customer.booking.emailPlaceholder')} /></label>
        <label className="appointment-field">{t('customer.booking.reason')}<input name="reason" maxLength={200} placeholder={queueName} /></label>
        <ErrorNote error={error} />
        <button type="submit" className="btn-dark full-width" disabled={busy}>{busy ? t('common.wait') : t('customer.booking.submit')} <ArrowRight size={15} /></button>
        <p className="safe-note"><ShieldCheck size={14} /> {t('customer.booking.limit')}</p>
      </form>
    </CustomerShell>
  );
}

// ---------------------------------------------------------------- management link (/rdv/:token)

export function ManageAppointmentPage({ token }: { token: string }) {
  const appointment = useApi(() => api.appointmentByToken(token), [token]);
  if (!appointment.data) return <Loading error={appointment.error} />;
  return <WithVocabulary type={appointment.data.orgType}><ManageContent token={token} /></WithVocabulary>;
}

function ManageContent({ token }: { token: string }) {
  const t = useT();
  const { data: a } = useApi(() => api.appointmentByToken(token), [token]);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!a) return null;
  const statusKey = a.status === 'BOOKED' ? 'appointment.status.BOOKED' : a.status === 'CANCELLED' ? 'appointment.status.CANCELLED' : a.status === 'COMPLETED' ? 'appointment.status.COMPLETED' : 'appointment.status.NO_SHOW';
  return (
    <CustomerShell>
      <article className="upcoming-appointment soft-card manage-card">
        <div className="upcoming-date"><small>{formatDate(a.startsAt, 'short')}</small><b>{formatTime(a.startsAt)}</b></div>
        <div className="upcoming-info">
          <Pill tone={a.status === 'BOOKED' ? 'green' : 'gray'}>{t(statusKey)}</Pill>
          <h3>{a.siteName}</h3>
          <p>{a.queueName} · {a.reason}</p>
          <div><CalendarDays size={14} /> {formatDate(a.startsAt)} · {formatTime(a.startsAt)}</div>
          <p className="muted">{t('customer.manage.for', { name: a.customerName, email: a.email })}</p>
          {a.readOnly && <p className="safe-note">{t('customer.manage.readOnly')}</p>}
          <ErrorNote error={error} />
          {a.status === 'BOOKED' && !a.readOnly && <button className="cancel-link" onClick={() => setConfirm(true)}>{t('customer.manage.cancel')}</button>}
        </div>
      </article>
      {confirm && <ConfirmDialog title={t('customer.manage.cancelTitle')} message={t('customer.manage.cancelText')} confirm={t('customer.manage.cancelConfirm')} onClose={() => setConfirm(false)} onConfirm={() => { setConfirm(false); api.cancelAppointmentByToken(token).catch(setError); }} />}
    </CustomerShell>
  );
}
