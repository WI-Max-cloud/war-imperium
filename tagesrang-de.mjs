const status=document.getElementById('daily-status');
const own=document.getElementById('daily-own');
const top=document.getElementById('daily-top');
const boardStatus=document.getElementById('daily-board-status');
const formatTime=value=>new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'});
const formatAverage=value=>value.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
const describe=row=>`Platz ${row.rank} · ${formatAverage(row.average)} Punkte pro Angriff · ${row.remaining} Angriffe offen`;

async function load(){
 try{
  const response=await fetch('/api/tagesrang-de');
  if(!response.ok)throw Error('Abrufstatus konnte nicht geladen werden.');
  const {latest,board,running,verified,worldBenchmark,germanyBenchmark}=await response.json();
  status.textContent=latest
   ? `Letzter Abruf: ${formatTime(latest.checkedAt)} · ${latest.error??`${latest.received} von ${latest.eligible} Clans abgerufen · ${latest.withAverage} mit Punkteschnitt`}`
   : 'Warte auf den ersten API-Probelauf.';
  if(latest?.rateLimited)status.textContent+=' · API-Limit erreicht.';
  if(running)status.textContent+=' · Abruf läuft.';
  else if(latest&&!verified)status.textContent+=' · Stündlicher Abruf wartet auf einen vollständigen Probelauf.';
  for(const [element,benchmark] of [['world-benchmark',worldBenchmark],['germany-benchmark',germanyBenchmark]]){
   if(!benchmark)continue;
   const {status,received,attempted,eligible,target,elapsedMs,concurrency}=benchmark;
   const seconds=Math.floor(elapsedMs/1000);
   const detail={running:'Läuft',completed:'Abgeschlossen','rate-limited':'API-Limit erreicht',failed:'Fehlgeschlagen',interrupted:'Unterbrochen'}[status];
   document.getElementById(element).textContent=`${detail} · ${concurrency??4} parallel · ${received} von ${eligible??target} Clans erfolgreich · ${attempted} Anfragen · ${Math.floor(seconds/60)} Min. ${seconds%60} Sek.`;
  }
  if(!board)return;
  boardStatus.textContent=`Ranglistenstand: ${formatTime(board.finishedAt)} · ${board.withAverage} von ${board.eligible} Clans gewertet`;
  own.textContent=board.own?describe(board.own):'War Imperium hat in diesem Abruf keinen auswertbaren Punkteschnitt.';
  top.replaceChildren(...board.top.map(row=>{
   const item=document.createElement('li');
   const copy=document.createElement('div'),name=document.createElement('h3'),details=document.createElement('p');
   name.textContent=row.name;
   details.textContent=describe(row);
   copy.append(name,details);
   item.append(copy);
   return item;
  }));
 }catch(error){status.textContent=error.message;}
}
load();
setInterval(()=>{if(!document.hidden)load();},15000);
