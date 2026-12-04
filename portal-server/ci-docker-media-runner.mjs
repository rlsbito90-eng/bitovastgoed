import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
const exec=promisify(execFile);
const docker='/usr/bin/docker';
const LIMIT=20*1024*1024;
const operations=Object.freeze({
 'image-photo':['/opt/bito/normalize-image-ci.py','foto'],
 'image-plan':['/opt/bito/normalize-image-ci.py','plattegrond'],
 'pdf-visual':['/opt/bito/normalize-pdf-ci.py']
});
// This adapter is deliberately restricted to disposable GitHub runners.
// No customer bytes, production credentials, socket mounts or hosted route.
export function createCiDockerMediaRunner({imageId}){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_HEAD_REF!=='feat/investeerdersportal-fundering'||!/^sha256:[a-f0-9]{64}$/.test(imageId??''))throw Error('CI Docker runner only');
 const env={PATH:'/usr/bin:/bin',HOME:process.env.HOME,LANG:'C'};
 const command=async args=>(await exec(docker,args,{env,timeout:8000,maxBuffer:65536,encoding:'utf8'})).stdout.trim();
 return async({operation,bytes,signal,deadlineMs})=>{
  if(!Object.hasOwn(operations,operation)||!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>LIMIT||!Number.isSafeInteger(deadlineMs)||deadlineMs<5000||deadlineMs>75000||signal?.aborted)throw Error('Invalid CI media operation');
  const name='bito-media-ci-'+randomUUID();
  let child;
  const destroy=async()=>{
   if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
   try{await command(['rm','-f',name]);}catch{}
   // An error talking to the daemon is not proof of absence.
   try{return (await command(['container','ls','-a','--filter','name=^/'+name+'$','--format','{{.Names}}']))==='';}catch{return false;}
  };
  try{
   const seconds=Math.max(1,Math.floor(deadlineMs/1000)-3);
   const id=await command(['create','--name',name,'--pull=never','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges:true','--user=65532:65532','--pids-limit=32','--memory=1g','--memory-swap=1g','--cpus=1','--log-driver=none','--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777','--env=HOME=/tmp','--env=LANG=C.UTF-8','--entrypoint=/usr/bin/timeout','-i',imageId,'--signal=TERM','--kill-after=2s',seconds+'s','/usr/bin/python3','-I',...operations[operation]]);
   if(!/^[a-f0-9]{64}$/.test(id)||signal.aborted)throw Error('CI media start rejected');
   child=spawn(docker,['start','-ai',name],{env,stdio:['pipe','pipe','ignore']});
   const exited=new Promise(resolve=>{
    child.once('error',()=>resolve(-1));
    child.once('close',code=>resolve(code??-1));
   });
   child.stdin.on('error',()=>{});
   child.stdin.end(bytes);
   return {output:child.stdout,wait:()=>exited,destroy};
  }catch{
   await destroy();
   throw Error('CI media start failed');
  }
 };
}
