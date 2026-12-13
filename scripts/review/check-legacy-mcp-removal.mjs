import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const pkg=JSON.parse(readFileSync('package.json','utf8')),lock=JSON.parse(readFileSync('package-lock.json','utf8'));
const forbidden=/node_modules\/(?:@lovable\.dev\/mcp-js|@modelcontextprotocol\/sdk|@hono\/node-server)(?:\/|$)/;
for(const k of ['dependencies','devDependencies','optionalDependencies']){
 assert(!pkg[k]?.['@lovable.dev/mcp-js']);assert(!lock.packages[''][k]?.['@lovable.dev/mcp-js']);
}
assert(!Object.keys(lock.packages).some(k=>forbidden.test(k)));
assert(!readFileSync('vite.config.ts','utf8').includes('@lovable.dev/mcp-js'));
assert(!existsSync('src/lib/mcp/index.ts'));assert(!existsSync('bun.lock'));
assert(existsSync('supabase/functions/mcp/index.ts'));
console.log('BITO_LEGACY_MCP_REMOVAL verified; historical Edge Function excluded');
