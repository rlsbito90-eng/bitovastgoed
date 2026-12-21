import assert from 'node:assert/strict';
import {chromium,webkit} from '@playwright/test';
import {createServer} from 'vite';
const server=await createServer({server:{host:'127.0.0.1',port:4178,strictPort:true},mode:'test'});
await server.listen();
try {
 for(const [engine,browserType] of [['Chromium',chromium],['WebKit',webkit]]){
  const browser=await browserType.launch({headless:true});
  try {
   for(const colorScheme of ['light','dark']){
    const page=await browser.newPage({viewport:{width:1280,height:720},colorScheme});
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await page.goto('http://127.0.0.1:4178/e2e/pipeline-scroll/index.html?columns=1');
    const finance=page.locator('[aria-label="Financiële pipelineprognose"]');
    await finance.waitFor({state:'visible'});
    assert(await page.getByText(/Bekend minimum/).count()===0);
    assert(await page.getByText(/Actieve selectie · courtage/).count()===0);
    await page.getByRole('button',{name:'Toelichting financiële prognose'}).click();
    await page.getByText('Dealwaarde ontbreekt: 3').waitFor({state:'visible'});
    await page.keyboard.press('Escape');
    await page.getByText('Dealwaarde ontbreekt: 3').waitFor({state:'hidden'});
    const vp=page.getByRole('region',{name:'Testpipeline scrollgebied'});
    const x=page.locator('[data-pipeline-scrollbar="horizontal"]');
    const first=page.getByRole('region',{name:'Testfase 2 kaarten'});
    const second=page.getByRole('region',{name:'Testfase 3 kaarten'});
    const rail=page.locator('[data-pipeline-stage="1"] [data-pipeline-lane-scrollbar]');
    await x.waitFor({state:'visible'});await rail.waitFor({state:'visible'});
    assert(await first.evaluate(e=>e.scrollHeight>e.clientHeight+100),'lane must overflow independently');
    assert(await vp.evaluate(e=>e.scrollHeight<=e.clientHeight+2),'outer board must not vertically overflow');
    assert(await page.locator('[data-pipeline-stage="1"] [aria-label="Potentiële courtage object"]').first().innerText().then(s=>s.includes('8.000')),'fee card visible');
    const head=page.getByRole('heading',{name:'Testfase 2',exact:true});const before=await head.boundingBox();
    await first.hover();await page.mouse.wheel(0,480);
    await page.waitForFunction(()=>document.querySelector('[data-crm-scroll="fixture-lane-1"]').scrollTop>100);
    assert(await second.evaluate(e=>e.scrollTop)===0,'sibling lane scrolled');
    assert(await vp.evaluate(e=>e.scrollTop)===0,'outer viewport scrolled');
    const after=await head.boundingBox();assert(before&&after&&Math.abs(before.y-after.y)<2,'heading moved');
    // Drag a lane thumb without affecting the sibling or losing the horizontal rail.
    const tb=await rail.locator('.pipeline-scroll-thumb').boundingBox();assert(tb);
    await page.mouse.move(tb.x+tb.width/2,tb.y+tb.height/2);await page.mouse.down();
    await page.mouse.move(tb.x+tb.width/2,tb.y+tb.height/2+80,{steps:10});await page.mouse.up();
    assert(await first.evaluate(e=>e.scrollTop)>480);
    assert(await second.evaluate(e=>e.scrollTop)===0);
    const xb=await x.boundingBox();assert(xb&&xb.y+xb.height<=720);
    await page.getByRole('combobox',{name:'Ga naar fase'}).selectOption('7');
    await page.waitForFunction(()=>{const e=document.querySelector('[data-pipeline-viewport]');return e.scrollLeft>=e.scrollWidth-e.clientWidth-4;});
    await page.getByRole('button',{name:'Lijstweergave'}).click();await x.waitFor({state:'detached'});
    assert(await page.locator('[data-pipeline-lane-viewport]').count()===0);
    await vp.evaluate(e=>e.scrollTop=0);await vp.hover();await page.mouse.wheel(0,420);
    await page.waitForFunction(()=>document.querySelector('[data-pipeline-viewport]').scrollTop>100);
    await page.getByRole('button',{name:'Kanbanweergave'}).click();await x.waitFor({state:'visible'});
    await vp.evaluate(e=>{e.scrollTop=0;e.scrollLeft=0;});
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:844});
      await page.getByRole('combobox',{name:'Ga naar fase'}).selectOption('1');
      await page.waitForFunction(()=>{const e=document.querySelector('[data-crm-scroll="fixture-lane-1"]');const r=e?.getBoundingClientRect();return r&&r.left>=-2&&r.right<=window.innerWidth;});
      const financialBox=await finance.boundingBox();assert(financialBox&&financialBox.x>=0&&financialBox.x+financialBox.width<=width);
      assert(await finance.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'financial card overflows on mobile');
      assert(await finance.locator('.pipeline-money').evaluateAll(nodes=>nodes.every(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getClientRects().length===1 && r.getBoundingClientRect().right<=e.getBoundingClientRect().right+1;})),'currency is split or clipped');
      assert(!(await finance.innerText()).includes('≥'));
      const jump=await page.getByRole('combobox',{name:'Ga naar fase'}).boundingBox();
      const buttons=await page.getByRole('group',{name:'Pipelineweergave'}).boundingBox();
      assert(jump&&buttons&&jump.x+jump.width<=buttons.x+1,'jump overlaps view selector');
      assert(await first.evaluate(e=>e.clientHeight>=300&&e.scrollHeight>e.clientHeight+100),'phone card viewport is too short');
      assert(await first.evaluate(e=>e.clientWidth>=window.innerWidth-100),'phone lane is too narrow');
      await x.scrollIntoViewIfNeeded();
      const mobile=await x.boundingBox();assert(mobile&&mobile.y+mobile.height<=845&&mobile.x+mobile.width<=width);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    }
    await page.close();
    console.log('PASS',engine,colorScheme,'independent lanes, fixed headings, rails, phase jump, list and mobile width');
   }
  }finally{await browser.close();}
 }
}finally{await server.close();}
