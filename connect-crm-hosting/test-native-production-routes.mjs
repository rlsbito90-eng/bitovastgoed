// Verify actual root Vercel entries rather than generated review wrappers.
import {readFile,readdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const config=JSON.parse(await readFile(resolve(root,'vercel.json'),'utf8'));
assert.equal(config.git.deploymentEnabled['integration/connect-crm-20261208'],false);
assert.equal(config.installCommand,'npm ci && npm ci --prefix portal-server --ignore-scripts --no-audit --no-fund');
assert.equal(config.buildCommand,'npm run build && node connect-crm-hosting/build-production-review.mjs');
assert.deepEqual(config.rewrites,[{source:'/((?!api/internal/connect).*)',destination:'/index.html'}]);
const names=['accounts','bedrijfsconcept','bemiddelingsrol','commerciele-afspraken','contacttoegang','document-pdf','documenten','interesse','mandaatlink','objectvoorwaarden','onboarding-review','platform-activering','publicatie','relatieakkoord-pdf','relatieakkoorden','templates','verkopers-review','voorwaardenhistorie'];
const base=resolve(root,'api/internal/connect');
assert.deepEqual((await readdir(base)).sort(),names.map(k=>k+'.js').sort());
for(const name of names){
 const route=resolve(base,name+'.js');
 const src=await readFile(route,'utf8');
 assert.ok(src.includes("../../../connect-crm-hosting/generated/production-review/server.mjs"));
 const {default:handler}=await import(pathToFileURL(route).href);
 for(const origin of ['https://bitovastgoed.vercel.app','https://synthetic.vercel.app']){
  const r=await handler.fetch(new Request(origin+'/api/internal/connect/'+name,{method:'POST',headers:{Origin:origin,Authorization:'Bearer a.b.c'},body:'{}'}));
  assert.equal(r.status,503);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(await r.json(),{ok:false});
 }
}
console.log('PASS: all 18 native CRM API routes are wired and closed; SPA fallback excludes Connect API paths');
