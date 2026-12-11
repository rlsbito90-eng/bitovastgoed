// Integer cents and basis points. Match PostgreSQL round(numeric) for nonnegative amounts.
export function brokerageRoundedShare(cents:number,bp:number):number{
 if(!Number.isSafeInteger(cents)||cents<0||cents>100000000000000||!Number.isInteger(bp)||bp<0||bp>10000)throw Error('Ongeldig courtagebedrag');
 return Number((BigInt(cents)*BigInt(bp)+5000n)/10000n);
}
