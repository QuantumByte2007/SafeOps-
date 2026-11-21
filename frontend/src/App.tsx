import './tiko.css';
import './workspace.css';
import { Route, Switch } from 'wouter';
import { RequireAuth } from './auth';
import { Landing } from './landing/Landing';
import { StaffLogin } from './org/StaffLogin';
import { RequireStaff, TenantPage } from './org/OrgSpace';
import { QueuePage, TicketPage } from './customer/CustomerPages';
import { PlatformConsole } from './platform/PlatformConsole';

// Customer pages are public: they are reached by a QR code or a link, never by an account.
export default function App() {
 return <Switch>
  <Route path="/" component={Landing}/>
  <Route path="/login" component={StaffLogin}/>
  <Route path="/q/:id">{params=><QueuePage id={params.id}/>}</Route>
  <Route path="/ticket/:id">{params=><TicketPage id={params.id}/>}</Route>
  <Route path="/tenant">{()=><RequireAuth><RequireStaff><TenantPage/></RequireStaff></RequireAuth>}</Route>
  <Route path="/platform" component={PlatformConsole}/>
  <Route><Landing/></Route>
 </Switch>;
}
