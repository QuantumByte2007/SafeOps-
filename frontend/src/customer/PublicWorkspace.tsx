import { Link } from 'wouter';
import { api } from '../api';
import { useT } from '../i18n';
import { useApi } from '../shared/use-api';
import { ErrorNote } from '../shared/ui';
import { CustomerShell } from './CustomerPages';

export function PublicWorkspacePage({ slug }: { slug: string }) {
  const t = useT();
  const result = useApi(async () => {
    const profile = await api.publicWorkspace(slug);
    return { profile, queues: await api.publicWorkspaceQueues(slug) };
  }, [slug]);

  return <CustomerShell demo={false}>
    <ErrorNote error={result.error} />
    {result.loading && <p>{t('common.loading')}</p>}
    {result.data && <section className="soft-card book-card">
      <header>
        {result.data.profile.logoUrl && <img className="org-mark" src={result.data.profile.logoUrl} alt="" referrerPolicy="no-referrer" />}
        <h1 style={{ color: result.data.profile.color }}>{result.data.profile.name}</h1>
        {result.data.profile.address && <p>{result.data.profile.address}</p>}
        {[result.data.profile.contactPhone, result.data.profile.contactEmail].filter(Boolean).map(contact => <p key={contact}>{contact}</p>)}
        <p>{t('org.sites.hours', { from: result.data.profile.opensAt, to: result.data.profile.closesAt })}</p>
      </header>
      <h2>{t('customer.workspace.services')}</h2>
      {result.data.queues.length === 0 && <p>{t('customer.workspace.noServices')}</p>}
      {result.data.queues.map(queue => <div className="public-link-row" key={queue.code}>
        <h3>{queue.name}</h3>
        {queue.open && <Link href={'/queue/' + encodeURIComponent(queue.code)} className="btn-light">{t('customer.queue.take')}</Link>}
        <Link href={'/queue/' + encodeURIComponent(queue.code) + '/book'} className="btn-dark">{t('customer.queue.book')}</Link>
      </div>)}
    </section>}
  </CustomerShell>;
}
