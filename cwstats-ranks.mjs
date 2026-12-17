const clanTag = '#22QJG0';
const interval = 30 * 60 * 1000;
const storageKey = 'cwstats-clan-ranks';

const leaderboards = {
 'daily-de': '/leaderboard/daily/de',
 'daily-world': '/leaderboard/daily/global',
 'war-de': '/leaderboard/war/de',
 'war-world': '/leaderboard/war/global',
 'ratings-l2': '/leaderboard/ratings?league=legendary2',
 'ratings-l3': '/leaderboard/ratings'
};

function findClan(data){
 if(!data || typeof data !== 'object')return;
 const clan = Array.isArray(data.clans) && data.clans.find(row => row?.tag === clanTag);
 if(clan)return clan;
 for(const value of Object.values(data)){
  const found = findClan(value);
  if(found)return found;
 }
}

export function parseClanRank(html, daily){
 // CWStats embeds all leaderboard rows in its public page, beyond the first visible page.
 for(const script of html.matchAll(/<script>self\.__next_f\.push\((\[1,.*?\])\)\s*<\/script>/gs)){
  const [, payload] = JSON.parse(script[1]);
  for(const entry of payload.split('\n')){
   const json = entry.match(/^[a-f0-9]+:([\[{].*)$/i)?.[1];
   if(!json)continue;
   const clan = findClan(JSON.parse(json));
   if(!clan)continue;
   const rank = daily ? clan.dailyRank : clan.rank;
   if(daily && clan.notRanked !== false)return null;
   // CWStats prefixes tied daily ranks with T.
   if(typeof rank === 'string')return /^T?[1-9]\d*$/.test(rank) ? rank : null;
   return Number.isSafeInteger(rank) && rank > 0 ? String(rank) : null;
  }
 }
 return null;
}

export function cwstatsRanks(storage,{request=fetch,now=Date.now}={}){
 let snapshot, loading, checking;
 async function read(){
  if(snapshot)return snapshot;
  loading??=storage.read(storageKey,{checkedAt:null,ranks:{}})
   .then(saved=>snapshot=saved)
   .finally(()=>{loading=null;});
  return loading;
 }

 async function update(){
  const previous = await read();
  if(previous.checkedAt!==null && now()-previous.checkedAt<interval)return;
  const checkedAt = now();
  const results = await Promise.allSettled(Object.entries(leaderboards).map(async ([id,path])=>{
   const response = await request('https://cwstats.com'+path,{
    signal:AbortSignal.timeout(12000),
    redirect:'error'
   });
   if(!response.ok)throw Error('CWStats HTTP '+response.status);
   return [id,parseClanRank(await response.text(),id.startsWith('daily-'))];
  }));
  const ranks = {...previous.ranks};
  for(const result of results){
   if(result.status!=='fulfilled')continue;
   const [id,rank] = result.value;
   if(rank!==null)ranks[id]=rank;
  }
  snapshot={checkedAt,ranks};
  await storage.write(storageKey,snapshot);
 }

 function refresh(){
  checking??=update().finally(()=>{checking=null;});
  return checking;
 }

 function start(){
  const tick=()=>refresh().catch(error=>console.warn('CWStats-Aktualisierung:',error.message));
  tick();
  const timer=setInterval(tick,60 * 1000);
  timer.unref();
  return ()=>clearInterval(timer);
 }

 return {read,refresh,start};
}
