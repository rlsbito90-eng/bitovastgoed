import type { ComputedOutputs } from '@/lib/vastgoedrekenen/types';
import { buildScenarioReadiness } from '@/lib/vastgoedrekenen/readiness';
import type { Bieding } from '@/lib/biedingen/types';
import type { BiedboekTraject } from '@/lib/biedingen/offerBook';
import { BIEDING_STATUS_LABELS, BOD_KARAKTER_LABELS, BIEDING_TYPE_LABELS, BIEDING_RICHTING_LABELS, VOORBEHOUD_LABELS, KOSTEN_LABELS, EXTRA_VOORWAARDEN_LABELS } from '@/lib/biedingen/types';

function num(value:unknown):number|null {
  return typeof value==='number'&&Number.isFinite(value)?value:null;
}
function positive(value:unknown):number|null {const n=num(value);return n!==null&&n>0?n:null;}
function enumValue(value:unknown,keys:readonly string[]):string|null {
  return typeof value==='string'&&keys.includes(value)?value:null;
}
export function buildScenarioAnalysis(s:{asking_price?:number|null;purchase_price?:number|null},o:ComputedOutputs,dirty:boolean):string|null {
  if(!positive(s.asking_price)&&!positive(s.purchase_price)&&!positive(o.totalInvestment)&&!positive(o.grossSaleProceeds)&&!positive(o.correctedAnnualRent))return null;
  const readiness=buildScenarioReadiness(o);
  const data={
    status:dirty?'niet_opgeslagen_scenario':'opgeslagen_scenario',
    bedragen:'EUR', ratioEenheid:'procent',
    type:enumValue(o.assessmentType,['exploitatie','verkoop']),
    invoer:{vraagprijs:positive(s.asking_price),aankoopprijs:positive(s.purchase_price)},
    modelUitkomsten:{overdrachtsbelasting:num(o.totalTransferTax),verwervingskosten:num(o.totalAcquisitionCosts),projectkosten:num(o.totalCosts),investering:num(o.totalInvestment),huidigeJaarhuur:num(o.currentAnnualRent),markthuur:num(o.marketAnnualRent),gecorrigeerdeJaarhuur:num(o.correctedAnnualRent),noi:num(o.noi),barAankoop:num(o.barPurchasePrice),barInvestering:num(o.barTotalInvestment),narInvestering:num(o.narTotalInvestment),nettoVerkoopopbrengst:o.saleHasInput===true?num(o.netSaleProceeds):null,brutoVerkoopopbrengst:o.saleHasInput===true?num(o.grossSaleProceeds):null,nettomarge:o.saleHasInput===true?num(o.netMargin):null,roi:o.saleHasInput===true?num(o.roi):null,leidendeMaximaleKoopsom:positive(o.leadingMaxValue),grondslag:enumValue(o.leadingMaxBasis,['strategie','huur','verkoop']),grondslagOverschreven:o.leadingMaxBasisOverridden===true},
    controle:{gereedheid:readiness.status,controleCategorieen:readiness.items.map(i=>i.category),betrouwbaarheid:enumValue(o.inputReliability,['laag','middel','hoog']),risico:enumValue(o.riskScore,['laag','middel','hoog']),complexiteit:enumValue(o.complexityScore,['laag','middel','hoog','zeer_hoog']),dealscore:enumValue(o.dealScore,['A','B','C','reject'])}
  };
  return 'Beoordeel dit vastgoedrekenscenario. Geef commerciële haalbaarheid, belangrijkste risico’s, ontbrekende onderbouwing en concrete vervolgcontroles. Gebruik uitsluitend de getoonde modeluitkomsten; herbereken of verzin geen marktwaarden, huur, kosten of maximale koopsom. Nul kan een modeldefault zijn en is geen bewijs; null is onbekend. Onderscheid aannames van feiten. Geef geen definitief biedadvies bij indicatieve of onvolledige invoer. Dit is geen taxatie.\n'+JSON.stringify(data,null,2);
}
function bid(b:Bieding|null) {
  if(!b)return null;
  const currency=enumValue(b.currency,['EUR']);
  return {bedrag:currency?num(b.bedrag):null,valuta:currency,
    status:enumValue(b.status,Object.keys(BIEDING_STATUS_LABELS)),
    richting:enumValue(b.richting,Object.keys(BIEDING_RICHTING_LABELS)),
    type:enumValue(b.offerType,Object.keys(BIEDING_TYPE_LABELS)),
    karakter:enumValue(b.bodKarakter,Object.keys(BOD_KARAKTER_LABELS)),
    financiering:enumValue(b.financieringsvoorbehoud,Object.keys(VOORBEHOUD_LABELS)),
    dueDiligence:enumValue(b.ddVoorbehoud,Object.keys(VOORBEHOUD_LABELS)),
    kostenType:enumValue(b.kostenType,Object.keys(KOSTEN_LABELS)),
    extraVoorwaarden:(Array.isArray(b.extraVoorwaarden)?b.extraVoorwaarden:[]).slice(0,20).map(v=>({categorie:enumValue(v.type,Object.keys(EXTRA_VOORWAARDEN_LABELS)),karakter:enumValue(v.karakter,['onbekend','voorbehoud','transactiebepaling'])})),
    definitief:b.isFinalOffer===true,
    geldigheid:b.geldigTot&&/^\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?$/.test(b.geldigTot)?b.geldigTot.slice(0,10):null};
}
export function buildNegotiationAnalysis(t:BiedboekTraject,asking?:number|null):string|null {
  if(!t.isOpen||!t.laatste)return null;
  return 'Beoordeel de actuele onderhandeling: commerciële positie, voorwaarden, onduidelijkheden en eerstvolgende acties. De CRM-status is leidend. Historische voorstellen zijn niet automatisch geldig of aanvaard. Geen contact opnemen, wijzigingen, acceptatie, juridisch oordeel of veronderstelde marktwaarde. Vraagprijs in EUR; null is onbekend. Alleen gecodeerde geregistreerde gegevens.\n'+JSON.stringify({
    fase:enumValue(t.fase,['concept','wacht_op_verkoper','wacht_op_koper','geaccepteerd','afgewezen','ingetrokken','verlopen']),
    vraagprijs:positive(asking),laatsteStap:bid(t.laatste),laatsteKopersbod:bid(t.laatsteKopersbod),laatsteVerkopersvoorstel:bid(t.laatsteVerkopersvoorstel),
  },null,2);
}
