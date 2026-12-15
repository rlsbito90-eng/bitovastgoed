// Build only reviewed source and existing locked dependencies. Output contains
// executables, unit definitions and checksums, never runtime credentials.
import {build} from 'esbuild';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..');
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
assert.match(commit,/^[a-f0-9]{40}$/);
if(process.env.GITHUB_SHA)assert.equal(process.env.GITHUB_SHA,commit);
execFileSync('git',['diff','--quiet','HEAD','--'],{cwd:root});
const output=resolve(root,'review-artifacts/document-workers');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
const artifacts=[];
for(const lane of ['scan','transfer']){
 const name=lane+'.mjs',file=resolve(output,name);
 await build({entryPoints:[resolve(here,'run-production-'+lane+'.ts')],outfile:file,bundle:true,platform:'node',format:'esm',target:'node24',sourcemap:false,logLevel:'warning',
 define:{__BITO_DOCUMENT_WORKER_COMMIT__:JSON.stringify(commit)},
 banner:{js:"import {createRequire as __workerCreateRequire} from 'node:module'; const require=__workerCreateRequire(import.meta.url);"}});
 artifacts.push(name);
 const result=spawnSync(process.execPath,[file],{env:{PATH:process.env.PATH??'/usr/bin:/bin'},encoding:'utf8',timeout:15000});
 assert.equal(result.status,1,'Worker must reject missing protected credentials');
 assert.equal(result.stdout,'');
 assert.equal(result.stderr.trim(),JSON.stringify({component:'bito-connect-'+lane,status:'unavailable'}));
 for(const ext of ['service','timer']){
  const unit='bito-connect-'+lane+'.'+ext;
  await copyFile(resolve(here,'worker-host',unit),resolve(output,unit));artifacts.push(unit);
 }
}
await copyFile(resolve(here,'worker-host/INSTALL.md'),resolve(output,'INSTALL.md'));artifacts.push('INSTALL.md');
await writeFile(resolve(output,'REVISION'),commit+'\n');artifacts.push('REVISION');
const hashes=[];
for(const name of artifacts.sort())hashes.push(createHash('sha256').update(await readFile(resolve(output,name))).digest('hex')+'  '+name);
await writeFile(resolve(output,'SHA256SUMS'),hashes.join('\n')+'\n');
console.log('PASS: two standalone document worker bundles; credential-free startup denial; four systemd units; revision and SHA-256 manifest');
