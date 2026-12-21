import cwstatsSnapshot from './cwstats-card-history.json' with {type:'json'};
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
const weekendDay='2026-12-19';
const weekendStart=testEnd;
const weekendEnd=Date.parse('2026-12-21T10:37:00+01:00');
const resumeRegular=Date.parse('2026-12-21T12:03:00+01:00');

function cardBattleDay(date){
 const time=date.getTime();
 if(time>=testStart&&time<testEnd)return testDay;
 if(time>=weekendStart&&time<weekendEnd)return weekendDay;
 // The regular calendar would assign this gap to the test day.
 const day=battleDateKey(date);
 return day===testDay||day===weekendDay?null:day;
}

const knownTypes=new Set(['riverRacePvP','riverRaceDuel','riverRaceDuelColosseum','boatBattle']);
const statsRevision=3;

function battleDate(time){
 const match=typeof time==='string'&&time.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\.\d+)?Z$/);
 if(!match)return null;
 const [,year,month,day,hour,minute,second,fraction='']=match;
 const date=new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${fraction}Z`);
 return Number.isFinite(date.getTime())?cardBattleDay(date):null;
}

const variantLabels={standard:'Standard',evolution:'Evolution',hero:'Held',unknown:'Variante nicht erfasst'};

function playedVariant(card){
 switch(card.evolutionLevel){
  case undefined:
  case 0:return 'standard';
  case 1:return 'evolution';
  case 2:return 'hero';
  default:return 'unknown';
 }
}

function scoreRound(player,opponent,type){
 const deck=player?.cards;
 if(!Array.isArray(deck)||deck.length!==8||new Set(deck.map(card=>card?.id)).size!==8||
    deck.some(card=>!Number.isInteger(card?.id))||
    !Number.isInteger(player?.crowns)||!Number.isInteger(opponent?.crowns))return {excluded:type};
 const outcome=Math.sign(player.crowns-opponent.crowns);
 if(type!=='riverRacePvP'&&outcome===0)return {excluded:type};
 return {cards:deck.map(card=>({id:card.id,variant:playedVariant(card)})),outcome};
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
 const definitions=new Map(catalog.map(card=>[card.id,card]));
 const counts=new Map();
 function rowFor(id,variant){
  const key=id+':'+variant;
  if(counts.has(key))return counts.get(key);
  const card=definitions.get(id);
  const row={
   id,name:card?.name??'Karte '+id,
   variant:variant==='standard'&&!card?.variants?.length?null:variantLabels[variant],
   image:card?.images?.[variant]??card?.image??null,
   used:0,wins:0,losses:0,draws:0
  };
  counts.set(key,row);
  return row;
 }
 for(const card of catalog){
  rowFor(card.id,'standard');
  for(const variant of card.variants??[])rowFor(card.id,variant);
 }
 let games=0,excluded=0;
 for(const battle of Object.values(day.battles).flatMap(entry=>entry.rounds??[entry])){
  if(battle.excluded){excluded++;continue;}
  games++;
  for(const entry of battle.cards){
   const id=typeof entry==='number'?entry:entry.id;
   const variant=typeof entry==='number'?'unknown':entry.variant;
   const card=rowFor(id,variant);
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
 if(time>=weekendStart&&time<resumeRegular){
  const finalSlot=Math.floor(weekendEnd/minuteMs);
  const startedSlot=Math.floor(weekendStart/minuteMs);
  return slot<=finalSlot&&(slot-startedSlot)%30===0?{day:weekendDay,slot}:null;
 }
 if(time>=testStart&&time<testEnd){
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
 async function read(now=new Date()){
  const state=await readState();
  const time=now.getTime();
  const currentDay=cardBattleDay(now);
  const latestSavedDay=Object.keys(state.days).filter(day=>day!==testDay||time<weekendStart).sort().at(-1);
  // Keep the completed test visible during the gap before regular collection resumes.
  const day=time>=weekendEnd&&time<resumeRegular?weekendDay:
   currentDay&&(state.days[currentDay]||currentDay===weekendDay)?currentDay:latestSavedDay;
  const saved=state.days[day]??(day===weekendDay?{battles:{},players:0,rosterSize:0,updatedAt:null}:null);
  const stats=saved?summarizeWarCards((day===testDay||day===weekendDay)?{...saved,battles:battlesInDay(saved.battles,day)}:saved,state.catalog):null;
  return {day,running,stats,window:day===weekendDay?{start:new Date(weekendStart).toISOString(),end:new Date(weekendEnd).toISOString(),limit:400}:null};
 }
 async function readHistory(){
  const [state,snapshot]=await Promise.all([
   readState(),
   storage.read('cwstats-card-history',cwstatsSnapshot)
  ]);
  const cards=snapshot?.cards??[];
  const cardKey=card=>JSON.stringify([
   card.name.toLowerCase().replace(/[^a-z0-9]/g,''),
   card.variant??'Standard'
  ]);
  const rows=new Map(cards.map(card=>[cardKey(card),card]));
  for(const card of summarizeWarCards({battles:{}},state.catalog).cards){
   const key=cardKey(card);
   const recorded=rows.get(key);
   rows.set(key,recorded?{...recorded,name:card.name,variant:card.variant,image:card.image}:card);
  }
  return {...snapshot,cards:[...rows.values()].sort((a,b)=>
   Number(b.used>0)-Number(a.used>0)||b.wins*a.used-a.wins*b.used||
   b.used-a.used||a.name.localeCompare(b.name))};
 }
 async function collect({day,slot}){
  if(running||lastSlot===slot)return;
  running=true;
  lastSlot=slot;
  try{
   const state=await readState();
   if(day===weekendDay&&Object.hasOwn(state.days,testDay)){
    delete state.days[testDay];
    await storage.write(key,state);
   }
   const existing=state.days[day]??{battles:{}};
   if(existing.slot===slot&&existing.revision===statsRevision)return;
   const roster=await api('clans/%2322QJG0/members?limit=50');
   if(!Array.isArray(roster.items)||roster.paging?.cursors?.after)throw Error('Clanmitgliederliste unvollständig.');
   const players=[...new Set(roster.items.map(member=>member.tag))];
   const battles=(day===testDay||day===weekendDay)?battlesInDay(existing.battles,day):{...existing.battles};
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
   if(!state.catalog.length||state.catalogRevision!==statsRevision){
    try{
     const cards=await api('cards');
     if(Array.isArray(cards.items)&&cards.items.length){
      state.catalog=cards.items.map(card=>({
       id:card.id,name:card.name??'Karte',image:cardIcon(card),
       variants:[
        ...(card.iconUrls?.evolutionMedium||[1,3].includes(card.maxEvolutionLevel)?['evolution']:[]),
        ...(card.iconUrls?.heroMedium||[2,3].includes(card.maxEvolutionLevel)?['hero']:[])
       ],
       images:{
        evolution:cardIcon({iconUrls:{medium:card.iconUrls?.evolutionMedium}}),
        hero:cardIcon({iconUrls:{medium:card.iconUrls?.heroMedium}})
       }
      }));
      state.catalogRevision=statsRevision;
     }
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
  if(now>=weekendStart&&now<weekendEnd&&!warCardSlot(new Date(now))){
   const lastScheduled=weekendStart+Math.floor((now-weekendStart)/(30*minuteMs))*30*minuteMs;
   collect({day:weekendDay,slot:Math.floor(lastScheduled/minuteMs)}).catch(error=>console.warn('Clankrieg-Kartenstatistik:',error.message));
  }else tick();
  const timer=setInterval(tick,10000);
  timer.unref();
  return ()=>clearInterval(timer);
 }
 return {read,readHistory,start};
}
