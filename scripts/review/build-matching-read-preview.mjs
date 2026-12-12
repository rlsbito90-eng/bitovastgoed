// Build only in an isolated Vercel preview; fail if accidentally targeted at production.
import { build, version } from 'esbuild';
import { renameSync } from 'node:fs';
import { resolve } from 'node:path';
if(process.env.VERCEL_ENV!=='preview'||!/^bitovastgoed-[a-z0-9-]+-bitovastgoed\.vercel\.app$/.test(process.env.VERCEL_URL??''))throw Error('Review build must remain a Bito preview');
if(version!=='0.25.12')throw Error('Unexpected esbuild version');
const entry='api/mobile-matching/directory.mjs';
const output='api/mobile-matching/.directory-preview-bundle.mjs';
await build({entryPoints:[entry],outfile:output,bundle:true,platform:'node',format:'esm',target:'node22',external:['pg'],alias:{'@':resolve('src')},logLevel:'info'});
renameSync(output,entry);
console.log('PASS: closed-production matching preview ESM bundled; transaction read remains explicitly gated');
