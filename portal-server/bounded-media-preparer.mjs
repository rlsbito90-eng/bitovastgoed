import {createHash} from 'node:crypto';
const LIMIT=20*1024*1024;
const hash=x=>createHash('sha256').update(x).digest('hex');
const formats={
 png:Buffer.from('89504e470d0a1a0a','hex'),
 jpeg:Buffer.from('ffd8ff','hex'),
 pdf:Buffer.from('%PDF-','ascii')
};
/**
 * Unwired production candidate. Trusted host adapter contract:
 * start receives only bytes, fixed operation, abort signal and deadline.
 * It must use an externally enforced lifetime and no credentials/network in
 * the parser; return {output:AsyncIterable<Uint8Array>, wait, destroy}.
 * destroy MUST confirm whole-worker termination, including on error.
 * If start fails before returning a handle, it must clean up by itself.
 * This module limits ONE broker instance, not a distributed queue.
 * No host adapter or production enablement is provided here.
 */
export function createBoundedMediaPreparer({start,timeoutMs=75000,cleanupMs=10000}){
 if(typeof start!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>75000||!Number.isSafeInteger(cleanupMs)||cleanupMs<1||cleanupMs>10000)throw Error('Invalid media runner policy');
 let active=false,quarantined=false;
 return async input=>{
  if(quarantined)throw Error('Media runner quarantined');
  if(active)throw Error('Media runner busy');
  const {source,kind,bytes,sha256}=input??{};
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<8||bytes.byteLength>LIMIT||typeof sha256!=='string'||!['foto','document'].includes(source)||!(source==='foto'?['foto','plattegrond']:['document','plattegrond']).includes(kind))throw Error('Media source rejected');
  const raw=Buffer.from(bytes);
  if(hash(raw)!==sha256)throw Error('Media source digest rejected');
  const operation=source==='document'?'pdf-visual':kind==='plattegrond'?'image-plan':'image-photo';
  active=true;
  const controller=new AbortController();
  let handle,timer,cleanupTimer,expired=false,started;
  const work=async()=>{
   handle=await start(Object.freeze({operation,bytes:raw,signal:controller.signal,deadlineMs:timeoutMs}));
   if(expired)throw Error('Media runner deadline exceeded');
   if(typeof handle?.output?.[Symbol.asyncIterator]!=='function'||typeof handle?.wait!=='function'||typeof handle?.destroy!=='function')throw Error('Invalid media runner handle');
   const chunks=[];let total=0,count=0;
   for await(const chunk of handle.output){
    if(expired||!(chunk instanceof Uint8Array)||chunk.byteLength===0||++count>65536||chunk.byteLength>LIMIT-total)throw Error('Media output limit exceeded');
    total+=chunk.byteLength;chunks.push(Buffer.from(chunk));
   }
   if(await handle.wait()!==0||total<8)throw Error('Media runner rejected output');
   const out=Buffer.concat(chunks,total);
   const mime=operation==='pdf-visual'?(out.subarray(0,5).equals(formats.pdf)?'application/pdf':null):out.subarray(0,8).equals(formats.png)?'image/png':operation==='image-photo'&&out.subarray(0,3).equals(formats.jpeg)?'image/jpeg':null;
   if(!mime)throw Error('Media output format rejected');
   return {validated:true,sourceSha256:sha256,mime,bytes:out};
  };
  try{
   started=work();
   return await Promise.race([started,new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;controller.abort();reject(Error('Media runner deadline exceeded'));},timeoutMs);})]);
  }finally{
   clearTimeout(timer);
   controller.abort();
   // If the handle never arrived, no trustworthy cleanup confirmation exists.
   // Quarantine until an operator verifies the external lifetime/cleanup.
   try{
    if(!handle){quarantined=true;throw Error('Media runner start unconfirmed');}
    if(typeof handle.destroy!=='function')throw Error('Media runner cleanup unavailable');
    const result=await Promise.race([Promise.resolve().then(()=>handle.destroy()),new Promise((_,reject)=>{cleanupTimer=setTimeout(()=>reject(Error('Media runner cleanup deadline exceeded')),cleanupMs);})]);
    if(result!==true)throw Error('Media runner cleanup unconfirmed');
   }catch{
    quarantined=true;
    throw Error('Media runner quarantined: termination unconfirmed');
   }finally{
    clearTimeout(cleanupTimer);active=false;
   }
  }
 };
}
