import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,symlink,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(),base='d8ce5ae887979394c262937f82e5901c9bf40d95';
const tmp=await mkdtemp(join(tmpdir(),'bito-types-')),work=join(tmp,'baseline');
function run(bin,args,cwd=root){
 const r=spawnSync(bin,args,{cwd,encoding:'utf8',maxBuffer:24*1024*1024});
 if(r.error||r.signal)throw r.error??Error('Command killed '+r.signal);
 return {status:r.status,output:r.stdout+r.stderr};
}
function check(cwd){
 const r=run(process.execPath,[join(root,'node_modules/typescript/bin/tsc'),'-p','tsconfig.app.json','--noEmit','--pretty','false'],cwd);
 assert.ok(r.status===0||r.status===2||r.status===1,'unexpected TypeScript exit '+r.status);
 const diagnostics=r.output.split(/\r?\n/).filter(l=>/error TS\d+:/.test(l)).map(l=>l.trim()).sort();
 if(r.status!==0)assert.ok(diagnostics.length>0,'unparsed TypeScript failure');
 return {status:r.status,diagnostics,output:r.output};
}
try{
 const before=run('git',['worktree','add','--detach',work,base]);assert.equal(before.status,0,before.output);
 await symlink(resolve(root,'node_modules'),join(work,'node_modules'),'dir');
 await symlink(resolve(root,'portal-server/node_modules'),join(work,'portal-server/node_modules'),'dir');
 const b=check(work),c=check(root);
 const known=new Map();for(const d of b.diagnostics)known.set(d,(known.get(d)??0)+1);
 const added=[];for(const d of c.diagnostics){const n=known.get(d)??0;if(n)known.set(d,n-1);else added.push(d)}
 const removed=[...known.values()].reduce((a,b)=>a+b,0);
 await mkdir('review-artifacts',{recursive:true});
 await writeFile('review-artifacts/crm-type-baseline.json',JSON.stringify({base,baselineExit:b.status,currentExit:c.status,baselineErrors:b.diagnostics.length,currentErrors:c.diagnostics.length,newErrors:added,removedErrors:removed},null,2));
 await writeFile('review-artifacts/crm-type-baseline.txt',b.output);
 await writeFile('review-artifacts/crm-type-current.txt',c.output);
 console.log('CRM full typecheck:',JSON.stringify({baseline:b.diagnostics.length,current:c.diagnostics.length,new:added.length,removed}));
 if(c.status!==0)console.log('Full CRM typecheck remains failing; not production-approved.');
 if(added.length)console.error(added.join('\n'));
 assert.equal(added.length,0,'New full CRM TypeScript diagnostics');
}finally{run('git',['worktree','remove','--force',work]);await rm(tmp,{recursive:true,force:true})}
