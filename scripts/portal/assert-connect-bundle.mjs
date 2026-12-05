import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.argv[2];
assert(root,'Build directory required');
async function walk(dir){
 const out=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const p=path.join(dir,entry.name);
  if(entry.isSymbolicLink())throw new Error('Unexpected symlink');
  if(entry.isDirectory())out.push(...await walk(p));else out.push(p);
 }
 return out;
}
const files=await walk(root);
assert(files.some(p=>p===path.join(root,'index.html')));
assert(!files.some(p=>/\.map$|service-worker|sw\.js$|manifest\.json$/i.test(p)));
const text=(await Promise.all(files.filter(p=>/\.(html|js|css|json|txt)$/i.test(p)).map(p=>readFile(p,'utf8')))).join('\n');
for(const forbidden of ['zyxwvutsrqponmlkjihg','internal-crm-canary','internal-service-canary','sb_publishable_internal_canary','internal-password-canary','VITE_PORTAL_CRM_AUTH_URL','PORTAL_INTERNAL_AUTH_URL','VITE_SUPABASE_URL','/api/crm/','/crm/','Bito Vastgoed CRM','service_role_key','vyjocdlwfxrblusfngfq','ljudxyrqoifhfikueric']){
 assert(!text.includes(forbidden),'Forbidden public bundle marker: '+forbidden);
}
assert(text.includes('Bito Connect'),'Brand missing');
assert(text.includes('https://abcdefghijklmnopqrst.supabase.co'),'Enabled external auth config missing');
assert(text.includes('sb_publishable_connect_canary'),'External publishable key missing');
console.log('PASS: enabled Bito Connect build, internal config and routes absent');
