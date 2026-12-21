import { describe, expect, it } from 'vitest';
import { PIPELINE_FASES } from '@/data/mock-data';
import { OBJECT_LANES,CANDIDATE_LANES,projectCandidate,projectObject, buyerEvidence, lanesForScope, scopeForLane, describeMove, type OfferEvidence, type EvidenceSource } from './commercialPipelineV2';
const parent={id:'obj',status:'beschikbaar',pipelineStageId:'stage'};
const candidate={id:'can',objectId:'obj',relatieId:'buyer',pipelineFase:'indicatieve_bieding'};
const stage=(slug:string,flags={isWon:false,isLost:false})=>({id:'stage',slug,...flags});
const offer=(patch:Partial<OfferEvidence>={}):OfferEvidence=>({id:'bid',objectId:'obj',relatieId:'buyer',objectPipelineId:'can',bodKarakter:'indicatief',offerType:'indicatief',richting:'van_koper',status:'ontvangen',...patch});
const ev=(...offers:OfferEvidence[]):EvidenceSource=>({complete:true,offers});
const empty=ev();
describe('Pipeline V2 contract',()=>{
  it('exactly eight operational columns each; separate work queues',()=>{
    expect(OBJECT_LANES).toHaveLength(8); expect(CANDIDATE_LANES).toHaveLength(8);
    expect(lanesForScope('object','review').map(l=>l.id)).toEqual(['unassigned','review']);
    expect(lanesForScope('candidate','history').map(l=>l.id)).toEqual(['won','lost','archived']);
    expect(lanesForScope('object','hold')).toEqual([{id:'hold',label:'On hold'}]);
  });
  it('numbers fixed active steps in both pipelines without numbering exception lanes',()=>{
    expect(lanesForScope('object','active').map(l=>l.label)).toEqual(OBJECT_LANES.map((l,i)=>`${i+1}. ${l.label}`));
    expect(lanesForScope('candidate','active').map(l=>l.label)).toEqual(CANDIDATE_LANES.map((l,i)=>`${i+1}. ${l.label}`));
    expect(lanesForScope('candidate','history').map(l=>l.label)).toEqual(['Afgerond','Afgevallen','Gearchiveerd']);
  });
  const expectedObject:Record<string,string>={lead:'intake',gekwalificeerd:'intake',in_voorbereiding:'intake',in_verkoop:'matching',kandidaten_benaderd:'matching',nda_dataroom:'information',bezichtigingen:'indication_viewing',biedingen_ontvangen:'bidding',onderhandeling:'bidding',preferred_bidder:'intent_dd',loi:'intent_dd',due_diligence:'intent_dd',koopovereenkomst:'agreement',closing:'notary',afgerond:'won',afgevallen:'lost'};
  it.each(Object.entries(expectedObject))('maps object %s to %s without rewriting legacy', (slug,lane)=>{
    expect(projectObject(parent,stage(slug),ev(offer({bodKarakter:'formeel',offerType:'openingsbod'})))).toEqual({lane,legacy:slug});
  });
  const expectedCandidate:Record<string,string>={match_gevonden:'match',teaser_verstuurd:'contacted',interesse_ontvangen:'information',nda_verstuurd:'information',nda_getekend:'information',informatie_gedeeld:'information',indicatieve_bieding:'indication',bezichtiging_gepland:'viewing',bezichtiging_geweest:'viewing',onderhandeling:'bidding',loi_ontvangen:'intent_dd',due_diligence:'intent_dd',koopovereenkomst_concept:'transaction',koopovereenkomst_getekend:'transaction',transport_closing:'transaction',afgerond:'won',afgevallen:'lost'};
  it('covers every actual candidate enum; unknowns stay reviewable',()=>{
    expect(Object.keys(expectedCandidate).sort()).toEqual(PIPELINE_FASES.map(f=>f.key).sort());
    for(const f of PIPELINE_FASES) expect(projectCandidate({...candidate,pipelineFase:f.key},parent,ev(offer()))).toEqual({lane:expectedCandidate[f.key],legacy:f.key});
    expect(projectCandidate({...candidate,pipelineFase:'new_future_value'},parent,empty)?.lane).toBe('review');
    expect(projectObject(parent,stage('toString'),empty)?.lane).toBe('review');
    expect(projectCandidate({...candidate,pipelineFase:'toString'},parent,empty)?.lane).toBe('review');
  });
  it('identifies indication before any viewing, with no viewing fact invented',()=>{
    expect(projectCandidate(candidate,parent,ev(offer()))).toEqual({lane:'indication',legacy:'indicatieve_bieding'});
    expect(projectObject(parent,stage('biedingen_ontvangen'),ev(offer()))).toEqual({lane:'indication_viewing',legacy:'biedingen_ontvangen'});
    expect(projectObject(parent,stage('onderhandeling'),ev(offer()))?.lane).toBe('review');
  });
  it('routes ambiguous historical candidate bid records to review',()=>{
    const examples=[empty,ev(offer({bodKarakter:'formeel',offerType:'openingsbod'})),ev(offer({bodKarakter:null,offerType:'mondeling'})),
      ev(offer({objectPipelineId:null})),ev(offer({objectPipelineId:'other'})),ev(offer({relatieId:'other'})),ev(offer({objectId:'other'})),ev(offer({status:'concept'})),ev(offer({status:'afgewezen'})),ev(offer({richting:'intern'})),
      ev(offer({richting:'van_verkoper'})),ev(offer({status:'geaccepteerd'})),{complete:false,offers:[offer()]},ev(offer(),offer({id:'b2',counterOfferToId:'bid'}))];
    for(const source of examples) expect(projectCandidate(candidate,parent,source)?.lane).toBe('review');
  });
  it('recognises legacy indicative type only when explicit character is absent, never assumes formal from other offer types',()=>{
    expect(buyerEvidence(ev(offer({bodKarakter:null})),parent.id)).toBe('indicative');
    expect(buyerEvidence(ev(offer({bodKarakter:null,offerType:'schriftelijk'})),parent.id)).toBe('conflict');
    expect(buyerEvidence(ev(offer({bodKarakter:'formeel'})),parent.id)).toBe('conflict');
    expect(buyerEvidence(ev(offer({bodKarakter:'indicatief',offerType:'schriftelijk'})),parent.id)).toBe('indicative');
    expect(buyerEvidence(ev(offer({bodKarakter:'formeel',offerType:'openingsbod'})),parent.id)).toBe('formal');
    expect(projectObject(parent,stage('biedingen_ontvangen'),ev(offer(),offer({id:'seller',richting:'van_verkoper'})))?.lane).toBe('review');
  });
  it('archive, hold, terminal, missing and soft deleted rows are isolated without changing source phase',()=>{
    expect(projectObject({...parent,isArchived:true},stage('lead'),empty)).toEqual({lane:'archived',legacy:'lead'});
    expect(projectCandidate(candidate,{...parent,isArchived:true},empty)).toEqual({lane:'archived',legacy:'indicatieve_bieding'});
    expect(projectObject({...parent,softDeletedAt:'2026-01-01'},stage('lead'),empty)).toBeNull();
    expect(projectCandidate(candidate,{...parent,softDeletedAt:'2026-01-01'},empty)).toBeNull();
    expect(projectCandidate(candidate,undefined,empty)?.lane).toBe('review');
    expect(projectObject({...parent,pipelineStageId:null},undefined,empty)?.lane).toBe('unassigned');
    expect(projectObject({...parent,status:'on_hold'},stage('lead'),empty)?.lane).toBe('hold');
    expect(projectCandidate(candidate,{...parent,status:'on_hold'},empty)?.lane).toBe('hold');
    expect(projectObject({...parent,status:'ingetrokken'},stage('lead'),empty)?.lane).toBe('review');
    expect(projectObject({...parent,status:'verkocht'},stage('lead'),empty)?.lane).toBe('review');
    expect(projectObject({...parent,status:'verkocht'},stage('closing'),empty)?.lane).toBe('notary');
    expect(projectObject(parent,stage('afgevallen',{isWon:true,isLost:false}),empty)?.lane).toBe('review');
    expect(scopeForLane('archived')).toBe('history');
    expect(scopeForLane('review')).toBe('review');
  });
  it('never invents milestones or enables a write from a grouped lane',()=>{
    for(const target of [...OBJECT_LANES,...lanesForScope('object','history')])
      expect(describeMove('object',projectObject(parent,stage('lead'),empty),target.id).allowed).toBe(false);
    expect(describeMove('candidate',projectCandidate(candidate,parent,ev(offer())),'transaction').allowed).toBe(false);
    expect(describeMove('candidate',projectCandidate(candidate,{...parent,isArchived:true},empty),'match').allowed).toBe(false);
  });
});
