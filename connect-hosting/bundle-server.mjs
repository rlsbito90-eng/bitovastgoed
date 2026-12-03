import {build} from 'esbuild';
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'..');
const output=resolve(here,'generated/server.mjs');
// Use the repository lockfile's Vite/esbuild dependency. Bundle local TS/TSX
// and dependencies once, outside the browser output. Node builtins remain
// native; createRequire supports CommonJS dependencies inside the ESM bundle.
await build({entryPoints:[resolve(here,'server.ts')],outfile:output,bundle:true,
 platform:'node',target:'node22',format:'esm',tsconfig:resolve(here,'tsconfig.json'),
 alias:{'@':resolve(root,'src')},banner:{js:"import {createRequire as __connectCreateRequire} from 'node:module'; const require=__connectCreateRequire(import.meta.url);"},
 sourcemap:false,logLevel:'warning'});
// Default-closed import/execution proof with no network or credentials.
process.env.BITO_CONNECT_HOSTING_ENABLED='false';
process.env.BITO_CONNECT_CONNECTION_PROBE_ENABLED='false';
const exports=await import(pathToFileURL(output).href);
const {fetchConnectPreview}=exports;
assert.equal('fetchConnectionProbe' in exports,false);
assert.equal(existsSync(resolve(here,'api/portal/connection-check.js')),false);
assert.equal(typeof fetchConnectPreview,'function');
const response=await fetchConnectPreview(new Request('https://closed.example.invalid/api/portal/account/status',{method:'POST'}));
assert.equal(response.status,503);
assert.equal(response.headers.get('cache-control'),'private, no-store');
console.log('PASS: bundled Node server imports and closes without credentials');
