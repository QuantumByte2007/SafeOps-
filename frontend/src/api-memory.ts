/**
 * PROTOTYPE in-memory backend. Only ./api.ts imports this file; screens never do.
 *
 * It plays the role the real server will play, including its refusals (plan limits, locked
 * modules, suspended organization, roles, last admin), so the screens can be built against the
 * target rules today. Data is kept in this browser only (localStorage) and can be reset from the
 * scenario panel. Everything here is example data.
 */
import {
  ApiError,
  type Appointment, type AppointmentStatus, type AuditEntry, type Booking, type BookingInput, type Checkout,
  type Counter, type Dashboard, type ErrorCode, type ModuleCode, type OnboardingInput, type Organization,
  type OrgStatus, type OrgType, type Plan, type PlanChange, type PlanCode, type PlatformAuditEntry, type PlatformOrg, type PublicQueue, type Queue,
  type QueueInput, type Role, type Scenario, type Session, type SignupDraft, type Site, type SiteInput,
  type StaffInput, type StaffMember, type SuspensionReason, type Ticket, type TicketStatus,
} from './api';

// ---------------------------------------------------------------- storage

type QueueRow = Omit<Queue, 'waiting' | 'estimatedWaitMinutes'> & { lastNumber: number };
type TicketRow = { id: string; queueId: string; number: number; code: string; status: TicketStatus; name: string; createdAt: string; calledAt: string | null; closedAt: string | null };
type AppointmentRow = { id: string; siteId: string; queueId: string; startsAt: string; reason: string; name: string; email: string; status: AppointmentStatus; token: string };
type StaffRow = Omit<StaffMember, 'you'> & { orgId: string; you: boolean };
type AuditRow = AuditEntry & { orgId: string };

type Db = {
  version: 2;
  plans: Plan[];
  settings: { maxActiveAppointmentsPerEmail: number };
  orgs: Organization[];
  sites: Site[];
  queues: QueueRow[];
  tickets: TicketRow[];
  appointments: AppointmentRow[];
  staff: StaffRow[];
  audit: AuditRow[];
  reminders: Record<string, boolean>;
  processedEvents: string[];
  lastEventAt: Record<string, number>;
  currentOrgId: string;
  role: Role;
  signup: SignupDraft;
};

const STORAGE_KEY = 'tiko-prototype-v2';
const listeners = new Set<() => void>();
let dirty = false;
// filled at the end of this file, once every helper below exists
let db: Db;

function load(): Db {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Db;
      if (parsed.version === 2) return parsed;
    }
  } catch { /* private window or blocked storage: start from the examples */ }
  return seed();
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch { /* memory only */ }
}

function touch() { dirty = true; }

function commit() {
  save();
  listeners.forEach(listener => listener());
}

// another tab of the prototype (for example the customer page) changed the data
try {
  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY) return;
    db = load();
    listeners.forEach(listener => listener());
  });
} catch { /* not in a browser */ }

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Every api call goes through here: a short delay like a network, a copy of the answer, and a change event after writes. */
export async function call<T>(fn: () => T): Promise<T> {
  await new Promise(resolve => setTimeout(resolve, 120));
  dirty = false;
  let result: T;
  try {
    result = fn();
  } finally {
    // a refusal can still write (the audit line of a refused transition): keep it
    if (dirty) commit();
  }
  return result === undefined ? result : JSON.parse(JSON.stringify(result)) as T;
}

// ---------------------------------------------------------------- helpers

const fail = (status: number, code: ErrorCode): never => { throw new ApiError(status, code); };
function random(length = 10) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
}
const newId = (prefix: string) => `${prefix}_${random(8)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nextFirst = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 1);
const isToday = (iso: string | null) => !!iso && isoDate(new Date(iso)) === isoDate(new Date());
const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?';
const usable = (status: OrgStatus) => status === 'ACTIVE' || status === 'PAST_DUE';
const STAFF_ROLES: Role[] = ['AGENT', 'MANAGER', 'ORG_ADMIN'];

function audit(orgId: string, actor: string, action: string, detail = '') {
  db.audit.unshift({ id: newId('aud'), orgId, at: new Date().toISOString(), actor, action, detail });
}

// ---------------------------------------------------------------- example data

function seed(): Db {
  const now = new Date();
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60000).toISOString();
  const day = (offset: number, h: number, m: number) => { const d = new Date(now); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const orgId = 'org_example';
  const tickets: TicketRow[] = [];
  const addTickets = (queueId: string, prefix: string, rows: [string, TicketStatus, number][]) =>
    rows.forEach(([name, status, minutesAgo], i) => tickets.push({
      id: newId('tkt'), queueId, number: i + 1, code: `${prefix}-${pad(i + 1).padStart(3, '0')}`, status, name,
      createdAt: at(minutesAgo), calledAt: status === 'WAITING' ? null : at(minutesAgo - 5),
      closedAt: status === 'SERVED' || status === 'NO_SHOW' ? at(minutesAgo - 10) : null,
    }));
  addTickets('q_a', 'A', [['Sara B.', 'SERVED', 95], ['Omar T.', 'SERVED', 80], ['Nadia K.', 'CALLED', 40], ['Youssef A.', 'WAITING', 30], ['Imane R.', 'WAITING', 22], ['Karim L.', 'WAITING', 12], ['Hind M.', 'WAITING', 5]]);
  addTickets('q_b', 'B', [['Rachid E.', 'SERVED', 60], ['Salma N.', 'WAITING', 15]]);
  addTickets('q_c', 'C', [['Mehdi S.', 'WAITING', 8]]);

  return {
    version: 2,
    // Provisional plan table (to be validated). Prices are not decided: null = "to be confirmed".
    plans: [
      { code: 'ESSENTIEL', rank: 1, maxSites: 1, maxStaff: 3, modules: [], monthlyPrice: null },
      { code: 'PRO', rank: 2, maxSites: 3, maxStaff: 10, modules: ['MANAGER_ROLE', 'TICKET_TRANSFER', 'BRANDING', 'EXPORT', 'REMINDERS'], monthlyPrice: null },
      { code: 'MULTI_SITES', rank: 3, maxSites: null, maxStaff: null, modules: ['MANAGER_ROLE', 'TICKET_TRANSFER', 'BRANDING', 'EXPORT', 'REMINDERS', 'AUDIT'], monthlyPrice: null },
    ],
    settings: { maxActiveAppointmentsPerEmail: 2 },
    orgs: [{
      id: orgId, name: 'Organisation exemple', type: 'clinic', plan: 'PRO', pendingPlan: null, status: 'ACTIVE',
      suspensionReason: null, dueDate: isoDate(nextFirst(now)), createdAt: day(-40, 10, 0),
    }],
    sites: [
      { id: 's_center', orgId, name: 'Centre-ville', city: 'Casablanca', address: '12 boulevard exemple', shortName: 'CV', color: '#1fa38a', tint: '#e0f4ec', opensAt: '08:30', closesAt: '17:00' },
      { id: 's_maarif', orgId, name: 'Maarif', city: 'Casablanca', address: '4 rue exemple', shortName: 'MA', color: '#df8d62', tint: '#fff0e6', opensAt: '09:00', closesAt: '16:30' },
    ],
    queues: [
      { id: 'q_a', siteId: 's_center', name: 'Accueil', prefix: 'A', counter: 'Poste 1', avgServiceMinutes: 6, open: true, publicCode: 'k7p2xq', lastNumber: 7 },
      { id: 'q_b', siteId: 's_center', name: 'Résultats et documents', prefix: 'B', counter: 'Poste 2', avgServiceMinutes: 4, open: true, publicCode: 'm3v8ta', lastNumber: 2 },
      { id: 'q_c', siteId: 's_maarif', name: 'Accueil', prefix: 'C', counter: 'Poste 1', avgServiceMinutes: 5, open: true, publicCode: 'r9d4wh', lastNumber: 1 },
    ],
    tickets,
    appointments: [
      { id: 'apt_1', siteId: 's_center', queueId: 'q_b', startsAt: day(0, 15, 0), reason: 'Retrait de résultats', name: 'Leila F.', email: 'leila@example.com', status: 'BOOKED', token: 'exemple-lien-1' },
      { id: 'apt_2', siteId: 's_center', queueId: 'q_a', startsAt: day(1, 9, 30), reason: 'Première visite', name: 'Hamza O.', email: 'hamza@example.com', status: 'BOOKED', token: 'exemple-lien-2' },
      { id: 'apt_3', siteId: 's_center', queueId: 'q_a', startsAt: day(-1, 11, 0), reason: 'Suivi', name: 'Zineb A.', email: 'zineb@example.com', status: 'COMPLETED', token: 'exemple-lien-3' },
    ],
    staff: [
      { id: 'u_you', orgId, name: 'Vous', email: 'vous@example.com', role: 'ORG_ADMIN', siteIds: ['s_center', 's_maarif'], active: true, you: true },
      { id: 'u_admin', orgId, name: 'Admin exemple', email: 'admin@example.com', role: 'ORG_ADMIN', siteIds: ['s_center', 's_maarif'], active: true, you: false },
      { id: 'u_manager', orgId, name: 'Manager exemple', email: 'manager@example.com', role: 'MANAGER', siteIds: ['s_maarif'], active: true, you: false },
      { id: 'u_agent', orgId, name: 'Agent exemple', email: 'agent@example.com', role: 'AGENT', siteIds: ['s_center'], active: true, you: false },
    ],
    audit: [
      { id: 'aud_2', orgId, at: day(-10, 9, 12), actor: 'Plateforme', action: 'Paiement reçu', detail: 'Webhook Stripe signé (test)' },
      { id: 'aud_1', orgId, at: day(-40, 10, 0), actor: 'Plateforme', action: 'Organisation créée', detail: 'Inscription en ligne' },
    ],
    reminders: { [orgId]: true },
    processedEvents: [],
    lastEventAt: {},
    currentOrgId: orgId,
    role: 'ORG_ADMIN',
    signup: emptySignup(),
  };
}

function emptySignup(): SignupDraft {
  return { type: null, plan: null, orgName: '', adminName: '', email: '', emailVerified: false, orgId: null, onboarded: false };
}

// ---------------------------------------------------------------- context and guards

const org = () => db.orgs.find(o => o.id === db.currentOrgId) ?? fail(404, 'NOT_FOUND');
const planOf = (code: PlanCode) => db.plans.find(p => p.code === code)!;
const orgSites = (orgId: string) => db.sites.filter(s => s.orgId === orgId);
const you = () => db.staff.find(s => s.orgId === db.currentOrgId && s.you);

/** Plan and status only reduce rights: a MANAGER without the module acts as an AGENT. */
function effectiveRole(): Role {
  const role = db.role;
  if (role === 'MANAGER' && !planOf(org().plan).modules.includes('MANAGER_ROLE')) return 'AGENT';
  return role;
}

/** ORG_ADMIN is explicitly assigned to every site; others only to their own sites. */
function userSiteIds(): string[] {
  const role = effectiveRole();
  if (role === 'ORG_ADMIN') return orgSites(db.currentOrgId).map(s => s.id);
  if (!STAFF_ROLES.includes(role)) return [];
  return you()?.siteIds.filter(id => orgSites(db.currentOrgId).some(s => s.id === id)) ?? [];
}

/** The real status is read on every call, whatever the token says. */
function staffAccess(options: { roles?: Role[]; whenSuspended?: boolean } = {}) {
  const role = effectiveRole();
  if (!STAFF_ROLES.includes(role)) fail(403, 'FORBIDDEN');
  if (options.roles && !options.roles.includes(role)) fail(403, 'FORBIDDEN');
  const current = org();
  if (current.status === 'PENDING_PAYMENT' || current.status === 'CANCELLED') fail(402, 'ORG_NOT_ACTIVE');
  if (current.status === 'SUSPENDED' && !(options.whenSuspended && role === 'ORG_ADMIN')) fail(403, 'ORG_SUSPENDED');
  return { org: current, plan: planOf(current.plan), role };
}

function requireSite(siteId: string) {
  if (!userSiteIds().includes(siteId)) fail(403, 'FORBIDDEN');
}

/** Each service checks its own modules: a hidden button is not a protection. */
function requireModule(module: ModuleCode) {
  if (!planOf(org().plan).modules.includes(module)) fail(403, 'MODULE_LOCKED');
}

const queueRow = (id: string) => db.queues.find(q => q.id === id) ?? fail(404, 'NOT_FOUND');
const siteRow = (id: string) => db.sites.find(s => s.id === id) ?? fail(404, 'NOT_FOUND');
const orgOfSite = (siteId: string) => db.orgs.find(o => o.id === siteRow(siteId).orgId)!;

// ---------------------------------------------------------------- views

function queueView(q: QueueRow): Queue {
  const waiting = db.tickets.filter(t => t.queueId === q.id && t.status === 'WAITING').length;
  const { lastNumber: _ignored, ...rest } = q;
  return { ...rest, waiting, estimatedWaitMinutes: waiting * q.avgServiceMinutes };
}

function ticketView(t: TicketRow): Ticket {
  const q = queueRow(t.queueId);
  const site = siteRow(q.siteId);
  const owner = orgOfSite(site.id);
  const position = t.status === 'WAITING'
    ? db.tickets.filter(o => o.queueId === t.queueId && o.status === 'WAITING' && o.number < t.number).length + 1
    : 0;
  return {
    id: t.id, code: t.code, status: t.status, queueId: q.id, queueName: q.name, counter: q.counter,
    siteId: site.id, siteName: site.name, shortName: site.shortName, color: site.color, tint: site.tint, orgType: owner.type,
    customerName: t.name, position, estimatedWaitMinutes: position * q.avgServiceMinutes, createdAt: t.createdAt, calledAt: t.calledAt,
    readOnly: !usable(owner.status),
  };
}

function appointmentView(a: AppointmentRow): Appointment {
  const owner = orgOfSite(a.siteId);
  return {
    id: a.id, siteId: a.siteId, siteName: siteRow(a.siteId).name, queueId: a.queueId, queueName: queueRow(a.queueId).name,
    startsAt: a.startsAt, reason: a.reason, customerName: a.name, email: a.email, status: a.status, orgType: owner.type,
    readOnly: !usable(owner.status),
  };
}

// ---------------------------------------------------------------- reference

export const plans = () => db.plans;

// ---------------------------------------------------------------- organization space

export function session(): Session {
  const current = org();
  const name = you()?.name ?? 'Vous';
  return { user: { name, initials: initials(name), role: effectiveRole(), siteIds: userSiteIds() }, org: current, plan: planOf(current.plan) };
}

export function dashboard(siteId: string): Dashboard {
  staffAccess();
  requireSite(siteId);
  const queueIds = db.queues.filter(q => q.siteId === siteId).map(q => q.id);
  const tickets = db.tickets.filter(t => queueIds.includes(t.queueId));
  return {
    waiting: tickets.filter(t => t.status === 'WAITING').length,
    servedToday: tickets.filter(t => t.status === 'SERVED' && isToday(t.closedAt)).length,
    appointmentsToday: db.appointments.filter(a => a.siteId === siteId && a.status === 'BOOKED' && isToday(a.startsAt)).length,
    openQueues: db.queues.filter(q => q.siteId === siteId && q.open).length,
  };
}

export function sites(): Site[] {
  staffAccess();
  const ids = userSiteIds();
  return orgSites(db.currentOrgId).filter(s => ids.includes(s.id));
}

export function createSite(input: SiteInput): Site {
  const { org: current, plan } = staffAccess({ roles: ['ORG_ADMIN'] });
  if (plan.maxSites !== null && orgSites(current.id).length >= plan.maxSites) fail(403, 'PLAN_LIMIT');
  if (!input.name.trim()) fail(400, 'INVALID');
  const branded = plan.modules.includes('BRANDING');
  const site: Site = {
    id: newId('s'), orgId: current.id, name: input.name.trim(), city: input.city.trim(), address: input.address.trim(),
    shortName: (input.shortName.trim() || initials(input.name)).slice(0, 3).toUpperCase(), opensAt: input.opensAt, closesAt: input.closesAt,
    color: branded && input.color ? input.color : '#1fa38a', tint: branded && input.tint ? input.tint : '#e0f4ec',
  };
  db.sites.push(site);
  audit(current.id, you()?.name ?? 'Vous', 'Site créé', site.name);
  touch();
  return site;
}

export function updateSite(id: string, input: SiteInput): Site {
  const { org: current } = staffAccess({ roles: ['ORG_ADMIN'] });
  requireSite(id);
  const site = siteRow(id);
  if ((input.color && input.color !== site.color) || (input.tint && input.tint !== site.tint)) requireModule('BRANDING');
  Object.assign(site, {
    name: input.name.trim(), city: input.city.trim(), address: input.address.trim(), shortName: input.shortName.trim().slice(0, 3).toUpperCase(),
    opensAt: input.opensAt, closesAt: input.closesAt, color: input.color ?? site.color, tint: input.tint ?? site.tint,
  });
  audit(current.id, you()?.name ?? 'Vous', 'Site modifié', site.name);
  touch();
  return site;
}

export function queues(siteId: string): Queue[] {
  staffAccess();
  requireSite(siteId);
  return db.queues.filter(q => q.siteId === siteId).map(queueView);
}

function validQueue(input: QueueInput) {
  if (!input.name.trim() || !/^[A-Za-z0-9]{1,4}$/.test(input.prefix) || !(input.avgServiceMinutes >= 1)) fail(400, 'INVALID');
}

export function createQueue(siteId: string, input: QueueInput): Queue {
  staffAccess({ roles: ['MANAGER', 'ORG_ADMIN'] });
  requireSite(siteId);
  validQueue(input);
  const row: QueueRow = { id: newId('q'), siteId, name: input.name.trim(), prefix: input.prefix.toUpperCase(), counter: input.counter.trim(), avgServiceMinutes: input.avgServiceMinutes, open: true, publicCode: random(6), lastNumber: 0 };
  db.queues.push(row);
  touch();
  return queueView(row);
}

export function updateQueue(id: string, input: QueueInput): Queue {
  staffAccess({ roles: ['MANAGER', 'ORG_ADMIN'] });
  const row = queueRow(id);
  requireSite(row.siteId);
  validQueue(input);
  Object.assign(row, { name: input.name.trim(), prefix: input.prefix.toUpperCase(), counter: input.counter.trim(), avgServiceMinutes: input.avgServiceMinutes });
  touch();
  return queueView(row);
}

export function deleteQueue(id: string) {
  staffAccess({ roles: ['MANAGER', 'ORG_ADMIN'] });
  const row = queueRow(id);
  requireSite(row.siteId);
  // a queue that handed out tickets is history: it can be closed, not deleted
  if (db.tickets.some(t => t.queueId === id)) fail(409, 'INVALID');
  db.queues = db.queues.filter(q => q.id !== id);
  touch();
}

export function counter(queueId: string): Counter {
  staffAccess();
  const row = queueRow(queueId);
  requireSite(row.siteId);
  const inQueue = db.tickets.filter(t => t.queueId === queueId).sort((a, b) => a.number - b.number);
  const called = inQueue.filter(t => t.status === 'CALLED');
  return {
    queue: queueView(row),
    current: called.length ? ticketView(called[called.length - 1]) : null,
    waiting: inQueue.filter(t => t.status === 'WAITING').map(ticketView),
    otherQueues: db.queues.filter(q => q.siteId === row.siteId && q.id !== queueId).map(queueView),
  };
}

export function setQueueOpen(queueId: string, open: boolean): Counter {
  staffAccess();
  const row = queueRow(queueId);
  requireSite(row.siteId);
  row.open = open;
  touch();
  return counter(queueId);
}

function advance(queueId: string) {
  const now = new Date().toISOString();
  db.tickets.filter(t => t.queueId === queueId && t.status === 'CALLED').forEach(t => { t.status = 'SERVED'; t.closedAt = now; });
  const next = db.tickets.filter(t => t.queueId === queueId && t.status === 'WAITING').sort((a, b) => a.number - b.number)[0];
  if (next) { next.status = 'CALLED'; next.calledAt = now; }
  touch();
}

export function callNext(queueId: string): Counter {
  staffAccess();
  const row = queueRow(queueId);
  requireSite(row.siteId);
  if (!row.open) fail(409, 'QUEUE_CLOSED');
  advance(queueId);
  return counter(queueId);
}

const ticketRow = (id: string) => db.tickets.find(t => t.id === id) ?? fail(404, 'NOT_FOUND');

export function closeTicket(ticketId: string, status: 'SERVED' | 'NO_SHOW'): Counter {
  staffAccess();
  const t = ticketRow(ticketId);
  requireSite(queueRow(t.queueId).siteId);
  if (t.status !== 'CALLED' && t.status !== 'WAITING') fail(409, 'INVALID');
  t.status = status;
  t.closedAt = new Date().toISOString();
  touch();
  return counter(t.queueId);
}

export function transferTicket(ticketId: string, toQueueId: string): Counter {
  staffAccess();
  requireModule('TICKET_TRANSFER');
  const t = ticketRow(ticketId);
  const from = queueRow(t.queueId);
  const to = queueRow(toQueueId);
  requireSite(from.siteId);
  if (to.siteId !== from.siteId || to.id === from.id) fail(400, 'INVALID');
  to.lastNumber += 1;
  Object.assign(t, { queueId: to.id, number: to.lastNumber, code: `${to.prefix}-${String(to.lastNumber).padStart(3, '0')}`, status: 'WAITING', calledAt: null });
  touch();
  return counter(from.id);
}

export function siteAppointments(siteId: string): Appointment[] {
  staffAccess();
  requireSite(siteId);
  return db.appointments.filter(a => a.siteId === siteId).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).map(appointmentView);
}

export function closeAppointment(id: string, status: 'COMPLETED' | 'NO_SHOW'): Appointment {
  staffAccess();
  const a = db.appointments.find(x => x.id === id) ?? fail(404, 'NOT_FOUND');
  requireSite(a.siteId);
  if (a.status !== 'BOOKED') fail(409, 'INVALID');
  a.status = status;
  touch();
  return appointmentView(a);
}

export function exportAppointments(siteId: string): string {
  staffAccess({ roles: ['MANAGER', 'ORG_ADMIN'] });
  requireModule('EXPORT');
  requireSite(siteId);
  const rows = siteAppointments(siteId).map(a => [a.startsAt, a.customerName, a.email, a.queueName, a.reason, a.status]);
  return [['startsAt', 'name', 'email', 'queue', 'reason', 'status'], ...rows]
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
}

export function reminders() {
  staffAccess();
  const available = planOf(org().plan).modules.includes('REMINDERS');
  return { available, enabled: available && !!db.reminders[db.currentOrgId] };
}

export function setReminders(on: boolean) {
  staffAccess({ roles: ['ORG_ADMIN'] });
  requireModule('REMINDERS');
  db.reminders[db.currentOrgId] = on;
  touch();
  return reminders();
}

export function staff(): StaffMember[] {
  const { role } = staffAccess({ roles: ['MANAGER', 'ORG_ADMIN'] });
  const mine = userSiteIds();
  return db.staff
    .filter(s => s.orgId === db.currentOrgId)
    .filter(s => role === 'ORG_ADMIN' || s.siteIds.some(id => mine.includes(id)))
    .map(({ orgId: _ignored, ...s }) => ({ ...s, role: s.you ? effectiveRole() : s.role, siteIds: s.role === 'ORG_ADMIN' ? orgSites(db.currentOrgId).map(x => x.id) : s.siteIds }));
}

function countActiveStaff() {
  return db.staff.filter(s => s.orgId === db.currentOrgId && s.active).length;
}

export function inviteStaff(input: StaffInput): StaffMember {
  const { org: current, plan } = staffAccess({ roles: ['ORG_ADMIN'] });
  if (!STAFF_ROLES.includes(input.role)) fail(400, 'INVALID');
  if (input.role === 'MANAGER') requireModule('MANAGER_ROLE');
  if (plan.maxStaff !== null && countActiveStaff() >= plan.maxStaff) fail(403, 'PLAN_LIMIT');
  if (!input.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) fail(400, 'INVALID');
  const all = orgSites(current.id).map(s => s.id);
  const siteIds = input.role === 'ORG_ADMIN' ? all : input.siteIds.filter(id => all.includes(id));
  if (!siteIds.length) fail(400, 'INVALID');
  const row: StaffRow = { id: newId('u'), orgId: current.id, name: input.name.trim(), email: input.email.trim(), role: input.role, siteIds, active: true, you: false };
  db.staff.push(row);
  audit(current.id, you()?.name ?? 'Vous', 'Membre invité', `${row.name} (${row.role})`);
  touch();
  const { orgId: _ignored, ...view } = row;
  return view;
}

export function setStaffActive(id: string, active: boolean): StaffMember[] {
  const { org: current, plan } = staffAccess({ roles: ['ORG_ADMIN'] });
  const row = db.staff.find(s => s.id === id && s.orgId === current.id) ?? fail(404, 'NOT_FOUND');
  if (row.you) fail(403, 'FORBIDDEN');
  if (!active && row.role === 'ORG_ADMIN') {
    const admins = db.staff.filter(s => s.orgId === current.id && s.active && (s.you ? effectiveRole() : s.role) === 'ORG_ADMIN');
    if (admins.length <= 1) fail(409, 'LAST_ADMIN');
  }
  if (active && !row.active && plan.maxStaff !== null && countActiveStaff() >= plan.maxStaff) fail(403, 'PLAN_LIMIT');
  row.active = active;
  audit(current.id, you()?.name ?? 'Vous', active ? 'Membre réactivé' : 'Membre désactivé', row.name);
  touch();
  return staff();
}

export function audit_(): AuditEntry[] {
  staffAccess({ roles: ['ORG_ADMIN'] });
  requireModule('AUDIT');
  return db.audit.filter(a => a.orgId === db.currentOrgId).map(({ orgId: _ignored, ...a }) => a);
}
export { audit_ as audit };

export function changePlan(code: PlanCode): PlanChange {
  const { org: current } = staffAccess({ roles: ['ORG_ADMIN'], whenSuspended: true });
  if (current.status === 'PAST_DUE' || current.status === 'SUSPENDED') fail(409, 'PLAN_CHANGE_BLOCKED');
  const from = planOf(current.plan);
  const to = planOf(code);
  if (from.code === to.code) fail(400, 'INVALID');
  if (to.rank > from.rank) {
    // upgrade: immediate, the rest of the month is charged pro rata
    current.plan = to.code;
    current.pendingPlan = null;
    audit(current.id, you()?.name ?? 'Vous', 'Offre changée', `${from.code} → ${to.code}, immédiat, prorata`);
    touch();
    return { effective: 'NOW', plan: to.code, date: isoDate(new Date()) };
  }
  // downgrade: at the next due date
  current.pendingPlan = to.code;
  audit(current.id, you()?.name ?? 'Vous', 'Changement d’offre programmé', `${from.code} → ${to.code} le ${current.dueDate}`);
  touch();
  return { effective: 'NEXT_DUE_DATE', plan: to.code, date: current.dueDate ?? isoDate(nextFirst(new Date())) };
}

// ---------------------------------------------------------------- billing (platform side)

/**
 * The only allowed status changes. Every change goes through transition(): a forbidden one is
 * refused and written to the audit log. Only the platform (webhook, daily job, SUPER_ADMIN)
 * calls it, never a screen of the organization space.
 */
const TRANSITIONS: Record<OrgStatus, OrgStatus[]> = {
  PENDING_PAYMENT: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['PAST_DUE', 'SUSPENDED', 'CANCELLED'],
  PAST_DUE: ['ACTIVE', 'SUSPENDED', 'CANCELLED'],
  SUSPENDED: ['ACTIVE', 'CANCELLED'],
  CANCELLED: [],
};

function transition(target: Organization, to: OrgStatus, actor: string, why: string, reason: SuspensionReason | null = null): boolean {
  const from = target.status;
  if (!TRANSITIONS[from].includes(to)) {
    audit(target.id, actor, 'Transition refusée', `${from} → ${to} (${why})`);
    touch();
    return false;
  }
  target.status = to;
  target.suspensionReason = to === 'SUSPENDED' ? reason ?? 'UNPAID' : null;
  audit(target.id, actor, 'Statut changé', `${from} → ${to}${to === 'SUSPENDED' ? ` [${target.suspensionReason}]` : ''} (${why})`);
  touch();
  return true;
}

type PaymentEvent = { id: string; orgId: string; createdAt: number };

/** What the signed Stripe webhook will do on the server. Duplicate or stale events change nothing. */
function paymentWebhook(event: PaymentEvent) {
  const target = db.orgs.find(o => o.id === event.orgId);
  if (!target) return;
  if (db.processedEvents.includes(event.id) || event.createdAt < (db.lastEventAt[target.id] ?? 0)) {
    audit(target.id, 'Plateforme', 'Événement Stripe ignoré', 'doublon ou ancien');
    touch();
    return;
  }
  db.processedEvents.push(event.id);
  db.lastEventAt[target.id] = event.createdAt;
  if (target.status === 'SUSPENDED' && target.suspensionReason === 'MANUAL') {
    // a manual suspension is lifted only by SUPER_ADMIN, never by a payment
    audit(target.id, 'Plateforme', 'Paiement reçu', 'suspension manuelle maintenue');
    touch();
    return;
  }
  if (transition(target, 'ACTIVE', 'Plateforme', 'webhook Stripe signé, test')) {
    target.dueDate = isoDate(nextFirst(new Date()));
  }
}

/** Today's date in Africa/Casablanca (yyyy-mm-dd), whatever the browser's time zone. */
const casablancaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
const plusDays = (isoDay: string, days: number) => {
  const d = new Date(`${isoDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * The daily job: PAST_DUE on the due date D, SUSPENDED (UNPAID) at D+3. Running it twice on the
 * same day changes nothing. `today` lets the prototype pretend another date.
 */
function dailyJob(today: string): number {
  let changed = 0;
  for (const target of db.orgs) {
    if (!target.dueDate) continue;
    if (target.status === 'ACTIVE' && target.dueDate <= today) {
      if (transition(target, 'PAST_DUE', 'Tâche quotidienne', `échéance du ${target.dueDate} non payée`)) changed++;
    } else if (target.status === 'PAST_DUE' && plusDays(target.dueDate, 3) <= today) {
      if (transition(target, 'SUSPENDED', 'Tâche quotidienne', `J+3 après le ${target.dueDate}`, 'UNPAID')) changed++;
    }
  }
  return changed;
}

function schedulePayment(orgId: string) {
  const event: PaymentEvent = { id: newId('evt'), orgId, createdAt: Date.now() };
  setTimeout(() => {
    dirty = false;
    paymentWebhook(event);
    if (dirty) commit();
  }, 2500);
}

export function payNow() {
  const { org: current } = staffAccess({ roles: ['ORG_ADMIN'], whenSuspended: true });
  if (current.status === 'ACTIVE') fail(400, 'INVALID');
  schedulePayment(current.id);
}

// ---------------------------------------------------------------- public customer side

const queueByCode = (code: string) => db.queues.find(q => q.publicCode === code) ?? fail(404, 'NOT_FOUND');

export function publicQueue(code: string): PublicQueue {
  const q = queueByCode(code);
  const site = siteRow(q.siteId);
  const owner = orgOfSite(site.id);
  if (!usable(owner.status)) {
    // neutral answer: the customer is never told why
    return { code, available: false, orgType: owner.type, queueName: '', open: false, waiting: 0, estimatedWaitMinutes: 0, siteName: '', city: '', address: '', shortName: '', color: '', tint: '', opensAt: '', closesAt: '' };
  }
  const view = queueView(q);
  return {
    code, available: true, orgType: owner.type, queueName: q.name, open: q.open, waiting: view.waiting, estimatedWaitMinutes: view.estimatedWaitMinutes,
    siteName: site.name, city: site.city, address: site.address, shortName: site.shortName, color: site.color, tint: site.tint, opensAt: site.opensAt, closesAt: site.closesAt,
  };
}

/** The organization and site come from the queue code, never from the customer. */
export function takeTicket(code: string, name: string): Ticket {
  const q = queueByCode(code);
  if (!usable(orgOfSite(q.siteId).status)) fail(503, 'SERVICE_UNAVAILABLE');
  if (!q.open) fail(409, 'QUEUE_CLOSED');
  q.lastNumber += 1;
  const row: TicketRow = {
    id: newId('tkt') + random(8), queueId: q.id, number: q.lastNumber, code: `${q.prefix}-${String(q.lastNumber).padStart(3, '0')}`,
    status: 'WAITING', name: name.trim().slice(0, 40), createdAt: new Date().toISOString(), calledAt: null, closedAt: null,
  };
  db.tickets.push(row);
  touch();
  return ticketView(row);
}

export const ticket = (id: string): Ticket => ticketView(ticketRow(id));

export function cancelTicket(id: string): Ticket {
  const t = ticketRow(id);
  if (ticketView(t).readOnly) fail(403, 'READ_ONLY');
  if (t.status !== 'WAITING' && t.status !== 'CALLED') fail(409, 'INVALID');
  t.status = 'CANCELLED';
  t.closedAt = new Date().toISOString();
  touch();
  return ticketView(t);
}

export function bookAppointment(code: string, input: BookingInput): Booking {
  const q = queueByCode(code);
  if (!usable(orgOfSite(q.siteId).status)) fail(503, 'SERVICE_UNAVAILABLE');
  const email = input.email.trim().toLowerCase();
  const startsAt = new Date(input.startsAt);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !input.name.trim() || Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) fail(400, 'INVALID');
  const active = db.appointments.filter(a => a.email === email && a.status === 'BOOKED' && new Date(a.startsAt) > new Date()).length;
  if (active >= db.settings.maxActiveAppointmentsPerEmail) fail(409, 'APPOINTMENT_LIMIT');
  if (db.appointments.some(a => a.queueId === q.id && a.status === 'BOOKED' && a.startsAt === startsAt.toISOString())) fail(409, 'SLOT_TAKEN');
  const row: AppointmentRow = {
    id: newId('apt'), siteId: q.siteId, queueId: q.id, startsAt: startsAt.toISOString(), reason: input.reason.trim().slice(0, 200) || q.name,
    name: input.name.trim().slice(0, 60), email, status: 'BOOKED', token: random(24),
  };
  db.appointments.push(row);
  touch();
  return { appointment: appointmentView(row), manageLink: `/rdv/${row.token}` };
}

const appointmentRow = (token: string) => db.appointments.find(a => a.token === token) ?? fail(404, 'NOT_FOUND');
export const appointmentByToken = (token: string): Appointment => appointmentView(appointmentRow(token));

export function cancelAppointmentByToken(token: string): Appointment {
  const a = appointmentRow(token);
  if (appointmentView(a).readOnly) fail(403, 'READ_ONLY');
  if (a.status !== 'BOOKED') fail(409, 'INVALID');
  a.status = 'CANCELLED';
  touch();
  return appointmentView(a);
}

// ---------------------------------------------------------------- signup

export const signupDraft = () => db.signup;

export function signupChoose(type: OrgType, plan: PlanCode | null): SignupDraft {
  if (db.signup.orgId) db.signup = emptySignup();
  db.signup.type = type;
  db.signup.plan = plan;
  touch();
  return db.signup;
}

export function signupAccount(orgName: string, adminName: string, email: string): SignupDraft {
  const draft = db.signup;
  if (!draft.type || !draft.plan) fail(400, 'INVALID');
  if (!orgName.trim() || !adminName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'INVALID');
  const created: Organization = {
    id: newId('org'), name: orgName.trim(), type: draft.type!, plan: draft.plan!, pendingPlan: null, status: 'PENDING_PAYMENT',
    suspensionReason: null, dueDate: null, createdAt: new Date().toISOString(),
  };
  db.orgs.push(created);
  db.staff.push({ id: newId('u'), orgId: created.id, name: adminName.trim(), email: email.trim(), role: 'ORG_ADMIN', siteIds: [], active: true, you: true });
  db.reminders[created.id] = false;
  audit(created.id, 'Plateforme', 'Organisation créée', 'Inscription en ligne, en attente de paiement');
  db.currentOrgId = created.id;
  db.role = 'ORG_ADMIN';
  Object.assign(draft, { orgName: created.name, adminName: adminName.trim(), email: email.trim(), orgId: created.id, emailVerified: false });
  touch();
  return draft;
}

export function signupVerifyEmail(): SignupDraft {
  if (!db.signup.orgId) fail(400, 'INVALID');
  db.signup.emailVerified = true;
  touch();
  return db.signup;
}

/** First month pro rata from today to the end of the month, then a full month every 1st. */
export function checkout(): Checkout {
  const draft = db.signup;
  if (!draft.orgId || !draft.emailVerified) fail(400, 'INVALID');
  const target = db.orgs.find(o => o.id === draft.orgId) ?? fail(404, 'NOT_FOUND');
  const today = new Date();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const end = new Date(today.getFullYear(), today.getMonth(), daysInMonth);
  return {
    plan: target.plan, monthlyPrice: planOf(target.plan).monthlyPrice,
    periodStart: isoDate(today), periodEnd: isoDate(end), days: daysInMonth - today.getDate() + 1, daysInMonth,
    nextFullPayment: isoDate(nextFirst(today)),
  };
}

export function pay() {
  const draft = db.signup;
  if (!draft.orgId || !draft.emailVerified) fail(400, 'INVALID');
  schedulePayment(draft.orgId!);
}

export function onboarding(input: OnboardingInput): { publicCode: string } {
  const draft = db.signup;
  if (!draft.orgId) fail(400, 'INVALID');
  db.currentOrgId = draft.orgId!;
  db.role = 'ORG_ADMIN';
  const site = createSite({ name: input.siteName, city: input.city, address: input.address, shortName: '', opensAt: '09:00', closesAt: '17:00' });
  const queue = createQueue(site.id, { name: input.queueName || 'Accueil', prefix: input.prefix || 'A', counter: 'Poste 1', avgServiceMinutes: 5 });
  if (input.inviteEmail.trim()) inviteStaff({ name: input.inviteEmail.split('@')[0], email: input.inviteEmail, role: 'AGENT', siteIds: [site.id] });
  draft.onboarded = true;
  touch();
  return { publicCode: queue.publicCode };
}

// ---------------------------------------------------------------- platform console

/** SUPER_ADMIN and SUPPORT read every tenant; only SUPER_ADMIN changes anything. */
function platformAccess(write: boolean) {
  if (db.role === 'SUPER_ADMIN') return 'Super admin';
  if (db.role === 'SUPPORT' && !write) return 'Support';
  return fail(403, 'FORBIDDEN');
}
const orgById = (id: string) => db.orgs.find(o => o.id === id) ?? fail(404, 'NOT_FOUND');

export function organizations(): PlatformOrg[] {
  platformAccess(false);
  return db.orgs.map(o => ({ ...o, sites: orgSites(o.id).length, staff: db.staff.filter(s => s.orgId === o.id && s.active).length }));
}

export function platformAudit(): PlatformAuditEntry[] {
  platformAccess(false);
  const names = new Map(db.orgs.map(o => [o.id, o.name]));
  return db.audit.map(({ orgId, ...a }) => ({ ...a, orgId, orgName: names.get(orgId) ?? orgId }));
}

export function platformSuspend(orgId: string): PlatformOrg[] {
  const actor = platformAccess(true);
  const target = orgById(orgId);
  if (target.status === 'SUSPENDED' && target.suspensionReason === 'UNPAID') {
    // same status, stronger reason: from now on a payment no longer lifts it
    target.suspensionReason = 'MANUAL';
    audit(target.id, actor, 'Motif de suspension changé', 'UNPAID → MANUAL');
    touch();
    return organizations();
  }
  if (!transition(target, 'SUSPENDED', actor, 'suspension manuelle', 'MANUAL')) fail(409, 'TRANSITION_REFUSED');
  return organizations();
}

/** Lifts a MANUAL suspension. An UNPAID one is lifted by the payment, not by hand. */
export function platformLift(orgId: string): PlatformOrg[] {
  const actor = platformAccess(true);
  const target = orgById(orgId);
  if (target.status !== 'SUSPENDED' || target.suspensionReason !== 'MANUAL') {
    audit(target.id, actor, 'Transition refusée', `levée demandée sur ${target.status}${target.suspensionReason ? ` [${target.suspensionReason}]` : ''}`);
    touch();
    fail(409, 'TRANSITION_REFUSED');
  }
  transition(target, 'ACTIVE', actor, 'levée de la suspension manuelle');
  return organizations();
}

export function platformCancel(orgId: string): PlatformOrg[] {
  const actor = platformAccess(true);
  if (!transition(orgById(orgId), 'CANCELLED', actor, 'résiliation')) fail(409, 'TRANSITION_REFUSED');
  return organizations();
}

// ---------------------------------------------------------------- PROTOTYPE controls

export function scenario(): Scenario {
  const current = org();
  return { plan: current.plan, status: current.status, suspensionReason: current.suspensionReason, role: db.role, orgType: current.type };
}

/** Stands in for the platform (webhook, daily job, SUPER_ADMIN) so every screen state can be shown. */
export function setScenario(patch: Partial<Scenario>): Scenario {
  const current = org();
  if (patch.plan) { current.plan = patch.plan; current.pendingPlan = null; }
  if (patch.orgType) current.type = patch.orgType;
  if (patch.role) {
    db.role = patch.role;
    const row = you();
    if (row && STAFF_ROLES.includes(patch.role)) {
      row.role = patch.role;
      if (patch.role !== 'ORG_ADMIN' && !row.siteIds.length) row.siteIds = orgSites(current.id).slice(0, 1).map(s => s.id);
      if (patch.role !== 'ORG_ADMIN') row.siteIds = row.siteIds.slice(0, 1);
    }
  }
  if (patch.status && patch.status !== current.status) {
    audit(current.id, 'Prototype', 'Statut forcé', `${current.status} → ${patch.status}`);
    current.status = patch.status;
    if (patch.status === 'ACTIVE' || patch.status === 'PAST_DUE') current.dueDate = current.dueDate ?? isoDate(nextFirst(new Date()));
  }
  if (current.status === 'SUSPENDED') current.suspensionReason = patch.suspensionReason ?? current.suspensionReason ?? 'UNPAID';
  else current.suspensionReason = null;
  touch();
  return scenario();
}

/** PROTOTYPE: runs the daily job as if today were another date. */
export function runDailyJob(when: 'today' | 'dueDate' | 'dueDatePlus3'): { date: string; changed: number } {
  const today = casablancaToday();
  const due = isoDate(nextFirst(new Date(`${today}T12:00:00`)));
  const date = when === 'today' ? today : when === 'dueDate' ? due : plusDays(due, 3);
  return { date, changed: dailyJob(date) };
}

export function reset() {
  db = seed();
  touch();
}

/** PROTOTYPE: moves a queue one step, as if an agent pressed "call next". */
export function simulateCall(ticketId: string): Ticket {
  const t = ticketRow(ticketId);
  advance(t.queueId);
  return ticketView(t);
}

// ---------------------------------------------------------------- start

db = load();
