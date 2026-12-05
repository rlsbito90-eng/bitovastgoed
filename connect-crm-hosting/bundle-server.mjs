import {build} from 'esbuild';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..'),output=resolve(here,'generated/server.mjs');
await build({entryPoints:[resolve(here,'server.ts')],outfile:output,bundle:true,platform:'node',target:'node22',format:'esm',
 tsconfig:resolve(here,'tsconfig.json'),alias:{'@':resolve(root,'src')},banner:{js:"import {createRequire as __connectCreateRequire} from 'node:module'; const require=__connectCreateRequire(import.meta.url);"},sourcemap:false,logLevel:'warning'});
process.env.BITO_CONNECT_CRM_HOSTING_ENABLED='false';
const {fetchCrmPreview}=await import(pathToFileURL(output).href);
assert.equal((await fetchCrmPreview(new Request('https://closed.example.invalid/api/internal/connect/accounts',{method:'POST'}))).status,503);
console.log('PASS: isolated CRM server bundle closes without credentials');
