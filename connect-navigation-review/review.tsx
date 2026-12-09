import {createRoot} from 'react-dom/client';
import {BrowserRouter,Link,Routes,Route,Navigate,useLocation,useParams} from 'react-router-dom';
import {Network,LayoutDashboard,Building2,Users,Menu,ShieldCheck,ArrowLeft} from 'lucide-react';
import {useState} from 'react';
import {ConnectSubmenu,ConnectObjectLinks,ConnectRelationLink} from '@/components/portal/ConnectNavigationLinks';
import {connectAccess,isConnectPath} from '@/lib/portal/connectNavigation';
import Workspace from '@/pages/ConnectWorkspacePage';
import {useAuth,objectId,relationId} from './fixtures';
import '../src/index.css';
function Dossier({relation=false}:{relation?:boolean}){
 const {id}=useParams();return <div className="p-5 space-y-4"><h1 className="text-2xl font-semibold">{relation?'Voorbeeldrelatie':'Voorbeeldobject'} · CRM</h1><p className="text-sm text-muted-foreground">Illustratie van de compacte dossierkoppeling; niet het volledige CRM-dossier.</p>{relation?<ConnectRelationLink relationId={id??relationId}/>:<div className="rounded-xl border bg-card p-4 space-y-3"><h2 className="font-semibold">Bito Connect</h2><dl className="grid gap-3 sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">Publicatiestatus</dt><dd>Concept (voorbeeld)</dd></div><div><dt className="text-xs text-muted-foreground">Mandaat</dt><dd>Nog te ontvangen (voorbeeld)</dd></div></dl><ConnectObjectLinks objectId={id??objectId}/></div>}<Link className="text-sm underline" to="/connect">Terug naar Connect</Link></div>;
}
function App(){const [open,setOpen]=useState(false),location=useLocation(),access=connectAccess(useAuth(),false);
 const sidebar=<><div className="px-3 py-5 border-b border-sidebar-border"><p className="text-lg tracking-wide font-semibold">BITO VASTGOED</p><p className="text-xs opacity-70">CRM · visuele review</p></div><nav className="p-3 space-y-2 flex-1 overflow-y-auto" aria-label="Review hoofdnavigatie">
 <Link onClick={()=>setOpen(false)} to="/connect" className="flex items-center gap-2 rounded-md p-2 text-sm"><LayoutDashboard className="h-4 w-4"/>Overzicht review</Link>
 <Link onClick={()=>setOpen(false)} to={'/objecten/'+objectId} className="flex items-center gap-2 rounded-md p-2 text-sm"><Building2 className="h-4 w-4"/>Voorbeeldobject</Link>
 <Link onClick={()=>setOpen(false)} to={'/relaties/'+relationId} className="flex items-center gap-2 rounded-md p-2 text-sm"><Users className="h-4 w-4"/>Voorbeeldrelatie</Link>
 <div className="border-t border-sidebar-border pt-3"><Link onClick={()=>setOpen(false)} to="/connect" className={'flex items-center gap-2 p-2 rounded-md font-semibold '+(isConnectPath(location.pathname)?'bg-sidebar-accent':'')}><Network className="h-5 w-5"/>Bito Connect</Link><ConnectSubmenu access={access} onNavigate={()=>setOpen(false)}/></div></nav></>;
 return <div className="flex h-screen min-w-0 overflow-hidden bg-background"><aside className="hidden lg:flex flex-col w-64 shrink-0 bg-sidebar text-sidebar-foreground border-r border-sidebar-border">{sidebar}</aside>{open&&<div className="fixed inset-0 z-50 bg-black/50 lg:hidden" onClick={()=>setOpen(false)}><aside className="h-full w-72 flex flex-col bg-sidebar text-sidebar-foreground" onClick={e=>e.stopPropagation()}>{sidebar}</aside></div>}<main className="min-w-0 flex-1 overflow-auto"><header className="sticky top-0 z-20 bg-card border-b p-3 flex items-center gap-3"><button className="lg:hidden p-2" aria-label="Menu openen" onClick={()=>setOpen(!open)}><Menu className="h-5 w-5"/></button><ShieldCheck className="h-5 w-5 shrink-0 text-muted-foreground"/><p className="text-xs sm:text-sm font-medium">VISUELE REVIEW · uitsluitend fictieve gegevens · geen echte beheeracties</p></header><Routes><Route path="/connect/*" element={<Workspace/>}/><Route path="/objecten/:id" element={<Dossier/>}/><Route path="/relaties/:id" element={<Dossier relation/>}/><Route path="*" element={<Navigate to="/connect" replace/>}/></Routes></main></div>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>);
