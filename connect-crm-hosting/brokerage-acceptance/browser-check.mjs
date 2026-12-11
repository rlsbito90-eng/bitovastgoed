import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('connect-crm-hosting/brokerage-acceptance/dist');
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  const file=resolve(root,'.'+(path==='/'?'/index.html':path));
  if(!file.startsWith(root+sep))throw Error('wrong path');
  const bytes=await readFile(file);
  res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'}[extname(file)]??'application/octet-stream'),'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'"});res.end(bytes);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 page.setDefaultTimeout(10000);
 const errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',r=>{if(!r.url().startsWith(origin+'/'))external.push(r.url());});
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await page.goto(origin);
 await page.getByText('UITSLUITEND FICTIEVE ACCEPTATIE').waitFor();
 await page.getByRole('button',{name:'Afspraken laden'}).click();
 await page.getByText('Geen afspraken geregistreerd.').waitFor();
 await page.getByRole('button',{name:'Nieuwe afspraak'}).click();
 await page.getByRole('combobox',{name:'Betalingsplichtige relatie',exact:true}).selectOption('20000000-0000-4000-8000-000000000002');
 await page.getByRole('combobox',{name:'Grondslag',exact:true}).selectOption('bod');
 await page.getByRole('combobox',{name:'Gekoppeld bod (optioneel)',exact:true}).selectOption('20000000-0000-4000-8000-000000000005');
 await page.getByRole('combobox',{name:'Gekoppelde deal (optioneel)',exact:true}).selectOption('20000000-0000-4000-8000-000000000006');
 await page.getByRole('button',{name:'Staffeladvies 1,5% toepassen'}).click();
 await page.getByLabel('Exacte voorwaarden').fill('Uitsluitend fictief voorstel');
 await page.getByRole('combobox',{name:'Samenwerkingspartner toevoegen',exact:true}).selectOption('20000000-0000-4000-8000-000000000004');
 await page.getByRole('button',{name:'Partner toevoegen'}).click();
 await page.getByLabel('Aandeel partner (%)').fill('40');
 assert.equal(await page.getByLabel('Aandeel partner (%)').inputValue(),'40');
 await page.getByText('Bito: 60%',{exact:false}).waitFor();
 assert.match(await page.getByText('Bito: 60%',{exact:false}).innerText(),/22[.]500,00/);
 await page.getByRole('button',{name:'Concept registreren'}).click();
 await page.getByRole('button',{name:'Bekijk afspraak en historie'}).click();
 await page.getByText('Versiehistorie').waitFor();
 await page.getByLabel('Reden statuswijziging').fill('Fictief voorstel verzonden');
 await page.getByRole('button',{name:'Voorstel registreren'}).click();
 await page.getByRole('button',{name:'Bekijk afspraak en historie'}).click();
 await page.getByText('Definitieve akkoordregistratie nog niet vrijgegeven',{exact:false}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Gecontroleerd akkoord registreren'}).count(),0);
 for(const tab of ['Bieding','Deal','Koper','Partner']){
  await page.getByRole('button',{name:tab,exact:true}).click();
  await page.getByRole('button',{name:'Afspraken bekijken'}).click();
  await page.getByText('Versie 2',{exact:false}).waitFor();
  assert.match(await page.getByText('Versie 2',{exact:false}).innerText(),/37\.500,00/);
  assert.match(await page.getByText('Versie 2',{exact:false}).innerText(),/22\.500,00/);
 }
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Mobile horizontal overflow');
 await page.getByRole('button',{name:'Testgegevens herstellen'}).click();
 await page.getByRole('button',{name:'Afspraken laden'}).click();
 await page.getByText('Geen afspraken geregistreerd.').waitFor();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS: fictional browser concept, proposal, history, four linked dossiers, mobile width, reset and no external network requests');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
