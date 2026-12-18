import { describe,it,expect,vi,afterEach } from 'vitest';
import { render,screen,cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';

const state=vi.hoisted(()=>({flag:true,actor:'admin-1',admin:true,sessionActor:'admin-1',token:'test.jwt.signature',loading:false}));
vi.mock('@/lib/bitoAi/feature',()=>({
  get BITO_AI_V1_ENABLED(){return state.flag;},
}));
vi.mock('@/hooks/useAuth',()=>({useAuth:()=>({user:state.actor?{id:state.actor}:null,
  session:state.token?{access_token:state.token,user:{id:state.sessionActor}}:null,isAdmin:state.admin,loading:state.loading})}));
vi.mock('@/components/bito-ai/BitoAiWorkspace',()=>({default:()=> <div data-testid="workspace">Werkruimte</div>}));
import BitoAiPage from '@/pages/BitoAiPage';

afterEach(()=>{cleanup();Object.assign(state,{flag:true,actor:'admin-1',admin:true,sessionActor:'admin-1',token:'test.jwt.signature',loading:false});});
describe('Bito AI release and authority guard',()=>{
  it('renders only the matching admin session',()=>{
    render(<BitoAiPage/>);expect(screen.getByTestId('workspace')).toBeInTheDocument();
  });
  for(const [label,change] of Object.entries({
    'feature disabled':{flag:false}, 'employee':{admin:false}, 'no login':{actor:''},
    'session mismatch':{sessionActor:'different'}, 'missing token':{token:''}, 'auth loading':{loading:true},
  }))it('does not mount workspace: '+label,()=>{
    Object.assign(state,change);render(<BitoAiPage/>);expect(screen.queryByTestId('workspace')).not.toBeInTheDocument();
  });
  it('lazy route and shared desktop/mobile menu are protected by release flag and admin guard',()=>{
    const route=readFileSync('src/CrmProtectedApp.tsx','utf8');
    const nav=readFileSync('src/components/AppLayout.tsx','utf8');
    const flag=readFileSync('src/lib/bitoAi/feature.ts','utf8');
    expect(route).toContain('BITO_AI_V1_ENABLED && <Route path={BITO_AI_PATH} element={<ProtectedRoute vereistAdmin>');
    expect(nav).toContain('adminOnly: true');
    expect(nav).toContain('navItems.filter(item => !item.adminOnly || isAdmin)');
    expect(nav.match(/menuItems\.map\(/g)).toHaveLength(2);
    expect(nav).toContain('...visibleNavItems.slice(0,connectIndex)');
    expect(nav).toContain('...visibleNavItems.slice(connectIndex)]:visibleNavItems');
    expect(flag).toContain("import.meta.env.VITE_BITO_AI_V1 === 'true' && !IS_OFFLINE_PREVIEW");
  });
});
