const sections=document.querySelectorAll('[data-daily-board]');
const formatTime=value=>new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'});
const formatAverage=value=>value.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
const ownTag='#22QJG0';

function element(tag,text){
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 return node;
}

function tableFor(rows){
 const table=element('table');
 const heading=table.createTHead().insertRow();
 for(const label of ['Rang','Clan','Ø Punkte','Offen']){
  const cell=element('th',label);
  cell.scope='col';
  heading.append(cell);
 }
 const body=table.createTBody();
 for(const clan of rows){
  const row=body.insertRow();
  if(clan.tag===ownTag)row.classList.add('daily-highlight');
  row.insertCell().textContent=clan.rank;
  const name=element('th',clan.name);
  name.scope='row';
  row.append(name);
  row.insertCell().textContent=formatAverage(clan.average);
  row.insertCell().textContent=clan.remaining??'—';
 }
 return table;
}

function renderRanking(section,{latest,board,running,battleDay}){
 const status=section.querySelector('.daily-status');
 const own=section.querySelector('.daily-own');
 const frame=section.querySelector('.daily-table-frame');
 status.textContent=latest
  ? `Letzter Abruf: ${formatTime(latest.checkedAt)} · ${latest.error??`${latest.received} von ${latest.eligible} Clans abgerufen · ${latest.withAverage} gewertet`}`
  : 'Warte auf den ersten Abruf.';
 if(!battleDay)status.textContent='Trainingsphase. Tagesränge werden am nächsten Kampftag wieder abgefragt.';
 if(battleDay&&latest?.rateLimited)status.textContent+=' · API-Limit erreicht.';
 if(board&&board.finishedAt!==latest?.checkedAt)status.textContent+=' · Angezeigter Stand: '+formatTime(board.finishedAt)+'.';
 if(battleDay&&running)status.textContent+=' · Abruf läuft.';
 const clan=board?.own;
 own.textContent=clan
  ? `Platz ${clan.rank} · ${formatAverage(clan.average)} Ø Punkte · ${clan.remaining??'—'} offen`
  : 'War Imperium hat in diesem Stand keinen auswertbaren Rang.';
 frame.replaceChildren(board?.top.length?tableFor(board.top):element('p','Keine Clans mit auswertbarem Punkteschnitt.'));
}

async function load(){
 try{
  const response=await fetch('/api/tagesrang-de');
  if(!response.ok)throw Error('Abrufstatus konnte nicht geladen werden.');
  const data=await response.json();
  for(const section of sections)renderRanking(section,data[section.dataset.dailyBoard]);
  for(const [id,label,benchmark] of [['world-benchmark','Weltweit',data.worldBenchmark],['germany-benchmark','Deutschland',data.germanyBenchmark]]){
   if(!benchmark)continue;
   const {received,eligible,target,elapsedMs,concurrency}=benchmark;
   const seconds=Math.floor(elapsedMs/1000);
   document.getElementById(id).textContent=`${label} · ${concurrency??4} parallel · ${received} von ${eligible??target} erfolgreich · ${Math.floor(seconds/60)} Min. ${seconds%60} Sek.`;
  }
 }catch(error){
  for(const section of sections)section.querySelector('.daily-status').textContent=error.message;
 }
}
load();
setInterval(()=>{if(!document.hidden)load();},15000);

async function loadWarCards(){
 const status=document.getElementById('war-card-status');
 try{
  const response=await fetch('/api/war-card-stats');
  if(!response.ok)throw Error('Kartenstatistik konnte nicht geladen werden.');
  const {day,stats,running,window:range}=await response.json();
  if(!stats){
   status.textContent=running?'Kampfverläufe werden abgerufen.':'Für diesen Kampftag sind noch keine Kartenstatistiken gespeichert.';
   document.getElementById('war-card-table').replaceChildren();
   return;
  }
  const period=range?`${formatTime(range.start)} bis ${formatTime(range.end)}`:day;
  const checked=stats.updatedAt?`Stand ${formatTime(stats.updatedAt)} · ${stats.players}/${stats.rosterSize} Spieler abgerufen`:'Warte auf den ersten Abruf';
  status.textContent=`${period} · ${checked} · ${stats.games} Einzelspiele ausgewertet · ${stats.excluded} Einträge ohne eindeutige Einzelspielwertung${running?' · Abruf läuft':''}`;
  const table=element('table');
  table.className='war-card-table';
  const heading=table.createTHead().insertRow();
  for(const label of ['Karte',`Einsätze / ${range?.limit??200}`,'Siege','Niederl.','Siegquote']){
   const cell=element('th',label);
   cell.scope='col';
   heading.append(cell);
  }
  const body=table.createTBody();
  for(const card of stats.cards){
   const row=body.insertRow(),name=element('th');
   name.scope='row';
   if(card.image){
    const image=element('img');
    image.src=card.image;
    image.alt='';
    image.loading='lazy';
    name.append(image);
   }
   name.append(document.createTextNode(card.name));
   if(card.variant)name.append(element('small',card.variant));
   row.append(name);
   for(const value of [card.used,card.wins,card.losses,card.used?formatAverage(card.wins/card.used*100)+' %':'—'])row.insertCell().textContent=value;
  }
  document.getElementById('war-card-table').replaceChildren(table);
 }catch(error){status.textContent=error.message;}
}
loadWarCards();
setInterval(()=>{if(!document.hidden)loadWarCards();},60000);
