import { Link } from 'react-router-dom';
import { Handshake } from 'lucide-react';
import { TRANSACTIONS_ENABLED } from '@/lib/transacties/feature';

export default function TransactionDossierLink({objectId,dealId}:{objectId?:string;dealId?:string}){
 if(!TRANSACTIONS_ENABLED||(!objectId&&!dealId))return null;
 const query=new URLSearchParams(dealId?{deal_id:dealId}:{object_id:objectId!});
 return <div className="flex justify-end"><Link to={'/transacties?'+query.toString()} className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-foreground hover:bg-muted"><Handshake className="h-4 w-4" /> Transactiedossier</Link></div>;
}
