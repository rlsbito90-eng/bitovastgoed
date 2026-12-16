// Railway's pinned Git source supplies the build revision. No runtime secrets
// are consumed here. The runtime validates a separate expected revision.
import {build} from 'esbuild';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [lane,revision]=process.argv.slice(2);
assert(['scan','transfer'].includes(lane));
assert.match(revision??'',/^[a-f0-9]{40}$/);
const out='/opt/bito-worker';
await mkdir(out,{recursive:true});
await build({entryPoints:['connect-external-v3/run-production-'+lane+'.ts'],outfile:out+'/'+lane+'.mjs',bundle:true,platform:'node',format:'esm',target:'node24',sourcemap:false,logLevel:'warning',
 define:{__BITO_DOCUMENT_WORKER_COMMIT__:JSON.stringify(revision)},
 banner:{js:"import {createRequire as __workerCreateRequire} from 'node:module'; const require=__workerCreateRequire(import.meta.url);"}});
await build({entryPoints:['connect-external-v3/worker-host/railway-worker.ts'],outfile:out+'/scheduler.mjs',bundle:true,platform:'node',format:'esm',target:'node24',sourcemap:false,define:{__BITO_DOCUMENT_WORKER_COMMIT__:JSON.stringify(revision)}});
await writeFile(out+'/REVISION',revision+'\n');
const result=spawnSync(process.execPath,[out+'/'+lane+'.mjs'],{env:{PATH:'/usr/bin:/bin:/usr/local/bin'},encoding:'utf8',timeout:15000});
assert.equal(result.status,1);
assert.equal(result.stdout,'');
assert.equal(result.stderr.trim(),JSON.stringify({component:'bito-connect-'+lane,status:'unavailable'}));
