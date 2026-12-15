// Production candidate: independent ingress adapter, source hold remains false.
import {makeProductionExternalEntry} from './production-server';
import {makeExternalIngressKey,APPROVED_EXTERNAL_EDGE} from '../portal-server/external-ingress.mjs';
import {APPROVED_PRODUCTION_IDENTITY} from '../portal-server/production-boundary.mjs';
const key=makeExternalIngressKey({origin:APPROVED_PRODUCTION_IDENTITY.portalOrigin,secret:process.env.BITO_CONNECT_PRODUCTION_INGRESS_SECRET,edgeVerified:APPROVED_EXTERNAL_EDGE,sellerWorkspace:process.env.BITO_CONNECT_PRODUCTION_SELLER_WORKSPACE_ENABLED==='true'});
export const fetchConnectPreview=makeProductionExternalEntry(process.env,key);
