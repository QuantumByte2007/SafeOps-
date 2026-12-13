/**
 * Browser test, regression: the organization signup with a real e-mail and the payment.
 *   - the confirmation e-mail goes through SMTP (Mailpit); the page no longer shows a simulated inbox;
 *   - its link, opened in another browser (nothing of the signup stored there), confirms the address and
 *     continues the same signup up to the payment; the signup tab also moves on to the payment by itself;
 *   - the payment: Stripe TEST mode when the stack has a Stripe key (EXTERNAL check: it uses Stripe's
 *     hosted page and Stripe's published test card), else the simulated provider. Either way the
 *     organization becomes active on the provider's word only;
 *   - getting started: with another organization's admin already signed in (in the same browser), the
 *     step refuses that session; "Se connecter" closes it and asks for the new admin; the name offered
 *     is the new organization's, and the field can be cleared.
 *
 *   BASE_URL=http://localhost:3000 npx playwright test tests/signup-payment.spec.ts
 * MAILPIT_URL: Mailpit's API (http://localhost:8025 on the host). In a container, PW_HOST_RULES maps
 * localhost to the host (see citizen-booking.spec.ts).
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// another organization's admin, written by `python scripts/e2e/scenario.py` (that part is skipped without it)
const accountsFile = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../.env.e2e-accounts.json');
const accounts = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf-8')) as Record<string, string> : {};

const rules = process.env.PW_HOST_RULES;
test.use({ launchOptions: rules ? { args: ['--host-resolver-rules=' + rules] } : {} });
test.skip(!process.env.BASE_URL, 'set BASE_URL to the portal of the running stack');

/** The confirmation link Mailpit received for `to`. */
async function confirmationLink(to: string) {
  const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';
  for (let i = 0; i < 20; i++) {
    const found = await (await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json() as { messages: { ID: string }[] };
    if (found.messages?.length) {
      const text = (await (await fetch(`${mailpit}/api/v1/message/${found.messages[0].ID}`)).json() as { Text: string }).Text;
      const link = text.match(/https?:\/\/\S+\/signup\/verify\?token=[A-Za-z0-9_-]+/)?.[0];
      if (link) return new URL(link);
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('no confirmation e-mail for ' + to);
}

/**
 * Stripe Checkout (test mode), with Stripe's published test card. Its fields may sit on the page
 * or inside any of Stripe's iframes: each is looked for in every frame.
 */
async function payOnStripe(page: Page, email: string) {
  await expect(page).toHaveURL(/checkout\.stripe\.com/, { timeout: 30_000 });
  const fill = async (selectors: string[], value: string, required = true) => {
    const deadline = Date.now() + (required ? 30_000 : 3_000);
    while (Date.now() < deadline) {
      for (const frame of page.frames()) {
        for (const selector of selectors) {
          const input = frame.locator(selector).first();
          if (await input.isVisible().catch(() => false)) { await input.fill(value); return; }
        }
      }
      await page.waitForTimeout(500);
    }
    if (required) throw new Error('Stripe field not found: ' + selectors.join(', '));
  };
  const cardTab = page.locator('[data-testid="card-accordion-item-button"]');
  if (await cardTab.isVisible().catch(() => false)) await cardTab.click();
  await fill(['#email', 'input[name="email"]', 'input[type="email"]'], email);
  await fill(['#cardNumber', 'input[name="number"]', 'input[name="cardnumber"]'], '4242424242424242');
  await fill(['#cardExpiry', 'input[name="expiry"]', 'input[name="exp-date"]'], '12 / 34');
  await fill(['#cardCvc', 'input[name="cvc"]'], '123');
  await fill(['#billingName', 'input[name="name"]'], 'Test Tiko', false);
  await fill(['#billingPostalCode', 'input[name="postalCode"]'], '20000', false);
  // the Pay button, in whichever frame holds it
  for (let i = 0; i < 60; i++) {
    for (const frame of page.frames()) {
      const pay = frame.locator('[data-testid="hosted-payment-submit-button"], button.SubmitButton, button[type="submit"]').first();
      if (await pay.isVisible().catch(() => false) && await pay.isEnabled().catch(() => false)) { await pay.click(); return; }
    }
    await page.waitForTimeout(500);
  }
  throw new Error('Stripe Pay button not found');
}

test('signup: real confirmation e-mail opened in another browser, then the payment activates the organization', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const stamp = Date.now().toString(36);
  const email = `signup.${stamp}@example.test`;
  const password = 'Pw-' + randomUUID();

  await page.goto('/signup');
  await page.evaluate(() => localStorage.removeItem('tiko-signup'));
  await page.getByRole('heading', { name: 'Agence' }).click();
  await page.getByRole('button', { name: 'Choisir' }).first().click();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.locator('input[name=orgName]').fill(`Agence ${stamp}`);
  await page.locator('input[name=adminName]').fill('Admin Test');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await page.locator('input[name=password2]').fill(password);
  await page.getByTestId('signup-create').click();

  // the e-mail really leaves: no simulated inbox, the page waits for the confirmation
  await expect(page.getByTestId('mailbox-wait')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('simulated-inbox')).toHaveCount(0);

  // the link opened in another browser (as from a mailbox on another device): it continues the same signup
  const link = await confirmationLink(email);
  const otherBrowser = await browser.newContext({ baseURL: process.env.BASE_URL });
  const mailTab = await otherBrowser.newPage();
  await mailTab.goto(link.pathname + link.search);
  await expect(mailTab.getByTestId('verify-link')).toContainText('Adresse e-mail confirmée');
  await mailTab.getByTestId('signup-to-payment').click();
  await expect(mailTab).toHaveURL(/\/signup\/payment/);
  await expect(mailTab.getByTestId('signup-pay')).toBeVisible();
  await otherBrowser.close();

  // the signup tab moves on by itself
  await expect(page).toHaveURL(/\/signup\/payment/, { timeout: 15_000 });

  if (await page.getByTestId('stripe-payment').isVisible()) {
    await page.getByTestId('signup-pay').click();
    await payOnStripe(page, email);
  } else {
    await expect(page.getByTestId('simulated-payment')).toBeVisible();
    await page.getByTestId('signup-pay').click();
    await page.getByTestId('fake-pay').click();
  }

  await expect(page).toHaveURL(/\/signup\/activating/, { timeout: 60_000 });
  await expect(page.getByTestId('signup-activating')).toContainText('Compte activé', { timeout: 30_000 });

  // another organization's admin already signed in, in this browser: the getting-started step refuses
  // that session (its settings would go to that other organization), and the sign-in button closes it
  if (accounts.adminB && accounts.password) {
    await page.goto('/access');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await page.locator('#username').fill(accounts.adminB);
    await page.locator('#password').fill(accounts.password);
    await page.locator('#kc-login').click();
    await expect(page).toHaveURL(/\/app\//, { timeout: 15_000 });
    await page.goto('/signup/onboarding');
    await expect(page.getByTestId('signup-other-account')).toContainText(`Agence ${stamp}`, { timeout: 15_000 });
    await expect(page.locator('input[name=siteName]')).toHaveCount(0);
    await page.goto('/signup/activating');
  }

  // the getting-started form: the organization's name is offered once, and can be cleared and retyped
  await page.getByTestId('signup-sign-in').click();
  await expect(page.locator('#username')).toBeVisible({ timeout: 30_000 });
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(/\/signup\/onboarding/, { timeout: 30_000 });
  const siteName = page.locator('input[name=siteName]');
  await expect(siteName).toHaveValue(`Agence ${stamp}`, { timeout: 15_000 });
  await siteName.fill('');
  await expect(siteName).toHaveValue('');
  await siteName.pressSequentially('Siège');
  await expect(siteName).toHaveValue('Siège');
});
