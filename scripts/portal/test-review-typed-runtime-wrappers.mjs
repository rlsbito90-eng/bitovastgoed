import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL(n,import.meta.url),'utf8');
test('typed command wrappers acquire source gate before legacy locks',()=>{
 const s=read('./review-typed-runtime-wrappers.sql');
 assert.match(s,/Disposable typed wrapper fixture required/);
 const [pub,bid]=s.split('CREATE OR REPLACE FUNCTION bito_portal_private.').slice(1);
 assert.ok(pub.indexOf("if act='publiceren' then perform bito_portal_private.review_typed_source_gate()")>0);
 assert.ok(pub.indexOf('review_typed_source_gate()')<pub.indexOf('for update'));
 assert.ok(bid.indexOf("if act in ('interesse','bezichtiging','bod') then perform bito_portal_private.review_typed_source_gate()")>0);
 assert.ok(bid.indexOf('review_typed_source_gate()')<bid.indexOf('lock_current_release(p,rev)'));
 const h=read('./review-typed-runtime-hooks.sql');
 assert.match(h,/obj:=bito_portal_private\.lock_current_release\(p,rev\)/);
 assert.match(h,/review_typed_runtime_bid\(p,rev,obj,a.id,a.relatie_id,a.contactpersoon_id\);\s+select \* into old/);
 assert.doesNotMatch(h,/released_revision=rev for update;/);
 assert.doesNotMatch(s,/^\s*GRANT\s/m);
});

test('evaluator ACL references the complete six-argument bid signature',()=>{
 const s=read('./test-review-typed-runtime-evaluator.sql');
 const refs=[...s.matchAll(/review_typed_runtime_bid\((uuid,integer,[a-z,]+)\)/g)].map(m=>m[1]);
 assert.ok(refs.length>=6);
 assert.ok(refs.every(x=>x==='uuid,integer,uuid,uuid,uuid,uuid'));
});
