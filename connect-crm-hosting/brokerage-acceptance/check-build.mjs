import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const dir=resolve('connect-crm-hosting/brokerage-acceptance/dist');
assert.match(await readFile(resolve(dir,'index.html'),'utf8'),/id="root"/);
const scan=async path=>{for(const e of await readdir(path,{withFileTypes:true})){const p=resolve(path,e.name);if(e.isDirectory())await scan(p);else if(e.name.endsWith('.js')||e.name.endsWith('.css')||e.name.endsWith('.html')){const b=await readFile(p,'utf8');for(const denied of ['vyjocdlwfxrblusfngfq','qjidjzhqftohhfuqlsbj','sb_secret_','bito_portal_private.review_brokerage_append','BITO_CONNECT_INTERNAL_BROKERAGE_PASSWORDS','fonts.googleapis.com','fonts.gstatic.com'])assert.ok(!b.includes(denied),'Production dependency in synthetic bundle: '+denied);}}};
await scan(dir);
console.log('PASS: standalone fictional acceptance bundle without production credentials or SQL');
