type Job={id:string;revision:number;lease:string};
type Outcome='gereed'|'wachtrij'|'mislukt'|'vervallen'|'verouderd';
type Queue={claim:()=>Promise<Job|null>;finish:(job:Job)=>Promise<Outcome>};
/** One bounded invocation for a future trusted scheduler. No public route.
 * Finish derives success from actual immutable PDF storage, not a worker claim.
 * A crashed invocation leaves a lease that can be recovered by another run. */
export function maakBrochureJobWorker(queue:Queue,generate:(id:string,revision:number,lease:string)=>Promise<unknown>){
 return async():Promise<Outcome|'geen_opdracht'>=>{
  const job=await queue.claim();if(!job)return 'geen_opdracht';
  try{await generate(job.id,job.revision,job.lease);}catch{/* DB decides retry from artifact presence */}
  return queue.finish(job);
 };
}
