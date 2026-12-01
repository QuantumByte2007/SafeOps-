import './tiko.css';
import './workspace.css';
import './v2.css';
import { Route, Switch, useLocation } from 'wouter';
import { Landing } from './landing/Landing';
import { StaffLogin } from './org/StaffLogin';
import { OrgSpace } from './org/OrgSpace';
import { BookingPage, LiveArrivalPage, LiveBookingPage, LiveManagePage, LiveQueuePage, LiveTicketPage, ManageAppointmentPage, PublicQueuePage, TicketPage } from './customer/CustomerPages';
import { PublicWorkspacePage } from './customer/PublicWorkspace';
import { CitizenBookingPage, CitizenPage } from './customer/CitizenPages';
import { PlatformConsole } from './platform/PlatformConsole';
import { ScenarioSwitcher } from './shared/ScenarioSwitcher';
import { Signup } from './signup/Signup';
import { FakeCheckout } from './billing/FakeCheckout';

/**
 * Routes by area. Customer pages are public: reached by a QR code or a link, never by an account.
 *   /                 landing          /signup/:step        signup flow
 *   /login, /app/:page                 organization space
 *   /q/:code          queue (QR)       /q/:code/rdv         book by email
 *   /t/:id            ticket           /rdv/:token          manage an appointment
 *   /platform/:page   platform console (SUPER_ADMIN, SUPPORT)
 */
const PROTOTYPE_PAGES = /^\/(q|t|rdv)(\/|$)/;

function PrototypePanel() {
  const [location] = useLocation();
  return PROTOTYPE_PAGES.test(location) ? <ScenarioSwitcher /> : null;
}

export default function App() {
  return (
    <>
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/login" component={StaffLogin} />
      <Route path="/signup">{() => <Signup step="type" />}</Route>
      <Route path="/signup/:step">{params => <Signup step={params.step} />}</Route>
      <Route path="/app">{() => <OrgSpace page="dashboard" />}</Route>
      <Route path="/app/:page">{params => <OrgSpace page={params.page} />}</Route>
      <Route path="/citizen/book/:code">{params => <CitizenBookingPage code={params.code} />}</Route>
      <Route path="/citizen" component={CitizenPage} />
      <Route path="/o/:slug">{params => <PublicWorkspacePage key={params.slug} slug={params.slug} />}</Route>
      <Route path="/queue/:code/book">{params => <LiveBookingPage code={params.code} />}</Route>
      <Route path="/arrival/:proof">{params => <LiveArrivalPage proof={params.proof} />}</Route>
      <Route path="/booking/:token">{params => <LiveManagePage token={params.token} />}</Route>
      <Route path="/queue/:code">{params => <LiveQueuePage code={params.code} />}</Route>
      <Route path="/ticket/:id">{params => <LiveTicketPage id={params.id} />}</Route>
      <Route path="/q/:code/rdv">{params => <BookingPage code={params.code} />}</Route>
      <Route path="/q/:code">{params => <PublicQueuePage code={params.code} />}</Route>
      <Route path="/t/:id">{params => <TicketPage id={params.id} />}</Route>
      <Route path="/rdv/:token">{params => /^[A-Za-z0-9_-]{43}$/.test(params.token)
        ? <LiveManagePage token={params.token} /> : <ManageAppointmentPage token={params.token} />}</Route>
      <Route path="/billing/checkout/fake" component={FakeCheckout} />
      <Route path="/platform">{() => <PlatformConsole page="organizations" />}</Route>
      <Route path="/platform/:page">{params => <PlatformConsole page={params.page} />}</Route>
      <Route><Landing /></Route>
    </Switch>
    {/* PROTOTYPE only, on the pages that still use the prototype store (the customer pages) */}
    <PrototypePanel />
    </>
  );
}
