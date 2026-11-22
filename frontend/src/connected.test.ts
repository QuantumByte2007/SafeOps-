/**
 * Step 2A.6: the screens that use the real backend have one path only (no flag) and no PROTOTYPE
 * label; what is not connected yet is refused with NOT_CONNECTED, never answered with fake data.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ApiError, api } from './api';
import * as server from './api-server';

const source = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

describe('the organization space and the signup use the real backend', () => {
  it('every connected call is the server implementation', () => {
    const connected = ['plans', 'session', 'sites', 'createSite', 'updateSite', 'queues', 'createQueue', 'updateQueue', 'deleteQueue',
      'counter', 'setQueueOpen', 'callNext', 'served', 'noShow', 'siteAppointments', 'completeAppointment', 'noShowAppointment',
      'staff', 'inviteStaff', 'setStaffActive', 'checkout', 'pay', 'onboarding',
      'billing', 'previewPlanChange', 'changePlan', 'setCancellation', 'downgradeChoice', 'confirmChoice', 'payNow'] as const;
    for (const name of connected) expect(api[name], name).toBe((server as Record<string, unknown>)[name]);
    expect(api.signup).toBe(server.signupDraft);
    expect(api.signupAccount).toBe(server.signupAccount);
  });

  it('no PROTOTYPE label and no prototype store on the connected screens', () => {
    for (const file of ['./org/OrgSpace.tsx', './org/Dashboard.tsx', './org/Sites.tsx', './org/Team.tsx', './org/Queues.tsx',
      './org/Counter.tsx', './org/Appointments.tsx', './org/Plan.tsx', './org/DowngradeChoice.tsx', './billing/FakeCheckout.tsx', './org/StaffLogin.tsx', './signup/Signup.tsx']) {
      const text = source(file);
      expect(text, file).not.toMatch(/PrototypeTag|api\.prototype|api-memory|prototypeStore/);
    }
  });

  it('what is not connected yet is refused, not faked', async () => {
    for (const call of [api.audit(), api.reminders(), api.transferTicket('t', 'q')]) {
      await expect(call).rejects.toEqual(new ApiError(501, 'NOT_CONNECTED'));
    }
  });
});
