import {setTimeout as delay} from 'node:timers/promises';

const target=1000;
const batchSize=10;
const batchPause=750;

async function worldTags(api){
 const tags=new Set(),cursors=new Set();
 let cursor;
 do{
  const path='locations/global/rankings/clanwars?limit='+target;
  const page=await api(path+(cursor?'&after='+encodeURIComponent(cursor):''));
  if(!Array.isArray(page.items))throw Error('Unerwartetes Format der Weltrangliste.');
  for(const clan of page.items)if(/^#[A-Z0-9]+$/.test(clan.tag))tags.add(clan.tag);
  cursor=page.paging?.cursors?.after;
  if(cursor&&cursors.has(cursor))throw Error('Die API wiederholt eine Ranglistenseite.');
  cursors.add(cursor);
 }while(cursor&&tags.size<target);
 return [...tags].slice(0,target);
}

export async function benchmarkWorldWar(api,progress,{pause=()=>delay(batchPause),loadTags=worldTags}={}){
 const tags=await loadTags(api);
 progress.eligible=tags.length;
 if(!tags.length)throw Error('Keine gültigen Clan-Tags in der Rangliste.');
 for(let index=0;index<tags.length;index+=batchSize){
  if(index)await pause();
  const batch=tags.slice(index,index+batchSize);
  progress.attempted+=batch.length;
  const results=await Promise.allSettled(batch.map(async tag=>{
   const race=await api('clans/'+encodeURIComponent(tag)+'/currentriverrace');
   if(race?.clan?.tag!==tag||!Array.isArray(race.clan.participants))throw Error('Ungültige Flussrennen-Daten.');
  }));
  progress.received+=results.filter(result=>result.status==='fulfilled').length;
  progress.failed=progress.attempted-progress.received;
  if(results.some(result=>result.reason?.message?.startsWith('API-Limit erreicht'))){
   progress.rateLimited=true;
   break;
  }
  if(results.some(result=>result.reason?.message?.startsWith('API-Zugriff verweigert')))throw Error('Clash-Royale-API verweigert den Zugriff.');
 }
}

export function worldWarBenchmark(storage,api,{storageKey='world-war-benchmark-10',loadTags}={}){
 let state=null, running=false;
 async function read(){
  const saved=state??await storage.read(storageKey,null);
  if(!saved)return null;
  const elapsedMs=(saved.finishedAt?Date.parse(saved.finishedAt):Date.now())-Date.parse(saved.startedAt);
  return {...saved,elapsedMs,status:saved.status==='running'&&!running?'interrupted':saved.status};
 }
 async function start(){
  if(running)return;
  running=true;
  try{
   if(await storage.read(storageKey,null))return;
   state={status:'running',target,concurrency:batchSize,eligible:null,attempted:0,received:0,failed:0,rateLimited:false,startedAt:new Date().toISOString()};
   await storage.write(storageKey,state);
   try{
    await benchmarkWorldWar(api,state,{loadTags});
    state.status=state.rateLimited?'rate-limited':'completed';
   }catch(error){
    state.status='failed';
    console.warn('Clan-API-Test:',error.message);
   }
   state.finishedAt=new Date().toISOString();
   await storage.write(storageKey,state);
   console.log('Clan-API-Test:',await read());
  }finally{running=false;}
 }
 return {read,start};
}
