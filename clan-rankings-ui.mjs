const names={'22QJG0':'War Imperium','PRUUQGRQ':'War Imperium II','L8GLPYRQ':'War Imperium 3','QJJ9QYYQ':'War Imperium 4','RPC9GR9V':'War Imp Relax'};
const tag=new URLSearchParams(location.search).get('clan')||'22QJG0',status=document.getElementById('finishes-status'),body=document.getElementById('finishes-rows'),refresh=document.getElementById('finishes-refresh');
const el=(name,text)=>{const node=document.createElement(name);if(text!==undefined)node.textContent=text;return node;};
const date=value=>value?new Date(value).toLocaleString('de-DE',{timeZone:'Europe/Berlin'}):'Nicht verfügbar';
let timer;
async function load(retryFailed=false){
 clearTimeout(timer);refresh.disabled=true;
 try{
  const response=await fetch('/api/clan-player-finishes?clan='+encodeURIComponent(tag)+(retryFailed?'&retry=failed':''));const data=await response.json();if(!response.ok)throw Error(data.error||'Profile konnten nicht geprüft werden.');
  body.replaceChildren();for(const p of data.rows){
   const row=el('tr'),player=el('td'),link=el('a',p.tag),result=el('td');link.href='https://www.royaletools.com/player/'+p.tag.slice(1);link.target='_blank';link.rel='noopener noreferrer';const small=el('small');small.append(link);player.append(el('strong',p.name),small);
   const card=el('div');card.className='grand-duel-result';const badge=el('div');badge.className='grand-duel-badge';const image=el('img');image.src='/grand-duel-'+p.league+'.webp';image.alt='Grand Duel · King’s League '+['I','II','III','IV','V'][p.league-1];image.width=56;image.height=64;image.loading='lazy';image.onerror=()=>{image.onerror=null;image.src='/crest.svg';};const rank='#'+p.rank.toLocaleString('de-DE'),marker=el('span',rank);marker.className='grand-duel-badge-rank';marker.setAttribute('aria-hidden','true');badge.append(image,marker);
   const copy=el('div');copy.className='grand-duel-copy';const title=el('strong','Grand Duel'),info=el('span','King’s League '+['I','II','III','IV','V'][p.league-1]+(p.wins===null?'':' · '+p.wins+' Siege')),place=el('b',rank);info.className='grand-duel-info';place.className='grand-duel-rank';copy.append(title,info,place);card.append(badge,copy);result.append(card,el('small',p.season+(p.stale?' · letzter verfügbarer Stand':'')));row.append(player,result);row.title='Profil geprüft: '+date(p.updatedAt);body.append(row);
  }
  if(!data.rows.length){const row=el('tr'),cell=el('td',data.running?'Spielerprofile werden geprüft …':data.failed?'Keine Treffer in den verfügbaren Profildaten. Die Prüfung ist unvollständig.':'Keine bestätigten Top-10.000-Endplatzierungen in den geprüften Spielerprofilen gefunden.');cell.colSpan=2;row.append(cell);body.append(row);}
  status.textContent=(data.running?'Prüfung läuft: ':'Prüfung abgeschlossen: ')+data.checked+'/'+data.total+' Profile · '+data.rows.length+' Treffer'+(data.failed?' · '+data.failed+' Profile nicht abrufbar':'')+(data.error?' · '+data.error:'');
  document.getElementById('finishes-date').textContent='Mitgliederliste: '+date(data.membersUpdatedAt);
  const failures=document.getElementById('finishes-failures');failures.replaceChildren();const reasons={'rate-limit':'Quelle begrenzt die Abrufe','access-denied':'Quelle verweigert den Zugriff','http-error':'Quelle antwortet mit einem Fehler','timeout':'Zeitüberschreitung','connection':'Verbindungsfehler','profile-data':'Profildaten fehlen oder sind unvollständig','unavailable':'Abruf fehlgeschlagen'};for(const issue of data.issues??[]){const item=el('li',issue.name+' ('+issue.tag+'): '+(reasons[issue.reason]??reasons.unavailable));failures.append(item);}refresh.textContent=data.failed?'Fehlende Profile erneut prüfen':'Profile prüfen';
  if(data.running)timer=setTimeout(load,2000);else refresh.disabled=false;
 }catch(error){status.textContent=error.message;refresh.disabled=false;}
}
document.getElementById('crown-clan').textContent='Spielerdaten · '+(names[tag]??'Unbekannter Clan');document.title=(names[tag]??'Clan')+' · Spielerdaten';refresh.addEventListener('click',()=>load(true));if(names[tag])load();else{status.textContent='Ungültige Clanauswahl.';refresh.disabled=true;}
