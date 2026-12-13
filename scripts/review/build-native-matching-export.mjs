// Local reviewed checkout only: bundle the canonical web engine for native staging.
// No network or deploy; output stays outside source control.
import { build, version } from 'esbuild';
import { resolve } from 'node:path';
if(version!=='0.25.12')throw Error('Unexpected esbuild version');
const out=process.argv[2];if(!out||!out.endsWith('.mjs'))throw Error('Explicit .mjs output required');
await build({entryPoints:['src/lib/matching/matchingNativeScopedRead.ts'],outfile:resolve(out),bundle:true,platform:'node',format:'esm',target:'node22',alias:{'@':resolve('src')},logLevel:'info'});
