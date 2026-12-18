import {battleDateKey} from './war-average-recording.mjs';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {raceSummary} from './current-race.mjs';
import {germanyLocation} from './war-trophy-ranks.mjs';

export async function germanLegendaryTwoTags(api){
 const location = await germanyLocation(api);
 if(!location)throw Error('Deutschland fehlt in der Ortsliste.');
 const clans = new Set(), cursors = new Set();
 let cursor;
 do{
  const path = 'locations/'+encodeURIComponent(location)+'/rankings/clanwars?limit=1000';
  const page = await api(path+(cursor?'&after='+encodeURIComponent(cursor):''));
  if(!Array.isArray(page.items))throw Error('Unerwartetes Ranglistenformat.');
  for(const clan of page.items){
   if(clan.clanScore>=4000 && clan.clanScore<5000 && /^#[A-Z0-9]+$/.test(clan.tag))clans.add(clan.tag);
  }
  cursor=page.items.some(clan=>clan.clanScore<4000)?null:page.paging?.cursors?.after;
  if(cursor && cursors.has(cursor))throw Error('Die API wiederholt eine Ranglistenseite.');
  cursors.add(cursor);
 }while(cursor);

 return [...clans];
}

const halfHour = 30 * 60 * 1000;

export async function collectDailyWar(api,loadTags,{concurrency=5,pause=()=>delay(750)}={}){
 const startedAt = new Date();
 const clans = await loadTags(api);
 if(!clans.length)throw Error('Keine Clans in der ausgewählten Rangliste gefunden.');
 const rows=[];
 const result={eligible:clans.length,attempted:0,received:0,withAverage:0,failed:0,rateLimited:false};
 for(let index=0;index<clans.length;index+=concurrency){
  if(index)await pause();
  const batch=clans.slice(index,index+concurrency);
  result.attempted+=batch.length;
  const checks=await Promise.allSettled(batch.map(async tag=>{
   const race=await api('clans/'+encodeURIComponent(tag)+'/currentriverrace');
   const summary=raceSummary(race,{items:[]},tag.slice(1));
   const clan=summary.clans.find(clan=>clan.tag===tag);
   if(!summary.warDay || !Number.isFinite(clan?.average))return null;
   return {tag,name:clan.name??tag,average:clan.average,remaining:clan.remaining};
  }));
  for(const check of checks){
   if(check.status==='fulfilled'){
    result.received++;
    if(check.value)rows.push(check.value);
   }else{
    result.failed++;
    if(check.reason?.message?.startsWith('API-Limit erreicht'))result.rateLimited=true;
    if(check.reason?.message?.startsWith('API-Zugriff verweigert'))throw check.reason;
   }
  }
  if(result.rateLimited)break;
 }
 result.withAverage=rows.length;
 rows.sort((a,b)=>b.average-a.average||a.tag.localeCompare(b.tag));
 const ranked=rows.map((row,index)=>({...row,rank:index>0&&rows[index-1].average===row.average?null:index+1}));
 let rank=0;
 for(const row of ranked){rank=row.rank??rank;row.rank=rank;}
 return {...result,top:ranked.slice(0,10),own:ranked.find(row=>row.tag==='#22QJG0')??null,startedAt:startedAt.toISOString(),finishedAt:new Date().toISOString()};
}

export function dailyWarRanking(storage,api,{key,loadTags,concurrency}){
 let running=null, snapshot=null;
 async function read(){
  snapshot??=await storage.read(key,{latest:null,board:null});
  const battleDate=battleDateKey();
  const measured=Date.parse(snapshot.board?.startedAt);
  const board=battleDate&&Number.isFinite(measured)&&battleDateKey(new Date(measured))===battleDate?snapshot.board:null;
  return {...snapshot,board,battleDay:!!battleDate,running:!!running};
 }
 function refresh(slot){
  if(!battleDateKey()||!battleDateKey(new Date(slot)))return Promise.resolve();
  if(running)return running;
  running=(async()=>{
   const saved=await read();
   if(saved.latest?.slot===slot)return;
   let latest, board=snapshot.board;
   try{
    const result=await collectDailyWar(api,loadTags,{concurrency});
    latest={...result,slot,checkedAt:result.finishedAt};
    if(result.withAverage || result.received===result.eligible)board=result;
   }catch(error){
    latest={slot,checkedAt:new Date().toISOString(),error:error.message.startsWith('API-')?error.message:'Der Ranglistenabruf ist fehlgeschlagen.'};
   }
   const next={latest,board};
   await storage.write(key,next);
   snapshot=next;
  })().finally(()=>{running=null;});
  return running;
 }
 function start(){
  let timer;
  function schedule(){
   const now=Date.now();
   const slot=(Math.floor(now/halfHour)+1)*halfHour;
   timer=setTimeout(()=>{
    schedule();
    refresh(slot).catch(error=>console.warn(key,error.message));
   },slot-now);
   timer.unref();
  }
  schedule();
  return ()=>clearTimeout(timer);
 }
 return {read,start};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{
  if(!process.env.CLASH_API_KEY)throw Error('CLASH_API_KEY fehlt in dieser Ausführungsumgebung.');
  const {api} = await import('./server.mjs');
  console.log(JSON.stringify(await collectDailyWar(path=>api(path,true),germanLegendaryTwoTags),null,2));
 }catch(error){
  console.error(error.message);
  process.exitCode=1;
 }
}
