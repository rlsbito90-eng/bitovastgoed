// Normal production server entry. The existing external route wrappers use
// this export name for compatibility only; no preview code is constructed.
// Rate ingress remains deliberately closed until production edge spoofing
// and a separate ingress secret have been reviewed.
import {makeProductionExternalEntry} from './production-server';
export const fetchConnectPreview=makeProductionExternalEntry(process.env,async()=>null);
