/**
 * THE api layer. Every screen gets its data from this file, and only from this file.
 *
 * The organization space and the signup talk to the real backend (./api-server.ts, through the
 * api-gateway): signup, sign-in, organization, sites, staff, queues, the counter and the staff
 * side of appointments. There is no switch: that path is always the real one.
 *
 * What the backend does not do yet (step 2B) is split in two:
 *   - in the organization space it is NOT faked: the calls reject with NOT_CONNECTED and the
 *     screens say "not connected yet" (plan change, payments after signup, audit, reminders,
 *     ticket transfer);
 *   - the public customer pages and the platform console still run on the in-memory PROTOTYPE
 *     store (./api-memory.ts), and say so on screen.
 * The types and the error codes are the contract the screens rely on.
 */
import * as memory from './api-memory';
import * as server from './api-server';
import { onServerChange } from './http';

// ---------------------------------------------------------------- reference data

export type OrgType = 'clinic' | 'agency' | 'counter';
export const ORG_TYPES: OrgType[] = ['clinic', 'agency', 'counter'];

export type PlanCode = 'ESSENTIEL' | 'PRO' | 'MULTI_SITES';
export const PLAN_CODES: PlanCode[] = ['ESSENTIEL', 'PRO', 'MULTI_SITES'];

/** Optional modules. Queues and appointments are in every plan. SMS is in none yet ("not active"). */
export type ModuleCode = 'MANAGER_ROLE' | 'TICKET_TRANSFER' | 'BRANDING' | 'EXPORT' | 'REMINDERS' | 'AUDIT' | 'SMS';
export const OPTIONAL_MODULES: ModuleCode[] = ['MANAGER_ROLE', 'TICKET_TRANSFER', 'BRANDING', 'EXPORT', 'REMINDERS', 'AUDIT', 'SMS'];

/** One row of the plan table. Limits are provisional: they live in data, never in screen code. */
export type Plan = {
  code: PlanCode;
  rank: number;
  maxSites: number | null; // null = unlimited
  maxStaff: number | null;
  modules: ModuleCode[];
  /** Price is not decided yet: null means "to be confirmed". */
  monthlyPrice: number | null;
};

export type OrgStatus = 'PENDING_PAYMENT' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';
export const ORG_STATUSES: OrgStatus[] = ['PENDING_PAYMENT', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'];
export type SuspensionReason = 'UNPAID' | 'MANUAL';

export type Role = 'AGENT' | 'MANAGER' | 'ORG_ADMIN' | 'SUPER_ADMIN' | 'SUPPORT';
export const ROLES: Role[] = ['AGENT', 'MANAGER', 'ORG_ADMIN', 'SUPER_ADMIN', 'SUPPORT'];

// ---------------------------------------------------------------- organization space

export type Organization = {
  id: string;
  name: string;
  type: OrgType;
  plan: PlanCode;
  /** Downgrade waiting for the next due date. */
  pendingPlan: PlanCode | null;
  status: OrgStatus;
  suspensionReason: SuspensionReason | null;
  /** ISO date (yyyy-mm-dd) of the next payment. */
  dueDate: string | null;
  createdAt: string;
  /** After a downgrade over the new limits: the ORG_ADMIN must choose what stays active. */
  selectionRequired: boolean;
};

export type Site = {
  id: string; orgId: string; name: string; city: string; address: string;
  shortName: string; color: string; tint: string; opensAt: string; closesAt: string;
  /** Kept after a downgrade but not active: visible, no writes, closed to customers. */
  readOnly: boolean;
};
export type SiteInput = Pick<Site, 'name' | 'city' | 'address' | 'shortName' | 'opensAt' | 'closesAt'> & { color?: string; tint?: string };

export type Queue = {
  id: string; siteId: string; name: string; prefix: string; counter: string;
  avgServiceMinutes: number; open: boolean;
  /** Random code printed in the QR. The organization and site are derived from it on the server. */
  publicCode: string;
  waiting: number; estimatedWaitMinutes: number;
};
export type QueueInput = Pick<Queue, 'name' | 'prefix' | 'counter' | 'avgServiceMinutes'>;

export type TicketStatus = 'WAITING' | 'CALLED' | 'SERVED' | 'NO_SHOW' | 'CANCELLED';
export type Ticket = {
  id: string; code: string; status: TicketStatus; queueId: string; queueName: string; counter: string;
  siteId: string; siteName: string; shortName: string; color: string; tint: string; orgType: OrgType;
  customerName: string; position: number; estimatedWaitMinutes: number; createdAt: string; calledAt: string | null;
  /** True when the organization is not active: the ticket can be read, not changed. */
  readOnly: boolean;
};
export type Counter = { queue: Queue; current: Ticket | null; waiting: Ticket[]; otherQueues: Queue[]; readOnly: boolean };

export type AppointmentStatus = 'BOOKED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW';
export type Appointment = {
  id: string; siteId: string; siteName: string; queueId: string; queueName: string;
  startsAt: string; reason: string; customerName: string; email: string; status: AppointmentStatus;
  orgType: OrgType; readOnly: boolean;
};

export type StaffMember = { id: string; name: string; email: string; role: Role; siteIds: string[]; active: boolean; readOnly: boolean; you: boolean };
export type StaffInput = { name: string; email: string; role: Role; siteIds: string[] };

/** What happened, as a stable code. The sentence shown comes from the dictionary (audit.<code>). */
export const AUDIT_CODES = [
  'ORG_CREATED', 'PAYMENT_RECEIVED', 'STRIPE_EVENT_IGNORED', 'STATUS_CHANGED', 'STATUS_FORCED', 'TRANSITION_REFUSED',
  'SUSPENSION_REASON_CHANGED', 'SITE_CREATED', 'SITE_UPDATED', 'STAFF_INVITED', 'STAFF_DEACTIVATED', 'STAFF_REACTIVATED',
  'PLAN_UPGRADED', 'PLAN_DOWNGRADE_SCHEDULED', 'PLAN_DOWNGRADE_APPLIED', 'SELECTION_REQUIRED', 'SELECTION_CONFIRMED',
] as const;
export type AuditCode = (typeof AUDIT_CODES)[number];
export type AuditEntry = { id: string; at: string; actor: string; code: AuditCode; detail: string };

/** The banner every member sees, computed by the server: D-2 warning, or PAST_DUE with the suspension day. */
export type BillingNotice = { notice: 'NONE' | 'DUE_SOON' | 'PAST_DUE'; dueDate: string | null; suspendOn: string | null };

export type Session = {
  user: { name: string; initials: string; role: Role; siteIds: string[]; readOnly: boolean };
  org: Organization;
  plan: Plan;
  billing: BillingNotice;
};

/** Amounts in centimes of MAD; null while the plan price is not decided. */
export type Invoice = {
  id: string; number: string; kind: 'FIRST_MONTH' | 'MONTHLY' | 'UPGRADE'; plan: PlanCode;
  periodStart: string; periodEnd: string; amountMinor: number | null; currency: string; dueDate: string;
  status: 'OPEN' | 'PAID' | 'VOID'; issuedAt: string; paidAt: string | null;
};

/** The organization's billing (ORG_ADMIN), as the server computes it. */
export type BillingOverview = {
  plan: PlanCode; pendingPlan: PlanCode | null; pendingFrom: string | null; status: OrgStatus; suspensionReason: SuspensionReason | null;
  dueDate: string | null; cancelAtPeriodEnd: boolean; cancelledOn: string | null; selectionRequired: boolean;
  canPay: boolean; canChangePlan: boolean; notice: BillingNotice; invoices: Invoice[]; provider: 'FAKE' | 'STRIPE';
};

/** servedToday is null when the server does not count it (yet). */
export type Dashboard = { waiting: number; servedToday: number | null; appointmentsToday: number; openQueues: number };

/** amountMinor: the pro rata charged now (upgrade), or the new monthly price (downgrade); null = to be confirmed. */
export type PlanChange = { effective: 'NOW' | 'NEXT_DUE_DATE'; plan: PlanCode; date: string; amountMinor?: number | null };

/** After a downgrade: which sites and staff stay active within the new limits. */
export type DowngradeChoice = {
  required: boolean; plan: PlanCode; maxSites: number | null; maxStaff: number | null;
  sites: { id: string; name: string; readOnly: boolean }[];
  staff: { id: string; name: string; role: Role; readOnly: boolean; you: boolean }[];
};

// ---------------------------------------------------------------- public (customers, no account)

export type PublicQueue = {
  code: string; available: boolean; orgType: OrgType;
  queueName: string; open: boolean; waiting: number; estimatedWaitMinutes: number;
  siteName: string; city: string; address: string; shortName: string; color: string; tint: string;
  opensAt: string; closesAt: string;
};
export type BookingInput = { email: string; name: string; startsAt: string; reason: string };
export type Booking = { appointment: Appointment; manageLink: string };

// ---------------------------------------------------------------- signup

export type SignupDraft = {
  type: OrgType | null; plan: PlanCode | null;
  orgName: string; adminName: string; email: string;
  emailVerified: boolean; orgId: string | null; onboarded: boolean;
  /** The organization's status once the account exists (PENDING_PAYMENT until paid). */
  status?: OrgStatus | null;
};
export type Checkout = {
  plan: PlanCode; monthlyPrice: number | null;
  periodStart: string; periodEnd: string; days: number; daysInMonth: number;
  nextFullPayment: string;
};
export type OnboardingInput = { siteName: string; city: string; address: string; queueName: string; prefix: string; inviteEmail: string };

// ---------------------------------------------------------------- platform console

export type PlatformOrg = Organization & { sites: number; staff: number };
export type PlatformAuditEntry = AuditEntry & { orgId: string; orgName: string };

// ---------------------------------------------------------------- prototype controls

export type Scenario = { plan: PlanCode; status: OrgStatus; suspensionReason: SuspensionReason | null; role: Role; orgType: OrgType };

// ---------------------------------------------------------------- errors

/** Same shape the real server will use: an HTTP status and a stable code the screens translate. */
export const ERROR_CODES = [
  'MODULE_LOCKED', 'PLAN_LIMIT', 'ORG_SUSPENDED', 'ORG_NOT_ACTIVE', 'FORBIDDEN', 'NOT_FOUND',
  'SERVICE_UNAVAILABLE', 'LAST_ADMIN', 'PLAN_CHANGE_BLOCKED', 'APPOINTMENT_LIMIT', 'QUEUE_CLOSED',
  'SLOT_TAKEN', 'INVALID', 'READ_ONLY', 'TRANSITION_REFUSED',
  // sent by the real backend
  'UNAUTHENTICATED', 'NO_ORGANIZATION', 'PLATFORM_UNAVAILABLE', 'EMAIL_TAKEN', 'WEAK_PASSWORD', 'EMAIL_NOT_VERIFIED',
  'NOT_PENDING_PAYMENT', 'INVALID_TOKEN', 'QUEUE_HAS_TICKETS', 'CONFLICT', 'INVALID_TRANSITION',
  'NOTHING_TO_PAY', 'PRICE_NOT_SET', 'PAYMENT_PROVIDER_UNAVAILABLE', 'UNAVAILABLE',
  // a feature of the organization space the backend does not offer yet (step 2B)
  'NOT_CONNECTED',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class ApiError extends Error {
  constructor(public status: number, public code: ErrorCode) { super(code); }
}

// ---------------------------------------------------------------- the api

export type { Invitation, OutboxMessage } from './api-server';

/** Organization-space features the backend does not offer yet (step 2B): refused, never faked. */
const notConnected = (): Promise<never> => Promise.reject(new ApiError(501, 'NOT_CONNECTED'));

/**
 * The in-memory PROTOTYPE store, complete. Used by the public customer pages and the platform
 * console (not connected yet), and by the tests of the business rules planned for step 2B.
 */
export const prototypeStore = {
  subscribe: memory.subscribe,
  plans: () => memory.call(memory.plans),
  session: () => memory.call(memory.session),
  sites: () => memory.call(memory.sites),
  counter: (queueId: string) => memory.call(() => memory.counter(queueId)),
  callNext: (queueId: string) => memory.call(() => memory.callNext(queueId)),
  staff: () => memory.call(memory.staff),
  changePlan: (plan: PlanCode) => memory.call(() => memory.changePlan(plan)),
  downgradeChoice: () => memory.call(memory.downgradeChoice),
  confirmChoice: (siteIds: string[], staffIds: string[]) => memory.call(() => memory.confirmChoice(siteIds, staffIds)),
  payNow: () => memory.call(memory.payNow),
  publicQueue: (code: string) => memory.call(() => memory.publicQueue(code)),
  takeTicket: (code: string, name: string) => memory.call(() => memory.takeTicket(code, name)),
  organizations: () => memory.call(memory.organizations),
  platformAudit: () => memory.call(memory.platformAudit),
  platformSuspend: (orgId: string) => memory.call(() => memory.platformSuspend(orgId)),
  platformLift: (orgId: string) => memory.call(() => memory.platformLift(orgId)),
  platformCancel: (orgId: string) => memory.call(() => memory.platformCancel(orgId)),
  prototype: {
    scenario: () => memory.call(memory.scenario),
    setScenario: (patch: Partial<Scenario>) => memory.call(() => memory.setScenario(patch)),
    reset: () => memory.call(memory.reset),
    simulateCall: (ticketId: string) => memory.call(() => memory.simulateCall(ticketId)),
    runDailyJob: (when: 'today' | 'dueDate' | 'dueDatePlus3') => memory.call(() => memory.runDailyJob(when)),
  },
};

export const api = {
  /** The data hooks listen here and reload when data changed (a write to the server, or the prototype store). */
  subscribe: (listener: () => void) => {
    const fromServer = onServerChange(listener);
    const fromMemory = memory.subscribe(listener);
    return () => { fromServer(); fromMemory(); };
  },

  plans: server.plans,

  // organization space (staff) - real backend
  session: server.session,
  dashboard: server.dashboard,
  sites: server.sites,
  createSite: server.createSite,
  updateSite: server.updateSite,
  queues: server.queues,
  createQueue: server.createQueue,
  updateQueue: server.updateQueue,
  deleteQueue: server.deleteQueue,
  counter: server.counter,
  setQueueOpen: server.setQueueOpen,
  callNext: server.callNext,
  served: server.served,
  noShow: server.noShow,
  siteAppointments: server.siteAppointments,
  completeAppointment: server.completeAppointment,
  noShowAppointment: server.noShowAppointment,
  exportAppointments: server.exportAppointments,
  staff: server.staff,
  inviteStaff: server.inviteStaff,
  setStaffActive: server.setStaffActive,

  // organization space - not connected yet (step 2B)
  transferTicket: (_ticketId: string, _toQueueId: string): Promise<Counter> => notConnected(),
  reminders: (): Promise<{ available: boolean; enabled: boolean }> => notConnected(),
  setReminders: (_on: boolean): Promise<{ available: boolean; enabled: boolean }> => notConnected(),
  audit: (): Promise<AuditEntry[]> => notConnected(),

  // billing (ORG_ADMIN) - real backend
  billing: server.billing,
  previewPlanChange: server.previewPlanChange,
  changePlan: server.changePlan,
  setCancellation: server.setCancellation,
  downgradeChoice: server.downgradeChoice,
  confirmChoice: server.confirmChoice,
  payNow: server.payNow,

  // public customer pages: reached by QR code or link, no account - PROTOTYPE store (step 2B)
  publicQueue: (code: string) => memory.call(() => memory.publicQueue(code)),
  takeTicket: (code: string, name: string) => memory.call(() => memory.takeTicket(code, name)),
  ticket: (id: string) => memory.call(() => memory.ticket(id)),
  cancelTicket: (id: string) => memory.call(() => memory.cancelTicket(id)),
  bookAppointment: (code: string, input: BookingInput) => memory.call(() => memory.bookAppointment(code, input)),
  appointmentByToken: (token: string) => memory.call(() => memory.appointmentByToken(token)),
  cancelAppointmentByToken: (token: string) => memory.call(() => memory.cancelAppointmentByToken(token)),

  // signup - real backend (e-mail and payment are simulated on the server)
  signup: server.signupDraft,
  signupChoose: server.signupChoose,
  signupAccount: server.signupAccount,
  signupEmails: server.signupEmails,
  signupVerify: server.signupVerify,
  checkout: server.checkout,
  pay: server.pay,
  completeFakePayment: server.completeFakePayment,
  onboarding: server.onboarding,

  // platform console - PROTOTYPE store (step 2B)
  organizations: prototypeStore.organizations,
  platformAudit: prototypeStore.platformAudit,
  platformSuspend: prototypeStore.platformSuspend,
  platformLift: prototypeStore.platformLift,
  platformCancel: prototypeStore.platformCancel,

  // PROTOTYPE only: the scenario switcher of the pages that still use the prototype store.
  prototype: prototypeStore.prototype,
};
