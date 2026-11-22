/**
 * The real backend, through the api-gateway. Only ./api.ts imports this file; screens never do.
 * It turns the server's answers into the types of ./api.ts, so the screens do not change.
 *
 *   /api/platform/**      platform-service: plans, signup, me, sites, staff
 *   /api/queues, /api/tickets            queue-service (staff side)
 *   /api/appointments                    appointment-service (staff side)
 */
import {
  ApiError, type BillingOverview, type DowngradeChoice, type PlanChange,
  type Appointment, type Checkout, type Counter, type Dashboard, type OnboardingInput, type OrgStatus, type OrgType,
  type Plan, type PlanCode, type Queue, type QueueInput, type Session, type SignupDraft, type Site, type SiteInput,
  type StaffInput, type StaffMember, type Ticket,
} from './api';
import { http, serverChanged } from './http';
import { dayOf, today as todayInCasablanca } from './clock';

// ---------------------------------------------------------------- what the server sends

type ServerPlan = Omit<Plan, 'monthlyPrice'> & { monthlyPrice: number | null };
type ServerMe = { user: Session['user']; org: Session['org'] | null; plan: ServerPlan | null; billing: Session['billing'] | null };
type ServerQueue = { id: number; siteId: string; name: string; prefix: string; counter: string; avgServiceMinutes: number; waiting: number; estimatedWaitMinutes: number; open: boolean };
type ServerTicket = { id: string; code: string; status: Ticket['status']; queueId: number; queueName: string; counter: string; customerName: string | null; position: number; estimatedWaitMinutes: number; createdAt: string; calledAt: string | null };
type ServerCounter = { queue: ServerQueue; current: ServerTicket | null; waiting: ServerTicket[] };
type ServerAppointment = { id: string; siteId: string; queueId: number; startsAt: string; reason: string; status: Appointment['status']; createdAt: string };
type ServerSignupStatus = {
  organizationId: string; organizationName: string; type: OrgType; plan: PlanCode; status: OrgStatus; email: string; emailVerified: boolean;
  checkout: { plan: PlanCode; monthlyPriceMinor: number | null; periodStart: string; periodEnd: string; days: number; daysInMonth: number; nextFullPayment: string };
};
export type Invitation = { member: StaffMember; temporaryPassword: string };
export type OutboxMessage = { recipient: string; subject: string; body: string };

/** Prices are stored in centimes (minor units); the screens show dirhams. */
const dirhams = (minor: number | null) => (minor === null ? null : minor / 100);
const plan = (p: ServerPlan): Plan => ({ ...p, monthlyPrice: dirhams(p.monthlyPrice) });

// ---------------------------------------------------------------- reference

export const plans = async () => (await http<ServerPlan[]>('GET', '/api/platform/plans', undefined, { auth: false })).map(plan);

// ---------------------------------------------------------------- organization space

export async function session(): Promise<Session> {
  const me = await http<ServerMe>('GET', '/api/platform/me');
  if (!me.org || !me.plan) throw new ApiError(403, 'NO_ORGANIZATION');
  return { user: me.user, org: me.org, plan: plan(me.plan), billing: me.billing ?? { notice: 'NONE', dueDate: null, suspendOn: null } };
}

export const sites = () => http<Site[]>('GET', '/api/platform/sites');
export const createSite = (input: SiteInput) => http<Site>('POST', '/api/platform/sites', input);
export const updateSite = (id: string, input: SiteInput) => http<Site>('PUT', `/api/platform/sites/${encodeURIComponent(id)}`, input);

const queue = (q: ServerQueue): Queue => ({ ...q, id: String(q.id), publicCode: '' });

export const queues = async (siteId: string) =>
  (await http<ServerQueue[]>('GET', `/api/queues?siteId=${encodeURIComponent(siteId)}`)).map(queue);
export const createQueue = async (siteId: string, input: QueueInput) =>
  queue(await http<ServerQueue>('POST', '/api/queues', { siteId, ...input, prefix: input.prefix.toUpperCase() }));
export const updateQueue = async (id: string, input: QueueInput) =>
  queue(await http<ServerQueue>('PUT', `/api/queues/${encodeURIComponent(id)}`, { ...input, prefix: input.prefix.toUpperCase() }));
export const deleteQueue = (id: string) => http<void>('DELETE', `/api/queues/${encodeURIComponent(id)}`);

async function counterView(view: ServerCounter): Promise<Counter> {
  const [all, siteList, me] = await Promise.all([queues(view.queue.siteId), sites(), session()]);
  const site = siteList.find(s => s.id === view.queue.siteId);
  const ticket = (t: ServerTicket): Ticket => ({
    ...t, queueId: String(t.queueId), customerName: t.customerName ?? '',
    siteId: view.queue.siteId, siteName: site?.name ?? '', shortName: site?.shortName ?? '', color: site?.color ?? '', tint: site?.tint ?? '',
    orgType: me.org.type, readOnly: false,
  });
  return {
    queue: queue(view.queue),
    current: view.current ? ticket(view.current) : null,
    waiting: view.waiting.map(ticket),
    otherQueues: all.filter(q => q.id !== String(view.queue.id)),
    readOnly: false,
  };
}

export const counter = async (queueId: string) => counterView(await http<ServerCounter>('GET', `/api/queues/${encodeURIComponent(queueId)}/counter`));
export const setQueueOpen = async (queueId: string, open: boolean) => counterView(await http<ServerCounter>('PUT', `/api/queues/${encodeURIComponent(queueId)}/status`, { open }));
export const callNext = async (queueId: string) => counterView(await http<ServerCounter>('POST', `/api/queues/${encodeURIComponent(queueId)}/call-next`));
export const served = async (ticketId: string) => counterView(await http<ServerCounter>('POST', `/api/tickets/${encodeURIComponent(ticketId)}/served`));
export const noShow = async (ticketId: string) => counterView(await http<ServerCounter>('POST', `/api/tickets/${encodeURIComponent(ticketId)}/no-show`));

export async function siteAppointments(siteId: string): Promise<Appointment[]> {
  const [list, queueList, me, siteList] = await Promise.all([
    http<ServerAppointment[]>('GET', `/api/appointments?siteId=${encodeURIComponent(siteId)}`), queues(siteId), session(), sites(),
  ]);
  const siteName = siteList.find(s => s.id === siteId)?.name ?? '';
  return list.map(a => ({
    id: a.id, siteId: a.siteId, siteName, queueId: String(a.queueId), queueName: queueList.find(q => q.id === String(a.queueId))?.name ?? '',
    // the customer's name and e-mail come with public booking (step 2B)
    startsAt: a.startsAt, reason: a.reason, customerName: '', email: '', status: a.status, orgType: me.org.type, readOnly: false,
  }));
}

async function closeAppointment(id: string, action: 'complete' | 'no-show'): Promise<Appointment> {
  const a = await http<ServerAppointment>('POST', `/api/appointments/${encodeURIComponent(id)}/${action}`);
  return (await siteAppointments(a.siteId)).find(x => x.id === a.id)!;
}
export const completeAppointment = (id: string) => closeAppointment(id, 'complete');
export const noShowAppointment = (id: string) => closeAppointment(id, 'no-show');

/** CSV of the site's appointments, built from the server's list (EXPORT module). */
export async function exportAppointments(siteId: string, canExport: boolean): Promise<string> {
  if (!canExport) throw new ApiError(403, 'MODULE_LOCKED');
  const rows = await siteAppointments(siteId);
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return ['startsAt;queue;reason;status', ...rows.map(a => [a.startsAt, a.queueName, a.reason, a.status].map(cell).join(';'))].join('\n');
}

/** Waiting and open queues from queue-service, appointments from appointment-service. */
export async function dashboard(siteId: string): Promise<Dashboard> {
  const [queueList, appointments] = await Promise.all([queues(siteId), siteAppointments(siteId)]);
  const day = todayInCasablanca();
  return {
    waiting: queueList.reduce((n, q) => n + q.waiting, 0),
    // not counted by the server yet (statistics come with step 2B)
    servedToday: null,
    appointmentsToday: appointments.filter(a => a.status === 'BOOKED' && dayOf(a.startsAt) === day).length,
    openQueues: queueList.filter(q => q.open).length,
  };
}

export const staff = () => http<StaffMember[]>('GET', '/api/platform/staff');
export const inviteStaff = (input: StaffInput) => http<Invitation>('POST', '/api/platform/staff', input);
export const setStaffActive = (id: string, active: boolean) => http<StaffMember[]>('PUT', `/api/platform/staff/${encodeURIComponent(id)}/active`, { active });

// ---------------------------------------------------------------- signup

/**
 * The unfinished signup lives in this tab only (sessionStorage): the choices made before the
 * account exists, then the signup id and its secret token, which prove the browser's right to
 * follow the signup (verify, pay) before it can sign in.
 */
type Stored = { type: OrgType | null; plan: PlanCode | null; orgName: string; adminName: string; email: string; signupId: string | null; signupToken: string | null };
const KEY = 'tiko-signup';
const empty = (): Stored => ({ type: null, plan: null, orgName: '', adminName: '', email: '', signupId: null, signupToken: null });

function stored(): Stored {
  try {
    return { ...empty(), ...(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<Stored>) };
  } catch {
    return empty();
  }
}
function store(value: Stored) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch { /* private mode: the signup cannot be resumed after a reload */ }
  serverChanged();
}

const signupHeaders = (s: Stored) => ({ 'X-Signup-Token': s.signupToken ?? '' });

async function signupStatus(s: Stored): Promise<ServerSignupStatus | null> {
  if (!s.signupId) return null;
  try {
    return await http<ServerSignupStatus>('GET', `/api/platform/signup/${encodeURIComponent(s.signupId)}`, undefined, { auth: false, headers: signupHeaders(s) });
  } catch (e) {
    // expired or unknown: start again
    if (e instanceof ApiError && e.status === 404) { store(empty()); return null; }
    throw e;
  }
}

export async function signupDraft(): Promise<SignupDraft> {
  const s = stored();
  const status = await signupStatus(stored());
  return {
    type: status?.type ?? s.type, plan: status?.plan ?? s.plan,
    orgName: status?.organizationName ?? s.orgName, adminName: s.adminName, email: status?.email ?? s.email,
    emailVerified: status?.emailVerified ?? false, orgId: status?.organizationId ?? null, status: status?.status ?? null,
    onboarded: false,
  };
}

export async function signupChoose(type: OrgType, planCode: PlanCode | null): Promise<SignupDraft> {
  const s = stored();
  // a new choice after an account was created starts a new signup
  store({ ...(s.signupId ? empty() : s), type, plan: planCode });
  return signupDraft();
}

export async function signupAccount(orgName: string, adminName: string, email: string, password: string): Promise<SignupDraft> {
  const s = stored();
  if (!s.type || !s.plan) throw new ApiError(400, 'INVALID');
  const created = await http<{ signupId: string; signupToken: string }>('POST', '/api/platform/signup',
    { organizationName: orgName, type: s.type, plan: s.plan, adminName, email, password }, { auth: false });
  store({ ...s, orgName, adminName, email, signupId: created.signupId, signupToken: created.signupToken });
  return signupDraft();
}

/** SIMULATED e-mail: the messages the platform "sent" for this signup (no e-mail leaves the server). */
export async function signupEmails(): Promise<OutboxMessage[]> {
  const s = stored();
  if (!s.signupId) return [];
  return http<OutboxMessage[]>('GET', `/api/platform/signup/${encodeURIComponent(s.signupId)}/emails`, undefined, { auth: false, headers: signupHeaders(s) });
}

export const signupVerify = async (token: string) => {
  await http<{ verified: boolean }>('POST', '/api/platform/signup/verify', { token }, { auth: false });
};

export async function checkout(): Promise<Checkout> {
  const status = await signupStatus(stored());
  if (!status) throw new ApiError(404, 'NOT_FOUND');
  const c = status.checkout;
  return { plan: c.plan, monthlyPrice: dirhams(c.monthlyPriceMinor), periodStart: c.periodStart, periodEnd: c.periodEnd, days: c.days, daysInMonth: c.daysInMonth, nextFullPayment: c.nextFullPayment };
}

/**
 * Opens the payment provider's checkout (Stripe TEST mode, or the fake provider's SIMULATED page)
 * and sends the browser there. The organization becomes ACTIVE only when the provider's signed
 * event reaches the platform, never because the browser comes back.
 */
export async function pay() {
  const s = stored();
  if (!s.signupId) throw new ApiError(404, 'NOT_FOUND');
  const { redirectUrl } = await http<{ redirectUrl: string }>('POST', `/api/platform/signup/${encodeURIComponent(s.signupId)}/checkout`, undefined,
    { auth: false, headers: signupHeaders(s) });
  window.location.assign(redirectUrl);
}

/** The fake provider's page: "pay" the session (the platform signs and processes the event). */
export const completeFakePayment = async (session: string) => {
  await http('POST', '/api/platform/payments/fake/complete', { session }, { auth: false });
};

/** After the first sign-in: the first site, its first queue, and optionally a colleague. */
export async function onboarding(input: OnboardingInput): Promise<{ invited: { email: string; temporaryPassword: string } | null }> {
  const site = await createSite({ name: input.siteName, city: input.city, address: input.address, shortName: '', opensAt: '09:00', closesAt: '17:00' });
  await createQueue(site.id, { name: input.queueName || 'Accueil', prefix: input.prefix || 'A', counter: 'Poste 1', avgServiceMinutes: 5 });
  // the signup draft is kept: clearing it now would send this tab back to step 1 (it expires on
  // the server after 7 days, and a new choice of type starts a new signup)
  const email = input.inviteEmail.trim();
  if (!email) return { invited: null };
  const invitation = await inviteStaff({ name: email.split('@')[0], email, role: 'AGENT', siteIds: [site.id] });
  return { invited: { email: invitation.member.email, temporaryPassword: invitation.temporaryPassword } };
}

// ---------------------------------------------------------------- billing (ORG_ADMIN)

export const billing = () => http<BillingOverview>('GET', '/api/platform/billing');
export const previewPlanChange = (target: PlanCode) => http<PlanChange>('GET', `/api/platform/billing/plan-change?plan=${encodeURIComponent(target)}`);
export const changePlan = (target: PlanCode) => http<PlanChange>('POST', '/api/platform/billing/plan-change', { plan: target });
export const setCancellation = (cancel: boolean) => http<BillingOverview>('POST', '/api/platform/billing/cancellation', { cancel });
export const downgradeChoice = () => http<DowngradeChoice>('GET', '/api/platform/billing/downgrade-choice');
export const confirmChoice = (siteIds: string[], staffIds: string[]) => http<DowngradeChoice>('POST', '/api/platform/billing/downgrade-choice', { siteIds, staffIds });

/** Pays everything owed on the provider's page (Stripe TEST mode, or the fake provider's simulated page). */
export async function payNow() {
  const { redirectUrl } = await http<{ redirectUrl: string }>('POST', '/api/platform/billing/checkout');
  window.location.assign(redirectUrl);
}
