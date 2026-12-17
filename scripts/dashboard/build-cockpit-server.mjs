// Build only the canonical read-only kernel; no hosted route or database credentials.
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=process.cwd();
const out=resolve(process.argv[2]??'');
if(!process.argv[2]||out===root||out===resolve(root,'src'))throw Error('Explicit separate output directory required');
await mkdir(out,{recursive:true});
const result=await build({
 stdin:{contents:"export { buildCanonicalCockpitSnapshot, canonicalReviewCapabilities, prepareCanonicalCockpitReview } from './src/lib/dashboard/cockpitSelection.ts';",resolveDir:root,sourcefile:'cockpit-server-entry.ts',loader:'ts'},
 bundle:true,platform:'node',format:'esm',target:'node24',treeShaking:true,
 alias:{'@':resolve(root,'src')},outfile:resolve(out,'cockpit-server.mjs'),metafile:true,
 legalComments:'none',logLevel:'warning',
});
const inputs=Object.keys(result.metafile.inputs);
if(inputs.some(p=>/integrations\/supabase|hooks\/|react(?:-dom)?\/|node_modules\/|\.tsx$/.test(p)))throw Error('Unexpected non-pure dependency: '+inputs.join(','));
const bytes=await readFile(resolve(out,'cockpit-server.mjs'));
const manifest={sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sha256:createHash('sha256').update(bytes).digest('hex'),inputs:inputs.sort()};
await writeFile(resolve(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('PASS pure executable server bundle, '+inputs.length+' source modules');
