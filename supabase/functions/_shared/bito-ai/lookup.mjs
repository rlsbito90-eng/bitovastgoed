const sources={
 "objecten": [
  "objectnaam",
  "adres",
  "plaats",
  "status",
  "commerciele_prioriteit",
  "vraagprijs",
  "huurinkomsten",
  "oppervlakte",
  "verhuurstatus",
  "samenvatting",
  "is_archived",
  "soft_deleted_at"
 ],
 "relaties": [
  "bedrijfsnaam",
  "contactpersoon",
  "type_partij",
  "regio",
  "budget_min",
  "budget_max",
  "laatste_contactdatum",
  "lead_status",
  "aankoopcriteria",
  "soft_deleted_at"
 ],
 "relatie_contactpersonen": [
  "naam",
  "functie",
  "relatie_id"
 ],
 "taken": [
  "titel",
  "deadline",
  "plan_datum",
  "status",
  "prioriteit",
  "object_id",
  "relatie_id",
  "deal_id",
  "soft_deleted_at"
 ],
 "deals": [
  "fase",
  "indicatief_bod",
  "verwachte_closingdatum",
  "commissie_pct",
  "commissie_bedrag",
  "object_id",
  "relatie_id",
  "soft_deleted_at"
 ],
 "object_pipeline": [
  "pipeline_fase",
  "commerciele_prioriteit",
  "volgende_actie_datum",
  "reden_afgevallen",
  "matchscore",
  "object_id",
  "relatie_id",
  "soft_deleted_at"
 ],
 "biedingen": [
  "bedrag",
  "richting",
  "status",
  "bieddatum",
  "geldig_tot",
  "object_id",
  "relatie_id"
 ],
 "bezichtigingen": [
  "gepland_op",
  "status",
  "vervolgactie",
  "vervolgdatum",
  "object_pipeline_id"
 ],
 "contact_moments": [
  "moment_date",
  "title",
  "outcome",
  "description",
  "relatie_id",
  "object_id"
 ],
 "notities": [
  "inhoud",
  "created_at",
  "object_id",
  "relatie_id",
  "deal_id"
 ],
 "zoekprofielen": [
  "profielnaam",
  "status",
  "type_vastgoed",
  "regio",
  "steden",
  "prijs_min",
  "prijs_max",
  "relatie_id"
 ],
 "matches": [
  "matchscore",
  "object_id",
  "zoekprofiel_id"
 ],
 "relatie_object_matchbesluiten": [
  "status",
  "reden_code",
  "object_id",
  "relatie_id"
 ],
 "object_huurders": [
  "huurder_naam",
  "jaarhuur",
  "einddatum",
  "object_id"
 ],
 "object_documenten": [
  "bestandsnaam",
  "documenttype",
  "object_id"
 ],
 "object_dossier_items": [
  "label",
  "status",
  "category",
  "object_id"
 ],
 "object_aandachtspunten": [
  "titel",
  "status",
  "ernst",
  "object_id"
 ],
 "jaar_doelen": [
  "jaar",
  "commissie_doel_bedrag",
  "dealwaarde_doel_bedrag"
 ],
 "referentie_objecten": [
  "adres",
  "plaats",
  "vraagprijs",
  "price_type",
  "transaction_date",
  "prijs_per_m2",
  "soft_deleted_at"
 ],
 "real_estate_calculations": [
  "calculation_name",
  "status",
  "main_strategy",
  "object_id"
 ],
 "calculation_scenarios": [
  "scenario_name",
  "status",
  "asking_price",
  "purchase_price",
  "calculation_id",
  "object_id"
 ],
 "calculation_outputs": [
  "total_investment",
  "bar_total_investment",
  "risk_score",
  "deal_score",
  "scenario_id"
 ],
 "risk_analysis": [
  "risk_category",
  "risk_level",
  "deadline",
  "scenario_id"
 ],
 "scenario_costs": [
  "description",
  "amount",
  "scenario_id"
 ],
 "acquisitie_targets": [
  "adres",
  "plaats",
  "status",
  "prioriteit",
  "volgende_actie_datum"
 ],
 "acquisitie_campagnes": [
  "naam",
  "status",
  "gebied",
  "startdatum"
 ],
 "vastgoedkansen": [
  "adres",
  "plaats",
  "type_vastgoed",
  "status",
  "prioriteit"
 ],
 "off_market_signalen": [
  "titel",
  "plaats",
  "adres",
  "type_signaal",
  "indicatieve_waarde"
 ],
 "eigenaren": [
  "naam",
  "bedrijfsnaam",
  "partij_type"
 ],
 "notification_events": [
  "title",
  "event_type",
  "created_at"
 ],
 "website_investor_intakes": [
  "form_title",
  "created_at",
  "source"
 ],
 "dashboard_aandacht_review": [
  "mode",
  "review_on",
  "object_id"
 ]
};

const joins={object_id:'objecten',relatie_id:'relaties',deal_id:'deals',object_pipeline_id:'object_pipeline',zoekprofiel_id:'zoekprofielen',scenario_id:'calculation_scenarios',calculation_id:'real_estate_calculations'};
export function planner(){
 return 'Je bent Bito AI. Vandaag in Nederland: '+new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Amsterdam'})+'. Antwoord uitsluitend JSON. Gebruik question en previous voor vervolgvragen. Voor een CRM-vraag geef {"queries":[{"table":"taken","filters":[["status","eq","open"]],"sort":"deadline","desc":false,"object":"Elsloo","relation":"Robin"}]}. Maximaal vier queries. Laat irrelevante velden weg. object en relation zijn optionele deelwoorden voor objectnaam/adres/plaats en bedrijfsnaam/contactpersoon, alleen bij gekoppelde tabellen met object_id of relatie_id of de tabel zelf. Filter uitsluitend bestaande velden, geen IDs. Operatoren eq,neq,contains,lt,lte,gt,gte. Datums ISO. Geen fictieve filters. Voor open taken sluit afgerond en geannuleerd uit. Voor hoge prioriteit gebruik hoog. Alleen voor een zelfstandige tekstvraag zonder CRM geef {"answer":"Nederlands antwoord"}. Bij onvoldoende informatie of niet ondersteunde actie vraag gericht door via answer. Verzin geen feiten of uitgevoerde acties. Geen SQL. Bronnen: '+JSON.stringify(sources);
}
const fmt=v=>String(v).replaceAll('_',' ').slice(0,320);
const label=r=>[r.adres||r.objectnaam||r.bedrijfsnaam||r.contactpersoon,r.plaats].filter(Boolean).join(', ');
async function search(client,table,term){
 if(typeof term!=='string'||!term.trim()||term.length>100)throw Error();
 const keys=table==='objecten'?['adres','plaats','objectnaam']:['bedrijfsnaam','contactpersoon'];
 const ids=new Set();
 for(const k of keys){
 const {data,error,count}=await client.from(table).select('id',{count:'exact'}).is('soft_deleted_at',null).ilike(k,'%'+term.replace(/[%_\\*]/g,' ')+'%').limit(80);
 if(error||count!==data.length)throw Error();
 data.forEach(r=>ids.add(r.id));
 }
 return [...ids];
}
export async function lookup(client,p){
 if(!p||typeof p.table!=='string'||!Object.hasOwn(sources,p.table))throw Error();
 const fields=sources[p.table];
 let q=client.from(p.table).select(fields.join(','),{count:'exact'});
 if(fields.includes('soft_deleted_at'))q=q.is('soft_deleted_at',null);
 const filters=p.filters??[];
 if(!Array.isArray(filters)||filters.length>10)throw Error();
 if(p.table==='objecten'&&!filters.some(f=>f[0]==='is_archived'))q=q.or('is_archived.is.null,is_archived.eq.false');
 const info=[];
 for(const [key,op,value] of filters){
 if(!fields.includes(key)||key.endsWith('_id')||!['eq','neq','contains','lt','lte','gt','gte'].includes(op)||!['string','number','boolean'].includes(typeof value)||String(value).length>120)throw Error();
 q=op==='contains'?q.ilike(key,'%'+String(value).replace(/[%_*\\]/g,' ')+'%'):q[op](key,value);
 info.push(fmt(key)+' '+({eq:'=',neq:'≠',contains:'bevat',lt:'<',gt:'>',lte:'≤',gte:'≥'})[op]+' '+fmt(value));
 }
 for(const [key,table,term] of [['object_id','objecten',p.object],['relatie_id','relaties',p.relation]]){
 if(!term)continue;
 if(!fields.includes(key)&&p.table!==table)throw Error();
 const ids=await search(client,table,term);
 if(!ids.length)return 'Geen '+table+' gevonden voor '+term+'.';
 q=q.in(p.table===table?'id':key,ids);info.push(term);
 }
 if(p.sort){if(!fields.includes(p.sort))throw Error();q=q.order(p.sort,{ascending:p.desc!==true,nullsFirst:false});}
 const {data,error,count}=await q.limit(30);
 if(error||!Array.isArray(data)||!Number.isInteger(count))throw Error();
 const names=new Map();
 for(const key of ['object_id','relatie_id']){
 const ids=[...new Set(data.map(r=>r[key]).filter(Boolean))];
 if(!ids.length)continue;
 const res=await client.from(joins[key]).select(key==='object_id'?'id,adres,objectnaam,plaats':'id,bedrijfsnaam,contactpersoon').is('soft_deleted_at',null).in('id',ids);
 for(const r of res.data??[])names.set(r.id,label(r));
 }
 const lines=data.map(r=>'• '+fields.flatMap(k=>{
 const v=r[k];if(v==null||v===''||k==='soft_deleted_at')return [];
 if(k.endsWith('_id'))return names.get(v)?[names.get(v)]:[];
 return [fmt(k)+' = '+(typeof v==='number'?v.toLocaleString('nl-NL'):fmt(v))];
 }).join(' · ').slice(0,850));
 return 'CRM · '+fmt(p.table)+(info.length?' · '+info.join(', '):'')+' · '+count+' gevonden'+(count>30?' (eerste 30)':'')+'\n'+lines.join('\n');
}
export async function renderPlan(client,text){
 try{
 const plan=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));
 if(typeof plan.answer==='string'&&plan.answer.trim()&&!plan.queries?.length)return plan.answer;
 if(!Array.isArray(plan.queries)||!plan.queries.length||plan.queries.length>4)throw Error();
 const results=[];
 for(const p of plan.queries){
 try{results.push(await lookup(client,p));}catch{results.push('Deze selectie kon ik niet betrouwbaar ophalen. Verfijn de vraag of controleer je toegangsrechten.');}
 }
 return results.join('\n\n').slice(0,30000);
 }catch{return 'Ik kon deze vraag niet veilig omzetten naar een CRM-zoekopdracht. Benoem het dossier of onderdeel en de gewenste selectie.';}
}
