import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:4186/')?route.continue():route.abort());
 await page.goto('/crm-bezichtigingen-acceptance/');
 await expect(page.getByRole('heading',{name:'Bezichtigingen — fictieve acceptatie'})).toBeVisible();
});
async function plan(page:import('@playwright/test').Page,date='2026-12-07T10:00'){
 await page.getByRole('button',{name:'Nieuwe bezichtiging',exact:true}).click();
 await page.getByLabel('Datum en tijd (Nederland)',{exact:true}).fill(date);
 await page.getByRole('combobox',{name:/^Vastgoedtype/}).selectOption('transformatie');
 await page.getByRole('button',{name:'Bezichtiging plannen',exact:true}).click();
 await expect(page.getByText('Bezichtiging gepland.',{exact:true})).toBeVisible();
}
test('desktop: plan, reschedule, finish directly and inspect history',async({page})=>{
 await plan(page);
 await page.getByRole('button',{name:'Herplannen',exact:true}).click();
 await page.getByLabel('Nieuwe datum en tijd (Nederland)').fill('2026-12-08T14:30');
 await page.getByRole('button',{name:'Wijziging opslaan'}).click();
 await expect(page.getByRole('heading',{name:/8 december 2026/i})).toBeVisible();
 await expect(page.getByText('14:30',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Open bezichtiging'}).click();
 await page.getByRole('button',{name:'Bezichtiging afronden'}).click();
 await expect(page.getByText('Bezichtiging afgerond.',{exact:true})).toBeVisible();
 await expect(page.getByTestId('fixture-counters')).toHaveText('Gesimuleerde contactmomenten: 1 · taken: 0');
 await page.getByRole('button',{name:'Terug naar overzicht'}).click();
 await page.getByRole('button',{name:'Historie (1)'}).click();
 await page.getByRole('button',{name:'Bekijk verslag'}).click();
 await expect(page.getByLabel('Observaties',{exact:true})).toBeDisabled();
});
test('mobile: optional follow-up validation, internal notes separate from seller concept',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await plan(page);
 await page.getByRole('button',{name:'Open bezichtiging'}).click();
 await page.getByLabel('Observaties',{exact:true}).fill('Intern vertrouwelijke notitie');
 await page.getByLabel('Afgesproken vervolg').fill('Koopvoorstel opvragen');
 await page.getByRole('button',{name:'Bezichtiging afronden'}).click();
 await expect(page.getByRole('alert')).toBeVisible();
 await page.getByLabel('Uiterlijk op').fill('2026-12-09');
 await page.getByRole('button',{name:'Bezichtiging afronden'}).click();
 await expect(page.getByText('Bezichtiging afgerond.',{exact:true})).toBeVisible();
 await expect(page.getByTestId('fixture-counters')).toHaveText('Gesimuleerde contactmomenten: 1 · taken: 1');
 await page.getByText('Terugkoppeling aan verkoper opstellen',{exact:true}).click();
 await page.getByLabel('Externe terugkoppeling').fill('Kandidaat onderzoekt de haalbaarheid.');
 await expect(page.getByText(/Hierbij een korte terugkoppeling/)).toContainText('Kandidaat onderzoekt de haalbaarheid.');
 await expect(page.getByText(/Hierbij een korte terugkoppeling/)).not.toContainText('Intern vertrouwelijke notitie');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(2);
});

test('populated overview: groups by date, filters and displays structured history',async({page})=>{
 await page.getByRole('button',{name:'Voorbeeldafspraken laden'}).click();
 await expect(page.getByRole('heading',{name:/7 december 2026/i})).toBeVisible();
 await expect(page.getByRole('heading',{name:/9 december 2026/i})).toBeVisible();
 await expect(page.getByRole('button',{name:'Aankomend (3)',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Historie (1)',exact:true}).click();
 await page.getByRole('button',{name:'Bekijk verslag'}).click();
 await expect(page.getByText('Intern dossier',{exact:true})).toBeVisible();
 await expect(page.getByText('Koopvoorstel opvragen',{exact:true})).toBeVisible();
});
