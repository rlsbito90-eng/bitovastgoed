// Native Vercel Node entry. Unapproved production and all previews remain closed.
import {fetchCrmProduction} from '../../../connect-crm-hosting/generated/production-review/server.mjs';
export default {fetch:fetchCrmProduction};
