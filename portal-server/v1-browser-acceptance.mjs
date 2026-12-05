import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from '@playwright/test';

// Optional real-browser acceptance against the existing restricted HTTP router.
// The provider proof is synthetic. Browser requests are intercepted in-process;
// no public backend, auth project, emails or hosted preview are created.
export async function startV1BrowserAcceptance(router,portalOrigin){
 if(process.env.BITO_PORTAL_GENERATION_CI!=='1'||process.env.BITO_PORTAL_BROWSER_CI!=='1'||process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='portal_ci'||portalOrigin!=='https://connect.example.invalid')throw Error('Local browser acceptance only');
 const root=fileURLToPath(new URL('../docs/portal/browser-fixture/',import.meta.url));
 const repository=fileURLToPath(new URL('../',import.meta.url));
 const server=await createServer({configFile:false,root,envPrefix:'BITO_CONNECT_BROWSER_TEST_NEVER_EXPOSE_',publicDir:false,plugins:[react()],server:{host:'127.0.0.1',port:0,strictPort:true,hmr:false,fs:{allow:[repository]}},logLevel:'error'});
 let browser;
 try{
  await server.listen();
  const address=server.httpServer?.address();
  if(!address||typeof address==='string'||address.address!=='127.0.0.1')throw Error('Unexpected browser fixture bind');
  const origin='http://127.0.0.1:'+address.port;
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1280,height:900},serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(10000);
  await page.route('**/*',async intercepted=>{
   const request=intercepted.request(),url=new URL(request.url());
   if(url.origin!==origin){await intercepted.abort();return;}
   if(!url.pathname.startsWith('/api/')){await intercepted.continue();return;}
   if(!url.pathname.startsWith('/api/portal/')){await intercepted.abort();return;}
   const headers=new Headers(request.headers());headers.set('Origin',portalOrigin);
   const body=request.postDataBuffer();
   const response=await router(new Request(portalOrigin+url.pathname+url.search,{method:request.method(),headers,...(body?{body}: {})}));
   await intercepted.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  const artifacts=join(repository,'portal-ci-artifacts','v1-visual');
  await mkdir(artifacts,{recursive:true});
  async function visual(name){
   await page.evaluate(()=>document.fonts.ready);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
   assert.equal(overflow,false,'Horizontal overflow: '+name);
   await page.screenshot({path:join(artifacts,name+'.png'),fullPage:true,animations:'disabled'});
  }
  async function decodedImage(selector){
   await page.waitForFunction(selector=>{const img=document.querySelector(selector);return img instanceof HTMLImageElement&&img.complete&&img.naturalWidth>0;},selector);
  }
  async function acceptAgreement(section,button){
   const area=page.getByRole('region',{name:section,exact:true});
   await area.getByRole('checkbox',{name:/Ik verklaar bevoegd/}).check();
   await area.getByRole('checkbox',{name:/Ik heb de volledige overeenkomst/}).check();
   await area.getByRole('button',{name:button,exact:true}).click();
  }
  return {
   async runFlow(){
    await page.goto(origin+'/');
    await page.getByRole('heading',{name:'Welkom terug.',exact:true}).waitFor();
    await page.getByRole('button',{name:'Bekijk NDA',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:/^Bekijk propositie:/}).count(),0);
    await page.getByRole('button',{name:'Bekijk NDA',exact:true}).click();
    await acceptAgreement('Aanvullende geheimhoudingsovereenkomst','Aanvullende NDA bevestigen');
    await page.getByRole('button',{name:/^Bekijk propositie:/}).waitFor();
    await decodedImage('.offer-cover img');
    const grid=await page.locator('.aanbod-grid').boundingBox(),card=await page.locator('.aanbod-card').first().boundingBox();
    assert.ok(grid&&card&&card.width<grid.width*0.75,'A single desktop card must not fill a multi-column grid');
    await visual('01-aanbod-desktop');
    await page.setViewportSize({width:390,height:844});
    await visual('02-aanbod-mobiel');
    await page.setViewportSize({width:1280,height:900});
    await page.getByRole('button',{name:/^Bekijk propositie:/}).click();
    await page.getByRole('region',{name:'Propositiedetail',exact:true}).waitFor();
    await decodedImage('.cp-gallery-image img');
    await page.getByText('Er zijn geen aanvullende plattegronden of documenten vrijgegeven.',{exact:true}).waitFor();
    assert.equal(await page.getByText('Er is geen beeldmateriaal of documentatie vrijgegeven.',{exact:true}).count(),0);
    await visual('03-propositie-desktop');
    await page.setViewportSize({width:390,height:844});
    await visual('04-propositie-mobiel');
    const nav=page.getByRole('navigation',{name:'Navigatie binnen propositie'});
    for(const name of ['Objectinformatie','Brochure','Reageren','Objectdossier']){
      const link=nav.getByRole('link',{name,exact:true});
      const href=await link.getAttribute('href');
      assert.ok(href?.startsWith('#'));
      assert.equal(await page.evaluate(id=>Boolean(document.getElementById(id)),href.slice(1)),true);
    }
    await nav.getByRole('link',{name:'Objectdossier',exact:true}).click();
    const dossier=page.getByRole('region',{name:'Objectdossier',exact:true});
    await dossier.waitFor();
    assert.ok(await dossier.isVisible());
    await nav.getByRole('link',{name:'Brochure',exact:true}).click();
    const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Brochure downloaden (PDF)',exact:true}).click()]);
    assert.match(download.suggestedFilename(),/^Bito-Connect-Brochure-v[0-9]+[.]pdf$/);
    await download.saveAs(join(artifacts,'browser-brochure.pdf'));
    await nav.getByRole('link',{name:'Reageren',exact:true}).click();
    await page.getByRole('button',{name:'Interesse tonen',exact:true}).click();
    await page.getByText(/Je interesse is geregistreerd/).waitFor();
    const viewing=page.getByRole('region',{name:'Bezichtiging aanvragen',exact:true});
    await viewing.getByRole('button',{name:'Bezichtiging aanvragen',exact:true}).click();
    await viewing.getByRole('button',{name:'10:00',exact:true}).click();
    await viewing.getByLabel('Aanvullende toelichting (optioneel)').fill('Synthetic browser viewing');
    await viewing.getByRole('button',{name:'Aanvraag versturen',exact:true}).click();
    await viewing.getByText(/Aanvraag ontvangen/).waitFor();
    const bid=page.getByRole('region',{name:'Bod uitbrengen',exact:true});
    await bid.getByText('Bevestig eerst de feevoorwaarden bij deze propositie.').waitFor();
    await acceptAgreement('Koperfee-overeenkomst','Koperfee bevestigen');
    await bid.getByRole('button',{name:'Bod uitbrengen',exact:true}).click();
    await bid.getByLabel('Bod in euro').fill('350.000');
    await bid.getByLabel('Karakter').selectOption('formeel');
    await bid.getByLabel('Financieringsvoorbehoud').selectOption('geen');
    await bid.getByLabel('Due diligence').selectOption('ja');
    const valid=bid.getByLabel('Geldig tot en met');
    const minimum=await valid.getAttribute('min');assert.match(minimum??'',/^\d{4}-\d{2}-\d{2}$/);
    const date=new Date(minimum+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+14);
    await valid.fill(date.toISOString().slice(0,10));
    await bid.getByRole('button',{name:'Bod controleren',exact:true}).click();
    await bid.getByRole('checkbox',{name:/Ik bevestig dat dit mijn voorstel/}).check();
    await bid.getByRole('button',{name:'Bod definitief versturen',exact:true}).click();
    await bid.getByText(/Bod ontvangen/).waitFor();
    await page.getByRole('button',{name:'Mijn zoekprofiel',exact:true}).click();
    const profile=page.getByRole('region',{name:'Mijn zoekprofiel',exact:true});
    const profileLink=profile.getByRole('link',{name:/Investeringsprofiel doorgeven/});
    assert.equal(await profileLink.getAttribute('href'),'https://bitovastgoed.nl/investeringsprofiel/');
    assert.equal(await profileLink.getAttribute('rel'),'noopener noreferrer');
    // Do not navigate to or submit the real website intake.
    await visual('07-zoekprofiel-mobiel');
    await page.getByRole('button',{name:'Mijn activiteiten',exact:true}).click();
    await page.getByRole('button',{name:'Bekijk registratie',exact:true}).nth(2).waitFor();
    assert.equal(await page.getByRole('button',{name:'Bekijk registratie',exact:true}).count(),3);
    await visual('05-activiteiten-mobiel');
    await page.setViewportSize({width:1280,height:900});
    await visual('06-activiteiten-desktop');
   },
   async assertRevoked(){
    await page.getByRole('button',{name:'Status vernieuwen',exact:true}).click();
    await page.getByText('Je toegang is tijdelijk opgeschort.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Investeringsaanbod',exact:true}).count(),0);
    assert.equal(await page.getByRole('region',{name:'Propositiedetail',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Mijn zoekprofiel',exact:true}).count(),0);
    await visual('08-account-opgeschort');
    await page.getByRole('button',{name:'Uitloggen',exact:true}).click();
    await page.getByRole('button',{name:'Inloglink aanvragen',exact:true}).waitFor();
    await visual('09-inloggen-desktop');
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Toegang aanvragen',exact:true}).click();
    await page.getByRole('button',{name:'Verificatielink aanvragen',exact:true}).waitFor();
    await visual('10-registratie-mobiel');
   },
   async close(){try{await browser.close();}finally{await server.close();}}
  };
 }catch(e){try{await browser?.close();}finally{await server.close();}throw e;}
}
