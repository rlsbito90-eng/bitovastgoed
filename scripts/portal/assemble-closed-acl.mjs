// Pinned review source in extract-fresh-acl-review; no arbitrary SQL input.
import {parts,transport} from './extract-fresh-acl-review.mjs';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(root,'docs/portal/tests'),out=resolve(root,'portal-ci-artifacts/v1-release');
const execs=['account_executor','action_executor','brochure_executor','budget_executor','candidate_locker','followup_executor','internal_history_executor','legal_admin_executor','live_executor','mail_executor','mandate_executor','mandate_task_executor','media_executor','notification_executor','preferences_executor','publication_executor','read_executor','receipt_executor','registration_executor','release_locker','seller_executor','terms_executor'];
const omitted=['account_ingress','brochure_worker','budget_ingress','followup_ingress','ingress','internal_history_ingress','internal_ingress','legal_admin_ingress','live_ingress','mail_ingress','mandate_ingress','mandate_task_ingress','media_ingress','notification_ingress','receipt_ingress','registration_ingress','seller_ingress'];
const prefix='portal_ci_fresh_';
const mapped=new Map(execs.map(k=>[prefix+k,'bito_connect_exec_'+k]));
const removed=new Set(omitted.map(k=>prefix+k));
const seen=new Set(),created=new Set();
export const productionAclParts=parts.map(part=>part.split('\n').flatMap(line=>{
 const names=[...line.matchAll(/\bportal_ci_fresh_[a-z_]+\b/g)].map(m=>m[0]);
 for(const n of names){if(!mapped.has(n)&&!removed.has(n))throw Error('Unclassified fixture role: '+n);seen.add(n);}
 if(names.some(n=>removed.has(n))){
  if(/^create role portal_ci_fresh_[a-z_]+ nologin noinherit nobypassrls;$/.test(line)&&names.length===1)return [];
  if(/^\s*execute format\('grant execute on function %s to portal_ci_fresh_[a-z_]+',f\);$/.test(line)&&names.length===1)return [];
  const m=line.match(/^((?:grant .+ to|revoke .+ from) )([a-z_,]+);$/);
  if(!m)throw Error('Unreviewed fixture ingress reference');
  const keep=m[2].split(',').filter(n=>!removed.has(n));
  if(!keep.length)return [];
  line=m[1]+keep.join(',')+';';
 }
 line=line.replace(/\bportal_ci_fresh_[a-z_]+\b/g,n=>mapped.get(n)??(()=>{throw Error('Fixture ingress survived')})());
 const role=line.match(/^create role (bito_connect_exec_[a-z_]+) nologin noinherit nobypassrls;$/);
 if(role){
  if(created.has(role[1]))throw Error('Duplicate executor');
  created.add(role[1]);
  return [line.replace('nologin noinherit nobypassrls;','nologin noinherit nobypassrls nocreatedb nocreaterole noreplication;')];
 }
 return [line];
}).join('\n'));
if(seen.size!==mapped.size+removed.size||created.size!==mapped.size)throw Error('Reviewed role inventory changed');
export const productionTransport=transport.replaceAll('portal_ci_fresh_account_executor','bito_connect_exec_account_executor');
const activation=await readFile(resolve(base,'production-activation.review.sql'),'utf8');
const activationEnd=activation.indexOf('do $acl$');
if(activationEnd<0)throw Error('Unexpected activation test boundary');
export const productionActivation=activation.slice(0,activationEnd).replaceAll('portal_ci_fresh_account_executor','bito_connect_exec_account_executor').replaceAll('portal_ci_fresh_activation_executor','bito_connect_exec_activation_executor');
export const activationTests=activation.slice(activationEnd);
const ddl=[...productionAclParts,productionTransport,productionActivation].join('\n\n');
if(/\bportal_ci_fresh_|^\s*(create policy|alter table|grant .* on schema) auth\./im.test(ddl))throw Error('Unexpected fixture role or managed auth change');
const review='-- CLOSED ROLE PACKAGE REVIEW. DISPOSABLE GUARDS RETAINED. NOT APPROVED FOR PRODUCTION.\n\\quit\n\n'+ddl;
await mkdir(out,{recursive:true});
await writeFile(resolve(out,'closed-role-package-review.sql'),review);
await writeFile(resolve(out,'closed-role-package-manifest.json'),JSON.stringify({releaseApproved:false,executors:created.size+1,omittedTestIngress:removed.size,transportRoles:22,sha256:createHash('sha256').update(review).digest('hex'),scope:'review only; no secrets, no login, no activation'},null,2)+'\n');
console.log('PASS: closed role package with '+(created.size+1)+' internal executors and '+removed.size+' omitted fixture ingress roles');
