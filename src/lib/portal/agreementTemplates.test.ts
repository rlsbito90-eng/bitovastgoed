import {describe,it,expect} from 'vitest';
import {approveTemplate,validateClauseSelection,type TemplateDraft,type TemplateReview} from './agreementTemplates';
const draft:TemplateDraft={key:'platform_nda_nl',kind:'platform_nda',language:'nl',title:'Algemene geheimhoudingsovereenkomst',text:'Synthetic terms',revision:2};
const review:TemplateReview={...draft,reviewedBy:'reviewer',reviewReference:'synthetic review',reviewedAt:'2026-11-29T10:00:00Z'};
const input={draft,expectedRevision:2,review,previousVersion:1,actor:'admin',authorized:true,now:'2026-11-29T12:00:00Z'};
describe('central agreement templates',()=>{
 it('creates a separate immutable approved version without modifying draft',()=>{
  const result=approveTemplate(input);expect(result.version).toBe(2);expect(Object.isFrozen(result)).toBe(true);
  expect(approveTemplate({...input,draft:{...draft,text:'New text',revision:3},expectedRevision:3,review:{...review,text:'New text',revision:3},previousVersion:2}).version).toBe(3);
  expect(result.text).toBe('Synthetic terms');
 });
 it('requires authorization, current revision and exact reviewed content',()=>{
  expect(()=>approveTemplate({...input,authorized:false})).toThrow('internal_actor_required');
  expect(()=>approveTemplate({...input,expectedRevision:1})).toThrow('template_revision_conflict');
  expect(()=>approveTemplate({...input,review:null})).toThrow('template_review_required');
  expect(()=>approveTemplate({...input,draft:{...draft,text:'Changed'}})).toThrow('template_review_required');
  expect(()=>approveTemplate({...input,draft:{...draft,title:'Changed'}})).toThrow('template_review_required');
  expect(()=>approveTemplate({...input,review:{...review,reviewedAt:'2026-11-30T00:00:00Z'}})).toThrow('template_review_required');
 });
 it('defaults to no supplemental clauses and validates selected parameters',()=>{
  expect(validateClauseSelection([])).toEqual([]);
  expect(validateClauseSelection([{key:'c01'},{key:'c06',value:'5'}])).toHaveLength(2);
  expect(()=>validateClauseSelection([{key:'c03'}])).toThrow('clause_parameter_required');
  expect(()=>validateClauseSelection([{key:'c08',value:'  '}])).toThrow('clause_parameter_required');
  expect(()=>validateClauseSelection([{key:'c06',value:'0'}])).toThrow('invalid_confidentiality_duration');
  expect(()=>validateClauseSelection([{key:'c01'},{key:'c01'}])).toThrow('invalid_clause_selection');
  expect(()=>validateClauseSelection([{key:'c02',value:'unexpected'}])).toThrow('unexpected_clause_parameter');
 });
});
