import type { MatchReviewCandidate } from '@/lib/bitoAi/matchingContext';
export const candidate=(id='secret-id', label='Confidential Candidate Name'):MatchReviewCandidate=>({
  id,label,prioriteit:'controleren',shortlisted:true,
  route:{key:'secret-route-key',zoekprofielId:'secret-profile',bron:'zoekprofiel',naam:'Secret Profile Name',route:'directe_partij',
    kwalificatie:'te_verifieren',bevestiging:'te_verifieren',koperRelatieId:'secret-owner-id',redenVanRoute:'secret description',
    toelichting:{matcht:['Private address 99'],controleer:['Private contact email'],afwijkend:['Private budget'],voorwaarden:[{soort:'hard',tekst:'Sensitive condition'}]},
    criteriaStatus:{vastgoed:'passend',strategie:'niet_ingevuld',locatie:'controle',budget:'afwijkend'}},
  rendement:{status:'controle',uitleg:'Sensitive amount',hardKnockout:false},
  kwaliteit:{onderdelen:{vastgoed:'passend',strategie:'niet_ingevuld',locatie:'controle',budget:'afwijkend',rendement:'controle'},passend:1,afwijkend:1,beoordeeld:2,totaal:5,aansluiting:50},
});
