import './tiko.css';
import './workspace.css';
import './v2.css';
import { Route, Switch } from 'wouter';
import { Landing } from './landing/Landing';
import { StaffLogin } from './org/StaffLogin';
import { OrgSpace } from './org/OrgSpace';
import { BookingPage, ManageAppointmentPage, PublicQueuePage, TicketPage } from './customer/CustomerPages';
import { PlatformConsole } from './platform/PlatformConsole';
import { ScenarioSwitcher } from './shared/ScenarioSwitcher';

/**
 * Routes by area. Customer pages are public: reached by a QR code or a link, never by an account.
 *   /                 landing          /login, /app/:page   organization space
 *   /q/:code          queue (QR)       /q/:code/rdv         book by email
 *   /t/:id            ticket           /rdv/:token          manage an appointment
 *   /platform         platform console
 */
export default function App() {
  return (
    <>
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/login" component={StaffLogin} />
      <Route path="/app">{() => <OrgSpace page="dashboard" />}</Route>
      <Route path="/app/:page">{params => <OrgSpace page={params.page} />}</Route>
      <Route path="/q/:code/rdv">{params => <BookingPage code={params.code} />}</Route>
      <Route path="/q/:code">{params => <PublicQueuePage code={params.code} />}</Route>
      <Route path="/t/:id">{params => <TicketPage id={params.id} />}</Route>
      <Route path="/rdv/:token">{params => <ManageAppointmentPage token={params.token} />}</Route>
      <Route path="/platform" component={PlatformConsole} />
      <Route><Landing /></Route>
    </Switch>
    {/* PROTOTYPE only: removed with the real backend */}
    <ScenarioSwitcher />
    </>
  );
}
