// Native Vercel Node entry. The existing CRM production boundary decides access.
import {fetchCrmProduction} from '../../../connect-crm-hosting/generated/production-review/server.mjs';
export default {fetch:fetchCrmProduction};
