// Review-only scoring prototype. Not connected to API, UI, database or production.
// Input: trusted, validated detailed criterion results; caller must enforce object-specific seller exclusion before scoring.
// Transaction form and risk remain informational unless a hard rule conflicts or is unverified.
export const weights=Object.freeze({"locatie":30,"vastgoed":20,"strategie":20,"budget":15,"rendement":10,"aanvullend":5,"financiering":0,"transactiesnelheid":0});
const familyMap=Object.freeze({"locatie":"locatie","vastgoed":"vastgoed","strategie":"strategie","budget":"budget","rendement":"rendement","objectkenmerken":"aanvullend","eigendom":"aanvullend","planologie":"aanvullend","verhuur":"aanvullend","financiering":"financiering","transactiesnelheid":"transactiesnelheid","transactievorm":null,"risico":null});
export function assessBitoStandard(details) {
 if(!Array.isArray(details)) throw Error("invalid matching evidence");
 const seen=new Set();
 for(const d of details){
  if(!d||typeof d.id!=="string"||!d.id||seen.has(d.id)||!Object.prototype.hasOwnProperty.call(familyMap,d.family)||!["hard","voorkeur","geen_voorkeur","onbekend"].includes(d.importance)||!["passend","afwijkend","onbekend","niet_van_toepassing"].includes(d.status))throw Error("invalid matching criterion");
  if((d.importance==="geen_voorkeur"&&d.status!=="niet_van_toepassing")||(d.importance==="onbekend"&&d.status!=="onbekend"))throw Error("unconfirmed matching criterion");
  seen.add(d.id);
 }
 const hardConflicts=details.filter(d=>d.importance==="hard"&&d.status==="afwijkend").map(d=>d.id);
 const unknownHard=details.filter(d=>d.importance==="hard"&&d.status==="onbekend").map(d=>d.id);
 const groups=Object.entries(weights).map(([group,weight])=>{
  const all=details.filter(d=>familyMap[d.family]===group);
  const relevant=all.filter(d=>d.status!=="niet_van_toepassing");
  const hard=relevant.some(d=>d.importance==="hard"&&d.status==="afwijkend");
  const soft=relevant.some(d=>d.importance==="voorkeur"&&d.status==="afwijkend");
  const state=all.length>0&&relevant.length===0?"niet_van_toepassing":hard?"hard":relevant.length===0||relevant.some(d=>d.status==="onbekend")?"onbekend":soft?"voorkeur":"passend";
  const points=state==="passend"?weight:state==="voorkeur"?weight/2:state==="hard"?0:null;
  return {group,weight,state,points};
 });
 const applicableWeight=groups.reduce((s,g)=>s+(g.state==="niet_van_toepassing"?0:g.weight),0);
 const assessed=groups.filter(g=>g.weight>0&&g.points!==null);
 const knownWeight=assessed.reduce((s,g)=>s+g.weight,0);
 const positive=assessed.reduce((s,g)=>s+g.points,0);
 const coverage=applicableWeight>0?Math.round(knownWeight*100/applicableWeight):null;
 const score=assessed.length>=3&&applicableWeight>0&&knownWeight*100>=60*applicableWeight?Math.round(positive*100/knownWeight):null;
 const qualification=hardConflicts.length?"harde_afwijking":unknownHard.length?"controle_nodig":score===null?"onvoldoende_gegevens":score>=90?"zeer_kansrijk":score>=80?"kansrijk":score>=65?"potentieel_interessant":score>=50?"beperkt":"zwak";
 return {score,coverage,positive,knownWeight,applicableWeight,assessedGroups:assessed.length,hardConflicts,unknownHard,qualification,groups};
}
