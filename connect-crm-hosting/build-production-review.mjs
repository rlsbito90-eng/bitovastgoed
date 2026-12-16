// Build only the candidate server release files. Never edit the root CRM,
// enable flags, change Vercel settings, or deploy from this script.
import {build} from 'esbuild';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
const output=resolve(here,'generated/production-review');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
const result=await build({entryPoints:[resolve(here,'production-server.ts')],outfile:resolve(output,'server.mjs'),bundle:true,platform:'node',target:'node22',format:'esm',tsconfig:resolve(here,'tsconfig.json'),alias:{'@':resolve(root,'src')},banner:{js:"import {createRequire as __connectCreateRequire} from 'node:module'; const require=__connectCreateRequire(import.meta.url);"},sourcemap:false,logLevel:'warning',metafile:true});
assert.ok(Object.keys(result.metafile.inputs).some(x=>x.endsWith('connectInternalComposition.ts')));
assert.ok(!Object.keys(result.metafile.inputs).some(x=>/connectStagingComposition|hosted-preview|synthetic-legal-acceptance|synthetic-chain-acceptance|connectExternalComposition|production-connection-proof/.test(x)),'Preview/external runtime included');
const routes=['accounts','bedrijfsconcept','bemiddelingsrol','commerciele-afspraken','contacttoegang','document-pdf','documenten','interesse','mandaatlink','objectvoorwaarden','onboarding-review','platform-activering','publicatie','relatieakkoord-pdf','relatieakkoorden','templates','voorwaardenhistorie','verkopers-review'];
const api=resolve(output,'api/internal/connect');
await mkdir(api,{recursive:true});
const bundle=await readFile(resolve(output,'server.mjs'),'utf8');
for(const canary of ['synthetic-internal-password-canary','synthetic-internal-directory-canary','synthetic-internal-ingress-canary'])assert.ok(!bundle.includes(canary),'Build-time secret embedded');
for(const route of routes){
 const file=resolve(api,route+'.mjs');
 await writeFile(file,"import {fetchCrmProduction} from '../../../server.mjs';\nexport default {fetch:fetchCrmProduction};\n");
}
// Execute actual generated wrappers only in a credential-free child process.
// A production build may inherit real Vercel release flags and secrets: the
// closed-route test must never assemble or contact the live CRM runtime.
// Do not alter the emitted wrapper or production handler or weaken assertions.
const probeSource = `
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
assert.equal(Object.keys(process.env).some(k=>/^(BITO_CONNECT_|VITE_|SUPABASE_|PG|VERCEL)/.test(k)),false,'Build environment leaked into closed probe');
const [apiDir,routesJson]=process.argv.slice(1);
for(const route of JSON.parse(routesJson)){
 const handler=(await import(pathToFileURL(resolve(apiDir,route+'.mjs')).href)).default;
 const response=await handler.fetch(new Request('https://bitovastgoed.vercel.app/api/internal/connect/'+route,{method:'POST',headers:{Origin:'https://bitovastgoed.vercel.app',Authorization:'Bearer a.b.c'}}));
 assert.equal(response.status,503,route);
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 assert.deepEqual(await response.json(),{ok:false});
}
`;
execFileSync(process.execPath,['--input-type=module','-e',probeSource,api,JSON.stringify(routes)],{env:{},timeout:30000,stdio:'inherit'});
const incompleteReleaseProbe = `
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {makeProductionCrmEntry}=await import(pathToFileURL(process.argv[1]).href);
const touched=[];
const env=new Proxy({BITO_CONNECT_INTERNAL_ENABLED:'true'},{get(target,key){touched.push(String(key));return Reflect.get(target,key);}});
const response=await makeProductionCrmEntry(env)(new Request('https://bitovastgoed.vercel.app/api/internal/connect/accounts',{method:'POST'}));
assert.equal(response.status,503);
assert.ok(!touched.some(k=>/PASSWORDS|DIRECTORY_SECRET|INGRESS_SECRET/.test(k)),'Unapproved runtime accessed credentials');
`;
execFileSync(process.execPath,['--input-type=module','-e',incompleteReleaseProbe,resolve(output,'server.mjs')],{env:{},timeout:30000,stdio:'inherit'});
await writeFile(resolve(output,'manifest.json'),JSON.stringify({reviewOnly:true,releaseApproved:false,routes:routes.map(r=>'/api/internal/connect/'+r),previewDependencies:false,closedStatus:503},null,2)+'\n');
console.log('PASS: 18 independent closed CRM route wrappers; no preview composition, runtime credential access or embedded canaries');
