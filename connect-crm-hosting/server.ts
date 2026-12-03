import {makeHostedCrmFetch} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {maakCompleteFreshStagingComposition} from '../src/lib/portal/server/connectStagingComposition';
export const fetchCrmPreview=makeHostedCrmFetch({env:process.env,inventory:freshStagingPortInventory(),createDbs:createFreshHttpDbs,compose:maakCompleteFreshStagingComposition});
