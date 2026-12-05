import {Switch} from '@/components/ui/switch';
import {finaliseerAgreementConcept,type AgreementDraft} from '@/lib/portal/agreementPolicy';
/** Controlled section for the future integrated publicatie editor.
 * Parent owns persistence; no independent save or public release. */
export default function ConnectAgreementSettings({value,onChange,disabled=false}:{value:AgreementDraft;onChange:(value:AgreementDraft)=>void;disabled?:boolean}){
 const valid=()=>{try{finaliseerAgreementConcept(value);return true;}catch{return false;}};
 const actions=['introductie','bezichtiging'] as const;
 return <section className="rounded-md border p-4 space-y-4" aria-label="Commerciële voorwaarden">
  <h3 className="font-semibold">Commerciële voorwaarden</h3>
  <div className="flex items-center justify-between gap-3"><div><label htmlFor="connect-nda-required" className="text-sm font-medium">NDA vereist</label><p className="text-xs text-muted-foreground">Vóór toegang tot vertrouwelijke objectinformatie.</p></div><Switch id="connect-nda-required" checked={value.nda.vereist} disabled={disabled} onCheckedChange={vereist=>onChange({...value,nda:{...value.nda,vereist}})}/></div>
  {value.nda.vereist&&<label className="block text-sm">NDA-voorwaarden<textarea className="block w-full rounded-md border p-2 bg-background" rows={4} maxLength={12000} value={value.nda.tekst} disabled={disabled} onChange={e=>onChange({...value,nda:{...value.nda,tekst:e.target.value}})}/></label>}
  <div className="border-t pt-4 flex items-center justify-between gap-3"><div><label htmlFor="connect-fee-required" className="text-sm font-medium">Feebevestiging koper vereist</label><p className="text-xs text-muted-foreground">Standaard aan; uitschakelbaar per propositie.</p></div><Switch id="connect-fee-required" checked={value.koperfee.vereist} disabled={disabled} onCheckedChange={vereist=>onChange({...value,koperfee:{...value.koperfee,vereist}})}/></div>
  {value.koperfee.vereist?<><label className="block text-sm">Feevoorwaarden koper<textarea className="block w-full rounded-md border p-2 bg-background" rows={4} maxLength={12000} value={value.koperfee.tekst} disabled={disabled} onChange={e=>onChange({...value,koperfee:{...value.koperfee,tekst:e.target.value}})}/></label><fieldset disabled={disabled} className="space-y-2"><legend className="text-sm">Bevestiging vereist vóór</legend>{actions.map(a=><label className="flex items-center gap-2 text-sm" key={a}><input type="checkbox" checked={value.koperfee.voor.includes(a)} onChange={e=>onChange({...value,koperfee:{...value.koperfee,voor:e.target.checked?[...value.koperfee.voor,a]:value.koperfee.voor.filter(x=>x!==a)}})}/>{a==='introductie'?'Introductie':'Bezichtiging'}</label>)}<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked disabled/>Bod uitbrengen</label></fieldset></>:<p className="text-sm text-muted-foreground">Geen feebevestiging door koper nodig. Interne courtage- en verkopersafspraken blijven ongewijzigd.</p>}
  {!valid()&&<p role="status" className="text-sm text-muted-foreground">Vul de ingeschakelde voorwaarden in vóór vrijgave.</p>}
 </section>;
}
