import {warClans,warClan} from './war-clans.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';
export const sampleHours=[12,16,20,0,6,10];
const zone=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function berlinTime(now=new Date()){return Object.fromEntries(zone.formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));}
function berlinBattleDate(now){
 const local=berlinTime(now),date=new Date(Date.UTC(local.year,local.month-1,local.day));
 if(local.hour<12)date.setUTCDate(date.getUTCDate()-1);
 return date;
}
export function battleDateKey(now=new Date()){
 const date=berlinBattleDate(now);
 const day=date.getUTCDay();
 return day===0||day>=4?date.toISOString().slice(0,10):null;
}
export function recordingWeek(now=new Date()){
 const date=berlinBattleDate(now);
 date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);return date.toISOString().slice(0,10);
}
export function sampleSlot(now=new Date()){const p=berlinTime(now);return sampleHours.includes(p.hour)&&p.minute<5?{hour:p.hour,week:recordingWeek(now)}:null;}
export function recordingAuthorized(header,token){if(typeof token!=='string'||token.length<32||typeof header!=='string')return false;const hash=t=>createHash('sha256').update(t).digest();return timingSafeEqual(hash(header),hash('Bearer '+token));}
const previousWeek=(week,n)=>{const d=new Date(week+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-7*n);return d.toISOString().slice(0,10);};
export function warAverageRecording(storage,getRace,{now=()=>new Date()}={}){
 let queue=Promise.resolve();const locked=fn=>{const task=queue.then(fn);queue=task.catch(()=>{});return task;};
 const key=(tag,week)=>'war-average-'+tag.toLowerCase()+'-'+week;
 async function init(){let meta=await storage.read('war-average-recording',null);if(!meta){meta={startedAt:now().toISOString(),firstWeek:recordingWeek(now())};await storage.write('war-average-recording',meta);}return meta;}
 async function get(tag){if(!warClan(tag))throw Error('Ungültige Clanauswahl');const meta=await init(),current=recordingWeek(now()),weeks=[];
  for(let n=0;n<5;n++){const week=previousWeek(current,n);if(week<meta.firstWeek)break;const saved=await storage.read(key(tag,week),null);weeks.push({week,samples:saved?.samples??[]});}
  return {clan:tag,startedAt:meta.startedAt,hours:sampleHours,weeks};
 }
 const read=tag=>locked(()=>get(tag));
 const capture=()=>locked(async()=>{
  await init();const due=sampleSlot(now());if(!due)return {status:'outside-window',results:[]};const results=[];
  for(const {tag} of warClans){try{
   const saved=await storage.read(key(tag,due.week),{week:due.week,samples:[]});
   // The Berlin date identifies the API battle day, including 00:00, 06:00 and 10:00 after midnight.
   const expectedDay=(berlinBattleDate(now()).getUTCDay()+4)%7;
   if(expectedDay<1||expectedDay>4){results.push({clan:tag,status:'training'});continue;}
   if(saved.samples.some(s=>s.day===expectedDay&&s.hour===due.hour)){results.push({clan:tag,status:'already-saved'});continue;}
   const race=await getRace(tag,{fresh:true}),observed=now(),slot=sampleSlot(observed),clan=race.clans.find(c=>c.tag==='#'+tag),value=clan?.average;
   if(!slot||slot.week!==due.week||slot.hour!==due.hour||!race.warDay||race.day!==expectedDay){results.push({clan:tag,status:'not-a-battle-day'});continue;}
   // Never label a stale cached response or an unavailable average as a new scheduled measurement.
   const age=observed-new Date(race.updatedAt);if(!Number.isFinite(value)||value<0||!Number.isFinite(age)||age<0||age>120000){results.push({clan:tag,status:'no-value'});continue;}
   saved.samples.push({day:race.day,hour:due.hour,average:value,remaining:clan.remaining??null,recordedAt:observed.toISOString(),sourceAt:race.updatedAt,colosseum:!!race.colosseum});
   await storage.write(key(tag,due.week),saved);results.push({clan:tag,status:'saved'});
  }catch{results.push({clan:tag,status:'retry'});}}
  return {status:results.some(r=>['retry','no-value'].includes(r.status))?'partial':'ok',results};
 });
 function start(){let active=false;const tick=async()=>{if(active||!sampleSlot(now()))return;active=true;try{await capture();}catch{}finally{active=false;}};tick();const timer=setInterval(tick,30000);timer.unref?.();return ()=>clearInterval(timer);}
 return {read,capture,start};
}
