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
    // Absolute test isolation: font requests or any unexpected non-local traffic never leave CI.
    await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
    await page.goto('http://127.0.0.1:4178/e2e/pipeline-scroll/index.html');
    const vp=page.getByRole('region',{name:'Testpipeline scrollgebied'});
    const x=page.locator('[data-pipeline-scrollbar="horizontal"]');
    const y=page.locator('[data-pipeline-scrollbar="vertical"]');
    await x.waitFor({state:'visible'}); await y.waitFor({state:'visible'});
    const dim=await vp.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,scrollHeight:el.scrollHeight}));
    assert(dim.scrollWidth>dim.width+100); assert(dim.scrollHeight>dim.height+100);
    const xb=await x.boundingBox(), yb=await y.boundingBox(), vb=await vp.boundingBox();
    assert(xb && yb && vb && xb.y+xb.height<=720 && xb.y>=vb.y+vb.height-2,'Horizontal rail must be visible initially, at bottom of viewport');
    assert(yb.x>=vb.x+vb.width-2 && yb.y+yb.height<=720,'Vertical rail must stay on the viewport edge');
    await vp.hover(); await page.mouse.wheel(0,480);
    await page.waitForFunction(()=>document.querySelector('[data-pipeline-viewport]').scrollTop>100);
    const xAfter=await x.boundingBox();
    assert(xAfter && Math.abs(xAfter.y-xb.y)<2,'Horizontal rail moved with content');
    const thumb=x.locator('.pipeline-scroll-thumb');
    const tb=await thumb.boundingBox(); assert(tb);
    await page.mouse.move(tb.x+tb.width/2,tb.y+tb.height/2);
    await page.mouse.down(); await page.mouse.move(tb.x+tb.width/2+180,tb.y+tb.height/2,{steps:10}); await page.mouse.up();
    await page.waitForFunction(()=>document.querySelector('[data-pipeline-viewport]').scrollLeft>100);
    await page.getByRole('combobox',{name:'Ga naar fase'}).selectOption('7');
    await page.waitForFunction(()=>{const el=document.querySelector('[data-pipeline-viewport]'); return el.scrollLeft>=el.scrollWidth-el.clientWidth-4;});
    await page.getByRole('button',{name:'Lijstweergave'}).click();
    await x.waitFor({state:'detached'});
    await vp.evaluate(el=>el.scrollTop=0);
    await vp.hover(); await page.mouse.wheel(0,400);
    await page.waitForFunction(()=>document.querySelector('[data-pipeline-viewport]').scrollTop>100);
    await page.getByRole('button',{name:'Kanbanweergave'}).click();
    await x.waitFor({state:'visible'});
    await vp.evaluate(el=>{el.scrollTop=0;el.scrollLeft=0;});
    await vp.hover(); await page.mouse.wheel(0,400);
    await page.waitForFunction(()=>document.querySelector('[data-pipeline-viewport]').scrollTop>100);
    // Smaller viewport: horizontal rail must still be in the viewport, with vertical scrolling from initial board.
    await page.setViewportSize({width:390,height:844});
    await x.waitFor({state:'visible'});
    await page.waitForFunction(()=>{const r=document.querySelector('[data-pipeline-scrollbar="horizontal"]')?.getBoundingClientRect();return r&&r.right<=390&&r.bottom<=844;});
    const mobile=await x.boundingBox();assert(mobile && mobile.y+mobile.height<=844 && mobile.x+mobile.width<=390);
    const pageSize=await page.evaluate(()=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert(pageSize.scroll<=pageSize.w+1,'No horizontal overflow of whole page');
    await page.close();
    console.log('PASS',engine,colorScheme,'initial scroll, rails, drag, jump, both view modes, resize');
   }
  } finally {await browser.close();}
 }
} finally {await server.close();}
