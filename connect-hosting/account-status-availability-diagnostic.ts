/** Server-only coarse account-status response telemetry. Never records request
 * headers, identity, configuration, URLs, response content or exception text.
 * Diagnostics observe the existing response; they do not decide access. */
type Stage='before_application'|'application';
type Options={now?:()=>number;report?:(stage:Stage)=>void};
const WINDOW_MS=30_000;
export function createAccountStatusAvailabilityDiagnostic(options:Options={}){
 const reached=new WeakSet<Request>();
 const last:Partial<Record<Stage,number>>={};
 const now=options.now??Date.now;
 const report=options.report??((stage:Stage)=>console.warn('[bito-connect] account_status_http_503',stage));
 return {
  markApplicationReached(request:Request){reached.add(request);},
  async observe(request:Request,handler:(request:Request)=>Promise<Response>):Promise<Response>{
   try{
    const response=await handler(request);
    try{
     if(response.status===503&&request.method==='POST'&&new URL(request.url).pathname==='/api/portal/account/status'){
      const stage:Stage=reached.has(request)?'application':'before_application';
      const time=now();
      if(last[stage]===undefined||time-last[stage]!>=WINDOW_MS||time<last[stage]!){
       last[stage]=time;
       report(stage);
      }
     }
    }catch{/* Observability must not affect the existing HTTP response. */}
    return response;
   }finally{reached.delete(request);}
  }
 };
}
