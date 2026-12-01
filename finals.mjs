import {tournamentUrl} from './tournament-context.mjs';
import {resolveFinals,finalsDefinitions} from './finals-core.mjs';
const $=id=>document.getElementById(id);let data=null,busy=false,pathOpen=false,selectedPlayer=null,matchFilter='all',playerSearch='';
const sourceLabel=source=>source.includes('-')?`Liga ${source.slice(1).split('-')[0]} · Platz ${source.split('-')[1]}`:`${source[0]==='W'?'Sieger':'Verlierer'} Spiel ${source.slice(1)}`;
function node(tag,className,text){const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element;}
function setBusy(value){busy=value;document.querySelectorAll('#finals-bracket button,#finals-bracket .finals-score,#refresh-finals').forEach(b=>b.disabled=value);$('start-finals').disabled=value||data?.role!=='admin'||!!data?.state||!data?.preview?.ready;}
async function load(){
 if(busy)return;setBusy(true);$('finals-status').textContent='Finals werden geladen …';
 try{const response=await fetch(tournamentUrl('/api/finals'));const result=await response.json();if(!response.ok)throw Error(result.error||'Laden fehlgeschlagen');data=result;render();$('finals-status').textContent='Stand geladen. Ergebnisse werden dauerhaft gespeichert.';}
 catch(e){$('finals-status').textContent=e.message;}finally{setBusy(false);}
}
async function mutate(input){
 if(busy||!['admin','player','vice'].includes(data?.role))return false;setBusy(true);$('finals-status').textContent='Wird gespeichert …';
 try{
  const payload={...input,revision:data.state?.revision??0};
  const send=()=>fetch(tournamentUrl('/api/finals'),{method:'POST',headers:{'Content-Type':'application/json','X-War-Imperium':'local'},body:JSON.stringify(payload)});
  let response=await send(),result=await response.json();
  if(response.status===409&&result.error?.includes('Folgeergebnisse')){
   if(!confirm(result.error+' Fortfahren?')){$('finals-status').textContent='Änderung abgebrochen.';return false;}
   payload.confirmDownstream=true;response=await send();result=await response.json();
  }
  if(!response.ok)throw Error(result.error||'Speichern fehlgeschlagen');data={...data,...result};render();$('finals-status').textContent='Gespeichert. Turnierbaum aktualisiert.';return true;
 }catch(e){$('finals-status').textContent=e.message;return false;}finally{setBusy(false);}
}
function matchCard(match){
 const card=node('article','finals-match'+(!match.active?' inactive':''));card.classList.add('arena-match', 'arena-'+match.branch);if(match.id===(data.state?.resetMatchId??data.preview.resetMatchId??9))card.classList.add('arena-reset');card.append(node('h4','',`S${match.id} · ${matchTitle(match)}`));
 for(const side of ['home','away']){
  const player=match[side],row=node('div','finals-player'+(player&&match.winner?.id===player.id?' match-winner':''));
  const label=node('div','arena-player-label');const crest=node('img');crest.src='/crest.svg';crest.alt='';label.append(crest,node('strong','',player?.name??sourceLabel(match[side+'Source'])));row.title=sourceLabel(match[side+'Source']);if(player){row.classList.add('arena-pick-player');row.tabIndex=0;row.setAttribute('role','button');row.setAttribute('aria-label','Spielerweg von '+player.name+' anzeigen');const pick=()=>{selectedPlayer=player.id;pathOpen=true;render();};row.onclick=pick;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick();}};}
  const number=node('span','match-number',match[side+'Score']??'–');if(player&&match.winner?.id===player.id)number.append(node('span','arena-check',' ✓'));row.append(label,number);card.append(row);
 }
 if(!match.active){card.setAttribute('aria-label','Reset-Finale, derzeit nicht erforderlich');return card;}
 if(!match.ready){card.title='Wartet auf vorherige Ergebnisse.';return card;}
 if(data.tournament?.archived||!['admin','player','vice'].includes(data.role)){return card;}
 const form=node('form','finals-result'),left=node('label','',match.home.name),right=node('label','',match.away.name);
 const score=side=>{const input=node('input','finals-score');input.type='number';input.min='0';input.max='99';input.step='1';input.inputMode='numeric';input.required=true;input.value=match[side+'Score']??'';input.setAttribute('aria-label',`Spiel ${match.id}: gewonnene Matches von ${match[side].name}`);return input;};
 const home=score('home'),away=score('away');left.append(home);right.append(away);form.append(left,node('span','',':'),right);
 const actions=node('div','finals-result-actions'),save=node('button','',match.winner?'Ergebnis ändern':'Ergebnis speichern');save.type='submit';actions.append(save);
 if(match.winner&&data.role==='admin'){const reset=node('button','','Zurücksetzen');reset.type='button';reset.onclick=()=>{if(confirm(`Ergebnis von Spiel ${match.id} zurücksetzen?`))mutate({action:'clearResult',matchId:match.id});};actions.append(reset);}
 const error=node('p','match-error');error.setAttribute('role','alert');form.append(actions,error);
 form.onsubmit=async event=>{event.preventDefault();if(home.value===''||away.value==='')return;const success=await mutate({action:'result',matchId:match.id,homeScore:Number(home.value),awayScore:Number(away.value)});if(!success)error.textContent=$('finals-status').textContent;else form.closest('dialog')?.close();};const editor=node('button','arena-edit',match.winner?'Ergebnis ändern':'Ergebnis eintragen');editor.type='button';editor.onclick=()=>{const dialog=node('dialog','arena-score-dialog'),close=node('button','','Schließen');close.type='button';close.onclick=()=>dialog.close();dialog.append(node('h2','',`Spiel ${match.id} · ${matchTitle(match)}`),close,form);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();};card.append(editor);return card;
}
function matchTitle(m){return ({'Upper Semis':'Upper-Halbfinale','Upper Finals':'Upper-Finale','Lower Round 2':'Lower-Entry','Lower Semis':'Lower-Halbfinale','Lower Finals':'Lower-Finale','Grand Finals':'Grand Final','Grand Finals Reset':'Reset-Finale'})[m.title]??m.title;}
function render(){
 const state=data.state,view=resolveFinals(state),admin=data.role==='admin';$('finals-admin-overview').hidden=!admin;$('finals-slots').replaceChildren();
 if(admin){$('seeds-title').textContent=state?'Festgelegte Finalsteilnehmer':'Teilnehmer nach aktuellem Ligastand';$('seed-note').textContent=state?'Start: '+new Date(state.startedAt).toLocaleString('de-DE'):'Vor dem Start die qualifizierten Plätze prüfen.';for(const seed of state?.seeds??data.preview.slots){const card=node('article','finals-slot');card.append(node('h3','',`Liga ${seed.leagueId} · Platz ${seed.rank}`),node('strong','',seed.player?.name??'Noch nicht besetzt'));$('finals-slots').append(card);}}
 $('start-finals').hidden=!!state||!admin||data.tournament?.archived;$('finals-bracket').replaceChildren();$('champion').hidden=true;$('finals-losses').hidden=true;
 const definitions=state?.definitions??data.preview.definitions??finalsDefinitions,resetId=state?.resetMatchId??data.preview.resetMatchId??9;
 const seedMap=new Map((state?.seeds??data.preview.slots).map(s=>[s.key,s.player]));
 const matches=state?view.matches:definitions.map(m=>({...m,home:seedMap.get(m.home)??null,away:seedMap.get(m.away)??null,homeSource:m.home,awaySource:m.away,active:m.id!==resetId,ready:false,homeScore:null,awayScore:null}));
 const section=node('section','arena-finals'),bar=node('div','arena-titlebar'),title=node('h2','', '🏆 '+(data.tournament?.name??'War Imperium')+' · Finals');bar.append(title,node('span','arena-status'+(view.champion?' complete':''),view.champion?'✓ Abgeschlossen':state?'In Bearbeitung':'Noch nicht gestartet'));if(view.champion)bar.append(node('strong','arena-champion-badge','👑 Champion: '+view.champion.name));section.append(bar);
 const tools=node('div','arena-tools'),filter=node('select');filter.setAttribute('aria-label','Spiele filtern');for(const [value,text] of [['all','Alle Spiele'],['open','Offene Spiele'],['played','Abgeschlossene Spiele']]){const option=node('option','',text);option.value=value;filter.append(option);}filter.value=matchFilter;filter.onchange=()=>{matchFilter=filter.value;applyFilter();};
 const search=node('input');search.type='search';search.placeholder='Spieler suchen …';search.setAttribute('aria-label','Spieler suchen');search.value=playerSearch;search.oninput=()=>{playerSearch=search.value;applyFilter();};
 const toggle=node('button','arena-path-toggle','Siegerweg');toggle.type='button';toggle.setAttribute('role','switch');toggle.setAttribute('aria-checked',String(pathOpen));toggle.setAttribute('aria-expanded',String(pathOpen));toggle.setAttribute('aria-controls','arena-winner-path');toggle.append(node('span','arena-switch'));toggle.onclick=()=>{pathOpen=!pathOpen;toggle.setAttribute('aria-checked',String(pathOpen));toggle.setAttribute('aria-expanded',String(pathOpen));shell.classList.toggle('path-open',pathOpen);sidebar.hidden=!pathOpen;};
 const refresh=node('button','arena-refresh','Aktualisieren');refresh.type='button';refresh.onclick=load;tools.append(filter,search,toggle,refresh);if(admin){const jpg=node('button','arena-jpg','Turnierbaum als JPG speichern');jpg.type='button';jpg.onclick=()=>exportBracket(matches,definitions,view.champion,jpg);tools.append(jpg);}section.append(tools);
 const shell=node('div','arena-shell'+(pathOpen?' path-open':'')),stage=node('div','arena-stage');stage.append(node('h3','arena-bracket-title','DOUBLE ELIMINATION TOURNAMENT BRACKET'));const graph=node('div','finals-graph arena-graph');graph.setAttribute('aria-label','Double-Elimination-Turnierbaum');
 const classic=definitions.length===9&&definitions[0]?.title==='Upper Semis';graph.classList.toggle('arena-classic',classic);
 const layout=bracketLayout(definitions);graph.style.setProperty('--rounds',layout.columns);const places={1:[2,2],2:[8,2],6:[5,3],3:[16,2],4:[22,2],5:[19,3],7:[19,4],8:[10,5],9:[19,5]};
 for(const match of matches){const card=matchCard(match);card.dataset.match=match.id;if(classic){const [row,column]=places[match.id];card.style.gridArea=row+' / '+column+' / span 5 / auto';}else{const p=layout.positions.find(p=>p.id===match.id);card.style.gridArea=p.row+' / '+p.column;}graph.append(card);}
 if(classic){for(const [branch,title,row] of [['upper','♛ OBERER TURNIERBAUM',5],['lower','⚔ UNTERER TURNIERBAUM',19]]){const lane=node('h3','arena-lane '+branch,title);lane.append(node('small','',branch==='upper'?'Siegerweg':'Verliererweg'));lane.style.gridArea=row+' / 1 / span 4 / auto';graph.append(lane);}}
 else{for(const lane of layout.lanes){const heading=node('h3','bracket-lane '+lane.branch,lane.title);heading.style.gridArea=lane.row+' / 1 / auto / -1';graph.append(heading);}}
 const scroll=node('div','finals-scroll');scroll.append(graph);stage.append(scroll);const sidebar=node('aside','arena-sidebar');sidebar.id='arena-winner-path';sidebar.hidden=!pathOpen;sidebar.setAttribute('aria-label','Siegerweg und Match-Historie');renderPath(sidebar,matches,view,seedMap);shell.append(stage,sidebar);section.append(shell);$('finals-bracket').append(section);observeGraph(graph,definitions,resetId);
 function applyFilter(){for(const match of matches){const name=(match.home?.name??'')+' '+(match.away?.name??''),visible=(!playerSearch||name.toLocaleLowerCase('de').includes(playerSearch.toLocaleLowerCase('de')))&&(matchFilter==='all'||matchFilter==='open'&&match.active&&!match.winner||matchFilter==='played'&&!!match.winner);graph.querySelector('[data-match="'+match.id+'"]').classList.toggle('arena-muted',!visible);}}applyFilter();
}
function renderPath(sidebar,matches,view,seedMap){
 const players=[...seedMap.values()].filter(Boolean),player=players.find(p=>p.id===selectedPlayer)??view.champion??players[0];if(!player){sidebar.append(node('h3','','Siegerweg'),node('p','','Die Teilnehmer stehen noch nicht fest.'));return;}
 const history=matches.filter(m=>m.active&&(m.home?.id===player.id||m.away?.id===player.id)&&m.winner),last=history.at(-1),isChampion=view.champion?.id===player.id;
 sidebar.append(node('h3','arena-path-heading',last?'🏆 '+matchTitle(last)+' · Spiel '+last.id:'Siegerweg'));
 if(last){const score=node('div','arena-path-score');score.append(node('strong','',last.home.name),node('b','',last.homeScore+' : '+last.awayScore),node('strong','',last.away.name));sidebar.append(score);}
 const portrait=node('div','arena-path-portrait');portrait.append(node('span','','👑'));const crest=node('img');crest.src='/crest.svg';crest.alt='';portrait.append(crest,node('strong','',player.name+(isChampion?' · Champion':'')));sidebar.append(portrait);
 const seed=(data.state?.seeds??data.preview.slots).find(s=>s.player?.id===player.id);if(seed)sidebar.append(node('p','arena-path-seed','Seed · Liga '+seed.leagueId+' · Platz '+seed.rank));
 sidebar.append(node('h4','','Match-Historie ('+player.name+')'));const list=node('ol','arena-history');for(const m of history){const home=m.home.id===player.id,other=home?m.away:m.home,won=m.winner.id===player.id,item=node('li',won?'won':'lost');item.append(node('b','','S'+m.id),node('span','','vs. '+other.name),node('strong','',(home?m.homeScore:m.awayScore)+' – '+(home?m.awayScore:m.homeScore)),node('span','',won?'✓':'×'));list.append(item);}if(!history.length)list.append(node('li','','Noch keine Spiele absolviert.'));sidebar.append(list);
 const route=node('div','arena-route');route.append(node('h4','','Weg ins Finale'));const steps=node('div');for(const m of history)steps.append(node('span','','S'+m.id));route.append(steps);sidebar.append(route);
}

function bracketLayout(definitions){
 const positions=[],lanes=[],rounds=new Map();let row=1,columns=1;
 for(const [branch,title] of [['upper','Upper Bracket'],['lower','Lower Bracket'],['final','Finale & Entscheidung']]){
  const group=definitions.filter(m=>m.branch===branch);if(!group.length)continue;
  lanes.push({branch,title,row});row++;
  const counts=new Map();
  for(const m of group){const prior=[m.home,m.away].filter(s=>!s.includes('-')).map(s=>rounds.get(Number(s.slice(1)))).filter(p=>p?.branch===branch);const column=m.round??(branch==='final'?group.indexOf(m)+1:1+Math.max(0,...prior.map(p=>p.column)));rounds.set(m.id,{branch,column});const index=counts.get(column)??0;counts.set(column,index+1);positions.push({id:m.id,column,row:row+index});columns=Math.max(columns,column);}
  row+=Math.max(...counts.values());
 }
 return {positions,lanes,columns,rows:row-1};
}
async function exportBracket(matches,definitions,champion,button){
 if(data?.role!=='admin')return;button.disabled=true;let url;
 try{
  const layout=bracketLayout(definitions),cw=380,gap=64,rh=180,pad=48,top=175;
  const canvas=document.createElement('canvas');canvas.width=pad*2+layout.columns*(cw+gap)-gap;canvas.height=top+layout.rows*rh+90;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#031323';ctx.fillRect(0,0,canvas.width,canvas.height);
  const text=(value,x,y,size=22,color='#e8f5ff',max=cw-32)=>{ctx.font=`${size>=26?'800':'600'} ${size}px system-ui`;ctx.fillStyle=color;const full=String(value),chars=Array.from(full);while(chars.length&&ctx.measureText(chars.join('')+(chars.length<Array.from(full).length?'…':'')).width>max)chars.pop();ctx.fillText(chars.join('')+(chars.length<Array.from(full).length?'…':''),x,y);};
  ctx.fillStyle='#ef3046';ctx.fillRect(pad,36,90,5);text('WAR IMPERIUM · FINALS',pad,88,38,'#fff',canvas.width-pad*2);text(data.tournament?.name??'War Imperium Liga',pad,126,24,'#8cdeff',canvas.width-pad*2);text(new Date().toLocaleString('de-DE'),pad,157,18,'#a8bfd2',canvas.width-pad*2);
  const rect=p=>({x:pad+(p.column-1)*(cw+gap),y:top+(p.row-1)*rh});
  for(const p of layout.positions){const target=definitions.find(m=>m.id===p.id);if(target.title.includes('Reset'))continue;for(const [side,source] of [target.home,target.away].entries()){if(source.includes('-'))continue;const origin=definitions.find(m=>m.id===Number(source.slice(1)));if(origin?.branch!==target.branch)continue;const a=rect(layout.positions.find(p=>p.id===origin.id)),b=rect(p),x=a.x+cw,y=a.y+80,tx=b.x,ty=b.y+69+side*52;ctx.strokeStyle='#53ccef';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo((x+tx)/2,y);ctx.lineTo((x+tx)/2,ty);ctx.lineTo(tx,ty);ctx.stroke();}}
  for(const lane of layout.lanes){const y=top+(lane.row-1)*rh;text(lane.title.toUpperCase(),pad,y+90,28,lane.branch==='lower'?'#ff8598':'#8cdeff',canvas.width-pad*2);ctx.strokeStyle='#25475f';ctx.beginPath();ctx.moveTo(pad,y+112);ctx.lineTo(canvas.width-pad,y+112);ctx.stroke();}
  for(const p of layout.positions){const match=matches.find(m=>m.id===p.id),{x,y}=rect(p);ctx.fillStyle='#10283c';ctx.fillRect(x,y,cw,164);ctx.strokeStyle=match.winner?'#53ccef':'#36576e';ctx.strokeRect(x,y,cw,164);text(`SPIEL ${match.id} · ${match.title}`,x+16,y+28,18,'#8cdeff');for(const [i,side] of ['home','away'].entries()){const player=match[side],sy=y+65+i*52;text(player?.name??sourceLabel(match[side+'Source']),x+16,sy,22,player&&match.winner?.id===player.id?'#74dfa1':'#fff',cw-80);text(match[side+'Score']??'–',x+cw-48,sy,24);text(sourceLabel(match[side+'Source']),x+16,sy+20,14,'#9bb7cc',cw-35);}if(!match.active)text('Nur bei Bedarf',x+16,y+155,13,'#a8bfd2');}
  text(champion?'CHAMPION · '+champion.name:'Blaue Linien: Sieger weiter · Herkunft der Spieler jeweils unter dem Namen.',pad,canvas.height-35,22,champion?'#ffd475':'#a8bfd2',canvas.width-pad*2);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));canvas.width=canvas.height=1;if(!blob)throw Error('Das Bild konnte nicht erstellt werden.');url=URL.createObjectURL(blob);
  const dialog=node('dialog','finals-jpg-dialog'),close=node('button','','Schließen'),link=node('a','finals-link','JPG herunterladen'),img=node('img');link.href=url;link.download='war-imperium-finals-'+new Date().toISOString().slice(0,10)+'.jpg';img.src=url;img.alt='Turnierbaum War Imperium Finals';close.onclick=()=>dialog.close();dialog.append(close,link,img);dialog.addEventListener('close',()=>{URL.revokeObjectURL(url);dialog.remove();},{once:true});document.body.append(dialog);dialog.showModal();
 }catch(error){if(url)URL.revokeObjectURL(url);$('finals-status').textContent=error.message;}finally{button.disabled=false;}
}
let graphObserver;
function observeGraph(graph,definitions,resetId){
 graphObserver?.disconnect();const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('bracket-lines');svg.setAttribute('aria-hidden','true');graph.prepend(svg);
 const draw=()=>{if(!graph.isConnected)return;svg.replaceChildren();if(matchMedia('(max-width:900px)').matches)return;const bounds=graph.getBoundingClientRect();svg.setAttribute('viewBox','0 0 '+graph.scrollWidth+' '+graph.scrollHeight);
  for(const match of definitions){const sources=match.id===resetId?['W'+(data.state?.finalMatchId??data.preview.finalMatchId??8)]:[match.home,match.away];for(const [index,source] of sources.entries()){if(source.includes('-'))continue;const from=Number(source.slice(1)),origin=graph.querySelector('[data-match="'+from+'"]'),target=graph.querySelector('[data-match="'+match.id+'"]');if(!origin||!target)continue;const a=origin.getBoundingClientRect(),b=target.getBoundingClientRect(),drop=source[0]==='L';let d;const y=a.top-bounds.top+a.height/2,ty=b.top-bounds.top+b.height*(index?0.68:0.4);
   if(b.left>=a.right){const x=a.right-bounds.left,tx=b.left-bounds.left,mid=x+(tx-x)/2;d='M '+x+' '+y+' H '+mid+' V '+ty+' H '+tx;}
   else{const x=a.left-bounds.left+a.width*(index?0.75:0.4),tx=b.left-bounds.left+b.width*(index?0.75:0.4),sy=a.bottom-bounds.top,ey=b.top-bounds.top;d='M '+x+' '+sy+' V '+(sy+ey)/2+' H '+tx+' V '+ey;}
   const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);path.classList.add(drop?'drop-line':match.branch==='lower'?'lower-line':'upper-line');svg.append(path);
  }}
 };graphObserver=new ResizeObserver(draw);graphObserver.observe(graph);graph.querySelectorAll('.finals-match').forEach(card=>graphObserver.observe(card));requestAnimationFrame(draw);
}

$('start-finals').onclick=()=>{
 if(!data?.preview.ready)return;
 const text=data.preview.unfinished?'Es sind noch Ligaspiele offen. Trotzdem die Finals mit den aktuell angezeigten Teilnehmern starten?':'Die Finals mit den angezeigten Teilnehmern starten?';
 if(confirm(text+' Die Teilnehmer werden festgehalten.'))mutate({action:'start',leagueRevision:data.preview.leagueRevision,allowUnfinished:data.preview.unfinished});
};
$('refresh-finals').onclick=load;document.addEventListener('wi-auth-change',load);load();
