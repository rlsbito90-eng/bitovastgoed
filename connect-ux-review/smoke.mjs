import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
const file=path.resolve(root,'../review-artifacts/Bito-Connect-UX-review.html');
const browser=await chromium.launch();
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const failures=[],network=[];
  page.on('pageerror',e=>failures.push(e.message));
  page.on('request',r=>{if(/^https?:/i.test(r.url()))network.push(r.url());});
  await page.route(/^https?:/i,r=>r.abort());
  await page.goto(pathToFileURL(file).href);
  await page.getByText('FICTIEVE OFFLINE DEMO',{exact:false}).waitFor();
  await page.getByRole('heading',{name:'Investeringsmogelijkheden'}).waitFor();
  assert.equal(await page.locator('.aanbod-card').count(),3);
  assert.equal(await page.locator('.aanbod-card img').count(),3);
  await page.getByRole('button',{name:'Bekijk propositie: Bedrijfsruimte – Randstad'}).click();
  await page.getByRole('region',{name:'Propositiedetail'}).waitFor();
  await page.getByRole('button',{name:'Terug naar aanbod'}).click();
  await page.getByRole('button',{name:'Mijn overeenkomsten'}).click();
  await page.getByRole('heading',{name:'Bedrijfsruimte – Randstad'}).waitFor();
  await page.getByLabel('Zoeken in geladen overeenkomsten').fill('randstad');
  await page.getByLabel('Overeenkomsttype').selectOption('buyer_fee');
  assert.equal(await page.locator('.connect-agreement-row').count(),1);
  await page.getByRole('button',{name:/Koperfee-overeenkomst/}).click();
  await page.getByText('FICTIEVE TESTRELATIE B.V.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Mijn activiteiten'}).click();
  await page.getByRole('heading',{name:'Mijn activiteiten'}).waitFor();
  await page.getByRole('button',{name:'Mijn zoekprofiel'}).click();
  await page.getByRole('heading',{name:'Meldingsvoorkeuren'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(network,[]);
  assert.deepEqual(failures,[]);
  await page.screenshot({path:path.resolve(root,'../review-artifacts/profiel-'+width+'.png'),fullPage:true});
  await page.close();
 }
 console.log('Offline investor review smoke passed on desktop and mobile');
}finally{await browser.close();}
