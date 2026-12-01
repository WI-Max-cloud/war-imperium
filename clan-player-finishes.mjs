import {familyTags} from './family-stats.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
const tagPattern=/^#[0289PYLQGRJCUV]{3,15}$/;
export function parsePlayerFinish(html,tag){
 if(!tagPattern.test(tag))throw Error('Ungültiger Spielertag');
 const canonical=[...html.matchAll(/<link\b[^>]*>/g)].map(m=>m[0]).find(s=>/rel="canonical"/.test(s));
 if(!canonical?.includes('href="https://www.royaletools.com/player/'+tag.slice(1)+'"'))throw Error('Spielerprofil nicht bestätigt');
 let flight='';for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)){
  const push=m[1].trim().match(/^self\.__next_f\.push\((\[[\s\S]*\])\);?$/);
  if(push){const p=JSON.parse(push[1]);if(p[0]===1&&typeof p[1]==='string')flight+=p[1];}
 }
 const key='"grandDuel":',at=flight.indexOf(key);
 if(at<0){
  // Profiles without a recorded finish omit grandDuel entirely. Require the
  // surrounding profile data, so an error/loading page never counts as a miss.
  if(flight.includes('"rankFinishes":[')&&flight.includes('"seasonalTrophyRoad":{')&&!flight.includes('"GrandDuel"')&&!flight.includes('"Grand Duel"'))return null;
  throw Error('Kronenturnierdaten fehlen');
 }
 const start=at+key.length;if(flight.slice(start,start+4)==='null')return null;
 if(flight[start]!=='{')throw Error('Profilformat geändert');
 let depth=0,quote=false,escape=false,result;
 for(let i=start;i<flight.length;i++){const c=flight[i];if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quote=false;}else if(c==='"')quote=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){result=JSON.parse(flight.slice(start,i+1));break;}}
 if(!result||!Number.isInteger(result.rank)||result.rank<1||!Number.isInteger(result.league)||result.league<1||result.league>5||typeof result.seasonName!=='string'||!result.seasonName.trim()||result.seasonName.startsWith('~'))throw Error('Endplatzierung nicht eindeutig');
 if(result.rank>10000)return null;
 return {rank:result.rank,league:result.league,season:result.seasonName.slice(0,80),wins:Number.isInteger(result.wins)&&result.wins>=0&&result.wins<=20?result.wins:null};
}
async function loadProfile(tag){
 for(let attempt=0;attempt<2;attempt++){
  try{
   const r=await fetch('https://www.royaletools.com/player/'+tag.slice(1),{headers:{Accept:'text/html'},redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!r.ok){const retrySeconds=Number(r.headers.get('retry-after'));throw Object.assign(Error('Spielerprofil nicht erreichbar'),{status:r.status,retrySeconds:Number.isFinite(retrySeconds)?retrySeconds:0});}
   const chunks=[];let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>4000000)throw Error('Spielerprofil zu groß');chunks.push(chunk);}return Buffer.concat(chunks).toString('utf8');
  }catch(error){
   const transient=[408,429,500,502,503,504].includes(error.status)||['TimeoutError','AbortError'].includes(error.name)||error instanceof TypeError;
   if(attempt||!transient||error.retrySeconds>3)throw error;
   await new Promise(resolve=>setTimeout(resolve,Math.max(1000,(error.retrySeconds||0)*1000)));
  }
 }
}
const failureReason=error=>error.status===429?'rate-limit':error.status===403?'access-denied':error.status?'http-error':['TimeoutError','AbortError'].includes(error.name)?'timeout':error instanceof TypeError?'connection':'profile-data';
export function clanPlayerFinishes(storage,members,{profile=loadProfile,now=()=>Date.now()}={}){
 const jobs=new Map();let active=0;const queue=[];
 async function limited(tag){if(active>=3)await new Promise(resolve=>queue.push(resolve));else active++;try{return await profile(tag);}finally{const next=queue.shift();if(next)next();else active--;}}
 function view(job,roster){
  const rows=[],issues=[];let checked=0,failed=0;const rosterTags=new Set(roster.members.map(p=>p.tag));
  for(const p of roster.members){const record=job.records[p.tag];if(!record)continue;if(!job.pending?.has(p.tag)){checked++;if(record.error)failed++;}
   if(record.finish)rows.push({...record.finish,tag:p.tag,name:p.name,updatedAt:record.checkedAt,stale:!!record.error||!!job.pending?.has(p.tag)});
   if(record.error&&!job.pending?.has(p.tag))issues.push({tag:p.tag,name:p.name,reason:record.reason??'unavailable'});
  }
  rows.sort((a,b)=>b.league-a.league||a.rank-b.rank||a.name.localeCompare(b.name,'de'));
  return {clan:roster.clan,rows,checked,total:rosterTags.size,failed,issues,running:job.running,error:job.error??null,membersUpdatedAt:roster.updatedAt};
 }
 return async(tag,{retryFailed=false}={})=>{
  if(!familyTags.includes(tag))throw fail(400,'Ungültige Clanauswahl');
  const roster=await members(tag);let job=jobs.get(tag);if(job?.running)return view(job,roster);
  const saved=job?.records??await storage.read('crown-profile-results-'+tag.toLowerCase(),{});
  job=jobs.get(tag);if(job?.running)return view(job,roster);
  const records=saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
  const todo=roster.members.filter(p=>!records[p.tag]||now()-Date.parse(records[p.tag].attemptedAt??records[p.tag].checkedAt)> (records[p.tag].error?(retryFailed?30000:600000):3600000));
  job={records:{},running:todo.length>0,pending:new Set(todo.map(p=>p.tag))};
  for(const p of roster.members)if(records[p.tag])job.records[p.tag]=records[p.tag];jobs.set(tag,job);
  if(todo.length){
   let index=0;
   async function worker(){while(index<todo.length){const p=todo[index++],old=job.records[p.tag],attemptedAt=new Date(now()).toISOString();
    try{const finish=parsePlayerFinish(await limited(p.tag),p.tag);job.records[p.tag]={finish,checkedAt:attemptedAt,attemptedAt,error:false};}
    catch(error){job.records[p.tag]={finish:old?.finish??null,checkedAt:old?.checkedAt??null,attemptedAt,error:true,reason:failureReason(error)};}
    finally{job.pending.delete(p.tag);}
   }}
   Promise.all([worker(),worker()]).then(()=>storage.write('crown-profile-results-'+tag.toLowerCase(),job.records)).catch(()=>{job.error='Die Ergebnisse konnten nicht dauerhaft gespeichert werden.';}).finally(()=>{job.running=false;});
  }
  return view(job,roster);
 };
}
