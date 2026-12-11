const ns='http://www.w3.org/2000/svg',hours=[12,16,20,0,6,10],colors=['#73ddff','#ff5873','#ffd36b','#b89aff'];
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const svgNode=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;};
export function averageChartModel(samples,selected){return [1,2,3,4].filter(day=>selected.has(day)).map(day=>({day,color:colors[day-1],points:hours.map((hour,index)=>{const s=samples.find(s=>s.day===day&&s.hour===hour);return s&&Number.isFinite(s.average)?{...s,index,x:70+index*106,y:245-(Math.max(150,Math.min(200,s.average))-150)*3.9}:null;})}));}
export function mountWarAverageChart(host,tag){
 host.className='war-average-chart';const heading=el('h3','Punkteschnitt im Tagesverlauf'),filters=el('div',undefined,'war-average-filters'),weekLabel=el('label','Clankriegswoche'),weekSelect=el('select');weekSelect.setAttribute('aria-label','Clankriegswoche auswählen');weekLabel.append(weekSelect);
 const days=el('details',undefined,'war-average-days'),summary=el('summary','Kampftage auswählen'),choices=el('div'),selected=new Set([1,2,3,4]);days.append(summary,choices);
 for(const day of [1,2,3,4]){const label=el('label'),input=el('input');input.type='checkbox';input.checked=true;input.value=String(day);label.append(input,document.createTextNode('Kampftag '+day));choices.append(label);input.onchange=()=>{if(input.checked)selected.add(day);else selected.delete(day);draw();};}
 filters.append(weekLabel,days);const note=el('p','Messzeiten: 12, 16, 20, 24, 6 und 10 Uhr · Europe/Berlin','war-average-note'),status=el('p','','war-average-status'),plot=el('div'),legend=el('div',undefined,'war-average-legend'),values=el('details',undefined,'war-average-values');status.setAttribute('role','status');host.append(heading,filters,note,status,plot,legend,values);
 const attackCount=p=>Number.isInteger(p?.remaining)&&p.remaining>=0?p.remaining:null;
 let data,loading=false,weekKeys='';const format=n=>n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
 const weekName=value=>{const end=new Date(value+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+6);return value.split('-').reverse().join('.')+' – '+end.toISOString().slice(0,10).split('-').reverse().join('.');};
 function draw(){
  const week=data?.weeks.find(w=>w.week===weekSelect.value),series=averageChartModel(week?.samples??[],selected);plot.replaceChildren();legend.replaceChildren();values.replaceChildren(el('summary','Messwerte anzeigen'));
  const svg=svgNode('svg',{viewBox:'0 0 640 300',role:'img','aria-label':'Punkteschnitt von 150 bis 200 und offene Angriffe an sechs Messzeiten'});svg.append(svgNode('title',{},'Punkteschnitt je Kampftag'),svgNode('rect',{x:0,y:0,width:640,height:300,fill:'#06192b',rx:8}));
  for(const value of [150,160,170,180,190,200]){const y=245-(value-150)*3.9;svg.append(svgNode('line',{x1:70,x2:600,y1:y,y2:y,stroke:'#28465d','stroke-width':1}),svgNode('text',{x:57,y:y+6,fill:'#b9d8e9','text-anchor':'end','font-size':18},String(value)));}
  hours.forEach((hour,i)=>svg.append(svgNode('text',{x:70+i*106,y:278,fill:'#c8e8f7','text-anchor':'middle','font-size':18},(hour===0?24:hour)+' Uhr')));
  let count=0;
  const labels=[];
  for(const line of series){const item=el('span','● Kampftag '+line.day,'war-day-'+line.day);legend.append(item);let previous;
   for(const p of line.points){if(!p){previous=null;continue;}count++;if(previous)svg.append(svgNode('line',{x1:previous.x,y1:previous.y,x2:p.x,y2:p.y,stroke:line.color,'stroke-width':3}));
    const remaining=attackCount(p),attackText=remaining===null?'':' · Offene Angriffe: '+remaining;
    if(remaining!==null)labels.push({point:p,color:line.color,remaining});
    const dot=svgNode('circle',{cx:p.x,cy:p.y,r:5,fill:line.color,stroke:'#06192b','stroke-width':1.5,tabindex:0});dot.append(svgNode('title',{},'Kampftag '+line.day+' · '+(p.hour===0?24:p.hour)+' Uhr: '+format(p.average)+attackText+' · gemessen '+new Date(p.recordedAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})));svg.append(dot);
    if(p.average<150||p.average>200)svg.append(svgNode('text',{x:p.x,y:p.y+(p.average<150?-12:23),fill:line.color,'text-anchor':'middle','font-size':18},p.average<150?'↓':'↑'));previous=p;
   }
  }
  const labelPositions=new Map();
  for(const {point:p,color,remaining} of labels){
   const used=labelPositions.get(p.x)??[];
   // Try nearby positions first when multiple kampftage share this hour.
   const candidates=[-12,24,-34,46,-56,68,-78,90];
   const offset=candidates.find(d=>p.y+d>=20&&p.y+d<=255&&used.every(y=>Math.abs(p.y+d-y)>=18))??-12;
   used.push(p.y+offset);
   labelPositions.set(p.x,used);
   svg.append(svgNode('text',{x:p.x,y:p.y+offset,fill:color,stroke:'#06192b','stroke-width':4,'paint-order':'stroke','stroke-linejoin':'round','text-anchor':'middle','font-size':19,'font-weight':700,'aria-hidden':true},String(remaining)));
  }
  if(labels.length)legend.append(el('span','Zahl am Punkt: offene Clanangriffe'));
  plot.append(svg);status.textContent=!selected.size?'Bitte mindestens einen Kampftag auswählen.':count?'':'Für diese Auswahl liegen noch keine Messwerte vor. Vergangene Messzeiten werden nicht nachträglich geschätzt.';
  const table=el('table'),thead=el('thead'),header=el('tr');for(const text of ['Tag',...hours.map(h=>(h===0?24:h)+' Uhr')]){const th=el('th',text);th.scope='col';header.append(th);}thead.append(header);table.append(thead);const body=el('tbody');
  for(const line of series){const row=el('tr'),name=el('th',String(line.day));name.scope='row';row.append(name);for(const p of line.points){const remaining=attackCount(p),cell=el('td',p?format(p.average)+(remaining===null?'':' ('+remaining+' offen)'):'—');if(p)cell.title=new Date(p.recordedAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin'});row.append(cell);}body.append(row);}table.append(body);values.append(table);
 }
 async function refresh(){if(loading)return;loading=true;try{const r=await fetch('/api/war-average-history?clan='+encodeURIComponent(tag)),d=await r.json();if(!r.ok)throw Error(d.error||'Messwerte konnten nicht geladen werden.');data=d;const keys=d.weeks.map(w=>w.week).join();if(keys!==weekKeys){const chosen=weekSelect.value;weekSelect.replaceChildren(...d.weeks.map(w=>{const option=el('option',weekName(w.week));option.value=w.week;return option;}));if(d.weeks.some(w=>w.week===chosen))weekSelect.value=chosen;weekKeys=keys;}draw();}catch(e){status.textContent=e.message;}finally{loading=false;}}
 weekSelect.onchange=draw;refresh();return {refresh};
}
