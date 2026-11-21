import { useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, ArrowRight, LockKeyhole } from 'lucide-react';
import { useAuth } from '../auth';
import { Brand } from '../shared/ui';

export function StaffLogin() {
 // Standard flow: the user types their credentials on Keycloak's page, not here.
 const {authenticated,login}=useAuth();const [,nav]=useLocation();
 useEffect(()=>{if(authenticated)nav('/tenant')},[authenticated,nav]);
 return <main className="auth-layout"><aside className="auth-art landing-bg"><Brand/><div className="auth-art-copy"><span className="label">LE TEMPS VOUS APPARTIENT</span><h1>Fini la file.<br/><em>Gardez votre place.</em></h1><p>Un ticket à distance, votre position en direct. Le reste, c'est votre temps.</p><div className="auth-queue-card glass"><div className="auth-queue-head"><span className="green-pip"/> CLINIQUE AL AMAL <span>OUVERT</span></div><div className="auth-ticket">A-042</div><div className="auth-queue-bottom"><span>Votre position <b>4e</b></span><span>Attente estimée <b>12 min</b></span></div></div></div><span className="auth-foot">tiko · moins d'attente, plus de vie</span></aside><section className="auth-form-area"><div className="auth-form-wrap"><Link href="/" className="back-link"><ArrowLeft size={15}/> Retour à l'accueil</Link><div className="auth-icon"><LockKeyhole size={21}/></div><div className="label">ESPACE ÉTABLISSEMENT</div><h2>La file attendra.</h2><p className="muted">Connexion réservée aux équipes des établissements.</p><button className="btn-dark form-submit" data-testid="button-login" onClick={()=>login('/tenant')}>Se connecter <ArrowRight size={16}/></button><p className="auth-note">En continuant, vous acceptez nos conditions d'utilisation et notre politique de confidentialité.</p></div></section></main>
}
