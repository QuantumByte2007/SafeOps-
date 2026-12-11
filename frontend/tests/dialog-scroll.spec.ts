/**
 * Browser test, regression: a form dialog taller than the screen ("Ajouter un guichet" with its list
 * of prestations, "Horaires des rendez-vous" with several days) stays inside the screen and scrolls,
 * so its last fields and its buttons can be reached.
 *
 * Runs against the running stack, with the accounts written by `python scripts/e2e/scenario.py`:
 *   BASE_URL=http://localhost:3000 npx playwright test tests/dialog-scroll.spec.ts
 * In a container, PW_HOST_RULES maps localhost to the host (see citizen-booking.spec.ts).
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const accountsFile = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../.env.e2e-accounts.json');
const accounts = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf-8')) as Record<string, string> : {};

test.use({
  viewport: { width: 1000, height: 560 },
  launchOptions: process.env.PW_HOST_RULES ? { args: [`--host-resolver-rules=${process.env.PW_HOST_RULES}`] } : {},
});
test.skip(!accounts.adminB || !process.env.BASE_URL, 'needs the running stack (BASE_URL) and the e2e accounts');

test('a dialog taller than the screen scrolls down to its buttons', async ({ page }) => {
  await page.goto('/access');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.locator('#username').fill(accounts.adminB);
  await page.locator('#password').fill(accounts.password);
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(/\/app\//, { timeout: 15_000 });

  await page.goto('/app/operations/counters');
  await page.getByRole('button', { name: 'Ajouter un guichet' }).click();
  const dialog = page.locator('.overlay .confirm-modal');
  await expect(dialog).toBeVisible();

  // the dialog fits the screen, and its content is taller than it: it scrolls
  const box = (await dialog.boundingBox())!;
  const screen = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
  expect(await dialog.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);

  // its submit button can be scrolled to and clicked (here: the required code is missing, the form stays)
  const submit = dialog.locator('.modal-actions button[type=submit]');
  await dialog.hover();
  await page.mouse.wheel(0, 5000);
  await expect(submit).toBeInViewport();
  await submit.click();
  await expect(dialog).toBeVisible();
});
