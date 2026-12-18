import {setTimeout as delay} from 'node:timers/promises';

const target=1000;
const batchSize=10;
const batchPause=750;

export async function worldTags(api){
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

export async function benchmarkWorldWar(api,progress,{pause=()=>delay(batchPause),loadTags=worldTags,concurrency=batchSize,maxFailures=Infinity}={}){
 const tags=await loadTags(api);
 progress.eligible=tags.length;
 if(!tags.length)throw Error('Keine gültigen Clan-Tags in der Rangliste.');
 for(let index=0;index<tags.length;index+=concurrency){
  if(index)await pause();
  const batch=tags.slice(index,index+concurrency);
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
  if(progress.failed>=maxFailures){progress.failureLimit=true;break;}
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


export function worldWarBenchmarkSeries(storage,api){
 const key='world-war-benchmark-series-20-50-100';
 let state=null;
 async function read(){return state??await storage.read(key,null);}
 async function start(){
  if(await read())return;
  state={status:'running',stages:[]};
  await storage.write(key,state);
  try{
   const tags=await worldTags(api);
   for(const concurrency of [20,50,100]){
    const stage={concurrency,eligible:tags.length,attempted:0,received:0,failed:0,rateLimited:false};
    state.stages.push(stage);
    const started=Date.now();
    await benchmarkWorldWar(api,stage,{concurrency,loadTags:async()=>tags,maxFailures:3});
    stage.elapsedMs=Date.now()-started;
    if(stage.rateLimited||stage.failureLimit){
     state.status=stage.rateLimited?'rate-limited':'failure-limit';
     break;
    }
    await storage.write(key,state);
   }
   if(state.status==='running')state.status='completed';
  }catch(error){
   state.status='failed';
   console.warn('Clan-API-Testreihe:',error.message);
  }
  await storage.write(key,state);
 }
 return {read,start};
}
