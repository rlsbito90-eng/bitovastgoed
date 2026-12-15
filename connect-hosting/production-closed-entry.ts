// Production candidate: independent ingress adapter, source hold remains false.
import {makeProductionExternalEntry} from './production-server';
import {makeExternalIngressKey} from '../portal-server/external-ingress.mjs';
import {APPROVED_PRODUCTION_IDENTITY} from '../portal-server/production-boundary.mjs';
// An actual protected production edge proof is required before changing this.
const APPROVED_EXTERNAL_EDGE=false;
const key=makeExternalIngressKey({origin:APPROVED_PRODUCTION_IDENTITY.portalOrigin,secret:process.env.BITO_CONNECT_PRODUCTION_INGRESS_SECRET,edgeVerified:APPROVED_EXTERNAL_EDGE,sellerWorkspace:process.env.BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED==='true'});
export const fetchConnectPreview=makeProductionExternalEntry(process.env,key);
