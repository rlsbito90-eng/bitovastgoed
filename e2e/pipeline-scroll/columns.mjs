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
    const first=page.getByRole('region',{name:'2. Testfase 2 kaarten'});
    const second=page.getByRole('region',{name:'3. Testfase 3 kaarten'});
    const rail=page.locator('[data-pipeline-stage="1"] [data-pipeline-lane-scrollbar]');
    await x.waitFor({state:'visible'});await rail.waitFor({state:'visible'});
    assert(await first.evaluate(e=>e.scrollHeight>e.clientHeight+100),'lane must overflow independently');
    assert(await vp.evaluate(e=>e.scrollHeight<=e.clientHeight+2),'outer board must not vertically overflow');
    assert(await page.locator('[data-pipeline-stage="1"] [aria-label="Potentiële courtage object"]').first().innerText().then(s=>s.includes('8.000')),'fee card visible');
    const head=page.getByRole('heading',{name:'2. Testfase 2',exact:true});const before=await head.boundingBox();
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
      await page.getByRole('combobox',{name:'Ga naar fase'}).waitFor({state:'detached'});
      await page.getByRole('button',{name:'Lijstweergave'}).waitFor({state:'detached'});
      const bounds=()=>vp.evaluate(e=>({width:e.clientWidth,left:e.scrollLeft,phaseWidth:e.querySelector('[data-pipeline-stage]').getBoundingClientRect().width,snap:getComputedStyle(e).scrollSnapType,stop:getComputedStyle(e.querySelector('[data-pipeline-stage]')).scrollSnapStop}));
      const geom=await bounds();assert(Math.abs(geom.phaseWidth-geom.width)<1,'phase not full viewport width');assert(geom.snap.includes('mandatory')&&geom.stop==='always','missing phase snap');
      const aligned=async id=>page.waitForFunction(id=>{const e=document.querySelector('[data-pipeline-viewport]');const r=e.querySelector('[data-pipeline-stage="'+id+'"]').getBoundingClientRect(),b=e.getBoundingClientRect();return Math.abs(r.left-b.left)<2&&Math.abs(r.right-b.right)<2;},id);
      await vp.evaluate(e=>e.scrollTo({left:0,behavior:'instant'}));await aligned('0');
      await page.locator('[data-pipeline-stage="0"] .pipeline-lane-title').hover();
      await page.mouse.wheel(Math.round(geom.width*.85),0);await aligned('1');
      await page.locator('[data-pipeline-stage="1"] .pipeline-lane-title').hover();
      await page.mouse.wheel(-Math.round(geom.width*.85),0);await aligned('0');
      await page.locator('[data-pipeline-stage="0"] .pipeline-lane-title').hover();
      await page.mouse.wheel(Math.round(geom.width*.85),0);await aligned('1');
      const financialBox=await finance.boundingBox();assert(financialBox&&financialBox.x>=0&&financialBox.x+financialBox.width<=width);
      assert(await finance.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'financial card overflows on mobile');
      const center=await finance.evaluate(e=>{
        const metric=e.querySelector('.pipeline-metric:first-child'), actions=e.querySelector('.pipeline-finance-actions');
        const rangeRect=n=>{const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect();};
        const value=rangeRect(metric.querySelector('.pipeline-money')), label=rangeRect(metric.firstElementChild);
        const outer=e.getBoundingClientRect(), controls=actions.getBoundingClientRect(), middle=(outer.left+outer.right)/2;
        return {valueOffset:Math.abs((value.left+value.right)/2-middle),labelOffset:Math.abs((label.left+label.right)/2-middle),clearance:controls.left-Math.max(value.right,label.right),inside:value.left>=outer.left&&value.right<=outer.right};
      });
      assert(center.valueOffset<=2&&center.labelOffset<=2&&center.clearance>=4&&center.inside,'centered deal value or action clearance failed at '+width+': '+JSON.stringify(center));
      assert(await finance.locator('.pipeline-money').evaluateAll(nodes=>nodes.every(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getClientRects().length===1 && r.getBoundingClientRect().right<=e.getBoundingClientRect().right+1;})),'currency is split or clipped');
      assert(!(await finance.innerText()).includes('≥'));
      assert(await first.evaluate(e=>e.clientHeight>=550&&e.scrollHeight>e.clientHeight+100),'phone card viewport is too short');
      assert(await first.evaluate(e=>e.clientWidth>=window.innerWidth-45),'phone lane is too narrow');
      assert(await first.evaluate(e=>{const p=e.querySelector('.pipeline-card-price'),f=e.querySelector('.pipeline-object-fee strong');return parseFloat(getComputedStyle(p).fontSize)>parseFloat(getComputedStyle(f).fontSize);}));
      // Moving the heading above the fold reveals the usable full-height board;
      // the final object remains scrollable above the quick-task overlay.
      await page.locator('[data-fixture-main]').evaluate(e=>e.scrollTop=e.scrollHeight);
      const bx=await vp.boundingBox();assert(bx&&bx.y>=54&&bx.y+bx.height<=845,'board does not fit once top controls scroll away');
      assert(await first.evaluate(e=>parseFloat(getComputedStyle(e.querySelector('.pipeline-lane-content')).paddingBottom)>=120),'quick task dock clearance missing');
      const mobile=await x.boundingBox();assert(mobile&&mobile.y+mobile.height<=845&&mobile.x+mobile.width<=width);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
      await page.getByRole('button',{name:'Filters en sorteren'}).click();
      await page.getByLabel('Weergave',{exact:true}).selectOption('list');
      await page.getByRole('button',{name:'Toepassen'}).click();
      await page.locator('[data-pipeline-list]').waitFor({state:'visible'});
      await page.getByRole('button',{name:/Verwijder filter Weergave/}).click();
      await page.locator('[data-pipeline-column-mode]').waitFor({state:'visible'});
    }
    await page.close();
    console.log('PASS',engine,colorScheme,'desktop lanes and controls; phone phase snap, full width and height, filters and fee hierarchy');
   }
   if(engine==='Chromium'){
    const touch=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    await touch.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await touch.goto('http://127.0.0.1:4178/e2e/pipeline-scroll/index.html?columns=1');
    await touch.getByRole('combobox',{name:'Ga naar fase'}).waitFor({state:'detached'});
    const touchBoard=touch.getByRole('region',{name:'Testpipeline scrollgebied'});
    await touchBoard.waitFor({state:'visible'});
    await touch.locator('[data-fixture-main]').evaluate(e=>e.scrollTop=e.scrollHeight);
    const client=await touch.context().newCDPSession(touch);
    const swipe=async(from,to,stage)=>{
      const b=await touchBoard.boundingBox(),card=await touch.locator('[data-pipeline-stage="'+stage+'"] .pipeline-deal-card').first().boundingBox();assert(b&&card);
      const y=card.y+Math.min(card.height/2,40);
      const x0=b.x+b.width*from,x1=b.x+b.width*to;
      await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x0,y,id:0}]});
      for(let i=1;i<=8;i++){
        await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x0+(x1-x0)*i/8,y,id:0}]});
        await touch.waitForTimeout(22);
      }
      await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    };
    const position=async id=>touch.waitForFunction(id=>{const e=document.querySelector('[data-pipeline-viewport]');const r=e.querySelector('[data-pipeline-stage="'+id+'"]').getBoundingClientRect(),b=e.getBoundingClientRect();return Math.abs(r.left-b.left)<2&&Math.abs(r.right-b.right)<2;},id);
    await position('0');await swipe(.88,.12,'0');await position('1');await swipe(.12,.88,'1');await position('0');
    await touch.close();
    console.log('PASS Chromium touch: swiping on cards aligns exactly one next/previous phase');
   }
  }finally{await browser.close();}
 }
}finally{await server.close();}
