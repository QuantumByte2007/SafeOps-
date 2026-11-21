import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { Activity, ArrowLeft, ArrowRight, Bell, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Clock3, FileText, LayoutDashboard, List, LockKeyhole, LogOut, MapPin, Plus, Settings2, Ticket, Users, X, Building2 } from 'lucide-react';
import { useAuth } from '../auth';
import { api, ApiError, type Appointment as Appt, type Counter, type Establishment as Est, type Queue, type QueueInput, type StaffInvitation, type StaffMember, type WeeklyHours } from '../api';
import { Brand, Button, ConfirmDialog, Pill, errorText } from '../shared/ui';

type Tenant = string;

function useEstablishments() {
 const [list,setList]=useState<Est[]|null>(null);const [error,setError]=useState('');
 const reload=()=>api.establishments().then(l=>{setList(l);setError('')}).catch(e=>setError(e.message));
 useEffect(()=>{reload()},[]);
 return {list,error,reload};
}
export function AccessScreen({eyebrow='ESPACE ÉTABLISSEMENT',title,message,detail}:{eyebrow?:string;title:string;message:string;detail?:string}) {
 const {logout}=useAuth();
 return <main className="decisions-page landing-bg" data-testid="access-screen"><header className="landing-nav pill-nav"><Brand/><div style={{display:'flex',gap:10}}><Link href="/" className="btn-light"><ArrowLeft size={15}/> Accueil</Link><button className="btn-light" onClick={logout}><LogOut size={15}/> Se déconnecter</button></div></header><section className="decisions-content" role="alert"><div className="label">{eyebrow}</div><h1 data-testid="access-screen-title">{title}</h1><p className="muted" data-testid="access-screen-message">{message}</p>{detail&&<p className="muted">{detail}</p>}</section></main>;
}
/**
 * Frontend mirror of the server's rule: staff need the agent/admin role AND a tenant site before
 * any establishment data is requested. The server still enforces both; this only avoids showing
 * a broken screen (or empty data) to an account that was never meant to be here.
 */
export function RequireStaff({children}:{children:React.ReactNode}) {
 const {user}=useAuth();
 const roles=user?.roles??[];
 if(!roles.includes('agent')&&!roles.includes('admin')) return <AccessScreen title="Accès non autorisé" message="Votre compte n'a pas accès à l'espace établissement." detail="Cet espace est réservé aux agents et administrateurs d'un établissement."/>;
 if(!user?.sites.length) return <AccessScreen title="Aucun établissement associé" message="Votre compte agent n'est rattaché à aucun établissement." detail="Aucune donnée n'est affichée tant qu'un site ne vous a pas été attribué. Contactez votre administrateur."/>;
 return <>{children}</>;
}
function NonDisponible({page}:{page:string}) {
 return <div className="soft-card" data-testid="tenant-unavailable" role="status" style={{padding:32}}><div className="label">DONNÉES NON DISPONIBLES</div><h2>{page} n'est pas disponible</h2><p className="muted">Cette page n'est pas encore reliée aux données de votre établissement. Les données de démonstration ont été retirées.</p></div>;
}
const tenantNavAdmin=['Tableau de bord','Guichet','Rendez-vous','Sites','Files','Agents'];
const tenantNavAgent=['Tableau de bord','Guichet','Rendez-vous'];
const iconsByNav=[LayoutDashboard,Ticket,CalendarDays,Building2,List,Users];
function TenantShell({children,page,setPage,tenant,setTenant,sites,role}:{children:React.ReactNode;page:string;setPage:(p:string)=>void;tenant:Est;setTenant:(t:string)=>void;sites:Est[];role:'Agent'|'Administrateur'}) {
 const {user}=useAuth();const [switchOpen,setSwitchOpen]=useState(false);
 const items=role==='Agent'?tenantNavAgent:tenantNavAdmin;
 return <div className="tenant-shell"><aside className="dash-sidebar"><Brand/><div className="tenant-switch-wrap"><button className="tenant-switch" onClick={()=>setSwitchOpen(!switchOpen)} disabled={sites.length<2} data-testid="tenant-switch"><span className="org-mark" style={{background:tenant.tint,color:tenant.color}}>{tenant.shortName}</span><span><b>{tenant.name}</b><small>{tenant.city}</small></span>{sites.length>1&&<ChevronDown size={15}/>}</button>{switchOpen&&<div className="tenant-switch-menu">{sites.map(o=><button key={o.id} onClick={()=>{setTenant(o.id);setSwitchOpen(false)}} data-testid={`tenant-switch-${o.id}`}><span className="org-mark small" style={{background:o.tint,color:o.color}}>{o.shortName}</span>{o.name}<span>{o.city}</span></button>)}</div>}</div><div className="sidebar-label">ESPACE ÉTABLISSEMENT</div><nav className="tenant-links">{items.map((item)=>{const Icon=iconsByNav[tenantNavAdmin.indexOf(item)];return <button key={item} onClick={()=>setPage(item)} className={page===item?'active':''}><Icon size={17}/>{item}{item==='Guichet'&&<span className="nav-live"/>}</button>})}</nav><div className="sidebar-bottom"><div className="agent-card"><span className="agent-avatar">{user?.initials}</span><span><b>{user?.name}</b><small>{role}</small></span></div></div></aside><main className="tenant-main"><header className="tenant-topbar"><div className="crumb"><span>{tenant.name}</span><ChevronRight size={14}/><b>{page}</b></div><div className="topbar-right"><span className="today-label">{new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span><button className="icon-button" aria-label="Notifications"><Bell size={17}/></button><span className="tenant-profile">{user?.initials}</span></div></header><section className="tenant-content">{children}</section></main></div>
}
function Guichet({tenant}:{tenant:Tenant}) {
 const {authenticated,login}=useAuth();
 const [est,setEst]=useState<Est|null>(null);const [queueId,setQueueId]=useState<number|null>(null);const [counter,setCounter]=useState<Counter|null>(null);const [err,setErr]=useState('');
 useEffect(()=>{if(!authenticated)return;setCounter(null);api.establishment(tenant).then(e=>{setEst(e);setQueueId(e.queues[0]?.id??null)}).catch(e=>setErr(errorText(e)))},[tenant,authenticated]);
 const run=(p:Promise<Counter>)=>p.then(c=>{setCounter(c);setErr('')}).catch(e=>setErr(errorText(e)));
 // Poll even while closed: the open/closed state lives on the server, so a second window (or
 // another agent) opening the queue must show up here without a reload. Refresh does not clear
 // the last action error, otherwise a 403 would disappear before it could be read.
 useEffect(()=>{if(queueId==null)return;const refresh=()=>api.counter(queueId).then(setCounter).catch(e=>setErr(errorText(e)));refresh();const t=setInterval(refresh,5000);return()=>clearInterval(t)},[queueId]); // eslint-disable-line react-hooks/exhaustive-deps
 if(!authenticated)return <div className="empty-counter"><div className="counter-empty-icon"><LockKeyhole size={26}/></div><h2>Connexion requise</h2><p>Le guichet nécessite un compte agent.</p><Button kind="teal" onClick={()=>login('/tenant')}>Se connecter</Button></div>;
 const selectedQueue=est?.queues.find(q=>q.id===queueId);
 const open=counter?.queue.id===queueId?counter.queue.open:selectedQueue?.open??false;
 const cur=counter?.current;const next=counter?.waiting[0];const callNext=()=>{if(queueId!=null)run(api.callNext(queueId))};
 const toggleQueue=()=>{if(queueId!=null)run(api.setQueueOpen(queueId,!open))};
 return <><div className="counter-status soft-card"><span className={`counter-light ${open?'opened':''}`}/><div><b>{counter?.queue.counter??selectedQueue?.counter??'Guichet'}</b><small>{open?'Ouvert · Les tickets peuvent être appelés':'Fermé · Ouvrez pour appeler des clients'}</small></div><div className="counter-actions"><select aria-label="File" value={queueId??''} onChange={e=>{setCounter(null);setQueueId(Number(e.target.value))}} style={{padding:'8px 10px',borderRadius:10,border:'1px solid #dfe7e3',background:'transparent'}}>{est?.queues.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select>{open&&<Pill>En service</Pill>}<Button kind={open?'light':'teal'} onClick={toggleQueue} disabled={queueId==null}>{open?'Fermer le guichet':'Ouvrir le guichet'}</Button></div></div>
 {err&&<div className="offline-alert"><Activity size={17}/><div><b>Action impossible</b><span>{err}</span></div></div>}
 {!open?<div className="empty-counter"><div className="counter-empty-icon"><Ticket size={26}/></div><h2>Votre guichet est fermé</h2><p>Ouvrez le guichet pour commencer à appeler les personnes en attente.</p></div>:<div className="counter-grid"><section className="current-customer soft-card"><div className="counter-section-head"><div><div className="label">EN SERVICE</div><h2>Ticket actuel</h2></div><span className="live-badge"><i/> EN DIRECT</span></div>{cur?<div className="customer-current"><div className="customer-id"><small>NUMÉRO DE TICKET</small><b>{cur.code}</b></div><div className="current-name"><span className="profile-avatar mini">{cur.ownerName.slice(0,2).toUpperCase()}</span><span><b>{cur.ownerName}</b><small>{cur.queueName}</small></span><Pill>Appelé</Pill></div><div className="wait-info"><span><Clock3 size={15}/> Appelé à {cur.calledAt?new Date(cur.calledAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'—'}</span><span><MapPin size={15}/> {cur.establishmentName}</span></div><div className="action-row"><Button kind="teal" onClick={callNext}><ArrowRight size={16}/> Appeler le suivant</Button><button className="outline-action" onClick={()=>run(api.served(cur.id))}><Check size={16}/> Servi</button><button className="outline-action" onClick={()=>run(api.noShow(cur.id))}>Absent</button></div></div>:<div className="counter-empty small-empty"><CheckCircle2 size={24}/><h3>Personne au guichet</h3><p>{next?`Le ticket ${next.code} est prêt à être appelé.`:'Aucune personne en attente.'}</p>{next&&<Button kind="teal" onClick={callNext}>Appeler {next.code} <ArrowRight size={15}/></Button>}</div>}</section><section className="waiting-list soft-card"><div className="counter-section-head"><div><div className="label">FILE ACTIVE</div><h2>En attente <span>{counter?.waiting.length??0}</span></h2></div></div>{counter?.waiting.map((t,i)=><div className="wait-row" key={t.id}><span className="wait-index">{String(i+1).padStart(2,'0')}</span><span className="wait-ticket">{t.code}</span><span className="wait-name">{t.ownerName}</span><span className="wait-time">{t.estimatedWaitMinutes} min</span></div>)}</section></div>}</>;
}
const apptPill=(s:Appt['status'])=>s==='BOOKED'?<Pill>À venir</Pill>:s==='COMPLETED'?<Pill tone="gray">Terminé</Pill>:s==='NO_SHOW'?<Pill tone="red">Absent</Pill>:<Pill tone="gray">Annulé</Pill>;
const apptMatchesFilter=(s:Appt['status'],f:string)=>f==='Tous'||(f==='À venir'&&s==='BOOKED')||(f==='Terminés'&&s==='COMPLETED')||(f==='Absents'&&s==='NO_SHOW');
/** Real appointments of the caller's own establishment; the server scope-checks establishmentId. */
function TenantAppointments({org}:{org:Est}) {
 const [items,setItems]=useState<Appt[]|null>(null);const [error,setError]=useState('');const [filter,setFilter]=useState('Tous');const [selected,setSelected]=useState<Appt|null>(null);const [busy,setBusy]=useState(false);
 const refresh=()=>api.tenantAppointments(org.id).then(i=>{setItems(i);setError('')}).catch(e=>setError(errorText(e)));
 useEffect(()=>{setItems(null);refresh()},[org.id]); // eslint-disable-line react-hooks/exhaustive-deps
 const decide=(a:Appt,kind:'complete'|'noShow')=>{setBusy(true);setError('');(kind==='complete'?api.completeAppointment(a.id):api.noShowAppointment(a.id)).then(()=>{setSelected(null);return refresh()}).catch(e=>setError(errorText(e))).finally(()=>setBusy(false))};
 const time=(a:Appt)=>new Date(a.startsAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
 const queueName=(a:Appt)=>org.queues.find(q=>q.id===a.queueId)?.name??`File ${a.queueId}`;
 const rows=(items??[]).filter(a=>apptMatchesFilter(a.status,filter));
 return <>{error&&<div className="offline-alert" data-testid="tenant-appt-error"><Activity size={17}/><div><b>Action impossible</b><span>{error}</span></div></div>}<div className="filter-bar soft-card">{['Tous','À venir','Terminés','Absents'].map(f=><button key={f} onClick={()=>setFilter(f)} className={filter===f?'selected':''}>{f}</button>)}<div className="filter-date"><CalendarDays size={15}/> {rows.length} rendez-vous</div></div><div className="table-card soft-card"><div className="table-caption"><span>Rendez-vous</span><span>{org.name}{items?` · ${items.length} au total`:' · chargement…'}</span></div><table><thead><tr><th>HEURE</th><th>CLIENT</th><th>MOTIF</th><th>STATUT</th><th/></tr></thead><tbody>{rows.length?rows.map(a=><tr key={a.id} data-testid={`appt-row-${a.id}`} onClick={()=>setSelected(a)}><td className="table-time">{time(a)}</td><td><span className="table-avatar">{a.ownerSubject.slice(0,2).toUpperCase()}</span>Client {a.ownerSubject.slice(0,8)}</td><td>{a.reason}</td><td>{apptPill(a.status)}</td><td><button className="icon-button"><ChevronRight size={16}/></button></td></tr>):<tr><td colSpan={5} className="muted">{items?'Aucun rendez-vous pour ce filtre.':'Chargement des rendez-vous…'}</td></tr>}</tbody></table></div>{selected&&<div className="drawer-backdrop" onClick={()=>setSelected(null)}><aside className="detail-drawer" data-testid="appt-drawer" onClick={e=>e.stopPropagation()}><div className="drawer-top"><div className="label">RENDEZ-VOUS</div><button className="icon-button" onClick={()=>setSelected(null)}><X size={17}/></button></div>{apptPill(selected.status)}<h2>Client {selected.ownerSubject.slice(0,8)}</h2><p>{selected.reason} · {queueName(selected)}</p><div className="drawer-fact"><CalendarDays size={16}/> {new Date(selected.startsAt).toLocaleString('fr-FR',{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})}</div><div className="drawer-fact"><MapPin size={16}/>{org.city}</div>{selected.status==='BOOKED'?<div className="drawer-actions"><Button kind="teal" onClick={()=>decide(selected,'complete')} disabled={busy}><Check size={16}/> Marquer servi</Button><button className="outline-action" disabled={busy} onClick={()=>decide(selected,'noShow')}>Marquer absent</button></div>:<p className="muted">Ce rendez-vous n'est plus modifiable.</p>}</aside></div>}</>;
}
function TenantAgents({org}:{org:Est}) {
 const [items,setItems]=useState<StaffMember[]|null>(null);
 const [error,setError]=useState('');
 const [inviteOpen,setInviteOpen]=useState(false);
 const [inviting,setInviting]=useState(false);
 const [invitation,setInvitation]=useState<StaffInvitation|null>(null);
 const refresh=()=>api.staff(org.id).then(i=>{setItems(i);setError('')}).catch(e=>setError(errorText(e)));
 useEffect(()=>{setItems(null);setInvitation(null);refresh()},[org.id]); // eslint-disable-line react-hooks/exhaustive-deps
 const submit=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  const data=new FormData(e.currentTarget);
  setInviting(true);setError('');
  api.inviteStaff(org.id,{
   username:String(data.get('username')??'').trim(),
   email:String(data.get('email')??'').trim(),
   firstName:String(data.get('firstName')??'').trim(),
   lastName:String(data.get('lastName')??'').trim(),
  }).then(created=>{setInvitation(created);setInviteOpen(false);return refresh()})
   .catch(err=>setError(err instanceof ApiError&&err.status===409?'Ce nom d’utilisateur existe déjà.':errorText(err)))
   .finally(()=>setInviting(false));
 };
 const member=(s:StaffMember)=>`${s.firstName} ${s.lastName}`.trim()||s.username;
 return <>{error&&<div className="offline-alert" data-testid="agents-error"><Activity size={17}/><div><b>Action impossible</b><span>{error}</span></div></div>}
 {invitation&&<section className="schedule-card soft-card" data-testid="invitation-ready"><div className="schedule-head"><div><div className="label">COMPTE CRÉÉ</div><h2>{invitation.username}</h2></div><button className="icon-button" aria-label="Fermer" onClick={()=>setInvitation(null)}><X size={17}/></button></div><p className="muted">Communiquez ce mot de passe temporaire à l'agent : il devra le remplacer à sa première connexion. Il ne sera plus affiché.</p><div className="drawer-fact"><b>Identifiant</b> <span data-testid="invitation-username">{invitation.username}</span></div><div className="drawer-fact"><b>Mot de passe temporaire</b> <code data-testid="invitation-password">{invitation.temporaryPassword}</code></div></section>}
 <div className="filter-bar soft-card"><div className="filter-date"><Users size={15}/> {items?`${items.length} membre${items.length>1?'s':''}`:'Chargement…'}</div><button className="btn-teal" data-testid="agents-invite" onClick={()=>{setInvitation(null);setInviteOpen(true)}}><Plus size={16}/> Ajouter un agent</button></div>
 <div className="table-card soft-card"><div className="table-caption"><span>Équipe</span><span>{org.name}</span></div><table><thead><tr><th>NOM</th><th>IDENTIFIANT</th><th>E-MAIL</th><th>STATUT</th></tr></thead><tbody>{items===null?<tr><td colSpan={4} className="muted" data-testid="agents-loading">Chargement de l'équipe…</td></tr>:items.length?items.map(s=><tr key={s.id} data-testid={`agent-row-${s.username}`}><td><span className="table-avatar">{member(s).split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase()}</span>{member(s)}</td><td data-testid={`agent-username-${s.username}`}>{s.username}</td><td>{s.email}</td><td><Pill tone={s.enabled?'green':'amber'}>{s.enabled?'Actif':'Désactivé'}</Pill></td></tr>):<tr><td colSpan={4} className="muted">Aucun membre dans cet établissement.</td></tr>}</tbody></table></div>
 {inviteOpen&&<div className="overlay"><form className="confirm-modal glass create-modal" onSubmit={submit}><button type="button" className="modal-x" onClick={()=>setInviteOpen(false)}><X size={17}/></button><div className="label">ESPACE ÉTABLISSEMENT</div><h2>Ajouter un agent</h2><label>Prénom<input required name="firstName" data-testid="agents-first-name" placeholder="Ex. Salma"/></label><label>Nom<input required name="lastName" data-testid="agents-last-name" placeholder="Ex. Amrani"/></label><label>Identifiant<input required name="username" data-testid="agents-username" pattern="[a-z0-9][a-z0-9._-]{2,63}" title="lettres minuscules, chiffres, point, tiret ou underscore" placeholder="ex. salma.amrani"/></label><label>E-mail<input required type="email" name="email" data-testid="agents-email" placeholder="nom@exemple.ma"/></label><div className="modal-actions"><button type="button" className="btn-light" onClick={()=>setInviteOpen(false)}>Annuler</button><button type="submit" className="btn-teal" data-testid="agents-submit" disabled={inviting}>{inviting?'Création…':'Créer le compte'}</button></div></form></div>}
 </>;
}
const DAYS: [string, string][] = [['1','Lun.'],['2','Mar.'],['3','Mer.'],['4','Jeu.'],['5','Ven.'],['6','Sam.'],['7','Dim.']];
const dayName = (day: number) => DAYS.find(([value]) => Number(value) === day)?.[1] ?? String(day);
function TenantSites({sites,reload}:{sites:Est[];reload:()=>Promise<void>}) {
 const [editing,setEditing]=useState<Est|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const save=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(!editing)return;
  const data=new FormData(e.currentTarget);
  setBusy(true);setError('');
  api.updateEstablishment(editing.id,{
   name:String(data.get('name')??'').trim(),category:String(data.get('category')??'').trim(),
   city:String(data.get('city')??'').trim(),shortName:String(data.get('shortName')??'').trim(),
   address:String(data.get('address')??'').trim(),opensAt:String(data.get('opensAt')??''),
   closesAt:String(data.get('closesAt')??''),color:editing.color,tint:editing.tint,
  }).then(()=>{setEditing(null);return reload()}).catch(err=>setError(errorText(err))).finally(()=>setBusy(false));
 };
 return <>
  {error&&<div className="offline-alert" data-testid="sites-error"><Activity size={17}/><div><b>Action impossible</b><span>{error}</span></div></div>}
  <div className="sites-grid">{sites.map(site=><article className="site-card soft-card" key={site.id} data-testid={`site-card-${site.id}`}>
   <div className="site-art" style={{background:`linear-gradient(135deg,${site.tint},#f7f7f2)`}}><Building2 size={26}/></div>
   <div className="site-card-content"><Pill tone={site.active?'green':'amber'}>{site.active?'Ouvert':'Suspendu'}</Pill><h2>{site.name}</h2><p><MapPin size={14}/> {site.address}, {site.city}</p><span>{site.queues.length} file{site.queues.length>1?'s':''} · {site.waiting} en attente · {site.opensAt}–{site.closesAt}</span>
    <div className="drawer-actions"><button className="text-link" data-testid={`site-edit-${site.id}`} onClick={()=>setEditing(site)}>Modifier le profil <ArrowRight size={14}/></button></div>
   </div></article>)}</div>
  {editing&&<div className="overlay"><form className="confirm-modal glass create-modal" onSubmit={save} data-testid="site-form"><button type="button" className="modal-x" onClick={()=>setEditing(null)}><X size={17}/></button><div className="label">ÉTABLISSEMENT</div><h2>Modifier {editing.name}</h2>
   <label>Nom<input required name="name" defaultValue={editing.name}/></label>
   <label>Catégorie<input required name="category" defaultValue={editing.category}/></label>
   <label>Ville<input required name="city" defaultValue={editing.city}/></label>
   <label>Nom court<input required name="shortName" defaultValue={editing.shortName}/></label>
   <label>Adresse<input required name="address" defaultValue={editing.address}/></label>
   <label>Ouverture<input required type="time" name="opensAt" defaultValue={editing.opensAt}/></label>
   <label>Fermeture<input required type="time" name="closesAt" defaultValue={editing.closesAt}/></label>
   <div className="modal-actions"><button type="button" className="btn-light" onClick={()=>setEditing(null)}>Annuler</button><button type="submit" className="btn-teal" data-testid="site-save" disabled={busy}>{busy?'Enregistrement…':'Enregistrer'}</button></div>
  </form></div>}
 </>;
}
function ScheduleEditor({initial,onSave,onClose}:{initial:WeeklyHours[];onSave:(rows:WeeklyHours[])=>void;onClose:()=>void}) {
 const [rows,setRows]=useState<WeeklyHours[]>(initial.length?initial:[{dayOfWeek:1,opensAt:'08:30',closesAt:'16:30'}]);
 const update=(index:number,patch:Partial<WeeklyHours>)=>setRows(current=>current.map((row,i)=>i===index?{...row,...patch}:row));
 const submit=(e:React.FormEvent<HTMLFormElement>)=>{e.preventDefault();onSave(rows)};
 return <div className="overlay"><form className="confirm-modal glass create-modal" onSubmit={submit} data-testid="schedule-form"><button type="button" className="modal-x" onClick={onClose}><X size={17}/></button><div className="label">DISPONIBILITÉS</div><h2>Horaires de la semaine</h2>
  {rows.map((row,index)=><div key={index} className="drawer-fact" data-testid={`schedule-row-${index}`}>
   <select aria-label="Jour" data-testid={`schedule-day-${index}`} value={row.dayOfWeek} onChange={e=>update(index,{dayOfWeek:Number(e.target.value)})}>{DAYS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
   <input aria-label="Ouverture" data-testid={`schedule-opens-${index}`} type="time" required value={row.opensAt} onChange={e=>update(index,{opensAt:e.target.value})}/>
   <input aria-label="Fermeture" data-testid={`schedule-closes-${index}`} type="time" required value={row.closesAt} onChange={e=>update(index,{closesAt:e.target.value})}/>
   <button type="button" className="icon-button" aria-label="Supprimer ce créneau" data-testid={`schedule-remove-${index}`} onClick={()=>setRows(current=>current.filter((_,i)=>i!==index))}><X size={16}/></button>
  </div>)}
  <button type="button" className="text-link" data-testid="schedule-add" onClick={()=>setRows(current=>[...current,{dayOfWeek:1,opensAt:'08:30',closesAt:'16:30'}])}><Plus size={15}/> Ajouter un créneau</button>
  <div className="modal-actions"><button type="button" className="btn-light" onClick={onClose}>Annuler</button><button type="submit" className="btn-teal" data-testid="schedule-save">Enregistrer</button></div>
 </form></div>;
}

function TenantFiles({org,reload}:{org:Est;reload:()=>Promise<void>}) {
 const [schedule,setSchedule]=useState<WeeklyHours[]|null>(null);
 const [error,setError]=useState('');
 const [queueModal,setQueueModal]=useState<Queue|'new'|null>(null);
 const [scheduleOpen,setScheduleOpen]=useState(false);
 const [toDelete,setToDelete]=useState<Queue|null>(null);
 const [busy,setBusy]=useState(false);
 const refreshSchedule=()=>api.schedule(org.id).then(s=>{setSchedule(s);setError('')}).catch(e=>setError(errorText(e)));
 useEffect(()=>{setSchedule(null);setScheduleOpen(false);refreshSchedule()},[org.id]); // eslint-disable-line react-hooks/exhaustive-deps
 const saveQueue=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(!queueModal)return;
  const data=new FormData(e.currentTarget);
  const input:QueueInput={name:String(data.get('name')??'').trim(),prefix:String(data.get('prefix')??'').trim().toUpperCase(),avgServiceMinutes:Number(data.get('avgServiceMinutes')),counter:String(data.get('counter')??'').trim()};
  setBusy(true);setError('');
  (queueModal==='new'?api.createQueue(org.id,input):api.updateQueue(queueModal.id,input))
   .then(()=>{setQueueModal(null);return reload()}).catch(err=>setError(errorText(err))).finally(()=>setBusy(false));
 };
 const removeQueue=()=>{if(!toDelete)return;setBusy(true);api.deleteQueue(toDelete.id).then(()=>{setToDelete(null);return reload()}).catch(e=>setError(errorText(e))).finally(()=>setBusy(false))};
 const saveSchedule=(rows:WeeklyHours[])=>{setBusy(true);setError('');api.replaceSchedule(org.id,rows).then(saved=>{setSchedule(saved);setScheduleOpen(false)}).catch(e=>setError(errorText(e))).finally(()=>setBusy(false))};
 const editing=queueModal&&queueModal!=='new'?queueModal:null;
 return <>
  {error&&<div className="offline-alert" data-testid="files-error"><Activity size={17}/><div><b>Action impossible</b><span>{error}</span></div></div>}
  <div className="filter-bar soft-card"><div className="filter-date"><FileText size={15}/> {org.name}</div><button className="btn-teal" data-testid="files-create" onClick={()=>setQueueModal('new')}><Plus size={16}/> Créer une file</button></div>
  <div className="sites-grid">{org.queues.map(queue=><article className="queue-admin-card soft-card" key={queue.id} data-testid={`files-row-${queue.id}`}>
   <div className="queue-admin-head"><span className="queue-option-icon"><FileText size={18}/></span><Pill tone={queue.open?'green':'amber'}>{queue.open?'Ouverte':'Fermée'}</Pill></div>
   <h2>{queue.name}</h2><p>Préfixe {queue.prefix} · {queue.counter}</p>
   <div className="queue-admin-foot"><span><Users size={15}/> {queue.waiting} en attente</span><span><Clock3 size={15}/> {queue.estimatedWaitMinutes} min</span></div>
   <div className="drawer-actions"><button className="text-link" data-testid={`files-edit-${queue.id}`} onClick={()=>setQueueModal(queue)}>Modifier</button><button className="outline-action" data-testid={`files-delete-${queue.id}`} onClick={()=>setToDelete(queue)}>Supprimer</button></div>
  </article>)}</div>
  <section className="schedule-card soft-card"><div className="schedule-head"><div><div className="label">DISPONIBILITÉS</div><h2>Horaires de la semaine</h2></div><button className="icon-button" aria-label="Modifier les horaires" data-testid="schedule-edit" onClick={()=>setScheduleOpen(true)}><Settings2 size={17}/></button></div>
   {schedule===null?<p className="muted">Chargement des horaires…</p>:schedule.length?<div className="schedule-grid"><div className="schedule-days">{DAYS.map(([value,label])=>{const intervals=schedule.filter(i=>i.dayOfWeek===Number(value));return <div key={value} data-testid={`schedule-show-${value}`}><b>{label}</b>{intervals.length?intervals.map(i=><span className="slot-block" key={`${i.opensAt}-${i.closesAt}`}>{i.opensAt}–{i.closesAt}</span>):<span className="muted">Fermé</span>}</div>})}</div></div>:<p className="muted" data-testid="schedule-empty">Aucun horaire défini.</p>}
  </section>
  {queueModal&&<div className="overlay"><form className="confirm-modal glass create-modal" onSubmit={saveQueue} data-testid="files-form"><button type="button" className="modal-x" onClick={()=>setQueueModal(null)}><X size={17}/></button><div className="label">FILE D'ATTENTE</div><h2>{editing?`Modifier ${editing.name}`:'Créer une file'}</h2>
   <label>Nom<input required name="name" data-testid="files-name" defaultValue={editing?.name??''}/></label>
   <label>Préfixe<input required name="prefix" data-testid="files-prefix" pattern="[A-Za-z0-9]{1,4}" defaultValue={editing?.prefix??''}/></label>
   <label>Durée moyenne (min)<input required name="avgServiceMinutes" data-testid="files-minutes" type="number" min={1} max={240} defaultValue={editing?.avgServiceMinutes??4}/></label>
   <label>Guichet<input required name="counter" data-testid="files-counter" defaultValue={editing?.counter??''}/></label>
   <div className="modal-actions"><button type="button" className="btn-light" onClick={()=>setQueueModal(null)}>Annuler</button><button type="submit" className="btn-teal" data-testid="files-submit" disabled={busy}>{busy?'Enregistrement…':'Enregistrer'}</button></div>
  </form></div>}
  {scheduleOpen&&schedule!==null&&<ScheduleEditor initial={schedule} onSave={saveSchedule} onClose={()=>setScheduleOpen(false)}/>}
  {toDelete&&<ConfirmDialog title="Supprimer cette file ?" message={`${toDelete.name} sera supprimée. Une file qui a déjà distribué des tickets ne peut pas être supprimée.`} confirm="Supprimer la file" onClose={()=>setToDelete(null)} onConfirm={removeQueue}/>}
 </>;
}

export function TenantPage() {
 const [page,setPage]=useState('Tableau de bord');
 const {user}=useAuth();
 const {list,error:listError,reload}=useEstablishments();
 const sites=(list??[]).filter(e=>(user?.sites??[]).includes(e.id));
 const [tenant,setTenant]=useState<string|null>(null);
 const active=sites.find(e=>e.id===tenant)??sites[0]??null;
 const role:'Agent'|'Administrateur'=user?.roles.includes('admin')?'Administrateur':'Agent';
 if(!list&&!listError)return <main className="landing-bg" style={{minHeight:'100vh'}} data-testid="tenant-loading"><header className="landing-nav pill-nav"><Brand/></header><section className="decisions-content"><p className="muted">Chargement de votre établissement…</p></section></main>;
 if(listError)return <AccessScreen title="Établissement indisponible" message={listError} detail="Aucune donnée n'est affichée."/>;
 if(!active)return <AccessScreen title="Aucun établissement accessible" message="Votre compte n'a accès à aucun établissement de cette version." detail="Aucune donnée n'est affichée."/>;
 const org=active;
 const heading=<div className="page-heading"><div><div className="label">ESPACE ÉTABLISSEMENT · {org.name.toUpperCase()}</div><h1>{page}</h1></div></div>;
 return <TenantShell page={page} setPage={setPage} tenant={org} setTenant={setTenant} sites={sites} role={role}>{heading}
 {page==='Tableau de bord'&&<NonDisponible page={page}/>}
 {page==='Guichet'&&<Guichet tenant={org.id}/>}
 {page==='Rendez-vous'&&<TenantAppointments key={org.id} org={org}/>}
 {page==='Agents'&&<TenantAgents key={org.id} org={org}/>}
 {page==='Sites'&&<TenantSites sites={sites} reload={reload}/>}
 {page==='Files'&&<TenantFiles key={org.id} org={org} reload={reload}/>}
 </TenantShell>
}
