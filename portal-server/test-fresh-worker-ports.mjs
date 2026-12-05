import test from 'node:test';
import assert from 'node:assert/strict';
import {createFreshWorkerPorts,SWEEP_SQL,MAIL_PREVIEW_SQL} from './fresh-worker-ports.mjs';
import {assertFreshStagingQuery} from './fresh-staging-db.mjs';
const issuer='https://abcdefghijklmnopqrst.supabase.co/auth/v1',id='00000000-0000-4000-8000-000000000001';
test('fresh workers use separate fixed SQL and never dispatch a preview',async()=>{
 const calls=[];
 const mandateDb={async query(sql,v){assertFreshStagingQuery('mandateTasks',sql,v);calls.push(sql);return {rows:[{result:{status:'ok',processed:1,errors:0,nextCursor:null}}]};}};
 const mailPreviewDb={async query(sql,v){assertFreshStagingQuery('mailPreview',sql,v);calls.push(sql);assert.deepEqual(v,[issuer,'fixture','person@example.invalid','nieuw_aanbod',id]);return {rows:[{result:'connect:nieuw_aanbod:'+id+':'+id}]};}};
 let valid=true;
 const w=createFreshWorkerPorts({mandateDb,mailPreviewDb,externalIssuer:issuer,lookup:async()=>({issuer,subject:'fixture',emailVerified:valid,email:' Person@Example.Invalid '})});
 assert.equal((await w.runMandates()).status,'complete');
 assert.equal((await w.previewMail({subject:'fixture',kind:'nieuw_aanbod',publicationId:id})).delivery,'disabled');
 valid=false;assert.equal(await w.previewMail({subject:'fixture',kind:'nieuw_aanbod',publicationId:id}),null);
 assert.deepEqual(calls,[SWEEP_SQL,MAIL_PREVIEW_SQL]);
 assert.throws(()=>assertFreshStagingQuery('mailPreview',SWEEP_SQL,[null,100]));
 assert.throws(()=>createFreshWorkerPorts({mandateDb,mailPreviewDb:mandateDb,externalIssuer:issuer,lookup:async()=>null}));
});

import {createAccountNotificationWorker,ACCOUNT_NOTIFY_SQL} from './fresh-worker-ports.mjs';
test('account notification worker only projects for explicitly configured reviewers',async()=>{
 const calls=[];const db={async query(sql,v){assertFreshStagingQuery('accountNotifications',sql,v);calls.push(v);return {rows:[{result:{created:1,resolved:0,reviewerAllowed:true}}]};}};
 assert.throws(()=>createAccountNotificationWorker({db,reviewerIds:[]}));
 assert.throws(()=>createAccountNotificationWorker({db,reviewerIds:[id,id]}));
 const run=createAccountNotificationWorker({db,reviewerIds:[id]});
 assert.deepEqual(await run(),{created:1,resolved:0,errors:0});assert.deepEqual(calls,[[id,100]]);
 assert.throws(()=>assertFreshStagingQuery('mailPreview',ACCOUNT_NOTIFY_SQL,[id,100]));
});
