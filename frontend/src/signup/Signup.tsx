/**
 * Signup: type and plan, admin account, e-mail check, payment (Stripe test mode behind a payment
 * interface), activation by the signed webhook, then the onboarding wizard.
 * The organization becomes ACTIVE only when the webhook arrives: the payment page's redirect
 * alone never activates it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { ArrowLeft, ArrowRight, Building2, Check, CreditCard, Landmark, LoaderCircle, Lock, MailCheck, Stethoscope, type LucideIcon } from 'lucide-react';
import { ORG_TYPES, PLAN_CODES, api, type OrgType, type PlanCode, type SignupDraft } from '../api';
import { VocabularyProvider, formatDay, translate, useT, type TKey } from '../i18n';
import { PlanCard } from '../landing/Landing';
import { useApi } from '../shared/use-api';
import { Brand, ErrorNote, PrototypeTag, QrPlaceholder, planName } from '../shared/ui';

const STEPS = ['type', 'plan', 'account', 'verify', 'payment', 'activating', 'onboarding'] as const;
type Step = (typeof STEPS)[number];
const TYPE_ICONS: Record<OrgType, LucideIcon> = { clinic: Stethoscope, agency: Building2, counter: Landmark };

/** The first step the draft still needs: a later step cannot be opened before. */
function firstOpenStep(d: SignupDraft, status: string | null): Step {
  if (!d.type) return 'type';
  if (!d.plan) return 'plan';
  if (!d.orgId) return 'account';
  if (!d.emailVerified) return 'verify';
  if (status === 'PENDING_PAYMENT') return 'payment';
  return 'onboarding';
}

export function Signup({ step }: { step: string }) {
  const draft = useApi(() => api.signup(), []);
  const session = useApi(() => api.session(), []);
  if (!draft.data || !session.data) return null;
  const d = draft.data;
  const status = d.orgId && session.data.org.id === d.orgId ? session.data.org.status : null;
  const wanted = (STEPS as readonly string[]).includes(step) ? (step as Step) : 'type';
  const limit = firstOpenStep(d, status);
  // payment and activation can be revisited; nothing after the first missing piece can be opened
  const allowed = STEPS.indexOf(wanted) <= STEPS.indexOf(limit) || (wanted === 'activating' && !!d.emailVerified);
  const current: Step = allowed ? wanted : limit;
  return (
    <VocabularyProvider type={d.type ?? 'agency'}>
      <SignupShell step={current}>
        {current === 'type' && <TypeStep draft={d} />}
        {current === 'plan' && <PlanStep draft={d} />}
        {current === 'account' && <AccountStep draft={d} />}
        {current === 'verify' && <VerifyStep draft={d} />}
        {current === 'payment' && <PaymentStep />}
        {current === 'activating' && <ActivatingStep />}
        {current === 'onboarding' && <OnboardingStep draft={d} />}
      </SignupShell>
    </VocabularyProvider>
  );
}

function SignupShell({ step, children }: { step: Step; children: ReactNode }) {
  const t = useT();
  const index = STEPS.indexOf(step);
  return (
    <main className="signup-page landing-bg">
      <header className="landing-nav pill-nav"><Brand /><PrototypeTag /><Link href="/" className="btn-light"><ArrowLeft size={15} /> {t('common.home')}</Link></header>
      <ol className="signup-stepper" aria-label={t('signup.stepsLabel')}>
        {STEPS.map((s, i) => (
          <li key={s} className={`${i === index ? 'active' : ''} ${i < index ? 'done' : ''}`} aria-current={i === index ? 'step' : undefined}>
            <span>{i < index ? <Check size={12} /> : i + 1}</span>{t(`signup.step.${s}` as TKey)}
          </li>
        ))}
      </ol>
      <section className="signup-body">{children}</section>
    </main>
  );
}

function StepHead({ step, title, text }: { step: Step; title: string; text?: string }) {
  const t = useT();
  return <div className="signup-head"><div className="label">{t('signup.stepOf', { n: STEPS.indexOf(step) + 1, total: STEPS.length })}</div><h1>{title}</h1>{text && <p className="muted">{text}</p>}</div>;
}

// ---------------------------------------------------------------- 1. type

function TypeStep({ draft }: { draft: SignupDraft }) {
  const t = useT();
  const [, navigate] = useLocation();
  const search = useSearch();
  const fromLanding = new URLSearchParams(search).get('plan');
  const presetPlan = PLAN_CODES.find(code => code === fromLanding) ?? draft.plan;
  const [busy, setBusy] = useState(false);
  const choose = (type: OrgType) => { setBusy(true); api.signupChoose(type, presetPlan).then(() => navigate('/signup/plan')).finally(() => setBusy(false)); };
  return (
    <>
      <StepHead step="type" title={t('signup.type.title')} text={t('signup.type.text')} />
      <div className="type-grid">
        {ORG_TYPES.map(type => {
          const Icon = TYPE_ICONS[type];
          return (
            <button key={type} type="button" className={`type-card choice ${draft.type === type ? 'selected' : ''}`} disabled={busy} onClick={() => choose(type)} data-testid={`signup-type-${type}`}>
              <span className="type-icon"><Icon size={22} /></span>
              <h3>{translate(type, 'landing.types.name')}</h3>
              <p>{translate(type, 'landing.types.hint')}</p>
              <div className="type-words">{translate(type, 'landing.types.words')}</div>
            </button>
          );
        })}
      </div>
      <p className="muted small-print">{t('signup.type.note')}</p>
    </>
  );
}

// ---------------------------------------------------------------- 2. plan

function PlanStep({ draft }: { draft: SignupDraft }) {
  const t = useT();
  const [, navigate] = useLocation();
  const plans = useApi(() => api.plans(), []);
  const select = (plan: PlanCode) => { void api.signupChoose(draft.type!, plan); };
  return (
    <>
      <StepHead step="plan" title={t('signup.plan.title')} text={t('signup.plan.text')} />
      <div className="pricing-row">
        {(plans.data ?? []).map(plan => <PlanCard key={plan.code} plan={plan} all={plans.data ?? []} selected={draft.plan === plan.code} onSelect={() => select(plan.code)} />)}
      </div>
      <p className="muted small-print">{t('plan.provisional')} {t('signup.plan.rules')}</p>
      <div className="signup-actions">
        <Link href="/signup/type" className="btn-light"><ArrowLeft size={15} /> {t('common.back')}</Link>
        <button className="btn-dark" disabled={!draft.plan} onClick={() => navigate('/signup/account')} data-testid="signup-next">{t('common.next')} <ArrowRight size={15} /></button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- 3. admin account

function AccountStep({ draft }: { draft: SignupDraft }) {
  const t = useT();
  const [, navigate] = useLocation();
  const [error, setError] = useState<unknown>(null);
  const [mismatch, setMismatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (data.get('password') !== data.get('password2')) { setMismatch(true); return; }
    setMismatch(false); setBusy(true); setError(null);
    // PROTOTYPE: the password is not sent anywhere; the identity provider will own it
    api.signupAccount(String(data.get('orgName') ?? ''), String(data.get('adminName') ?? ''), String(data.get('email') ?? ''))
      .then(() => navigate('/signup/verify')).catch(setError).finally(() => setBusy(false));
  };
  return (
    <>
      <StepHead step="account" title={t('signup.account.title')} text={t('signup.account.text', { plan: draft.plan ? planName(t, draft.plan) : '' })} />
      <form className="soft-card signup-form" onSubmit={submit}>
        <label>{t('signup.account.orgName')}<input name="orgName" required maxLength={80} defaultValue={draft.orgName} placeholder={t('signup.account.orgNamePlaceholder')} /></label>
        <label>{t('signup.account.adminName')}<input name="adminName" required maxLength={60} defaultValue={draft.adminName} autoComplete="name" /></label>
        <label>{t('signup.account.email')}<input name="email" type="email" required defaultValue={draft.email} autoComplete="email" /></label>
        <label>{t('signup.account.password')}<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <label>{t('signup.account.password2')}<input name="password2" type="password" required minLength={8} autoComplete="new-password" /></label>
        {mismatch && <p className="safe-note" role="alert">{t('signup.account.mismatch')}</p>}
        <ErrorNote error={error} />
        <p className="proto-note small-print"><PrototypeTag /> {t('signup.account.proto')}</p>
        <div className="signup-actions">
          <Link href="/signup/plan" className="btn-light"><ArrowLeft size={15} /> {t('common.back')}</Link>
          <button type="submit" className="btn-dark" disabled={busy} data-testid="signup-create">{busy ? t('common.wait') : t('signup.account.submit')} <ArrowRight size={15} /></button>
        </div>
      </form>
    </>
  );
}

// ---------------------------------------------------------------- 4. e-mail check

function VerifyStep({ draft }: { draft: SignupDraft }) {
  const t = useT();
  const [, navigate] = useLocation();
  const confirm = () => { void api.signupVerifyEmail().then(() => navigate('/signup/payment')); };
  return (
    <div className="soft-card signup-center">
      <span className="signup-icon"><MailCheck size={26} /></span>
      <StepHead step="verify" title={t('signup.verify.title')} text={t('signup.verify.text', { email: draft.email })} />
      <p className="muted">{t('signup.verify.why')}</p>
      <div className="proto-note"><PrototypeTag /> {t('signup.verify.proto')}</div>
      <button className="btn-dark" onClick={confirm} data-testid="signup-verify">{t('signup.verify.simulate')} <ArrowRight size={15} /></button>
    </div>
  );
}

// ---------------------------------------------------------------- 5. payment (Stripe test mode)

function PaymentStep() {
  const t = useT();
  const [, navigate] = useLocation();
  const checkout = useApi(() => api.checkout(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const c = checkout.data;
  const pay = () => { setBusy(true); setError(null); api.pay().then(() => navigate('/signup/activating')).catch(e => { setError(e); setBusy(false); }); };
  if (!c) return <ErrorNote error={checkout.error} />;
  return (
    <>
      <StepHead step="payment" title={t('signup.payment.title')} text={t('signup.payment.text')} />
      <div className="checkout-grid">
        <section className="soft-card checkout-summary">
          <div className="label">{t('signup.payment.summary')}</div>
          <h2>{planName(t, c.plan)}</h2>
          <div className="checkout-line"><span>{t('signup.payment.firstPeriod')}</span><b>{formatDay(c.periodStart)} → {formatDay(c.periodEnd)}</b></div>
          <div className="checkout-line"><span>{t('signup.payment.prorata')}</span><b>{t('signup.payment.days', { days: c.days, total: c.daysInMonth })}</b></div>
          <div className="checkout-line"><span>{t('signup.payment.amount')}</span><b>{c.monthlyPrice === null ? t('plan.priceTbc') : t('signup.payment.amountValue', { amount: Math.round(c.monthlyPrice * c.days / c.daysInMonth) })}</b></div>
          <div className="checkout-line"><span>{t('signup.payment.next')}</span><b>{formatDay(c.nextFullPayment)}</b></div>
          <p className="muted small-print">{t('signup.payment.rule')}</p>
        </section>
        <section className="stripe-box" aria-label={t('signup.payment.stripe')}>
          <div className="stripe-top"><span className="stripe-word">stripe</span><span className="stripe-test">{t('signup.payment.testMode')}</span></div>
          <div className="stripe-field"><CreditCard size={16} /><span>4242 4242 4242 4242</span><small>{t('signup.payment.testCard')}</small></div>
          <p className="stripe-note"><Lock size={13} /> {t('signup.payment.noRealCard')}</p>
          <ErrorNote error={error} />
          <button className="stripe-pay" disabled={busy} onClick={pay} data-testid="signup-pay">{busy ? t('common.wait') : t('signup.payment.pay')}</button>
        </section>
      </div>
      <p className="proto-note small-print"><PrototypeTag /> {t('signup.payment.proto')}</p>
    </>
  );
}

// ---------------------------------------------------------------- 6. activation (waits for the webhook)

function ActivatingStep() {
  const t = useT();
  const [, navigate] = useLocation();
  const session = useApi(() => api.session(), []);
  const active = session.data?.org.status === 'ACTIVE';
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => navigate('/signup/onboarding'), 1200);
    return () => clearTimeout(timer);
  }, [active, navigate]);
  return (
    <div className="soft-card signup-center" data-testid="signup-activating">
      <span className={`signup-icon ${active ? 'ok' : ''}`}>{active ? <Check size={26} /> : <LoaderCircle size={26} className="spin" />}</span>
      <StepHead step="activating" title={t(active ? 'signup.activating.done' : 'signup.activating.title')} text={t('signup.activating.text')} />
      <p className="muted small-print">{t('signup.activating.why')}</p>
    </div>
  );
}

// ---------------------------------------------------------------- 7. onboarding wizard

function OnboardingStep({ draft }: { draft: SignupDraft }) {
  const t = useT();
  const [part, setPart] = useState(0);
  const [values, setValues] = useState({ siteName: '', city: '', address: '', queueName: '', prefix: 'A', inviteEmail: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [publicCode, setPublicCode] = useState<string | null>(null);
  const field = (name: keyof typeof values) => ({ name, value: values[name], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValues(v => ({ ...v, [name]: e.target.value })) });

  if (draft.onboarded && !publicCode) {
    return <div className="soft-card signup-center"><StepHead step="onboarding" title={t('signup.onboarding.already')} /><Link href="/app/dashboard" className="btn-dark">{t('signup.onboarding.open')} <ArrowRight size={15} /></Link></div>;
  }
  if (publicCode) {
    return (
      <div className="soft-card signup-center" data-testid="signup-done">
        <span className="signup-icon ok"><Check size={26} /></span>
        <StepHead step="onboarding" title={t('signup.onboarding.doneTitle')} text={t('signup.onboarding.doneText')} />
        <QrPlaceholder code={publicCode} size={120} />
        <Link href={`/q/${publicCode}`} className="text-link public-url">/q/{publicCode}</Link>
        <Link href="/app/dashboard" className="btn-dark" data-testid="signup-open-space">{t('signup.onboarding.open')} <ArrowRight size={15} /></Link>
      </div>
    );
  }
  const next = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (part < 2) { setPart(part + 1); return; }
    setBusy(true); setError(null);
    api.onboarding(values).then(r => setPublicCode(r.publicCode)).catch(setError).finally(() => setBusy(false));
  };
  const parts: TKey[] = ['signup.onboarding.part1', 'signup.onboarding.part2', 'signup.onboarding.part3'];
  return (
    <>
      <StepHead step="onboarding" title={t('signup.onboarding.title')} text={t('signup.onboarding.text')} />
      <div className="wizard-tabs">{parts.map((key, i) => <span key={key} className={i === part ? 'active' : i < part ? 'done' : ''}>{i + 1}. {t(key)}</span>)}</div>
      <form className="soft-card signup-form" onSubmit={next}>
        {part === 0 && <>
          <label>{t('signup.onboarding.siteName')}<input required maxLength={60} {...field('siteName')} /></label>
          <label>{t('org.sites.city')}<input required maxLength={60} {...field('city')} /></label>
          <label>{t('org.sites.address')}<input required maxLength={120} {...field('address')} /></label>
        </>}
        {part === 1 && <>
          <label>{t('signup.onboarding.queueName')}<input required maxLength={60} placeholder={t('signup.onboarding.queuePlaceholder')} {...field('queueName')} /></label>
          <label>{t('org.queues.prefix')}<input required pattern="[A-Za-z0-9]{1,4}" {...field('prefix')} /></label>
        </>}
        {part === 2 && <>
          <label>{t('signup.onboarding.invite')}<input type="email" placeholder={t('signup.onboarding.invitePlaceholder')} {...field('inviteEmail')} /></label>
          <p className="muted small-print">{t('signup.onboarding.inviteHint')}</p>
        </>}
        <ErrorNote error={error} />
        <div className="signup-actions">
          {part > 0 ? <button type="button" className="btn-light" onClick={() => setPart(part - 1)}><ArrowLeft size={15} /> {t('common.back')}</button> : <span />}
          <button type="submit" className="btn-dark" disabled={busy} data-testid="onboarding-next">{part < 2 ? t('common.next') : busy ? t('common.wait') : t('signup.onboarding.finish')} <ArrowRight size={15} /></button>
        </div>
      </form>
    </>
  );
}
