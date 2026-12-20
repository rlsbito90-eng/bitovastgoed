import {useLayoutEffect,useRef} from 'react';
import {useLocation,useNavigationType} from 'react-router-dom';
import {RouteScrollMemory,isCrmScrollReturn,type RouteScrollSnapshot} from '@/lib/crmRouteScroll';

function main(){return document.querySelector<HTMLElement>('main');}
function snapshot():RouteScrollSnapshot{
 const m=main();
 const panels:RouteScrollSnapshot['panels']={};
 for(const p of document.querySelectorAll<HTMLElement>('[data-crm-scroll]')){
   const id=p.dataset.crmScroll;if(id)panels[id]={top:p.scrollTop,left:p.scrollLeft};
 }
 return {main:{top:m?.scrollTop??window.scrollY,left:m?.scrollLeft??window.scrollX},panels};
}
/** In-memory history-entry restoration. Explicit CRM return uses the original full route.
 * Save while scrolling, not after React unmounts the previous view. */
export function useCrmRouteScroll(optOut:(prev:string|null,next:string)=>boolean,skip:boolean){
 const location=useLocation(),nav=useNavigationType();
 const memory=useRef(new RouteScrollMemory());
 const current=useRef<{key:string;path:string;pathname:string}|null>(null);
 const restoring=useRef(false);
 useLayoutEffect(()=>{
   const save=()=>{const c=current.current;if(c&&!restoring.current)memory.current.save(c.key,c.path,snapshot());};
   document.addEventListener('scroll',save,true);
   document.addEventListener('click',save,true);
   window.addEventListener('pagehide',save);
   return()=>{document.removeEventListener('scroll',save,true);document.removeEventListener('click',save,true);window.removeEventListener('pagehide',save);};
 },[]);
 useLayoutEffect(()=>{
   const prior=current.current;
   const path=location.pathname+location.search+location.hash;
   current.current={key:location.key,path,pathname:location.pathname};
   if(location.pathname==='/login'||location.pathname==='/auth')memory.current.clear();
   if(skip||optOut(prior?.pathname??null,location.pathname)||location.hash)return;
   const mode=nav==='POP'?'POP':isCrmScrollReturn(location.state)?'return':'fresh';
   const desired=memory.current.get(location.key,path,mode);
   if(!desired){
     if(prior?.pathname===location.pathname)return;
     const m=main();if(m)m.scrollTo({top:0,left:0,behavior:'auto'});else window.scrollTo({top:0,left:0,behavior:'auto'});
     return;
   }
   restoring.current=true;
   let frame=0,stable=0,done=false;
   const start=performance.now();
   const finish=()=>{if(done)return;done=true;cancelAnimationFrame(frame);restoring.current=false;window.removeEventListener('touchstart',finish);window.removeEventListener('wheel',finish);window.removeEventListener('pointerdown',finish);};
   const tick=()=>{
     if(done)return;
     let complete=true;
     const m=main();
     if(m){
       if(Math.abs(m.scrollTop-desired.main.top)>2||Math.abs(m.scrollLeft-desired.main.left)>2)m.scrollTo({...desired.main,behavior:'auto'});
       complete=Math.abs(m.scrollTop-desired.main.top)<=2&&Math.abs(m.scrollLeft-desired.main.left)<=2;
     }else{window.scrollTo({...desired.main,behavior:'auto'});complete=Math.abs(window.scrollY-desired.main.top)<=2;}
     for(const [id,pos] of Object.entries(desired.panels)){
       const p=Array.from(document.querySelectorAll<HTMLElement>('[data-crm-scroll]')).find(el=>el.dataset.crmScroll===id);
       if(!p){complete=false;continue;}
       if(Math.abs(p.scrollLeft-pos.left)>2||Math.abs(p.scrollTop-pos.top)>2)p.scrollTo({...pos,behavior:'auto'});
       if(Math.abs(p.scrollLeft-pos.left)>2||Math.abs(p.scrollTop-pos.top)>2)complete=false;
     }
     stable=complete?stable+1:0;
     if(stable>=4||performance.now()-start>2500){memory.current.save(location.key,path,snapshot());finish();return;}
     frame=requestAnimationFrame(tick);
   };
   window.addEventListener('touchstart',finish,{passive:true});window.addEventListener('wheel',finish,{passive:true});window.addEventListener('pointerdown',finish,{passive:true});
   frame=requestAnimationFrame(tick);
   return finish;
 },[location.key,location.pathname,location.search,location.hash,location.state,nav,skip,optOut]);
}
