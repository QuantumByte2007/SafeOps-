import { useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Clock3, Repeat2, Ticket } from 'lucide-react';
import { api, type Counter } from '../api';
import { formatTime, useT } from '../i18n';
import { useApi } from '../shared/use-api';
import { Button, ErrorNote, LockedBadge, Pill, lowestPlanWith } from '../shared/ui';
import { hasModule, useOrg } from './OrgSpace';

const TRANSFER_CONNECTED = false;

export function CounterPage() {
  const t = useT();
  const { site } = useOrg();
  const queues = useApi(() => api.queues(site!.id), [site!.id]);
  const [chosen, setChosen] = useState<string | null>(null);
  const queueId = queues.data?.find(q => q.id === chosen)?.id ?? queues.data?.[0]?.id ?? null;
  if (queues.error) return <ErrorNote error={queues.error} />;
  if (!queues.data) return <p className="muted">{t('common.loading')}</p>;
  if (!queueId) return <div className="soft-card empty-panel"><h2>{t('org.counter.noQueue')}</h2></div>;
  return <CounterBoard key={queueId} queueId={queueId} onChoose={setChosen} />;
}

function CounterBoard({ queueId, onChoose }: { queueId: string; onChoose: (id: string) => void }) {
  const t = useT();
  const { session, plans } = useOrg();
  const board = useApi(() => api.counter(queueId), [queueId]);
  const [error, setError] = useState<unknown>(null);
  const [transferTo, setTransferTo] = useState('');
  const run = (action: Promise<Counter>) => { setError(null); action.catch(setError); };
  const c = board.data;
  if (board.error) return <ErrorNote error={board.error} />;
  if (!c) return <p className="muted">{t('common.loading')}</p>;
  const open = c.queue.open;
  const current = c.current;
  const next = c.waiting[0];
  const canTransfer = hasModule(session, 'TICKET_TRANSFER');
  const allQueues = [c.queue, ...c.otherQueues].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <div className="counter-status soft-card">
        <span className={`counter-light ${open ? 'opened' : ''}`} />
        <div><b>{c.queue.counter}</b><small>{t(open ? 'org.counter.openHint' : 'org.counter.closedHint')}</small></div>
        <div className="counter-actions">
          <select aria-label={t('org.counter.queue')} value={queueId} onChange={e => onChoose(e.target.value)} className="plain-select">
            {allQueues.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}
          </select>
          <Button kind={open ? 'light' : 'teal'} onClick={() => run(api.setQueueOpen(queueId, !open))}>{t(open ? 'org.counter.close' : 'org.counter.open')}</Button>
        </div>
      </div>
      <ErrorNote error={error} />
      {!open ? (
        <div className="empty-counter"><div className="counter-empty-icon"><Ticket size={26} /></div><h2>{t('org.counter.closedTitle')}</h2><p>{t('org.counter.closedText')}</p></div>
      ) : (
        <div className="counter-grid">
          <section className="current-customer soft-card">
            <div className="counter-section-head"><div><div className="label">{t('org.counter.servingEyebrow')}</div><h2>{t('org.counter.current')}</h2></div><span className="live-badge"><i /> {t('org.counter.live')}</span></div>
            {current ? (
              <div className="customer-current">
                <div className="customer-id"><small>{t('org.counter.ticketNumber')}</small><b>{current.code}</b></div>
                <div className="current-name"><span className="profile-avatar mini">{(current.customerName || '?').slice(0, 2).toUpperCase()}</span><span><b>{current.customerName || t('org.counter.anonymous')}</b><small>{current.queueName}</small></span><Pill>{t('org.counter.called')}</Pill></div>
                <div className="wait-info"><span><Clock3 size={15} /> {t('org.counter.calledAt', { time: current.calledAt ? formatTime(current.calledAt) : '—' })}</span></div>
                <div className="action-row">
                  <Button kind="teal" onClick={() => run(api.callNext(queueId))}><ArrowRight size={16} /> {t('org.counter.callNext')}</Button>
                  <button className="outline-action" onClick={() => run(api.served(current.id))}><Check size={16} /> {t('org.counter.served')}</button>
                  <button className="outline-action" onClick={() => run(api.noShow(current.id))}>{t('org.counter.noShow')}</button>
                </div>
                {/* ticket transfer is not offered by queue-service yet (step 2B) */}
                {TRANSFER_CONNECTED ? <div className="transfer-row">
                  <Repeat2 size={16} />
                  <select aria-label={t('org.counter.transferTo')} value={transferTo} onChange={e => setTransferTo(e.target.value)} disabled={!canTransfer || !c.otherQueues.length} className="plain-select">
                    <option value="">{t('org.counter.transferTo')}</option>
                    {c.otherQueues.map(q => <option key={q.id} value={q.id}>{q.name}</option>)}
                  </select>
                  {/* the button stays clickable when locked so the server's 403 can be seen */}
                  <button className="outline-action" disabled={canTransfer && !transferTo} onClick={() => run(api.transferTicket(current.id, transferTo || c.otherQueues[0]?.id || queueId))}>{t('org.counter.transfer')}</button>
                  {!canTransfer && <LockedBadge plan={lowestPlanWith('TICKET_TRANSFER', plans)} />}
                </div> : <p className="muted small-print transfer-row" data-testid="transfer-not-connected"><Repeat2 size={16} /> {t('org.counter.transferLater')}</p>}
              </div>
            ) : (
              <div className="counter-empty small-empty">
                <CheckCircle2 size={24} />
                <h3>{t('org.counter.nobody')}</h3>
                <p>{next ? t('org.counter.ready', { code: next.code }) : t('org.counter.noneWaiting')}</p>
                {next && <Button kind="teal" onClick={() => run(api.callNext(queueId))}>{t('org.counter.call', { code: next.code })} <ArrowRight size={15} /></Button>}
              </div>
            )}
          </section>
          <section className="waiting-list soft-card">
            <div className="counter-section-head"><div><div className="label">{t('org.counter.waitingEyebrow')}</div><h2>{t('org.counter.waiting')} <span>{c.waiting.length}</span></h2></div></div>
            {c.waiting.length === 0 && <p className="muted">{t('org.counter.noneWaiting')}</p>}
            {c.waiting.map((w, i) => (
              <div className="wait-row" key={w.id}><span className="wait-index">{String(i + 1).padStart(2, '0')}</span><span className="wait-ticket">{w.code}</span><span className="wait-name">{w.customerName || t('org.counter.anonymous')}</span><span className="wait-time">{t('common.minutes', { n: w.estimatedWaitMinutes })}</span></div>
            ))}
          </section>
        </div>
      )}
    </>
  );
}
