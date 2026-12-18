import { Fragment, type ReactNode } from 'react';

// Only a deliberately limited Markdown subset is supported. All content is
// rendered by React as text; no HTML, external image loading or active links.
function inline(value:string):ReactNode {
  return value.split(/(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+\*)/g).map((part,i)=>{
    if(part.startsWith('**')&&part.endsWith('**')&&part.length>4)return <strong key={i} className="font-semibold text-foreground">{part.slice(2,-2)}</strong>;
    if(part.startsWith('__')&&part.endsWith('__')&&part.length>4)return <strong key={i} className="font-semibold text-foreground">{part.slice(2,-2)}</strong>;
    if(part.startsWith('`')&&part.endsWith('`')&&part.length>2)return <code key={i} className="rounded bg-muted px-1 text-[0.9em] break-all">{part.slice(1,-1)}</code>;
    if(part.startsWith('*')&&part.endsWith('*')&&part.length>2)return <em key={i}>{part.slice(1,-1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}
function cells(line:string) {
  // A pipe escaped by Markdown is literal, rather than a column break.
  return line.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/).map(s=>s.trim().replace(/\\\|/g,'|'));
}
function isTableHeader(lines:string[],i:number) {
  if(!lines[i]?.includes('|')||!lines[i+1]?.includes('|'))return false;
  const h=cells(lines[i]),d=cells(lines[i+1]);
  return h.length>1&&h.length===d.length&&d.every(c=>/^:?-{3,}:?$/.test(c));
}
function AnswerTable({headers,rows}:{headers:string[];rows:string[][]}) {
  return <div className="min-w-0 overflow-x-auto sm:rounded-lg sm:border sm:border-border">
    <table className="block w-full text-left text-sm sm:table sm:min-w-[24rem]">
      <thead className="sr-only sm:not-sr-only sm:table-header-group sm:bg-muted/60">
        <tr>{headers.map((h,i)=><th key={i} scope="col" className="px-3 py-2 align-top font-semibold">{inline(h)}</th>)}</tr>
      </thead>
      <tbody className="block space-y-2 sm:table-row-group sm:space-y-0">
        {rows.map((row,i)=><tr key={i} className="block rounded-lg border border-border p-3 sm:table-row sm:rounded-none sm:border-0 sm:border-t sm:p-0">
          {headers.map((h,j)=><td key={j} className="block min-w-0 break-words py-1 align-top sm:table-cell sm:px-3 sm:py-2">
            <span aria-hidden="true" className="block text-xs font-medium text-muted-foreground sm:hidden">{inline(h)}</span>
            <span>{inline(row[j]??'—')}</span>
          </td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}
const fieldNames:Record<string,string>={titel:'Taak',deadline:'Deadline',status:'Status',prioriteit:'Prioriteit',commerciele_prioriteit:'Prioriteit',objectnaam:'Object',adres:'Adres',plaats:'Plaats',bedrijfsnaam:'Bedrijf',vraagprijs:'Vraagprijs',pipeline_fase:'Fase'};
function displayField(key:string) {return fieldNames[key]??key.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());}
function displayValue(value:string) {
  if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
    const date=new Date(value+'T12:00:00Z');
    if(!Number.isNaN(date.getTime()))return date.toLocaleDateString('nl-NL',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  }
  return value;
}
function LegacyRow({line}:{line:string}) {
  const values=line.split(' · ').map(s=>{const m=s.match(/^([a-z][a-z0-9_]*) = (.*)$/);return m?{key:m[1],value:m[2]}:{key:'',value:s};});
  const main=values[0];
  return <li className="min-w-0 rounded-lg border border-border bg-muted/20 p-3">
    <p className="font-semibold leading-6 text-foreground">{inline(displayValue(main.value))}</p>
    <dl className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
      {values.slice(1).map(({key,value},i)=><div key={i} className={key?'min-w-0':'sm:col-span-2 min-w-0'}>
        {key&&<dt className="text-xs text-muted-foreground">{displayField(key)}</dt>}
        <dd className={key.includes('prioriteit')&&value.toLowerCase()==='hoog'?'font-medium text-warning':'text-foreground'}>{inline(displayValue(value))}</dd>
      </div>)}
    </dl>
  </li>;
}
const bullet=/^\s*[-+*•]\s+(.+)$/;
const numbered=/^\s*\d+[.)]\s+(.+)$/;
const heading=/^(#{1,6})\s+(.+)$/;
const divider=/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const legacyGroup=/^(HOOG|NORMAAL|LAAG|OVERIG) \(\d+\)$/;
function special(lines:string[],i:number) {
  const l=lines[i]??'';
  return !l.trim()||bullet.test(l)||numbered.test(l)||heading.test(l)||divider.test(l)||l.startsWith('> ')||l.startsWith('```')||legacyGroup.test(l)||isTableHeader(lines,i);
}
export default function BitoAiAnswer({text}:{text:string}) {
  const lines=text.replace(/\r\n?/g,'\n').split('\n');
  const blocks:ReactNode[]=[];
  // Existing CRM V2 output has a deterministic header and one row per bullet.
  // Never apply field interpretation to ordinary prose from the model.
  let legacy=false;
  for(let i=0;i<lines.length;){
    const l=lines[i].trimEnd(),key=i;
    if(!l.trim()){i++;continue;}
    if(l.startsWith('CRM · ')){
      legacy=true;
      blocks.push(<p key={key} className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">{inline(l)}</p>);i++;continue;
    }
    const h=l.match(heading);
    if(h||legacyGroup.test(l)){
      const title=h?h[2]:l;
      blocks.push(<h3 key={key} className="pt-1 text-base font-semibold leading-6 text-foreground">{inline(title)}</h3>);i++;continue;
    }
    if(divider.test(l)){blocks.push(<hr key={key} className="border-border"/>);i++;continue;}
    if(l.startsWith('```')){
      const code:string[]=[];i++;
      while(i<lines.length&&!lines[i].startsWith('```'))code.push(lines[i++]);
      if(i<lines.length)i++;
      blocks.push(<pre key={key} className="max-w-full overflow-x-auto rounded-lg bg-muted p-3 text-xs leading-5"><code>{code.join('\n')}</code></pre>);continue;
    }
    if(isTableHeader(lines,i)){
      const headers=cells(l),rows:string[][]=[];i+=2;
      while(i<lines.length&&lines[i].includes('|')&&cells(lines[i]).length===headers.length)rows.push(cells(lines[i++]));
      blocks.push(<AnswerTable key={key} headers={headers} rows={rows}/>);continue;
    }
    if(l.startsWith('> ')){
      const quote:string[]=[];while(i<lines.length&&lines[i].startsWith('> '))quote.push(lines[i++].slice(2));
      blocks.push(<blockquote key={key} className="border-l-2 border-accent pl-3 text-muted-foreground whitespace-pre-wrap">{inline(quote.join('\n'))}</blockquote>);continue;
    }
    if(bullet.test(l)||numbered.test(l)){
      const ordered=numbered.test(l),re=ordered?numbered:bullet,items:string[]=[];
      while(i<lines.length&&re.test(lines[i]))items.push(lines[i++].match(re)![1]);
      if(legacy&&!ordered&&items.every(s=>/^[a-z][a-z0-9_]* = /.test(s))){
        blocks.push(<ul key={key} className="space-y-2">{items.map((s,j)=><LegacyRow key={j} line={s}/>)}</ul>);continue;
      }
      const Tag=ordered?'ol':'ul';
      blocks.push(<Tag key={key} className={`space-y-1.5 pl-5 marker:text-muted-foreground ${ordered?'list-decimal':'list-disc'}`}>{items.map((s,j)=><li key={j} className="pl-1">{inline(s)}</li>)}</Tag>);continue;
    }
    const para=[l];i++;
    while(i<lines.length&&!special(lines,i))para.push(lines[i++]);
    blocks.push(<p key={key} className="whitespace-pre-wrap">{inline(para.join('\n'))}</p>);
  }
  return <div className="min-w-0 space-y-3 break-words text-sm leading-6 text-foreground [overflow-wrap:anywhere]">{blocks}</div>;
}
