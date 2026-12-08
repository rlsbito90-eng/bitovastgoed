import {build} from 'esbuild';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),output=resolve(here,'generated/proof.mjs');
await build({entryPoints:[resolve(here,'proof-route.mjs')],outfile:output,bundle:true,platform:'node',target:'node22',format:'esm',sourcemap:false,logLevel:'warning',
 banner:{js:"import {createRequire as __proofRequire} from 'node:module'; const require=__proofRequire(import.meta.url);"}});
await mkdir(resolve(here,'dist'),{recursive:true});
await writeFile(resolve(here,'dist/index.html'),'<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Bito Connect | Gesloten</title><p>Bito Connect is gesloten.</p></html>\n');
const {makeClosedProofFetch}=await import(pathToFileURL(output).href);
const denied=await makeClosedProofFetch({})(new Request('https://closed.example.invalid/api/proof',{method:'POST'}));
assert.equal(denied.status,404);
console.log('PASS: isolated proof bundle imports and denies without credentials');
