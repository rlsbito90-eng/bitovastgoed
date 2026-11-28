import { describe,it,expect } from 'vitest';
import { bereidPublicatieVoor,projecteerBeslotenPropositie,projecteerOpenbareTeaser,type PublicatieConcept } from './publicatieSnapshot';
const concept:PublicatieConcept={
  id:'public-a',objectId:'internal-object',revision:2,status:'concept',niveau:'besloten',
  inhoud:{titel:'Bedrijfsruimte',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Geselecteerd aanbod',vraagprijs:500000,jaarhuur:null,oppervlakte:null,verhuursituatie:null,strategie:null},
  teaser:null,relatieMachtigingen:[],accountMachtigingen:[],verkoperToestemmingVersie:'consent-1'
};
const input={actor:{id:'admin',rollen:['admin']},concept,expectedRevision:2,actueleToestemmingVersie:'consent-1',objectBeschikbaar:true,teaserGoedgekeurd:false,nu:'2026-11-29T12:00:00Z'};
describe('publicatie snapshot',()=>{
  it('requires current consent, authorized actor, revision and availability',()=>{
    expect(bereidPublicatieVoor({...input,actueleToestemmingVersie:'other'})).toEqual({ok:false,reden:'geen_toestemming'});
    expect(bereidPublicatieVoor({...input,actor:{id:'external',rollen:['portal']}})).toEqual({ok:false,reden:'geen_bevoegdheid'});
    expect(bereidPublicatieVoor({...input,expectedRevision:1})).toEqual({ok:false,reden:'versieconflict'});
    expect(bereidPublicatieVoor({...input,objectBeschikbaar:false})).toEqual({ok:false,reden:'object_niet_beschikbaar'});
  });
  it('keeps unknown amounts null and strips internal fields even if present on input',()=>{
    const dirty={...concept,internalNotes:'secret',inhoud:{...concept.inhoud,address:'secret'}};
    const result=bereidPublicatieVoor({...input,concept:dirty});
    expect(result.ok).toBe(true);
    if(!result.ok)return;
    const output=projecteerBeslotenPropositie(result.snapshot);
    expect(output).toEqual({id:'public-a',revision:3,...concept.inhoud});
    expect(projecteerOpenbareTeaser(result.snapshot)).toBeNull();
    expect(result.snapshot).not.toHaveProperty('internalNotes');
  });
  it('requires explicitly selected recipients for narrow access',()=>{
    expect(bereidPublicatieVoor({...input,concept:{...concept,niveau:'geselecteerd'}})).toEqual({ok:false,reden:'ontbrekende_machtiging'});
    expect(bereidPublicatieVoor({...input,concept:{...concept,niveau:'vertrouwelijk',relatieMachtigingen:['r']}})).toEqual({ok:false,reden:'ontbrekende_machtiging'});
    const result=bereidPublicatieVoor({...input,concept:{...concept,niveau:'geselecteerd',relatieMachtigingen:['r','r'],accountMachtigingen:['a']}});
    expect(result.ok&&result.snapshot.relatieMachtigingen).toEqual(['r']);
    expect(result.ok&&result.snapshot.accountMachtigingen).toEqual([]);
  });
  it('requires a distinct manually approved public teaser without financial fields',()=>{
    const open={...concept,niveau:'openbaar' as const,teaser:{titel:'Commercieel vastgoed',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Op aanvraag',vraagprijs:500000}};
    expect(bereidPublicatieVoor({...input,concept:open})).toEqual({ok:false,reden:'teaser_niet_vrijgegeven'});
    const result=bereidPublicatieVoor({...input,concept:open,teaserGoedgekeurd:true});
    expect(result.ok&&projecteerOpenbareTeaser(result.snapshot)).toEqual({id:'public-a',titel:'Commercieel vastgoed',regio:'Brabant',vastgoedtype:'Bedrijfspand',samenvatting:'Op aanvraag'});
  });
  it('blocks invalid amounts and archive publishing',()=>{
    expect(bereidPublicatieVoor({...input,concept:{...concept,inhoud:{...concept.inhoud,vraagprijs:NaN}}})).toEqual({ok:false,reden:'onvolledige_inhoud'});
    expect(bereidPublicatieVoor({...input,concept:{...concept,status:'gearchiveerd'}})).toEqual({ok:false,reden:'ongeldige_status'});
  });
});
