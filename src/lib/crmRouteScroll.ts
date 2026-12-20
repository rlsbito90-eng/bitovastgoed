export type ScrollPosition={top:number;left:number};
export type RouteScrollSnapshot={main:ScrollPosition;panels:Record<string,ScrollPosition>};
export class RouteScrollMemory{
  private keys=new Map<string,RouteScrollSnapshot>();
  private paths=new Map<string,RouteScrollSnapshot>();
  private write(map:Map<string,RouteScrollSnapshot>,key:string,value:RouteScrollSnapshot){
    map.delete(key);map.set(key,value);
    if(map.size>80)map.delete(map.keys().next().value!);
  }
  save(key:string,path:string,value:RouteScrollSnapshot){this.write(this.keys,key,value);this.write(this.paths,path,value);}
  get(key:string,path:string,mode:'POP'|'return'|'fresh'){
    return mode==='POP'?this.keys.get(key):mode==='return'?this.paths.get(path):undefined;
  }
  clear(){this.keys.clear();this.paths.clear();}
}
export const CRM_SCROLL_RETURN_STATE={restoreCrmScroll:true} as const;
export function isCrmScrollReturn(state:unknown):boolean{
  return !!state&&typeof state==='object'&&(state as {restoreCrmScroll?:unknown}).restoreCrmScroll===true;
}
