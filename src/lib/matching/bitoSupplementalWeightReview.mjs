// REVIEW ONLY: enabled in the separate V2 supplemental-weight preview; not production.
// V2 practical acceptance (reported by Ramysh, all ten items passed) retained.
// Proposed policy: explicitly opt into using recorded structured criteria as
// provisional preferences only, never as confirmed hard requirements.
// Missing profile or completely empty criteria return no extra evidence.
// The existing standard kernel keeps that group unknown, not automatically
// applicable or matched. Its family map caps all supplemental evidence at 5.
// Unknown configured criteria prevent the group from being treated as complete.
// Area and WALT cannot become comparable without validated measurement basis.
// Commercially approved for the separate read-only preview. Explicit hard requirements remain outside this provisional source.
export function supplementalWeightDetails(comparisons,policy){
 if(policy!=="recorded_preferences_preview")return [];
 if(!Array.isArray(comparisons))throw Error("invalid supplemental evidence");
 if(comparisons.length===0)return [];
 const families={bouwjaar:"objectkenmerken",energielabel:"objectkenmerken",verhuurstatus:"verhuur",leegstand:"verhuur",oppervlakte:"objectkenmerken",walt:"verhuur"};
 if(comparisons.length!==Object.keys(families).length||new Set(comparisons.map(c=>c?.id)).size!==comparisons.length)throw Error("incomplete supplemental evidence");
 for(const c of comparisons){
  if(!c||!Object.prototype.hasOwnProperty.call(families,c.id)||!["aansluiting","afwijking","onbekend","niet_ingevuld"].includes(c.status))throw Error("invalid supplemental criterion");
  if(["oppervlakte","walt"].includes(c.id)&&!["onbekend","niet_ingevuld"].includes(c.status))throw Error("unverified measurement");
 }
 return comparisons.filter(c=>c.status!=="niet_ingevuld").map(c=>({
  id:"supplemental:"+c.id,family:families[c.id],
  importance:c.status==="onbekend"?"onbekend":"voorkeur",
  status:c.status==="aansluiting"?"passend":c.status==="afwijking"?"afwijkend":"onbekend"
 }));
}
