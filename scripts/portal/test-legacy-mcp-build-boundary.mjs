import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadConfigFromFile} from 'vite';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.GITHUB_HEAD_REF,'feat/investeerdersportal-fundering');
const digest=async()=>createHash('sha256').update(await readFile('supabase/functions/mcp/index.ts')).digest('hex');
const original=await digest();
const previous=process.env.BITO_LEGACY_MCP_DEV_ENABLED;
try{
 for(const [command,mode,optIn] of [['build','production',undefined],['build','development','true'],['serve','development',undefined],['serve','production','true']]){
  if(optIn===undefined)delete process.env.BITO_LEGACY_MCP_DEV_ENABLED;
  else process.env.BITO_LEGACY_MCP_DEV_ENABLED=optIn;
  const loaded=await loadConfigFromFile({command,mode,isSsrBuild:false,isPreview:false},'vite.config.ts');
  assert.ok(loaded);
  const plugins=(await Promise.all(loaded.config.plugins??[])).flat(Infinity).filter(Boolean);
  assert.ok(plugins.length>0);
  assert.ok(plugins.every(p=>typeof p.name==='string'&&!/mcp/i.test(p.name)),'Legacy MCP plugin loaded outside opt-in development serving');
  assert.equal(await digest(),original);
 }
}finally{
 if(previous===undefined)delete process.env.BITO_LEGACY_MCP_DEV_ENABLED;
 else process.env.BITO_LEGACY_MCP_DEV_ENABLED=previous;
}
console.log('PASS: legacy MCP excluded from normal CRM builds and default development serving; generated Edge Function untouched');
