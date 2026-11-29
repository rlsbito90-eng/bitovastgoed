import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>{
   if(!route.request().url().startsWith('http://127.0.0.1:4178/'))return route.abort();
   return route.continue();
 });
 await page.goto('/crm-prioriteit-acceptance/');
 await expect(page.getByRole('heading',{name:'CRM acceptatie — fictieve gegevens'})).toBeVisible();
});
test('objectprioriteit en expliciete kandidaatprioriteit blijven onafhankelijk',async({page})=>{
 const o=page.getByRole('combobox',{name:'Objectprioriteit'});
 const k=page.getByRole('combobox',{name:'Kandidaatprioriteit'});
 await o.selectOption('hoog');
 await expect(k.locator('option[value=""]')).toHaveText('Volgt object · Hoog');
 await k.selectOption('normaal');
 await o.selectOption('laag');
 await expect(k).toHaveValue('normaal');
 await k.selectOption('');
 await expect(k.locator('option[value=""]')).toHaveText('Volgt object · Laag');
});
test('koppelen, persoonsprofiel, handelsnaam zoeken en losmaken op mobiel',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Onderneming koppelen'}).click();
 await page.getByRole('combobox',{name:'Te koppelen onderneming'}).selectOption('b');
 await page.getByRole('textbox',{name:'Functie bij onderneming'}).fill('Ontwikkelaar');
 await page.getByRole('button',{name:'Koppelen',exact:true}).click();
 await expect(page.getByRole('link',{name:'Voorbeeld Ontwikkeling BV'})).toBeVisible();
 await page.getByRole('textbox',{name:'Nieuwe handelsnaam'}).fill('Merk A');
 await page.getByRole('button',{name:'Toevoegen',exact:true}).click();
 await expect(page.getByRole('button',{name:'Verwijder handelsnaam Merk A'})).toBeVisible();
 await page.getByRole('button',{name:'Personenregister openen'}).click();
 await page.getByRole('textbox',{name:'Zoek persoon of onderneming'}).fill('Merk A');
 await page.getByRole('button',{name:/Voorbeeld Persoon/}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toContainText('2 onderneming(en)');
 await expect(dialog).toContainText('Ontwikkelaar');
 await expect(dialog.getByRole('link',{name:'Open onderneming'})).toHaveCount(2);
 const overflow=await dialog.evaluate(el=>el.scrollWidth-el.clientWidth);
 expect(overflow).toBeLessThanOrEqual(2);
 await page.keyboard.press('Escape');
 await expect(dialog).not.toBeVisible();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Persoonskoppeling losmaken'}).click();
 await expect(page.getByRole('link',{name:'Voorbeeld Ontwikkeling BV'})).not.toBeVisible();
 await page.getByRole('button',{name:'Verwijder handelsnaam Merk A'}).click();
 await expect(page.getByRole('button',{name:'Verwijder handelsnaam Merk A'})).not.toBeVisible();
});
