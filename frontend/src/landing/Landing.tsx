import { Link } from 'wouter';
import { ArrowDown, ArrowRight, Bell, CheckCircle2, Clock3, Users } from 'lucide-react';
import { useT } from '../i18n';
import { Brand } from '../shared/ui';

export function Landing() {
  const t = useT();
  const steps = [1, 2, 3] as const;
  return (
    <main className="landing-bg">
      <div className="landing-nav pill-nav">
        <Brand />
        <nav className="landing-nav-links"><a href="#fonctionnalites">{t('landing.nav.features')}</a><a href="#etablissements">{t('landing.nav.organizations')}</a></nav>
        <div className="landing-actions"><Link href="/login" className="nav-login">{t('landing.nav.login')}</Link></div>
      </div>
      <section className="hero wide-shell mesh-hero">
        <div className="hero-layout">
          <div className="hero-copy fade-up">
            <div className="eyebrow"><span className="eyebrow-pip" /> {t('landing.hero.eyebrow')}</div>
            <h1 className="hero-heading">{t('landing.hero.title1')}<br /><em>{t('landing.hero.title2')}</em></h1>
            <p className="hero-lead">{t('landing.hero.lead')}</p>
            <div className="hero-buttons"><Link href="/login" className="btn-dark">{t('landing.hero.cta')} <ArrowRight size={17} /></Link></div>
          </div>
          <div className="phone-wrap fade-up">
            <div className="orb orb-one" /><div className="orb orb-two" />
            <div className="phone-float float-position glass"><div className="mini-icon mint"><Users size={16} /></div><div><small>{t('landing.phone.position')}</small><b>{t('landing.phone.positionValue')}</b></div></div>
            <div className="phone-shell"><div className="phone-notch" /><div className="phone-screen">
              <div className="phone-top"><Brand /><Bell size={17} /></div>
              <div className="ticket-preview"><div className="ticket-top"><span>{t('landing.phone.ticket')}</span><span className="live-dot" /></div><strong>A-012</strong><div className="ticket-divider" /></div>
            </div></div>
            <div className="phone-float float-time glass"><div className="time-icon"><Clock3 size={17} /></div><div><small>{t('landing.phone.estimate')}</small><b>{t('landing.phone.estimateValue')}</b></div></div>
          </div>
        </div>
        <div className="hero-note"><span>{t('landing.hero.note')}</span><ArrowDown size={15} /></div>
      </section>
      <section className="steps-section wide-shell" id="fonctionnalites">
        <div className="section-intro"><div className="label">{t('landing.steps.eyebrow')}</div><h2>{t('landing.steps.title')}</h2></div>
        <div className="steps-row">{steps.map((n, i) => <article className="step-card" key={n}><div className="step-card-top"><span>0{n}</span></div><h3>{t(`landing.steps.${n}.title`)}</h3><p>{t(`landing.steps.${n}.text`)}</p><div className={`step-line step-${i}`} /></article>)}</div>
      </section>
      <section id="etablissements" className="establishment-band">
        <div className="wide-shell establishment-inner">
          <div><div className="label">{t('landing.orgs.eyebrow')}</div><h2>{t('landing.orgs.title1')}<br /><em>{t('landing.orgs.title2')}</em></h2><p>{t('landing.orgs.text')}</p></div>
          <div className="establishment-graphic"><div className="graphic-orbit o1" /><div className="graphic-orbit o2" /><div className="graphic-center"><span>t</span></div><div className="graphic-chip chip-two"><CheckCircle2 size={17} /> {t('landing.orgs.chip')}</div></div>
        </div>
      </section>
      <footer className="landing-footer wide-shell"><Brand /><span>{t('landing.footer')}</span><div><a href="#fonctionnalites">{t('landing.nav.features')}</a></div></footer>
    </main>
  );
}
