import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../scripts/portal/normalize-image-ci.py',import.meta.url));
const max=20*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
// CI-only: the decoder is not certified for untrusted production uploads.
// No hosted worker, secret, public route or general-purpose PDF approval.
export function createCiImagePreparer(){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_HEAD_REF!=='feat/investeerdersportal-fundering')throw Error('CI image rehearsal only');
 return async({source,kind,bytes,sha256})=>{
  if(source!=='foto'||!['foto','plattegrond'].includes(kind)||!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>max||hash(bytes)!==sha256)throw Error('Image source rejected');
  const r=spawnSync('/usr/bin/python3',['-I',script,kind],{input:bytes,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'},shell:false,timeout:15000,maxBuffer:max+1024,windowsHide:true});
  if(r.error||r.status!==0||!Buffer.isBuffer(r.stdout)||r.stdout.length<8||r.stdout.length>max)throw Error('Image normalization rejected');
  const out=r.stdout;
  const mime=out.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png':out.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))?'image/jpeg':null;
  if(!mime||(kind==='plattegrond'&&mime!=='image/png'))throw Error('Normalized image format rejected');
  return {validated:true,sourceSha256:sha256,mime,bytes:out};
 };
}
