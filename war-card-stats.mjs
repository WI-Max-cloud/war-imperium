import {setTimeout as delay} from 'node:timers/promises';
import {battleDateKey,berlinTime} from './war-average-recording.mjs';
import {cardIcon} from './player-statistics.mjs';

const tag='#22QJG0';
const key='war-card-stats';
const minuteMs=60_000;
// One-day test window, using the observed Berlin reset time.
const testDay='2026-12-18';
const testStart=Date.parse('2026-12-18T10:37:00+01:00');
const testEnd=Date.parse('2026-12-19T10:37:00+01:00');
const resumeRegular=Date.parse('2026-12-19T12:03:00+01:00');

function cardBattleDay(date){
 const time=date.getTime();
 if(time>=testStart&&time<testEnd)return testDay;
 // The regular calendar would assign this gap to the test day.
 const day=battleDateKey(date);
 return day===testDay?null:day;
}

const knownTypes=new Set(['riverRacePvP','riverRaceDuel','riverRaceDuelColosseum','boatBattle']);
const statsRevision=2;

function battleDate(time){
 const match=typeof time==='string'&&time.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\.\d+)?Z$/);
 if(!match)return null;
 const [,year,month,day,hour,minute,second,fraction='']=match;
 const date=new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${fraction}Z`);
 return Number.isFinite(date.getTime())?cardBattleDay(date):null;
}

function scoreRound(player,opponent,type){
 const cards=[...new Set(player?.cards?.map(card=>card.id)??[])];
 if(cards.length!==8||cards.some(id=>!Number.isInteger(id))||
    !Number.isInteger(player?.crowns)||!Number.isInteger(opponent?.crowns))return {excluded:type};
 const outcome=Math.sign(player.crowns-opponent.crowns);
 if(type!=='riverRacePvP'&&outcome===0)return {excluded:type};
 return {cards,outcome};
}

export function parseWarCards(log,playerTag,day){
 if(!Array.isArray(log))throw Error('Kampfverlauf fehlt.');
 const battles={};
 for(const battle of log){
  if(!knownTypes.has(battle.type)||battleDate(battle.battleTime)!==day)continue;
  const player=battle.team?.find(member=>member.tag===playerTag&&member.clan?.tag===tag);
  const opponent=battle.opponent?.[0];
  if(!player||!opponent?.tag)continue;
  const id=[playerTag,battle.battleTime,battle.type,opponent.tag].join(':');
  if(battle.type==='riverRacePvP'){
   battles[id]=scoreRound(player,opponent,battle.type);
  }else if(battle.type==='riverRaceDuel'||battle.type==='riverRaceDuelColosseum'){
   const rounds=player.rounds,opponentRounds=opponent.rounds;
   if(!Array.isArray(rounds)||![2,3].includes(rounds.length)||rounds.length!==opponentRounds?.length){
    battles[id]={excluded:battle.type};
    continue;
   }
   battles[id]={rounds:rounds.map((round,index)=>scoreRound(round,opponentRounds[index],battle.type))};
  }else{
   battles[id]={excluded:battle.type};
  }
 }
 return battles;
}

function battlesInDay(battles,day){
 return Object.fromEntries(Object.entries(battles).filter(([id])=>battleDate(id.split(':')[1])===day));
}

export function summarizeWarCards(day,catalog){
 const counts=new Map(catalog.map(card=>[card.id,{...card,used:0,wins:0,losses:0,draws:0}]));
 let games=0,excluded=0;
 for(const battle of Object.values(day.battles).flatMap(entry=>entry.rounds??[entry])){
  if(battle.excluded){excluded++;continue;}
  games++;
  for(const id of battle.cards){
   if(!counts.has(id))counts.set(id,{id,name:'Karte '+id,image:null,used:0,wins:0,losses:0,draws:0});
   const card=counts.get(id);
   card.used++;
   if(battle.outcome===1)card.wins++;
   else if(battle.outcome===-1)card.losses++;
   else card.draws++;
  }
 }
 return {updatedAt:day.updatedAt,players:day.players,rosterSize:day.rosterSize,games,excluded,
  cards:[...counts.values()].sort((a,b)=>Number(b.used>0)-Number(a.used>0)||b.wins*a.used-a.wins*b.used||b.used-a.used||a.name.localeCompare(b.name))};
}

export function warCardSlot(now){
 const time=now.getTime(),slot=Math.floor(time/minuteMs);
 if(time>=testStart&&time<resumeRegular){
  if(time>=testEnd)return null;
  const minute=slot-Math.floor(testStart/minuteMs);
  const minutesUntilEnd=Math.floor(testEnd/minuteMs)-slot;
  return minute%30===0||minutesUntilEnd===2||minutesUntilEnd===1?{day:testDay,slot}:null;
 }
 const {hour,minute}=berlinTime(now);
 const previous=hour===12&&minute===2;
 const day=battleDateKey(previous?new Date(now.getTime()-4*60000):now);
 if(!day||(!previous&&minute!==0&&minute!==30&&!(hour===11&&minute===58)))return null;
 return {day,slot:Math.floor(now.getTime()/60000)};
}

export function warCardStats(storage,api){
 let running=false,lastSlot;
 const readState=()=>storage.read(key,{catalog:[],days:{}});
 async function read(){
  const state=await readState();
  const day=cardBattleDay(new Date())??Object.keys(state.days).sort().at(-1);
  const saved=state.days[day];
  const stats=saved?summarizeWarCards(day===testDay?{...saved,battles:battlesInDay(saved.battles,day)}:saved,state.catalog):null;
  return {day,running,stats};
 }
 async function collect({day,slot}){
  if(running||lastSlot===slot)return;
  running=true;
  lastSlot=slot;
  try{
   const state=await readState();
   const existing=state.days[day]??{battles:{}};
   if(existing.slot===slot&&existing.revision===statsRevision)return;
   const roster=await api('clans/%2322QJG0/members?limit=50');
   if(!Array.isArray(roster.items)||roster.paging?.cursors?.after)throw Error('Clanmitgliederliste unvollständig.');
   const players=[...new Set(roster.items.map(member=>member.tag))];
   const battles=day===testDay?battlesInDay(existing.battles,day):{...existing.battles};
   let received=0;
   for(let index=0;index<players.length;index+=5){
    if(index)await delay(750);
    const results=await Promise.allSettled(players.slice(index,index+5).map(async player=>
     parseWarCards(await api('players/'+encodeURIComponent(player)+'/battlelog'),player,day)));
    for(const result of results){
     if(result.status!=='fulfilled')continue;
     Object.assign(battles,result.value);
     received++;
    }
    if(results.some(result=>/^API-(Limit erreicht|Zugriff verweigert)/.test(result.reason?.message??'')))break;
   }
   if(!state.catalog.length){
    try{
     const cards=await api('cards');
     state.catalog=(cards.items??[]).map(card=>({id:card.id,name:card.name??'Karte',image:cardIcon(card)}));
    }catch(error){console.warn('Clankrieg-Kartenkatalog:',error.message);}
   }
   state.days[day]={slot,revision:statsRevision,battles,players:received,rosterSize:players.length,updatedAt:new Date().toISOString()};
   state.days=Object.fromEntries(Object.entries(state.days).sort(([a],[b])=>b.localeCompare(a)).slice(0,7));
   await storage.write(key,state);
  }finally{running=false;}
 }
 function start(){
  const tick=()=>{
   const slot=warCardSlot(new Date());
   if(slot)collect(slot).catch(error=>console.warn('Clankrieg-Kartenstatistik:',error.message));
  };
  const now=Date.now();
  if(now>=testStart&&now<testEnd&&!warCardSlot(new Date(now))){
   const lastScheduled=testStart+Math.floor((now-testStart)/(30*minuteMs))*30*minuteMs;
   collect({day:testDay,slot:Math.floor(lastScheduled/minuteMs)}).catch(error=>console.warn('Clankrieg-Kartenstatistik:',error.message));
  }else tick();
  const timer=setInterval(tick,10000);
  timer.unref();
  return ()=>clearInterval(timer);
 }
 return {read,start};
}
