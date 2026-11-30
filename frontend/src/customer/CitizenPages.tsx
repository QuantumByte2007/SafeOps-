import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ApiError, api, type LiveAppointment } from '../api';
import { login, logout, registerCitizen } from '../auth';
import { formatDate, formatTime, useT } from '../i18n';
import { useApi } from '../shared/use-api';
import { ConfirmDialog, ErrorNote } from '../shared/ui';
import { CustomerShell, LiveBookingPage } from './CustomerPages';

function AccountRequired({ path, loading, error }: { path: string; loading: boolean; error: unknown }) {
  const t = useT();
  return <CustomerShell demo={false}>
    <section className="soft-card book-card booking-form">
      <h1>{t('customer.citizen.title')}</h1>
      {loading ? <p>{t('common.loading')}</p> :
        <>
          {!(error instanceof ApiError && error.status === 401) && <ErrorNote error={error} />}
          <button className="btn-dark" onClick={() => login(path)}>{t('customer.citizen.login')}</button>
          <button className="btn-light" onClick={() => registerCitizen(path)}>{t('customer.citizen.register')}</button>
        </>}
    </section>
  </CustomerShell>;
}

export function CitizenBookingPage({ code }: { code: string }) {
  const profile = useApi(api.citizenMe, []);
  if (!profile.data) return <AccountRequired path={'/citizen/book/' + encodeURIComponent(code)}
    loading={profile.loading} error={profile.error} />;
  return <LiveBookingPage key={code} code={code} citizenEmail={profile.data.email} />;
}

export function CitizenPage() {
  const profile = useApi(api.citizenMe, []);
  const proof = new URLSearchParams(window.location.search).get('proof');
  if (!profile.data) return <AccountRequired path={'/citizen' + window.location.search}
    loading={profile.loading} error={profile.error} />;
  return <CitizenAppointments email={profile.data.email} proof={proof} />;
}

function CitizenAppointments({ email, proof }: { email: string; proof: string | null }) {
  const t = useT();
  const [, navigate] = useLocation();
  const bookings = useApi(api.citizenBookings, []);
  const [selected, setSelected] = useState<LiveAppointment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function act(id: string, arrival: boolean) {
    setSelected(null);
    setBusy(true);
    setError(null);
    try {
      if (arrival && proof) {
        const booking = await api.checkInCitizenBooking(id, proof);
        if (booking.ticketId) navigate('/ticket/' + booking.ticketId, { replace: true });
      } else {
        await api.cancelCitizenBooking(id);
      }
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return <CustomerShell demo={false}>
    <section className="soft-card book-card booking-form">
      <h1>{t('customer.citizen.bookings')}</h1>
      <p>{email}</p>
      <button className="btn-light" onClick={logout}>{t('customer.citizen.logout')}</button>
      {proof && <p>{t('customer.citizen.chooseArrival')}</p>}
      {bookings.loading && <p>{t('common.loading')}</p>}
      {bookings.data?.length === 0 && <p>{t('customer.citizen.noBookings')}</p>}
      <ErrorNote error={error ?? bookings.error} />
      {bookings.data?.map(booking => {
        const open = booking.status === 'BOOKED' && !booking.ticketId;
        return <article key={booking.id} className="soft-card book-card">
          {booking.serviceName && <h2>{booking.serviceName}</h2>}
          <p>{formatDate(booking.startsAt)} <strong>{formatTime(booking.startsAt)}</strong></p>
          <p>{t(('appointment.status.' + booking.status) as 'appointment.status.BOOKED')}</p>
          {booking.ticketId && <Link href={'/ticket/' + booking.ticketId} className="btn-light">{t('customer.manage.openTicket')}</Link>}
          {open && proof && Math.abs(Date.parse(booking.startsAt) - Date.now()) <= 15 * 60 * 1000 &&
            <button className="btn-dark" disabled={busy} onClick={() => void act(booking.id, true)}>{t('customer.arrival.confirm')}</button>}
          {open && !proof && Date.parse(booking.startsAt) > Date.now() &&
            <button className="btn-light" disabled={busy} onClick={() => setSelected(booking)}>{t('customer.manage.cancel')}</button>}
        </article>;
      })}
    </section>
    {selected && <ConfirmDialog title={t('customer.manage.cancelTitle')} message={t('customer.manage.cancelText')}
      confirm={t('customer.manage.cancel')} onClose={() => setSelected(null)} onConfirm={() => act(selected.id, false)} />}
  </CustomerShell>;
}
