// Read-only internal concept panel; no approval, save, external access or role registration.
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {ObjectDocumentDraftVault} from './BrokerageReviewContext';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {makeObjectDocumentBundle,objectPreviewRow,partyPreviewRow,partyDisplayName,missingPartyIdentityFields,partyCapacityLabels,proposedPartyCapacity,type PartyIdentitySave,type PartyCapacity,type PartyIdentitySupplement,type SupplementalIdentityField,type ObjectPreviewPorts,type ObjectPreviewRow,type PartyPreviewRow} from '@/lib/portal/legalDraftBundleObjectPreview';
import {DEFAULT_PAYMENT,DEFAULT_BUYER_WORK,DEFAULT_SELLER_WORK,proposedObjectDefaults,proposedTermChoices,splitPaymentSchema,splitPaymentText,fullSigningPaymentSchema,FULL_SIGNING_PAYMENT,describeObjectPreviewError} from '@/lib/portal/legalDraftBundleObjectDefaults';
import {validateBrokerageResult,type BrokerageSummary,type BrokerageRevision} from '@/lib/portal/brokerageRegisterContract';
import {additionalClauseCatalog,type ClauseKey} from '@/lib/portal/agreementTemplates';
const textFields={transactionScope:'Transactieomvang en verkoopdoel',sellerRepresentative:'Bevoegde vertegenwoordiger verkoper (te controleren)',buyerRepresentative:'Bevoegde vertegenwoordiger koper (te controleren)',work:'Werkzaamheden bemiddeling',basis:'Exacte contractuele grondslag (niet het indicatieve bod)',payment:'Betalingsmoment en termijn',exclusivity:'Verkoopexclusiviteit en uitzonderingen',duration:'Ingangsdatum, duur en beëindiging opdracht',reference:'Referentie van de conceptopdracht',existingRelations:'Bestaande relaties en uitzonderingen',channels:'Distributiekanalen',exceptions:'Uitzonderingen op publicatie-exclusiviteit',audience:'Doelgroep',locationVisibility:'Locatiezichtbaarheid',mediaScope:'Toegestane media, documenten en NDA'} as const;
type Field=keyof typeof textFields;
const identityLabels:Record<SupplementalIdentityField,string>={kvk_nummer:'KvK-nummer',vestigingsadres:'Vestigingsadres',vestigingsplaats:'Vestigingsplaats'};
const initial={...Object.fromEntries(Object.keys(textFields).map(k=>[k,''])),...proposedObjectDefaults} as Record<Field,string>;
const initialSplit={firstPercent:'50',signingDays:'0',deliveryDays:'14',noDelivery:'',noDeliveryTerms:''};
type PaymentMode='standard'|'split'|'full_signing'|'custom';
const cls='block w-full rounded-md border bg-background p-2 text-sm';
type Loaded={object:ObjectPreviewRow;sellers:PartyPreviewRow[];commercial:BrokerageSummary[]};
export type ObjectDocumentDraft={
 seller:string;side:'koper'|'verkoper'|'';stream:string;buyerId:string|null;fields:Record<Field,string>;
 days:string;tail:string;deadline:string;start:string;clauses:Partial<Record<ClauseKey,string>>;
 paymentMode:PaymentMode;split:typeof initialSplit;sellerCapacity:PartyCapacity|'';buyerCapacity:PartyCapacity|'';
 sellerSupplement:PartyIdentitySupplement;buyerSupplement:PartyIdentitySupplement;
};
export function BrokerageObjectDocumentPreview({objectId,ports,relations,draftVault,saveParty}:{objectId:string;ports:ObjectPreviewPorts;relations:readonly {id:string;label:string}[];draftVault?:ObjectDocumentDraftVault;saveParty?:PartyIdentitySave}){
 const [loaded,setLoaded]=useState<Loaded|null>(null),[seller,setSeller]=useState(''),[side,setSide]=useState<'koper'|'verkoper'|''>(''),[stream,setStream]=useState(''),[fields,setFields]=useState(initial);
 const [days,setDays]=useState('45'),[tail,setTail]=useState('12'),[deadline,setDeadline]=useState(''),[start,setStart]=useState('publicatie'),[clauses,setClauses]=useState<Partial<Record<ClauseKey,string>>>({});
 const [paymentMode,setPaymentMode]=useState<PaymentMode>('standard'),[split,setSplit]=useState(initialSplit);
 const [feeSource,setFeeSource]=useState<BrokerageRevision|null>(null),[feeSourceError,setFeeSourceError]=useState(false),[termsReviewed,setTermsReviewed]=useState(false);
 const [sellerCapacity,setSellerCapacity]=useState<PartyCapacity|''>(''),[buyerCapacity,setBuyerCapacity]=useState<PartyCapacity|''>('');
 const [sellerSupplement,setSellerSupplement]=useState<PartyIdentitySupplement>({}),[buyerSupplement,setBuyerSupplement]=useState<PartyIdentitySupplement>({});
 const [buyerRow,setBuyerRow]=useState<PartyPreviewRow|null>(null),[buyerError,setBuyerError]=useState(false);
 const [restored,setRestored]=useState(false);
 const [expanded,setExpanded]=useState({Verkoper:false,Koper:false});
 const [partySaving,setPartySaving]=useState(false),[partySaveNotice,setPartySaveNotice]=useState('');
 const proposedName=(p:PartyPreviewRow,capacity:PartyCapacity|'')=>p.contactpersoon?.trim()||(capacity&&capacity!=='onderneming'?p.bedrijfsnaam.trim():'');
 const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState<Awaited<ReturnType<typeof makeObjectDocumentBundle>>|null>(null);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>{const saved=draftVault?.read(objectId);if(saved)void load(saved);return()=>active.current?.abort();},[]);
 function invalidate(){setPreview(null);setConfirmed(false);setError('');}
 function capture():ObjectDocumentDraft{return {seller,side,stream,buyerId:buyerId??null,fields,days,tail,deadline,start,clauses,paymentMode,split,sellerCapacity,buyerCapacity,sellerSupplement,buyerSupplement};}
 async function load(saved: ObjectDocumentDraft|undefined = loaded?capture():draftVault?.read(objectId)){
  active.current?.abort();const ctrl=new AbortController();active.current=ctrl;setBusy(true);setLoaded(null);setTermsReviewed(false);setBuyerRow(null);setRestored(false);invalidate();
  try{
   const o=objectPreviewRow.parse(await ports.object(objectId,ctrl.signal));
   if(o.id!==objectId||o.is_archived)throw Error('Object niet beschikbaar');
   const ids=[...new Set([o.verkoper_relatie_id,o.eigenaar_relatie_id].filter((v):v is string=>!!v))];
   const sellers=await Promise.all(ids.map(async id=>{const p=partyPreviewRow.parse(await ports.party(id,ctrl.signal));if(p.id!==id)throw Error('Relatie gewijzigd');return p;}));
   const cmd={actie:'lezen' as const,objectId,after:null};
   const r=validateBrokerageResult(cmd,await ports.brokerage(cmd,ctrl.signal));
   if(r.actie!=='lezen'||r.items.length===50)throw Error('Onvolledige commerciële lijst');
   if(!ctrl.signal.aborted){
    const commercial=r.items.filter(i=>i.status!=='ingetrokken');
    setLoaded({object:o,sellers,commercial});
    if(saved){
     const validSeller=sellers.find(p=>p.id===saved.seller);
     const validFee=commercial.find(i=>i.id===saved.stream&&i.payer_side===saved.side&&(saved.side==='koper'?i.payer_id===saved.buyerId:i.payer_id===validSeller?.id));
     const sameBuyer=!!validFee&&saved.side==='koper'&&validFee.payer_id===saved.buyerId;
     setSeller(validSeller?.id??'');setSide(saved.side);setStream(validFee?.id??'');
     setFields({...saved.fields,...(!validSeller?{sellerRepresentative:''}:{}),...(!sameBuyer?{buyerRepresentative:''}:{})});
     setDays(saved.days);setTail(saved.tail);setDeadline(saved.deadline);setStart(saved.start);setClauses(saved.clauses);setPaymentMode(saved.paymentMode);setSplit(saved.split);
     setSellerCapacity(validSeller?saved.sellerCapacity:'');setSellerSupplement(validSeller?Object.fromEntries(Object.entries(saved.sellerSupplement).filter(([k])=>saved.sellerCapacity&&missingPartyIdentityFields(validSeller,saved.sellerCapacity).includes(k as SupplementalIdentityField))):{});
     setBuyerCapacity(sameBuyer?saved.buyerCapacity:'');setBuyerSupplement(sameBuyer?saved.buyerSupplement:{});
     setRestored(true);
     if(saved.seller&&!validSeller||saved.stream&&!validFee)setError('Je invoer is behouden. De gekoppelde partij of commerciële afspraak is gewijzigd; selecteer de actuele koppeling opnieuw.');
    }else{
     setSeller('');setSide('');setStream('');setFields(initial);setDays('45');setTail('12');setDeadline('');setStart('publicatie');setPaymentMode('standard');setSplit(initialSplit);setClauses({});setSellerCapacity('');setBuyerCapacity('');setSellerSupplement({});setBuyerSupplement({});
     if(sellers.length===1){
     const p=sellers[0],id=p.id;setSeller(id);
     if(p.juridische_hoedanigheid!==undefined){const capacity=proposedPartyCapacity(p);setSellerCapacity(capacity);setFields(f=>({...f,sellerRepresentative:proposedName(p,capacity)}));}
     const sides=new Set(commercial.map(i=>i.payer_side));
     const proposed=commercial[0]?.payer_side;
     if(proposed&&sides.size===1&&commercial.every(i=>proposed==='koper'?i.payer_id!==id:i.payer_id===id)){
      setSide(proposed);setFields(f=>({...f,work:proposed==='koper'?DEFAULT_BUYER_WORK:DEFAULT_SELLER_WORK}));
      if(commercial.length===1)setStream(commercial[0].id);
     }
    }
    }
   }
  }catch{if(!ctrl.signal.aborted)setError('Object, verkopende partij of commerciële gegevens niet beschikbaar. Controleer het CRM-dossier.');}
  finally{if(!ctrl.signal.aborted)setBusy(false);}
 }
 const chosen=loaded?.commercial.find(i=>i.id===stream);
 const sellerRow=loaded?.sellers.find(p=>p.id===seller);
 const buyerId=side==='koper'?chosen?.payer_id:undefined;
 useEffect(()=>{
  setBuyerRow(null);setBuyerError(false);
  if(!buyerId||!loaded)return;
  const ctrl=new AbortController();
  void ports.party(buyerId,ctrl.signal).then(raw=>{
   const p=partyPreviewRow.parse(raw);if(p.id!==buyerId)throw Error('Onjuiste relatie');
   if(!ctrl.signal.aborted){setBuyerRow(p);const capacity=buyerCapacity||(p.juridische_hoedanigheid!==undefined?proposedPartyCapacity(p):'');if(!buyerCapacity&&capacity)setBuyerCapacity(capacity);if(p.juridische_hoedanigheid!==undefined)setFields(f=>({...f,buyerRepresentative:f.buyerRepresentative||proposedName(p,capacity)}));setBuyerSupplement(s=>Object.fromEntries(Object.entries(s).filter(([k])=>missingPartyIdentityFields(p,capacity||'onderneming').includes(k as SupplementalIdentityField))));}
  }).catch(()=>{if(!ctrl.signal.aborted)setBuyerError(true);});
  return()=>ctrl.abort();
 },[buyerId,ports,!!loaded]);
 const selectedBuyer=buyerRow?.id===buyerId?buyerRow:null;
 useEffect(()=>{
  setFeeSource(null);setFeeSourceError(false);setTermsReviewed(false);
  if(!chosen)return;
  const ctrl=new AbortController();
  const cmd={actie:'historie' as const,objectId,streamId:chosen.id,before:null};
  void ports.brokerage(cmd,ctrl.signal).then(raw=>{
   const r=validateBrokerageResult(cmd,raw);
   if(r.actie!=='historie'||r.items[0]?.revision!==chosen.revision)throw Error('Gewijzigde commerciële revisie');
   if(!ctrl.signal.aborted)setFeeSource(r.items[0]);
  }).catch(()=>{if(!ctrl.signal.aborted)setFeeSourceError(true);});
  return()=>ctrl.abort();
 },[chosen?.id,chosen?.revision,objectId,ports]);
 const selectedFee=feeSource?.stream_id===chosen?.id&&feeSource?.revision===chosen?.revision?feeSource:null;
 const matching=loaded?.commercial.filter(i=>i.payer_side===side&&relations.some(r=>r.id===i.payer_id)&&(side==='koper'?i.payer_id!==seller:i.payer_id===seller))??[];
 const conflict=!!loaded&&!!side&&!!seller&&matching.length!==loaded.commercial.length;
 const feeNeeded=side==='verkoper'||!!stream;
 // Copy input synchronously after each committed render, before a visibility or
 // directory refresh can unmount this panel. No source data or approval saved.
 useLayoutEffect(()=>{if(loaded&&draftVault)draftVault.write(objectId,capture());},[loaded,seller,side,stream,fields,days,tail,deadline,start,clauses,paymentMode,split,sellerCapacity,buyerCapacity,sellerSupplement,buyerSupplement,draftVault,objectId]);
 const missing:string[]=[];
 if(loaded){
  if(!sellerRow)missing.push('Gekoppelde verkoper/eigenaar selecteren');
  if(!sellerCapacity)missing.push('Hoedanigheid verkoper selecteren');
  if(!side)missing.push('Bemiddelingszijde selecteren');
  if(conflict)missing.push('Tegenstrijdige commerciële afspraken beoordelen');
  if(side==='verkoper'&&!chosen)missing.push('Verkoperscourtage selecteren');
  if(chosen&&!selectedFee)missing.push('Commerciële revisie laden');
  if(selectedFee?.exact_terms&&!termsReviewed)missing.push('Bestaande commerciële voorwaarden controleren');
  function checkIdentity(p:PartyPreviewRow|null|undefined,capacity:PartyCapacity|'',who:'Verkoper'|'Koper',supplement:PartyIdentitySupplement,name:string){
   if(!p||!capacity)return;
   if(!name.trim())missing.push(who+': volledige naam of bevoegde vertegenwoordiger');
   if(capacity==='onderneming'&&!p.bedrijfsnaam.trim())missing.push(who+': juridische bedrijfsnaam ontbreekt in CRM (of kies natuurlijke persoon indien van toepassing)');
   for(const k of missingPartyIdentityFields(p,capacity)){if(!supplement[k]?.trim())missing.push(who+': '+identityLabels[k]);}
   if(capacity==='onderneming'&&!/^[0-9]{8}$/.test((p.kvk_nummer||supplement.kvk_nummer||'').trim()))missing.push(who+': geldig KvK-nummer (8 cijfers)');
  }
  checkIdentity(sellerRow,sellerCapacity,'Verkoper',sellerSupplement,fields.sellerRepresentative);
  if(buyerId){if(!selectedBuyer)missing.push('Kopergegevens laden');if(!buyerCapacity)missing.push('Hoedanigheid koper selecteren');checkIdentity(selectedBuyer,buyerCapacity,'Koper',buyerSupplement,fields.buyerRepresentative);}
  const required:Field[]=['transactionScope','channels','exceptions','audience','locationVisibility','mediaScope',...(feeNeeded?['work','basis'] as const:[]),...(side==='verkoper'?['exclusivity','duration','reference','existingRelations'] as const:[])];
  if(feeNeeded&&paymentMode==='custom')required.push('payment');
  for(const k of required)if(!fields[k].trim())missing.push(textFields[k]);
  if(!deadline||!/^\d{4}-\d{2}-\d{2}$/.test(deadline))missing.push('Uiterste publicatiedatum');
  if(!Number.isInteger(Number(days))||Number(days)<1||Number(days)>3650)missing.push('Geldige publicatieduur');
  if(!start)missing.push('Startmoment');
  if(side==='verkoper'&&(!Number.isInteger(Number(tail))||Number(tail)<1||Number(tail)>120))missing.push('Geldige nawerkingsperiode');
  if(chosen&&(paymentMode==='split'||paymentMode==='full_signing')){
   if(!split.noDelivery||split.noDelivery==='maatwerk'&&!split.noDeliveryTerms.trim())missing.push('Regeling bij uitblijven levering');
   if(paymentMode==='split'&&(!Number.isInteger(Number(split.firstPercent))||Number(split.firstPercent)<1||Number(split.firstPercent)>99))missing.push('Percentage eerste termijn tussen 1 en 99');
   if(paymentMode==='split'&&(!split.signingDays||!split.deliveryDays||Number(split.signingDays)<0||Number(split.deliveryDays)<1||Number(split.signingDays)>90||Number(split.deliveryDays)>90||!Number.isInteger(Number(split.signingDays))||!Number.isInteger(Number(split.deliveryDays))))missing.push('Geldige betalingstermijnen');
  }
  for(const clause of additionalClauseCatalog)if(Object.hasOwn(clauses,clause.key)&&clause.parameter&&!clauses[clause.key]?.trim())missing.push(clause.title+': '+clause.parameter);
 }
 async function generate(){
  if(partySaving||missing.length||!loaded||!sellerRow||!sellerCapacity||!side||!confirmed||busy||conflict||side==='verkoper'&&!chosen||buyerId&&(!selectedBuyer||!buyerCapacity)||chosen&&(!selectedFee||!!selectedFee.exact_terms&&!termsReviewed))return;
  active.current?.abort();const ctrl=new AbortController();active.current=ctrl;setBusy(true);setError('');setPreview(null);
  try{
   const f=fields;
   const paymentPlan=chosen&&paymentMode==='split'?splitPaymentSchema.parse({firstPercent:Number(split.firstPercent),signingDays:split.signingDays===''?NaN:Number(split.signingDays),deliveryDays:split.deliveryDays===''?NaN:Number(split.deliveryDays),noDelivery:split.noDelivery,...(split.noDelivery==='maatwerk'?{noDeliveryTerms:split.noDeliveryTerms}:{})}):undefined;
   const fullPlan=chosen&&paymentMode==='full_signing'?fullSigningPaymentSchema.parse({noDelivery:split.noDelivery,...(split.noDelivery==='maatwerk'?{noDeliveryTerms:split.noDeliveryTerms}:{})}):undefined;
   const payment=fullPlan?FULL_SIGNING_PAYMENT:paymentPlan?splitPaymentText(paymentPlan):f.payment;
   const raw={objectId,sellerId:seller,side,expectedObjectUpdatedAt:loaded.object.updated_at,expectedSellerUpdatedAt:sellerRow.updated_at,transactionScope:f.transactionScope,sellerCapacity,sellerRepresentative:f.sellerRepresentative,
    sellerSupplement,
    ...(side==='koper'&&chosen&&selectedBuyer?{buyerCapacity,buyerRepresentative:f.buyerRepresentative,expectedBuyerUpdatedAt:selectedBuyer.updated_at,buyerSupplement}:{}),
    ...(chosen?{fee:{streamId:chosen.id,payerId:chosen.payer_id,revision:chosen.revision,work:f.work,basis:f.basis,payment,...(paymentPlan?{splitPayment:paymentPlan}:{}),...(fullPlan?{fullSigningPayment:fullPlan}:{}),...(selectedFee?.exact_terms&&termsReviewed?{reviewedExactTerms:selectedFee.exact_terms}:{})}}:{}),
    ...(side==='verkoper'?{sellerEngagement:{work:f.work,exclusivity:f.exclusivity,duration:f.duration,reference:f.reference,tailMonths:Number(tail),existingRelations:f.existingRelations}}:{}),
    mandate:{channels:f.channels,days:Number(days),start,exceptions:f.exceptions,deadline,audience:f.audience,locationVisibility:f.locationVisibility,mediaScope:f.mediaScope},
    clauses:additionalClauseCatalog.filter(c=>Object.hasOwn(clauses,c.key)).map(c=>c.parameter===null?{key:c.key}:{key:c.key,value:clauses[c.key]}),conceptConfirmed:true as const};
   const result=await makeObjectDocumentBundle(ports,raw,ctrl.signal);
   if(!ctrl.signal.aborted)setPreview(result);
  }catch(e){if(!ctrl.signal.aborted)setError(describeObjectPreviewError(e));}
  finally{if(!ctrl.signal.aborted)setBusy(false);}
 }
 async function persistParty(p:PartyPreviewRow,capacity:PartyCapacity|'',supplement:PartyIdentitySupplement){
  if(!saveParty||!capacity||busy||partySaving)return;
  setPartySaving(true);setPartySaveNotice('');invalidate();
  try{
   const populated=Object.fromEntries(Object.entries(supplement).filter(([,v])=>v?.trim()).map(([k,v])=>[k,v!.trim()]));
   await saveParty(p,capacity,populated);
   setPartySaveNotice('Partijgegevens opgeslagen bij de relatie. De actuele gegevens worden opnieuw geladen.');
  }catch{setPartySaveNotice('Opslaan niet bevestigd. Je invoer blijft behouden. Vernieuw de dossierbronnen om te controleren of de relatiegegevens zijn gewijzigd.');}
  finally{setPartySaving(false);}
 }
 function identity(p:PartyPreviewRow,who:'Verkoper'|'Koper',capacity:PartyCapacity|'',setCapacity:(v:PartyCapacity|'')=>void,supplement:PartyIdentitySupplement,setSupplement:(v:PartyIdentitySupplement)=>void){
  const nameField=who==='Verkoper'?'sellerRepresentative':'buyerRepresentative';
  const incomplete=!capacity||!fields[nameField].trim()||!!capacity&&missingPartyIdentityFields(p,capacity).length>0;
  const stored=!!p.juridische_hoedanigheid&&p.juridische_hoedanigheid===capacity;
  const show=expanded[who]||incomplete||!stored;
  const canSave=!!saveParty&&!!capacity&&(!stored||Object.values(supplement).some(v=>!!v?.trim()));
  return <div className="space-y-2 rounded-md border p-3">
   <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-medium">{who}: {partyDisplayName(p)}</p><p className="text-xs text-muted-foreground">{capacity?partyCapacityLabels[capacity]:'Hoedanigheid nog niet vastgelegd'}{capacity?(stored?' · CRM-voorkeur':' · voorstel voor dit dossier'):''}</p></div>
   {stored&&!incomplete&&<Button type="button" size="sm" variant="outline" aria-expanded={show} onClick={()=>setExpanded(v=>({...v,[who]:!v[who]}))}>{show?'Inklappen':'Partijgegevens wijzigen'}</Button>}</div>
   {show?<div className="space-y-1">
    <p className="text-xs">CRM-contactpersoon (geen bewijs van bevoegdheid): {p.contactpersoon??'Onbekend'}</p>
    <a className="text-xs underline underline-offset-2" href={'/relaties/'+p.id} target="_blank" rel="noopener noreferrer">Relatiekaart openen</a>
    <label className="block text-sm">{who} – hoedanigheid<select className={cls} disabled={busy||partySaving} value={capacity} onChange={e=>{const next=e.target.value as PartyCapacity|'';setCapacity(next);setSupplement({});setFields(f=>({...f,[nameField]:next?proposedName(p,next):''}));invalidate();}}><option value="">Selecteer hoedanigheid</option>{Object.entries(partyCapacityLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
    {capacity&&(['kvk_nummer','vestigingsadres','vestigingsplaats'] as const).filter(k=>capacity==='onderneming'||k!=='kvk_nummer').map(k=>missingPartyIdentityFields(p,capacity).includes(k)?<label key={k} className="block text-sm">{who} – {identityLabels[k]} (aanvulling uitsluitend concept)<Input disabled={busy||partySaving} value={supplement[k]??''} onChange={e=>{setSupplement({...supplement,[k]:e.target.value});invalidate();}}/></label>:<p key={k} className="text-xs">{identityLabels[k]}: {p[k]} · CRM</p>)}
    {capacity&&field(nameField)}
    {canSave&&<div className="space-y-1 pt-1"><Button type="button" size="sm" variant="outline" disabled={busy||partySaving} onClick={()=>void persistParty(p,capacity,supplement)}>Opslaan bij relatie</Button><p className="text-xs text-muted-foreground">Slaat de gekozen gebruikelijke hoedanigheid en ingevulde ontbrekende velden op bij de bestaande relatie. Zonder opslaan gelden wijzigingen alleen voor dit concept. Bestaande adres- of contactgegevens worden niet overschreven.</p></div>}
   </div>:<p className="text-xs text-muted-foreground">{fields[nameField]} · {p.vestigingsadres}, {p.vestigingsplaats}{capacity==='onderneming'?' · KvK '+p.kvk_nummer:''}</p>}
  </div>;
 }
 function field(k:Field){const capacity=k==='sellerRepresentative'?sellerCapacity:k==='buyerRepresentative'?buyerCapacity:null;const label=capacity&&capacity!=='onderneming'?(k==='sellerRepresentative'?'Volledige naam verkoper (natuurlijke persoon, handelt zelf)':'Volledige naam koper (natuurlijke persoon, handelt zelf)'):textFields[k];const all=proposedTermChoices[k as keyof typeof proposedTermChoices] as readonly string[]|undefined;
 const choices=k==='work'?all?.filter(v=>v!==(side==='koper'?DEFAULT_SELLER_WORK:DEFAULT_BUYER_WORK)):all;
 const preset=!!choices?.includes(fields[k]);return <div key={k} className="space-y-1">
  {choices&&<label className="block text-sm">{label}<select aria-label={'Standaardkeuze '+label} className={cls} disabled={busy} value={preset?fields[k]:''} onChange={e=>{if(e.target.value)setFields(f=>({...f,[k]:e.target.value}));else setFields(f=>({...f,[k]:''}));invalidate();}}><option value="">Maatwerk / zelf invullen</option>{choices.map(v=><option key={v} value={v}>{v}</option>)}</select></label>}
  {!preset&&<label className="block text-sm">{choices?'Maatwerk – '+label:label}<textarea className={cls} disabled={busy} maxLength={2000} value={fields[k]} onChange={e=>{setFields(f=>({...f,[k]:e.target.value}));invalidate();}}/></label>}
  {capacity&&<p className="text-xs text-muted-foreground">Naam uit het CRM als voorstel; controleer de werkelijke contractspartij en bevoegdheid.</p>}
 </div>;}
 return <section className="rounded-md border p-3 space-y-3" aria-label="Objectspecifiek conceptpakket">
  <h3 className="font-medium">Objectspecifieke documenten</h3>
  <p className="text-xs text-muted-foreground">Alleen intern concept voor directe vastgoedkoop. CRM-gegevens worden overgenomen; vooraf ingevulde voorwaarden zijn wijzigbare voorstellen, geen reeds overeengekomen afspraken.</p>
  <Button type="button" variant="outline" disabled={busy} onClick={()=>void load()}>{loaded?'Dossierbronnen vernieuwen':'Dossierbronnen laden'}</Button>
  {draftVault&&<p className="text-xs text-muted-foreground">Invoer blijft binnen deze inlogsessie behouden bij het wisselen van tabblad of dossier. Niet bij volledig herladen, sluiten of afmelden.</p>}
  {restored&&<p role="status" className="text-sm">Je eerdere invoer is hersteld. De dossierbronnen zijn opnieuw geladen; bevestig de actuele gegevens opnieuw.</p>}
  {loaded&&<>
   <p>{loaded.object.objectnaam} · {loaded.object.adres} · {loaded.object.plaats}</p>
   <label className="block text-sm">Verkopende partij<select className={cls} disabled={busy} value={seller} onChange={e=>{const p=loaded.sellers.find(x=>x.id===e.target.value);const capacity=p&&p.juridische_hoedanigheid!==undefined?proposedPartyCapacity(p):'';setSeller(e.target.value);setStream('');setSellerCapacity(capacity);setSellerSupplement({});setBuyerRow(null);setBuyerCapacity('');setBuyerSupplement({});setFields(f=>({...f,sellerRepresentative:p?proposedName(p,capacity):'',buyerRepresentative:''}));invalidate();}}><option value="">Selecteer gekoppelde verkoper/eigenaar</option>{loaded.sellers.map(p=><option key={p.id} value={p.id}>{partyDisplayName(p)}</option>)}</select></label>
   {sellerRow&&identity(sellerRow,'Verkoper',sellerCapacity,setSellerCapacity,sellerSupplement,setSellerSupplement)}
   <label className="block text-sm">Voorgestelde bemiddelingszijde<select className={cls} disabled={busy} value={side} onChange={e=>{setSide(e.target.value as typeof side);setStream('');setFields(f=>({...f,work:e.target.value==='koper'?DEFAULT_BUYER_WORK:e.target.value==='verkoper'?DEFAULT_SELLER_WORK:''}));setBuyerRow(null);setBuyerCapacity('');setBuyerSupplement({});setFields(f=>({...f,buyerRepresentative:''}));invalidate();}}><option value="">Selecteer</option><option value="koper">Kopersbemiddeling</option><option value="verkoper">Verkopersbemiddeling</option></select></label>
   {conflict&&<p role="alert">Tegenstrijdige actieve commerciële afspraken. Eerst dossier beoordelen.</p>}
   {side&&seller&&<label className="block text-sm">Commerciële registratie<select className={cls} disabled={busy||conflict} value={stream} onChange={e=>{setStream(e.target.value);setBuyerRow(null);setBuyerCapacity('');setBuyerSupplement({});setFields(f=>({...f,buyerRepresentative:''}));invalidate();}}><option value="">{side==='koper'?'Alleen publicatietoestemming, geen koperfee':'Selecteer verkopersfee'}</option>{matching.map(i=><option key={i.id} value={i.id}>{relations.find(r=>r.id===i.payer_id)?.label??'Relatie niet beschikbaar'} · revisie {i.revision} · prognose {(i.gross_cents/100).toLocaleString('nl-NL',{style:'currency',currency:'EUR'})}</option>)}</select></label>}
   {buyerId&&!selectedBuyer&&<p role="status" className="text-xs">{buyerError?'Kopergegevens niet beschikbaar. Vernieuw dossierbronnen.':'Kopergegevens laden…'}</p>}
   {selectedBuyer&&identity(selectedBuyer,'Koper',buyerCapacity,setBuyerCapacity,buyerSupplement,setBuyerSupplement)}
   {chosen&&!selectedFee&&<p role="status" className="text-xs">{feeSourceError?'Commerciële revisie niet beschikbaar. Vernieuw dossierbronnen.':'Exacte commerciële voorwaarden laden…'}</p>}
   {selectedFee?.exact_terms&&<div className="rounded-md border p-2"><p className="text-sm font-medium">Bestaande commerciële voorwaarden · revisie {selectedFee.revision}</p><p className="whitespace-pre-wrap break-words text-sm">{selectedFee.exact_terms}</p><label className="flex gap-2 text-sm"><input type="checkbox" disabled={busy} checked={termsReviewed} onChange={e=>{setTermsReviewed(e.target.checked);invalidate();}}/>Ik heb deze bestaande voorwaarden gecontroleerd en verwerkt in het concept.</label></div>}
   {partySaveNotice&&<p role="status" className="text-sm">{partySaveNotice}</p>}
   {field('transactionScope')}
   {feeNeeded&&<>{field('work')}{field('basis')}
    <label className="block text-sm">Betalingsregeling<select className={cls} disabled={busy} value={paymentMode} onChange={e=>{const mode=e.target.value as PaymentMode;setPaymentMode(mode);setSplit(initialSplit);setFields(f=>({...f,payment:mode==='standard'?DEFAULT_PAYMENT:''}));invalidate();}}><option value="standard">Binnen 14 dagen na passeren (standaard)</option><option value="split">Twee termijnen: koopovereenkomst en levering</option><option value="full_signing">Volledig bij tekenen koopovereenkomst (100%)</option><option value="custom">Afwijkende betalingsregeling na levering</option></select></label>
    {paymentMode!=='split'&&paymentMode!=='full_signing'?paymentMode==='custom'?field('payment'):<p className="text-sm">{fields.payment}</p>:<div className="space-y-2 rounded-md border p-2"><p className="text-xs">Afwijkende regeling, afzonderlijke juridische beoordeling vereist.</p>
     {paymentMode==='full_signing'?<p className="text-sm">{FULL_SIGNING_PAYMENT}</p>:<>
     <label className="block text-sm">Percentage eerste termijn<Input type="number" min={1} max={99} disabled={busy} value={split.firstPercent} onChange={e=>{setSplit(s=>({...s,firstPercent:e.target.value}));invalidate();}}/></label>
     <p className="text-xs">Restant: {Number.isInteger(Number(split.firstPercent))&&Number(split.firstPercent)>0&&Number(split.firstPercent)<100?100-Number(split.firstPercent)+'%':'nog te bepalen'}</p>
     <div className="flex flex-wrap gap-2">{[25,50,75].map(p=><Button key={p} type="button" variant={Number(split.firstPercent)===p?"default":"outline"} size="sm" disabled={busy} onClick={()=>{setSplit(s=>({...s,firstPercent:String(p)}));invalidate();}}>{p}/{100-p}</Button>)}</div>
     <label className="block text-sm">Dagen na tekenen koopovereenkomst (0 = bij tekenen)<Input type="number" min={0} max={90} disabled={busy} value={split.signingDays} onChange={e=>{setSplit(s=>({...s,signingDays:e.target.value}));invalidate();}}/></label>
     <label className="block text-sm">Dagen na levering<Input type="number" min={1} max={90} disabled={busy} value={split.deliveryDays} onChange={e=>{setSplit(s=>({...s,deliveryDays:e.target.value}));invalidate();}}/></label>
     </>}
     <label className="block text-sm">Als levering definitief uitblijft<select className={cls} disabled={busy} value={split.noDelivery} onChange={e=>{setSplit(s=>({...s,noDelivery:e.target.value,noDeliveryTerms:''}));invalidate();}}><option value="">Kies expliciet</option><option value="terugbetalen">{paymentMode==='full_signing'?'Volledige vergoeding terugbetalen':'Eerste termijn terugbetalen; geen restant verschuldigd'}</option><option value="maatwerk">Afwijkende afspraak (juridisch beoordelen)</option></select></label>
     {split.noDelivery==='maatwerk'&&<label className="block text-sm">Gevolgen bij uitblijven levering<textarea className={cls} value={split.noDeliveryTerms} disabled={busy} onChange={e=>{setSplit(s=>({...s,noDeliveryTerms:e.target.value}));invalidate();}}/></label>}
    </div>}</>}
   {side==='verkoper'&&<>{field('exclusivity')}{field('duration')}<Button type="button" variant="outline" size="sm" disabled={busy||!chosen} onClick={()=>{setFields(f=>({...f,reference:'Concept verkoopbemiddeling '+loaded.object.objectnaam+' – commerciële revisie '+chosen!.revision}));invalidate();}}>Conceptreferentie uit dossier gebruiken</Button>{field('reference')}{field('existingRelations')}<label className="block text-sm">Nawerking in maanden<Input type="number" min={1} max={120} disabled={busy} value={tail} onChange={e=>{setTail(e.target.value);invalidate();}}/></label></>}
   <h4 className="font-medium">Publicatietoestemming</h4>
   {field('channels')}<label className="block text-sm">Publicatieduur in dagen<Input type="number" min={1} max={3650} disabled={busy} value={days} onChange={e=>{setDays(e.target.value);invalidate();}}/></label>
   <label className="block text-sm">Startmoment<select className={cls} disabled={busy} value={start} onChange={e=>{setStart(e.target.value);invalidate();}}><option value="">Selecteer</option><option value="publicatie">Eerste vrijgegeven publicatie</option><option value="akkoord">Datum akkoord</option></select></label>
   <label className="block text-sm">Uiterste publicatiedatum<Input type="date" disabled={busy} value={deadline} onChange={e=>{setDeadline(e.target.value);invalidate();}}/></label><div className="flex flex-wrap gap-2">{[14,30,45].map(n=><Button key={n} type="button" variant="outline" size="sm" disabled={busy} onClick={()=>{const d=new Date();d.setDate(d.getDate()+n);setDeadline(String(d.getFullYear())+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'));invalidate();}}>Over {n} dagen</Button>)}</div>
   {(['exceptions','audience','locationVisibility','mediaScope'] as const).map(field)}
   <h4 className="font-medium">Aanvullende NDA-clausules</h4>
   {additionalClauseCatalog.map(c=><div key={c.key} className="space-y-1"><label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={busy||c.key==='c08'} checked={Object.hasOwn(clauses,c.key)} onChange={e=>{setClauses(v=>{const n={...v};if(e.target.checked)n[c.key]='';else delete n[c.key];return n;});invalidate();}}/>{c.title}{c.key==='c08'?' (afzonderlijke juridische beoordeling vereist)':''}</label>{Object.hasOwn(clauses,c.key)&&c.parameter&&<Input aria-label={c.parameter} disabled={busy} value={clauses[c.key]??''} onChange={e=>{setClauses(v=>({...v,[c.key]:e.target.value}));invalidate();}}/>}</div>)}
   {(sellerCapacity==='consument'||buyerCapacity==='consument')&&<p role="status" className="text-sm font-medium">Consumentenvariant: aanvullende juridische beoordeling vereist. Uitsluitend intern concept, niet voor ondertekening of verzending.</p>}
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setPreview(null);}}/>Ik kies uitsluitend een intern concept; rol, bevoegdheid en voorwaarden zijn nog niet juridisch bevestigd.</label>
   {missing.length>0&&<div role="status" className="rounded-md border p-3 text-sm"><p className="font-medium">Nog te controleren of aan te vullen:</p><ul className="list-disc pl-5">{[...new Set(missing)].map(m=><li key={m}>{m}</li>)}</ul></div>}
   <Button type="button" disabled={busy||partySaving||!confirmed||missing.length>0} onClick={()=>void generate()}>{busy?'Conceptpakket samenstellen…':'Conceptpakket samenstellen'}</Button>
  </>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {preview&&<div aria-label="Samengesteld objectspecifiek conceptpakket" className="space-y-3"><p className="font-medium">{preview.notice}</p>{preview.consumerNotice&&<p className="text-sm font-medium">{preview.consumerNotice}</p>}{preview.paymentVariantReview&&<p className="text-sm font-medium">{preview.paymentVariant==='full_signing'?'Volledige betaling bij ondertekening':'Afwijkende betaling in twee termijnen'}: uitsluitend concept, afzonderlijke juridische beoordeling vereist.</p>}<p>{preview.objectLabel}</p><p>Verkoper: {preview.sellerIdentity}</p>{preview.buyerIdentity&&<p>Koper: {preview.buyerIdentity}</p>}<p>Voorgestelde rol: {preview.role} · bedrijfsrevisie {preview.operatorRevision}</p>{(preview.identitySupplementFields.seller.length>0||preview.identitySupplementFields.buyer.length>0)&&<p className="text-xs">Ontbrekende identiteitsvelden zijn uitsluitend voor dit concept aangevuld, niet opgeslagen in het CRM.</p>}{preview.forecast&&<p>Commerciële prognose: {(preview.forecast.grossCents/100).toLocaleString('nl-NL',{style:'currency',currency:'EUR'})} (geen contractueel verschuldigde vergoeding)</p>}{preview.documents.map(d=><article key={d.key} className="border rounded-md p-3"><h4 className="font-medium">{d.title}</h4><p className="text-xs">Concept · documentrevisie {d.sourceRevision}</p><p className="whitespace-pre-wrap break-words text-sm">{d.text}</p></article>)}</div>}
 </section>;
}
