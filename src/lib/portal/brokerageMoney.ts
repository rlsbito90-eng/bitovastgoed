// Integer cents and basis points. Match PostgreSQL round(numeric) for nonnegative amounts.
export function brokerageRoundedShare(cents:number,bp:number):number{
 if(!Number.isSafeInteger(cents)||cents<0||cents>100000000000000||!Number.isInteger(bp)||bp<0||bp>10000)throw Error('Ongeldig courtagebedrag');
 return Number((BigInt(cents)*BigInt(bp)+5000n)/10000n);
}

// Parse decimal input exactly into integer cents/basis points, without binary
// floating-point rounding or silent truncation of extra decimal places.
export function brokerageDecimalInput(value:string):number|null{
 if(!/^[0-9]+(?:[.][0-9]{0,2})?$/.test(value))return null;
 const [whole,fraction='']=value.split('.');
 const result=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
 return result<=100000000000000n?Number(result):null;
}
