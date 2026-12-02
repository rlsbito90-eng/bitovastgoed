import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

// Review artifact only. The real disposable rehearsal still executes the
// source fragments at the appropriate points in the CRM-shaped fixture.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(root,'docs/portal/migration-candidates');
const target=resolve(root,'portal-ci-artifacts/v1-release');
const harness=await readFile(resolve(root,'docs/portal/tests/assert-migration-candidates.sql'),'utf8');
const ordered=[...harness.matchAll(/^\\ir \.\.\/migration-candidates\/([a-z0-9-]+\.sql)$/gm)].map(x=>x[1]);
// Explicitly excluded historical replacement-only rehearsals. Never replay
// these against a fresh schema or silently omit newly added candidates.
const historical=['06-account-issuer.sql','06-crm-recipient-sources.sql','06-retire-legacy-agreements.sql','06-versioned-gates.sql','06-versioned-object-history.sql'];
const all=(await readdir(base)).filter(x=>x.endsWith('.sql')).sort();
if(historical.some(x=>!all.includes(x)||ordered.includes(x)))throw Error('Historical replacement candidate classification changed');
const files=all.filter(x=>!historical.includes(x));
if(ordered.length!==files.length||new Set(ordered).size!==ordered.length||[...ordered].sort().join('\n')!==files.join('\n'))throw Error('Missing, duplicate or untracked migration candidate');
const expected=['01','02','03','04','05','06',...Array.from({length:18},(_,i)=>'07'+String.fromCharCode(97+i))];
if(ordered.map(x=>x.split('-')[0]).join(',')!==expected.join(','))throw Error('Unexpected candidate ordering; review the migration contract before changing');
const sha=s=>createHash('sha256').update(s).digest('hex');
const chunks=[];
const entries=[];
for(const name of ordered){
 const body=await readFile(resolve(base,name),'utf8');
 if(/^\s*\\/m.test(body)||/^(commit|rollback|begin)\s*;/im.test(body)||/^\s*create\s+role\b/im.test(body))throw Error('Unexpected execution control or role in '+name);
 entries.push({name,sha256:sha(body),bytes:Buffer.byteLength(body)});
 chunks.push('-- START '+name+' sha256 '+sha(body)+'\n'+body.trimEnd()+'\n-- END '+name+'\n');
}
const review='-- REVIEW ONLY: no runtime role grants, provider configuration or deployment.\n-- Requires actual-shaped CRM prerequisites. This file is not an approved migration.\n\\quit\n\n'+chunks.join('\n');
await mkdir(target,{recursive:true});
await writeFile(resolve(target,'fresh-candidate-schema-review.sql'),review);
await writeFile(resolve(target,'fresh-candidate-manifest.json'),JSON.stringify({format:1,purpose:'review-only; source order is verified by disposable rehearsal',count:entries.length,sha256:sha(review),excludedReplacementOnly:historical,files:entries},null,2)+'\n');
console.log('PASS: consolidated '+entries.length+' ordered migration candidates; review-only artifact, no database execution');
