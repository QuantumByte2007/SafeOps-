import { Link } from 'wouter';
import { CircleHelp, X } from 'lucide-react';
import { ApiError } from '../api';

export const localDateValue=(date:Date)=>{const year=date.getFullYear();const month=String(date.getMonth()+1).padStart(2,'0');const day=String(date.getDate()).padStart(2,'0');return `${year}-${month}-${day}`};
export const appointmentDate=(value:string)=>new Date(value).toLocaleString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
// Server messages are the contract (403 "no access to this establishment", 409 closed queue or
// illegal ticket transition). Only the two known cases get a French sentence; everything else
// is shown as received instead of being flattened into one misleading "duplicate ticket" text.
export const errorText=(e:unknown)=>{
 if(e instanceof ApiError){
  if(e.message==='you already hold a ticket in this queue')return 'Vous avez déjà un ticket dans cette file.';
  if(e.message==='this queue is closed')return 'Cette file est fermée.';
  return e.message;
 }
 return e instanceof Error?e.message:'Erreur inattendue';
};

export function Button({children,onClick,kind='dark',className='',type='button',disabled=false}:{children:React.ReactNode;onClick?:()=>void;kind?:'dark'|'light'|'teal'|'plain';className?:string;type?:'button'|'submit';disabled?:boolean}) {
  return <button type={type} onClick={onClick} disabled={disabled} className={`${kind==='dark'?'btn-dark':kind==='light'?'btn-light':kind==='teal'?'btn-teal':'plain-button'} ${className}`} data-testid="button-action">{children}</button>;
}
export function Brand({dark=false}:{dark?:boolean}) { return <Link href="/" className="brand" data-testid="link-home"><span className="brand-mark"><i/><i/><i/><i/></span><span style={{fontWeight:800,letterSpacing:'-.06em',fontSize:22,color:dark?'#f6faf8':'#122235'}}>tiko<span style={{color:'#1fa38a'}}>.</span></span></Link> }
export function Pill({children,tone='green'}:{children:React.ReactNode;tone?:'green'|'amber'|'red'|'gray'|'white'}) { const colors={green:['#e6f6ee','#258466'],amber:['#fff2dc','#ad6c12'],red:['#fff0ee','#cb5147'],gray:['#edf1ef','#6c7973'],white:['rgba(255,255,255,.12)','#dce8e2']};return <span className="status-pill" style={{background:colors[tone][0],color:colors[tone][1]}}>{children}</span> }
export function SectionTitle({eyebrow,title,sub}:{eyebrow?:string;title:string;sub?:string}) { return <div className="section-title">{eyebrow&&<div className="label">{eyebrow}</div>}<h1>{title}</h1>{sub&&<p className="muted">{sub}</p>}</div> }
export function ConfirmDialog({title,message,confirm,onClose,onConfirm}:{title:string;message:string;confirm:string;onClose:()=>void;onConfirm:()=>void}) {return <div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div className="confirm-modal glass" role="dialog" aria-modal="true" aria-labelledby="confirm-heading"><button className="modal-x" onClick={onClose} aria-label="Fermer"><X size={17}/></button><span className="confirm-symbol"><CircleHelp size={22}/></span><h2 id="confirm-heading">{title}</h2><p>{message}</p><div className="modal-actions"><Button kind="light" onClick={onClose}>Garder</Button><button className="btn-danger" onClick={onConfirm}>{confirm}</button></div></div></div>}
export function StatTile({title,value,sub,icon,accent}:{title:string;value:string;sub:string;icon:React.ReactNode;accent?:string}) {return <article className="stat-tile soft-card"><div className="stat-top"><span>{title}</span><i style={{color:accent||'#1fa38a'}}>{icon}</i></div><b>{value}</b><small>{sub}</small></article>}
