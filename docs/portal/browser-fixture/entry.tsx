import {createRoot} from 'react-dom/client';
import PortalApp from '../../../portal/PortalApp';
import {maakAanbodClient} from '../../../portal/aanbodClient';
import {maakVersionedTermsClient} from '../../../portal/versionedTermsContract';
import {maakOwnReceiptClient,downloadAgreementPdf} from '../../../portal/receiptContract';
import type {PortalAuth,Status} from '../../../portal/authClient';
import '../../../portal/portal.css';

// This entry is never imported by the production build. No real provider
// client, stored session, email delivery or CRM credentials exist in it.
if(location.hostname!=='127.0.0.1')throw Error('Local acceptance only');
let signedIn=true;
const callbacks=new Set<()=>void>();
const token=async()=>signedIn?'buyer':null;
const terms=maakVersionedTermsClient(token);
const auth:PortalAuth={
 aanbod:maakAanbodClient(token),
 agreements:{
  platform:terms.platform,object:terms.object,receipts:maakOwnReceiptClient(token),
  async download(proof){const t=await token();if(!t)throw Error('Geen sessie');await downloadAgreementPdf(t,'/api/portal/akkoorden/bewijs-pdf',{bewijs:proof},'akkoordbewijs.pdf');},
  async downloadPlatform(versie,hash){const t=await token();if(!t)throw Error('Geen sessie');await downloadAgreementPdf(t,'/api/portal/akkoorden/platform-pdf',{versie,hash},'geheimhoudingsovereenkomst.pdf');}
 },
 async status(){const t=await token();if(!t)return null;const res=await fetch('/api/portal/account/status',{method:'POST',headers:{Authorization:'Bearer '+t},cache:'no-store',credentials:'omit',redirect:'error'});if(!res.ok)throw Error('Status niet beschikbaar');const v=await res.json();if(v.ok!==true||!['in_beoordeling','goedgekeurd','afgewezen','opgeschort','ingetrokken'].includes(v.status)||typeof v.toegang!=='boolean')throw Error('Ongeldige status');return {status:v.status,toegang:v.status==='goedgekeurd'&&v.toegang} as Status;},
 async requestLink(){throw Error('E-mail is disabled in local acceptance');},
 async signOut(){signedIn=false;callbacks.forEach(fn=>fn());},
 subscribe(fn){callbacks.add(fn);return()=>callbacks.delete(fn);}
};
createRoot(document.getElementById('root')!).render(<PortalApp auth={auth}/>);
