import {useState} from 'react';
import {dateLabel,monthDays,shiftMonth,toggleMoment,momentKey,viewingTimes,type ViewingMoment} from './viewingMoments';
import './viewingCalendar.css';
export default function ViewingCalendar({window,value,onChange,disabled=false}:{window:{vanaf:string;tot:string};value:ViewingMoment[];onChange:(m:ViewingMoment[])=>void;disabled?:boolean}){
 const [month,setMonth]=useState(window.vanaf.slice(0,7)),[day,setDay]=useState(window.vanaf);
 const current=month<window.vanaf.slice(0,7)?window.vanaf.slice(0,7):month>window.tot.slice(0,7)?window.tot.slice(0,7):month;
 const selected=day>=window.vanaf&&day<=window.tot&&day.startsWith(current)?day:current===window.vanaf.slice(0,7)?window.vanaf:current+'-01';
 const {offset,days,label}=monthDays(current);
 const previous=shiftMonth(current,-1),next=shiftMonth(current,1);
 return <div className="view-calendar">
 <p>Selecteer één tot vijf gelijkwaardige alternatieven, op één of meerdere dagen. Tijden zijn in Nederlandse lokale tijd.</p>
 <div className="view-calendar-nav"><button type="button" className="secondary" aria-label="Vorige maand" disabled={disabled||previous<window.vanaf.slice(0,7)} onClick={()=>setMonth(previous)}>‹</button><strong>{label}</strong><button type="button" className="secondary" aria-label="Volgende maand" disabled={disabled||next>window.tot.slice(0,7)} onClick={()=>setMonth(next)}>›</button></div>
 <div className="view-calendar-days">{['Ma','Di','Wo','Do','Vr','Za','Zo'].map(d=><span key={d}>{d}</span>)}{Array.from({length:offset},(_,i)=><span key={'blank'+i}/>)}{days.map(d=><button type="button" key={d} aria-label={dateLabel(d)} aria-pressed={selected===d} disabled={disabled||d<window.vanaf||d>window.tot} data-marked={value.some(m=>m.datum===d)} className={selected===d?'primary':'secondary'} onClick={()=>{setMonth(current);setDay(d);}}>{Number(d.slice(-2))}{value.some(m=>m.datum===d)&&<span className="view-calendar-dot" aria-hidden="true"/>}</button>)}</div>
 <strong>{dateLabel(selected)}</strong>
 <div className="view-calendar-times">{viewingTimes.map(t=>{const m={datum:selected,tijd:t},active=value.some(v=>momentKey(v)===momentKey(m));return <button type="button" key={t} aria-pressed={active} className={active?'primary':'secondary'} disabled={disabled||(!active&&value.length>=5)} onClick={()=>onChange(toggleMoment(value,m))}>{t}</button>;})}</div>
 <div className="view-calendar-nav"><strong>Voorkeursmomenten</strong><span>{value.length}/5</span></div>
 {value.length===0?<p>Nog geen momenten geselecteerd.</p>:<ul className="view-calendar-selection">{value.map(m=><li key={momentKey(m)}><span>{dateLabel(m.datum)} · {m.tijd} uur</span><button type="button" className="secondary" disabled={disabled} aria-label={'Verwijder '+dateLabel(m.datum)+' '+m.tijd} onClick={()=>onChange(toggleMoment(value,m))}>×</button></li>)}</ul>}
 <small>Dit zijn voorkeursmomenten, geen live beschikbaarheid. Er worden geen interne agenda-afspraken getoond.</small>
 </div>;
}
