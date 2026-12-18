import {clanRanking} from './rankings.mjs';

const clanTag = '22QJG0';
const interval = 15 * 60 * 1000;
const storageKey = 'war-trophy-badge-ranks';

export async function germanyLocation(api){
 const clan = await api('clans/%23'+clanTag);
 if(clan.location?.countryCode==='DE' && clan.location.id)return clan.location.id;
 const locations = await api('locations?limit=1000');
 return locations.items.find(location=>location.countryCode==='DE')?.id;
}

export function warTrophyRanks(storage,api,{now=Date.now}={}){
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
  const checks = await Promise.allSettled([
   germanyLocation(api).then(location=>clanRanking(api,clanTag,location,'clanwars')),
   clanRanking(api,clanTag,'global','clanwars')
  ]);
  const ranks = {...previous.ranks};
  for(const [index,id] of ['war-de','war-world'].entries()){
   const check = checks[index];
   if(check.status==='fulfilled' && (check.value.rank || check.value.complete)){
    ranks[id]=check.value.rank;
   }else{
    console.warn('Kriegstrophäen-Rangliste:',id,check.value?.error??'Platzierung konnte nicht bestätigt werden.');
   }
  }
  snapshot={checkedAt,ranks};
  await storage.write(storageKey,snapshot);
 }

 function refresh(){
  checking??=update().finally(()=>{checking=null;});
  return checking;
 }

 function start(){
  const tick=()=>refresh().catch(error=>console.warn('Kriegstrophäen-Aktualisierung:',error.message));
  tick();
  const timer=setInterval(tick,60 * 1000);
  timer.unref();
  return ()=>clearInterval(timer);
 }

 return {read,refresh,start};
}
