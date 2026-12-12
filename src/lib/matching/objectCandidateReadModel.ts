// V84.3A review candidate, extracted from the pinned Bito web CRM.
// Install only in an isolated web checkout at src/lib/matching/objectCandidateReadModel.ts.
// No DB calls, UI dependencies, writes, scores, or invented buyer identities.
import type { ObjectVastgoed } from '@/data/mock-data';
import type { Rendementscriterium } from '@/hooks/useRelatieMatchingData';
import type { ObjectBesluiten } from '@/hooks/useObjectMatchBesluiten';
import {projectR2WeightedReview,compareR2WeightedReview} from './matchingR2WeightedReview';
import {compareWeightedR2,type R2RankingSettings} from './matchingR2RankingSettings';
import { bepaalMatchBewijskwaliteit, vergelijkMatchBewijs } from './matchBewijskwaliteit';
import { beoordeelObjectRendement } from './rendementsOordeel';
import { bepaalVoorstelPrioriteit, rangVoorstelPrioriteit } from './voorstelPrioriteit';
import { sorteerVoorstellenOpBesluit } from './relatieObjectBesluiten';
import { maakKandidaatVoorstellen, type CrmMandaatInput, type CrmObjectInput, type CrmRelatieInput, type ProfielRoute } from './rolMandaatAdapter';

export interface ObjectCandidateReadInput {
  object: CrmObjectInput & Pick<ObjectVastgoed,'brutoAanvangsrendement'|'nettoAanvangsrendement'|'huurinkomsten'>;
  relaties: readonly CrmRelatieInput[];
  zoekprofielen: readonly CrmMandaatInput[];
  reedsGekoppeld: ReadonlySet<string>;
  besluiten: ObjectBesluiten;
  rankingSettings?:R2RankingSettings;
  excludedSellerRelations?:ReadonlySet<string>; // Derived server-side from authorized object/contact links.
  weightedReview?:true; // Explicit opt-in; preview only.
}

/** Exact extracted ranking from KandidaatVoorstellenR2, no policy changes.
 * Caller must provide complete authorized snapshot, risk preferences,
 * contact names/emails for supplier exclusion, and structured yield criteria.
 * Not itself an authorization or mutation boundary. */
export function berekenObjectKandidaatReadModel(props:ObjectCandidateReadInput,perRelatie:ReadonlyMap<string,readonly Rendementscriterium[]>) {
    const compare=(a:ReturnType<typeof bepaalMatchBewijskwaliteit>,b:ReturnType<typeof bepaalMatchBewijskwaliteit>)=>props.rankingSettings?compareWeightedR2(a,b,props.rankingSettings):vergelijkMatchBewijs(a,b);
    const compareRoutes=(a:{kwaliteit:ReturnType<typeof bepaalMatchBewijskwaliteit>;route:ProfielRoute},b:{kwaliteit:ReturnType<typeof bepaalMatchBewijskwaliteit>;route:ProfielRoute})=>props.weightedReview?compareR2WeightedReview(projectR2WeightedReview(a.kwaliteit,a.route),projectR2WeightedReview(b.kwaliteit,b.route))||compare(a.kwaliteit,b.kwaliteit):compare(a.kwaliteit,b.kwaliteit);
    const beoordeel=(relatieId:string,route:ProfielRoute)=>{
      const rendement=beoordeelObjectRendement(props.object,perRelatie.get(relatieId)??[],route.zoekprofielId);
      return {route,rendement,prioriteit:bepaalVoorstelPrioriteit(route,rendement,props.object),kwaliteit:bepaalMatchBewijskwaliteit(route,rendement)};
    };
    const excluded=props.excludedSellerRelations;
    const berekend=maakKandidaatVoorstellen(props.object,props.relaties,props.zoekprofielen,
      {reedsGekoppeld:props.reedsGekoppeld,toonAfwijkende:true});
    const handmatigeBesluiten=Object.entries(props.besluiten).map(([relatieId,b])=>({
      relatieId,status:b.status,
    }));
    return sorteerVoorstellenOpBesluit(berekend,handmatigeBesluiten,props.reedsGekoppeld)
      .flatMap(p=>{
        if(excluded?.has(p.relatieId))return [];
        const allowedRoutes=p.alleRoutes.filter(r=>!r.koperRelatieId||!excluded?.has(r.koperRelatieId));
        if(!allowedRoutes.length)return [];
        // De onderbouwde zoekroute heeft voorrang boven alleen een ruwe kwalificatie.
        const routes=allowedRoutes.map(r=>beoordeel(p.relatieId,r)).sort((a,b)=>
          rangVoorstelPrioriteit(b.prioriteit)-rangVoorstelPrioriteit(a.prioriteit)||compareRoutes(a,b));
        const beste=routes[0];
        return [{...p,alleRoutes:allowedRoutes,besteRoute:beste.route,rendement:beste.rendement,prioriteit:beste.prioriteit,kwaliteit:beste.kwaliteit,financieleRoutes:routes,aandachtNodig:beste.route.kwalificatie!=='passend'}];
      }).sort((a,b)=>{
        const voorkeur=Number(props.besluiten[b.relatieId]?.status==='interessant')-
          Number(props.besluiten[a.relatieId]?.status==='interessant');
        if(voorkeur)return voorkeur;
        return rangVoorstelPrioriteit(b.prioriteit)-rangVoorstelPrioriteit(a.prioriteit)||compareRoutes({kwaliteit:a.kwaliteit,route:a.besteRoute},{kwaliteit:b.kwaliteit,route:b.besteRoute});
      });
}


/** Read-only assessment of a deliberately selected relation. Use the same
 * canonical evidence, financial judgment and route ordering as suggestions.
 * Existing pipeline/rejection status is reported separately from profile fit;
 * this calculation NEVER authorizes a link, reactivation or outreach.
 * Caller must provide the full fresh authorized source, including all related
 * identity context; do not reconstruct it from mobile input or notes. */
export function beoordeelHandmatigGeselecteerdeRelatie(
 props:ObjectCandidateReadInput,
 perRelatie:ReadonlyMap<string,readonly Rendementscriterium[]>,
 relatieId:string,
) {
 const relatie=props.relaties.find(r=>r.id===relatieId);
 const reedsGekoppeld=props.reedsGekoppeld.has(relatieId);
 const besluit=props.besluiten[relatieId]?.status??null;
 if(!relatie||relatie.softDeletedAt)return {status:'niet_beschikbaar' as const,reedsGekoppeld,besluit,beoordeling:null};
 // Only for the diagnostic: history remains intact in the original source.
 // All supplier, object and route eligibility checks remain canonical.
 const gekoppeld=new Set(props.reedsGekoppeld);gekoppeld.delete(relatieId);
 const besluiten={...props.besluiten};delete besluiten[relatieId];
 const beoordeling=berekenObjectKandidaatReadModel({...props,reedsGekoppeld:gekoppeld,besluiten},perRelatie)
   .find(r=>r.relatieId===relatieId)??null;
 return {status:beoordeling?'beoordeeld' as const:'geen_beoordeelbare_route' as const,reedsGekoppeld,besluit,beoordeling};
}
