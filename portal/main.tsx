import { createRoot } from 'react-dom/client';
import SellerMandate from './SellerMandate';
import PortalApp from './PortalApp';
import SellerWorkspace from './SellerWorkspace';
import { maakPortalAuth } from './authClient';
import './portal.css';

const root=document.getElementById('root');
if(!root) throw new Error('Portal root ontbreekt');
const mandate=window.location.hash.match(/^#mandaat=([0-9a-f]{64})$/)?.[1];
if(mandate){window.history.replaceState(null,'',window.location.pathname);createRoot(root).render(<SellerMandate token={mandate}/>);}
else {const auth=maakPortalAuth();const seller=new URLSearchParams(window.location.search).get('omgeving')==='verkoper';createRoot(root).render(seller?<SellerWorkspace auth={auth}/>:<PortalApp auth={auth}/>);}
