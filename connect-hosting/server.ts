// Separate Vercel project root only. No imports from the production API.
import {makeHostedPreviewFetch} from '../portal-server/hosted-preview.mjs';
import {freshStagingPortInventory,createFreshHttpDbs} from '../portal-server/fresh-staging-db.mjs';
import {maakCompleteFreshStagingComposition} from '../src/lib/portal/server/connectStagingComposition';

export const fetchConnectPreview=makeHostedPreviewFetch({
 env:process.env,inventory:freshStagingPortInventory(),
 createDbs:createFreshHttpDbs,compose:maakCompleteFreshStagingComposition
});

