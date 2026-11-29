/** Trade names are aliases of the same CRM company, not independent counterparties. */
export function normaliseerHandelsnamen(invoer:readonly string[] | null | undefined, bedrijfsnaam?:string):string[]{
  const sleutel=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nl-NL');
  const gezien=new Set<string>([sleutel(bedrijfsnaam??'')]);
  const resultaat:string[]=[];
  for(const naam of invoer??[]){
    if(typeof naam!=='string')continue;
    const tekst=naam.trim().replace(/\s+/g,' ');
    const key=sleutel(tekst);
    if(!key||gezien.has(key))continue;
    gezien.add(key);resultaat.push(tekst);
  }
  return resultaat;
}
