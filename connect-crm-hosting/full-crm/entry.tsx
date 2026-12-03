import {createRoot} from 'react-dom/client';
import {Buffer} from 'buffer';
import {makeFullCrmFetch} from '../full-crm-transport.mjs';
import '../../src/index.css';
import '../../src/mobile-foundation.css';
import '../../src/mobile-polish.css';
import '../../src/mobile-acquisitie-fixes.css';
import '../../src/mobile-vastgoedkansen-compact.css';
import '../../src/mobile-pandenverkenner-card-selection.css';
import '../../src/mobile-pandenverkenner-selection-state.css';
import '../../src/quick-task-glass.css';
import '../../src/pwa-gesture-guards.css';
declare const __BITO_FULL_CRM_CONFIG__:{origin:string};
const root=document.getElementById('root');
if(!root||location.origin!==__BITO_FULL_CRM_CONFIG__.origin)throw Error('Isolated CRM deployment only');
// Install the restricted fetch before importing the normal App and auth client.
window.fetch=makeFullCrmFetch(location.origin,window.fetch.bind(window));
globalThis.Buffer=globalThis.Buffer??Buffer;
void import('../../src/App').then(({default:App})=>createRoot(root).render(<App/>)).catch(()=>{root.textContent='De afgeschermde CRM-acceptatie is niet beschikbaar.';});
