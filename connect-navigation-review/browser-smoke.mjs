import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,readFile,stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('./dist/',import.meta.url));
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  let file=resolve(root,'.'+path);
  if((file!==resolve(root)&&!file.startsWith(resolve(root)+sep))||path.startsWith('/api/')){res.writeHead(404);res.end();return}
  if(path==='/'||/^\/(connect|objecten|relaties)(\/|$)/.test(path))file=resolve(root,'index.html');
  if(!(await stat(file)).isFile())throw Error('not a file');
  const body=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Content-Security-Policy':csp,'Cache-Control':'no-store'});res.end(body);
 }catch{res.writeHead(404);res.end()}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
const base='http://127.0.0.1:'+server.address().port;
const dir='/tmp/connect-navigation-review';await mkdir(dir,{recursive:true});
const browser=await chromium.launch();
try{
 const deadline=Date.now()+120000;
 while(true){try{const r=await fetch(base,{redirect:'manual',signal:AbortSignal.timeout(10000)});if(r.ok&&(await r.text()).includes('Navigatie V2 review')){assert.match(r.headers.get('content-security-policy')??'',/connect-src 'none'/);break}}catch(e){if(Date.now()>deadline)throw e}if(Date.now()>deadline)throw Error('Review build not reachable');await new Promise(r=>setTimeout(r,5000))}
 for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport,deviceScaleFactor:1});
  const requests=[],errors=[];
  await context.route('**/*',route=>{const r=route.request();const u=new URL(r.url());if(u.origin!==base||u.pathname.startsWith('/api/')){requests.push(r.url().replace(/\?.*/,'?[redacted]'));return route.abort()}return route.continue()});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/connect');await page.getByRole('heading',{name:'Overzicht',exact:true}).waitFor();
  await page.screenshot({path:dir+'/'+name+'-overview.png'});
  const nav=page.getByRole('navigation',{name:'Connect werkruimtes'});
  assert.equal(await nav.getByRole('link').count(),8);
  await nav.getByRole('link',{name:'Publicaties',exact:true}).click();
  await page.getByPlaceholder('Titel, adres of plaats').fill('Voorbeeldobject B');
  await page.getByRole('button',{name:/Voorbeeldobject B/}).click();
  await page.getByRole('heading',{name:'Publicatiebeheer',exact:true}).waitFor();
  const id='55555555-5555-4555-8555-555555555555';assert.ok(page.url().includes('object='+id));
  await page.screenshot({path:dir+'/'+name+'-publication.png'});
  await nav.getByRole('link',{name:'Verkopersmandaten',exact:true}).click();await page.getByRole('heading',{name:'Verkopersmandaat',exact:true}).waitFor();assert.ok(page.url().includes('object='+id));
  await nav.getByRole('link',{name:'Commerciële reacties',exact:true}).click();await page.getByRole('heading',{name:'Commerciële reacties',exact:true,level:2}).waitFor();assert.ok(page.url().includes('object='+id));
  await nav.getByRole('link',{name:'Akkoorden',exact:true}).click();await page.getByRole('heading',{name:'Akkoordhistorie object',exact:true}).waitFor();
  await page.getByRole('link',{name:'Per relatie',exact:true}).click();await page.getByPlaceholder('Naam of bedrijfsnaam').fill('Voorbeeld Beleggingen');await page.getByRole('button',{name:/Voorbeeld Beleggingen/}).click();await page.getByRole('heading',{name:'Akkoordhistorie relatie',exact:true}).waitFor();
  await nav.getByRole('link',{name:'Investeerders',exact:true}).click();await page.getByRole('heading',{name:'Investeerdersaccounts',exact:true}).waitFor();
  await nav.getByRole('link',{name:'Documenten & voorwaarden',exact:true}).click();await page.getByRole('heading',{name:'Documenten & voorwaarden',exact:true,level:2}).waitFor();
  await nav.getByRole('link',{name:'Instellingen',exact:true}).click();await page.getByRole('heading',{name:'Platformbeheer',exact:true}).waitFor();
  await page.goto(base+'/objecten/'+id);await page.getByRole('link',{name:'Publicatie beheren'}).click();await page.getByRole('heading',{name:'Publicatiebeheer',exact:true}).waitFor();assert.ok(page.url().includes('object='+id));
  await page.goto(base+'/relaties/44444444-4444-4444-8444-444444444444');await page.getByRole('link',{name:'Akkoorden bekijken'}).click();await page.getByRole('heading',{name:'Akkoordhistorie relatie',exact:true}).waitFor();
  if(name==='mobile'){await page.getByRole('button',{name:'Menu openen'}).click();await page.getByRole('navigation',{name:'Review hoofdnavigatie'}).getByRole('link',{name:'Publicaties',exact:true}).click();await page.getByRole('heading',{name:'Publicaties',exact:true,level:1}).waitFor();}
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Unexpected horizontal page overflow');
  console.log('PASS '+name+' navigation, dossier links, isolation and no browser errors');
  await context.close();
 }
}finally{await browser.close();await new Promise(ok=>server.close(ok))}
