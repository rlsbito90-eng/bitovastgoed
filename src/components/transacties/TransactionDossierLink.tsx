import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Handshake,Plus } from 'lucide-react';
import { TRANSACTIONS_ENABLED } from '@/lib/transacties/feature';

export default function TransactionDossierLink({objectId,dealId}:{objectId?:string;dealId?:string}){
 const {isAdmin}=useAuth();
 if(!TRANSACTIONS_ENABLED||(!objectId&&!dealId))return null;
 const query=new URLSearchParams(dealId?{deal_id:dealId}:{object_id:objectId!});
 return <div className="flex flex-wrap justify-end gap-2"><Link to={'/transacties?'+query.toString()} className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-foreground hover:bg-muted"><Handshake className="h-4 w-4" /> Transactiedossier</Link>{dealId&&isAdmin&&<Link to={'/transacties/start?'+new URLSearchParams({deal_id:dealId}).toString()} className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-3 py-2 text-sm"><Plus className="h-4 w-4"/> Transactie starten</Link>}</div>;
}
