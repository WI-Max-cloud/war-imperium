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

export async function probeDailyWarGermany(api,{pause=()=>delay(2000)}={}){
 const clans=await germanLegendaryTwoTags(api);
 const startedAt = new Date();
 const rows=[];
 const result = {eligible:clans.length,attempted:0,received:0,withAverage:0,failed:0,rateLimited:false};
 for(const tag of clans){
  if(result.attempted)await pause();
  result.attempted++;
  try{
   const race = await api('clans/'+encodeURIComponent(tag)+'/currentriverrace');
   const summary = raceSummary(race,{items:[]},tag.slice(1));
   result.received++;
   const clan = summary.clans.find(clan=>clan.tag===tag);
   if(summary.warDay && Number.isFinite(clan?.average)){
    result.withAverage++;
    rows.push({tag,name:clan.name??tag,average:clan.average,remaining:clan.remaining});
   }
  }catch(error){
   result.failed++;
   if(error.message.startsWith('API-Limit erreicht')){
    result.rateLimited=true;
    break;
   }
   if(error.message.startsWith('API-Zugriff verweigert'))throw error;
  }
 }
 rows.sort((a,b)=>b.average-a.average||a.tag.localeCompare(b.tag));
 const ranked=rows.map((row,index)=>({...row,rank:index>0&&rows[index-1].average===row.average?null:index+1}));
 let rank=0;
 for(const row of ranked){rank=row.rank??rank;row.rank=rank;}
 return {...result,top:ranked.slice(0,10),own:ranked.find(row=>row.tag==='#22QJG0')??null,startedAt:startedAt.toISOString(),finishedAt:new Date().toISOString()};
}

export function dailyWarGermany(storage,api){
 const key='daily-war-de-test';
 let running=null, snapshot=null;
 async function read(){
  snapshot??=await storage.read(key,{latest:null,board:null,verified:false});
  return {...snapshot,running:!!running};
 }
 function refresh(){
  if(running)return running;
  running=(async()=>{
   const saved=await read();
   if(saved.latest && Date.now()-Date.parse(saved.latest.checkedAt)<3600000)return;
   let latest, board=saved.board, verified=saved.verified;
   try{
    const result=await probeDailyWarGermany(api);
    latest={...result,checkedAt:result.finishedAt};
    verified ||= result.eligible>0 && result.received===result.eligible && !result.rateLimited;
    if(result.withAverage)board=result;
   }catch(error){
    latest={checkedAt:new Date().toISOString(),error:error.message.startsWith('API-')?error.message:'Der Abruf der deutschen Rangliste ist fehlgeschlagen.'};
   }
   const next={latest,board,verified};
   await storage.write(key,next);
   snapshot=next;
   console.log('Tagesrang Deutschland:',latest.error??{eligible:latest.eligible,received:latest.received,withAverage:latest.withAverage,rateLimited:latest.rateLimited});
  })().finally(()=>{running=null;});
  return running;
 }
 function start(){
  const tick=()=>read().then(state=>{
   if(!state.latest || state.verified)return refresh();
  }).catch(error=>console.warn('Tagesrang Deutschland:',error.message));
  tick();
  const timer=setInterval(tick,60000);
  timer.unref();
  return ()=>clearInterval(timer);
 }
 return {read,start};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 try{
  if(!process.env.CLASH_API_KEY)throw Error('CLASH_API_KEY fehlt in dieser Ausführungsumgebung.');
  const {api} = await import('./server.mjs');
  console.log(JSON.stringify(await probeDailyWarGermany(path=>api(path,true)),null,2));
 }catch(error){
  console.error(error.message);
  process.exitCode=1;
 }
}
