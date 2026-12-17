import {createHash} from 'node:crypto';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { leesPortalBrowserConfig } from './src/lib/portal/portalConfig';

const root=path.resolve(__dirname);
const publicRoot=path.join(root,'portal');
/** Fail the public build when internal application modules enter its runtime graph.
 * Type-only imports are erased; this guard checks emitted JavaScript modules. */
function connectBoundary():Plugin{
 return {
  name:'bito-connect-boundary',
  generateBundle(_options,bundle){
   // Advisory snapshot 2026-12-17: block audited vulnerable package names
   // in the actual emitted external client, independent of npm dev flags.
   const reviewedPackages=["@hono/node-server","@humanfs/node","@lovable.dev/mcp-js","@modelcontextprotocol/sdk","@tailwindcss/typography","@tootallnate/once","@typescript-eslint/eslint-plugin","@typescript-eslint/parser","@typescript-eslint/type-utils","@typescript-eslint/typescript-estree","@typescript-eslint/utils","@vitest/mocker","baseline-browser-mapping","brace-expansion","browserslist","esbuild","flatted","form-data","js-yaml","minimatch","postcss-selector-parser","semver","typescript-eslint","vitest","ws"];
   const emittedModules=Object.values(bundle).flatMap(output=>output.type==='chunk'?Object.entries(output.modules).filter(([,m])=>m.renderedLength>0).map(([id])=>id.replaceAll('\\','/')):[]);
   const matches=reviewedPackages.filter(name=>emittedModules.some(id=>id.includes('/node_modules/'+name+'/')));
   if(matches.length)this.error('Unreviewed advisory package in external browser output: '+matches.join(', '));
   console.log('PASS: external browser output excludes all 25 advisory package names');
   for(const output of Object.values(bundle)){
    if(output.type!=='chunk')continue;
    for(const id of Object.keys(output.modules)){
     const clean=id.replace(/^\0/,'').split('?')[0];
     const relative=path.relative(root,clean).replaceAll('\\','/');
     if(relative.startsWith('src/')||relative.startsWith('portal-server/'))
      this.error('Bito Connect build contains an internal runtime module');
    }
   }
  },
 };
}
// No generic VITE_* exposure. Internal project comparison happens here, never
// in browser code. Only the projected external auth URL and publishable key
// are supplied to the browser; no source maps, CRM assets or public directory.
export default defineConfig(({mode})=>{
 const env={...loadEnv(mode,root,''),...process.env};
 if(Object.keys(env).some(k=>k.startsWith('BITO_CONNECT_NO_AUTO_EXPOSURE_')))
  throw new Error('Unexpected public environment prefix');
 const config=leesPortalBrowserConfig(env);
 if(env.VITE_PORTAL_ENABLED==='true'&&!config)throw new Error('Invalid external authentication configuration');
 if(config?.pilotLegal&&Object.values(config.pilotLegal).some(d=>createHash('sha256').update(d.text,'utf8').digest('hex')!==d.hash))throw Error('Pilot legal snapshot hash mismatch');
 return {
  root:publicRoot,
  envDir:root,
  envPrefix:'BITO_CONNECT_NO_AUTO_EXPOSURE_',
  define:{__BITO_CONNECT_CONFIG__:JSON.stringify(config)},
  publicDir:false,
  plugins:[react(),connectBoundary()],
  build:{outDir:path.resolve(root,'dist-portal'),emptyOutDir:true,sourcemap:false},
  server:{port:8081,strictPort:true},
 };
});
