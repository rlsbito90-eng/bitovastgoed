import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createCiImagePreparer} from './ci-image-preparer.mjs';
const script=fileURLToPath(new URL('../scripts/portal/normalize-pdf-ci.py',import.meta.url));
const max=20*1024*1024;
/** Deliberately CI-only. No production authorization or implicit original-document approval. */
export function createCiMediaPreparer(){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_HEAD_REF!=='feat/investeerdersportal-fundering')throw Error('CI media rehearsal only');
 const image=createCiImagePreparer();
 return async input=>{
  if(input.source==='foto')return image(input);
  const {source,kind,bytes,sha256}=input;
  if(source!=='document'||!['document','plattegrond'].includes(kind)||!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>max||createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('PDF source rejected');
  const r=spawnSync('/usr/bin/python3',['-I',script],{input:bytes,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'},shell:false,timeout:60000,maxBuffer:max+1024,windowsHide:true});
  if(r.error||r.status!==0||!Buffer.isBuffer(r.stdout)||r.stdout.length<8||r.stdout.length>max||r.stdout.subarray(0,5).toString('ascii')!=='%PDF-')throw Error('PDF normalization rejected');
  return {validated:true,sourceSha256:sha256,mime:'application/pdf',bytes:r.stdout};
 };
}
