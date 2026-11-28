import { createRoot } from 'react-dom/client';
import PortalApp from './PortalApp';
import { maakPortalAuth } from './authClient';
import './portal.css';

const root=document.getElementById('root');
if(!root) throw new Error('Portal root ontbreekt');
createRoot(root).render(<PortalApp auth={maakPortalAuth()}/>);
