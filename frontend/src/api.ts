/**
 * THE api layer. Every screen gets its data from this file, and only from this file.
 *
 * Today it answers from an in-memory PROTOTYPE store (./api-memory.ts), because the backend does
 * not support the target model yet. To plug the real backend in, rewrite the functions of `api`
 * below with fetch() calls: the types and the error codes are the contract the screens rely on,
 * so the screens do not change.
 */
import * as memory from './api-memory';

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

export type Session = {
  user: { name: string; initials: string; role: Role; siteIds: string[]; readOnly: boolean };
  org: Organization;
  plan: Plan;
};

export type Dashboard = { waiting: number; servedToday: number; appointmentsToday: number; openQueues: number };

export type PlanChange = { effective: 'NOW' | 'NEXT_DUE_DATE'; plan: PlanCode; date: string };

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
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class ApiError extends Error {
  constructor(public status: number, public code: ErrorCode) { super(code); }
}

// ---------------------------------------------------------------- the api

export const api = {
  /** The data hooks listen here and reload when data changed elsewhere (another screen, the switcher). */
  subscribe: memory.subscribe,

  plans: () => memory.call(memory.plans),

  // organization space (staff)
  session: () => memory.call(memory.session),
  dashboard: (siteId: string) => memory.call(() => memory.dashboard(siteId)),
  sites: () => memory.call(memory.sites),
  createSite: (input: SiteInput) => memory.call(() => memory.createSite(input)),
  updateSite: (id: string, input: SiteInput) => memory.call(() => memory.updateSite(id, input)),
  queues: (siteId: string) => memory.call(() => memory.queues(siteId)),
  createQueue: (siteId: string, input: QueueInput) => memory.call(() => memory.createQueue(siteId, input)),
  updateQueue: (id: string, input: QueueInput) => memory.call(() => memory.updateQueue(id, input)),
  deleteQueue: (id: string) => memory.call(() => memory.deleteQueue(id)),
  counter: (queueId: string) => memory.call(() => memory.counter(queueId)),
  setQueueOpen: (queueId: string, open: boolean) => memory.call(() => memory.setQueueOpen(queueId, open)),
  callNext: (queueId: string) => memory.call(() => memory.callNext(queueId)),
  served: (ticketId: string) => memory.call(() => memory.closeTicket(ticketId, 'SERVED')),
  noShow: (ticketId: string) => memory.call(() => memory.closeTicket(ticketId, 'NO_SHOW')),
  transferTicket: (ticketId: string, toQueueId: string) => memory.call(() => memory.transferTicket(ticketId, toQueueId)),
  siteAppointments: (siteId: string) => memory.call(() => memory.siteAppointments(siteId)),
  completeAppointment: (id: string) => memory.call(() => memory.closeAppointment(id, 'COMPLETED')),
  noShowAppointment: (id: string) => memory.call(() => memory.closeAppointment(id, 'NO_SHOW')),
  exportAppointments: (siteId: string) => memory.call(() => memory.exportAppointments(siteId)),
  reminders: () => memory.call(memory.reminders),
  setReminders: (on: boolean) => memory.call(() => memory.setReminders(on)),
  staff: () => memory.call(memory.staff),
  inviteStaff: (input: StaffInput) => memory.call(() => memory.inviteStaff(input)),
  setStaffActive: (id: string, active: boolean) => memory.call(() => memory.setStaffActive(id, active)),
  audit: () => memory.call(memory.audit),
  changePlan: (plan: PlanCode) => memory.call(() => memory.changePlan(plan)),
  downgradeChoice: () => memory.call(memory.downgradeChoice),
  confirmChoice: (siteIds: string[], staffIds: string[]) => memory.call(() => memory.confirmChoice(siteIds, staffIds)),
  payNow: () => memory.call(memory.payNow),

  // public customer pages: reached by QR code or link, no account, no organization id sent
  publicQueue: (code: string) => memory.call(() => memory.publicQueue(code)),
  takeTicket: (code: string, name: string) => memory.call(() => memory.takeTicket(code, name)),
  ticket: (id: string) => memory.call(() => memory.ticket(id)),
  cancelTicket: (id: string) => memory.call(() => memory.cancelTicket(id)),
  bookAppointment: (code: string, input: BookingInput) => memory.call(() => memory.bookAppointment(code, input)),
  appointmentByToken: (token: string) => memory.call(() => memory.appointmentByToken(token)),
  cancelAppointmentByToken: (token: string) => memory.call(() => memory.cancelAppointmentByToken(token)),

  // signup
  signup: () => memory.call(memory.signupDraft),
  signupChoose: (type: OrgType, plan: PlanCode | null) => memory.call(() => memory.signupChoose(type, plan)),
  signupAccount: (orgName: string, adminName: string, email: string) => memory.call(() => memory.signupAccount(orgName, adminName, email)),
  signupVerifyEmail: () => memory.call(memory.signupVerifyEmail),
  checkout: () => memory.call(memory.checkout),
  pay: () => memory.call(memory.pay),
  onboarding: (input: OnboardingInput) => memory.call(() => memory.onboarding(input)),

  // platform console
  organizations: () => memory.call(memory.organizations),
  platformAudit: () => memory.call(memory.platformAudit),
  platformSuspend: (orgId: string) => memory.call(() => memory.platformSuspend(orgId)),
  platformLift: (orgId: string) => memory.call(() => memory.platformLift(orgId)),
  platformCancel: (orgId: string) => memory.call(() => memory.platformCancel(orgId)),

  // PROTOTYPE only: the scenario switcher. The real backend will not have these.
  prototype: {
    scenario: () => memory.call(memory.scenario),
    setScenario: (patch: Partial<Scenario>) => memory.call(() => memory.setScenario(patch)),
    reset: () => memory.call(memory.reset),
    simulateCall: (ticketId: string) => memory.call(() => memory.simulateCall(ticketId)),
    runDailyJob: (when: 'today' | 'dueDate' | 'dueDatePlus3') => memory.call(() => memory.runDailyJob(when)),
  },
};
