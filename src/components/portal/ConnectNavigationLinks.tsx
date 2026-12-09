import {Link,useLocation} from 'react-router-dom';
import {Network,ArrowUpRight} from 'lucide-react';
import {connectHref,connectScope,connectSection,connectSections,isConnectPath,type ConnectAccess} from '@/lib/portal/connectNavigation';
export function ConnectSubmenu({access,onNavigate}:{access:ConnectAccess;onNavigate?:()=>void}){
 const location=useLocation();if(!isConnectPath(location.pathname))return null;const scope=connectScope(location.search);
 return <ul className="mt-1 ml-5 space-y-0.5 border-l border-sidebar-border/60 pl-2" aria-label="Bito Connect submenu">{connectSections(access).map(s=><li key={s.id}><Link to={connectHref(s.id,{...scope,search:location.search})} onClick={onNavigate} aria-current={connectSection(location.pathname)===s.id?'page':undefined} className={'block rounded-md px-2 py-2 text-xs '+(connectSection(location.pathname)===s.id?'bg-sidebar-accent text-sidebar-foreground font-medium':'text-sidebar-foreground/65 hover:bg-sidebar-accent/40')}>{s.label}</Link></li>)}</ul>;
}
export function ConnectObjectLinks({objectId,variant='all',search=''}:{objectId:string;variant?:'all'|'legal'|'reactions';search?:string}){
 const links=variant==='legal'?['mandaten','akkoorden'] as const:variant==='reactions'?['reacties'] as const:['publicaties','mandaten','akkoorden','reacties'] as const;
 return <div className="flex flex-wrap gap-2" aria-label="Bito Connect dossierkoppelingen">{links.map(s=><Link className="inline-flex items-center gap-1 rounded-md border bg-background px-3 py-2 text-sm font-medium hover:bg-muted" key={s} to={connectHref(s,{objectId,search})}>{({publicaties:'Publicatie beheren',mandaten:'Verkopersmandaat',akkoorden:'Akkoordhistorie',reacties:'Commerciële reacties'})[s]}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden/></Link>)}</div>;
}
export function ConnectRelationLink({relationId}:{relationId:string}){
 return <section className="section-card p-4 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h3 className="flex items-center gap-2 font-semibold"><Network className="h-4 w-4"/>Bito Connect</h3><p className="text-sm text-muted-foreground">Geregistreerde NDA- en feeakkoorden van deze relatie.</p></div><Link className="inline-flex items-center gap-1 text-sm font-medium text-primary underline" to={connectHref('akkoorden',{relationId,agreementMode:'relatie'})}>Akkoorden bekijken <ArrowUpRight className="h-3.5 w-3.5"/></Link></section>;
}
