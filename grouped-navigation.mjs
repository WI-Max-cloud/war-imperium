const header=document.querySelector('.site-header,.game-header');
if(header){
 const nav=header.querySelector('nav'),login=header.querySelector('.menu-login');
 const paths={home:'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',news:'M4 3h16v18H4zM8 7h8M8 11h8M8 15h3M8 18h3M14 15h2M14 18h2',clans:'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v2',gallery:'M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M15 7h.01',war:'m4 3 14 14m-1-3 4 4-3 3-4-4M20 3 6 17m1-3-4 4 3 3 4-4',trophy:'M7 3h10v6a5 5 0 0 1-10 0V3ZM7 5H3v3a5 5 0 0 0 5 5M17 5h4v3a5 5 0 0 1-5 5M12 14v7M8 21h8',stats:'M4 21V12h4v9M10 21V7h4v14M16 21V3h4v18'};
 const icon=name=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="'+paths[name]+'"/>';return svg;};
 const definitions=[{title:'Community',key:'community',icon:'clans',links:[['News','/news','news','Neuigkeiten aus dem Imperium'],['Clans','/clans','clans','Unsere War Imperium Familie'],['Galerie','/galerie','gallery','Bilder und gemeinsame Momente']]},{title:'Wettkampf',key:'competition',icon:'war',links:[['Clankrieg','/clankrieg','war','Clankriege und Leistungen im Blick'],['Turniere','/turniere','trophy','Liga, Spielpläne und Finals'],['Spielerstatistiken','/spielerstatistiken','stats','Profile und Statistiken unserer Spieler'],['Kartenstatistik','/kartenstatistik','stats','Karteneinsätze und Siegquoten im Clankrieg']]}];
 fetch('/api/session').then(response=>response.ok?response.json():null).then(session=>{
  if(session?.role!=='admin')return;
  const panel=document.getElementById('wi-competition-panel');
  const link=document.createElement('a');
  link.href='/tagesrang-de';
  link.className='wi-nav-link';
  link.append(icon('stats'),document.createTextNode('Tagesranglisten'));
  if(location.pathname===link.getAttribute('href')){
   link.classList.add('active');
   link.setAttribute('aria-current','page');
   panel.parentElement.classList.add('has-active');
  }
  panel.append(link);
 }).catch(()=>{});
 const page=location.pathname.replace(/\.html$/,'').replace(/\/$/,'')||'/';
 const activePath=page==='/clan'||page==='/clan-ranglisten'?'/clans':['/liga','/finals'].includes(page)?'/turniere':page;
 header.classList.add('wi-menu-header');nav.id='main-nav';nav.classList.add('wi-grouped-nav');nav.setAttribute('aria-label','Hauptnavigation');nav.replaceChildren();
 const home=document.createElement('a');home.href='/';home.className='wi-home';home.append(icon('home'),document.createTextNode('Home'));if(activePath==='/'){home.classList.add('active');home.setAttribute('aria-current','page');}nav.append(home);
 const groups=[];
 for(const definition of definitions){
  const group=document.createElement('details');group.className='wi-nav-group wi-'+definition.key;
  const summary=document.createElement('summary');summary.append(icon(definition.icon),document.createTextNode(definition.title));summary.setAttribute('aria-expanded','false');
  const panel=document.createElement('div');panel.className='wi-nav-panel';panel.id='wi-'+definition.key+'-panel';summary.setAttribute('aria-controls',panel.id);
  for(const [text,href,name,description] of definition.links){const link=document.createElement('a');link.href=href;link.className='wi-nav-link';const copy=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');title.textContent=text;sub.textContent=description;copy.append(title,sub);link.append(icon(name),copy);if(definition.key==='competition'){const cta=document.createElement('span');cta.className='wi-nav-cta';cta.textContent=href==='/clankrieg'?'Zum Clankrieg':href==='/turniere'?'Zu den Turnieren':'Zu den Statistiken';link.append(cta);}if(activePath===href){link.classList.add('active');link.setAttribute('aria-current','page');group.classList.add('has-active');}panel.append(link);}
  group.append(summary,panel);nav.append(group);groups.push(group);
  group.addEventListener('toggle',()=>{summary.setAttribute('aria-expanded',String(group.open));if(group.open&&matchMedia('(min-width:901px)').matches)for(const other of groups)if(other!==group)other.open=false;});
 }
 if(login){login.classList.add('wi-menu-login');nav.append(login);}
 let toggle=header.querySelector('.nav-toggle');if(!toggle){toggle=document.createElement('button');toggle.type='button';toggle.className='nav-toggle';header.insertBefore(toggle,nav);}
 toggle.classList.add('wi-menu-toggle');toggle.setAttribute('aria-controls',nav.id);toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Menü öffnen');toggle.textContent='☰ Menü';
 function closeMobile(){nav.classList.remove('open');toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Menü öffnen');toggle.textContent='☰ Menü';}
 toggle.onclick=()=>{const open=!nav.classList.contains('open');nav.classList.toggle('open',open);toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Menü schließen':'Menü öffnen');toggle.textContent=open?'✕ Schließen':'☰ Menü';if(open&&groups.every(g=>!g.open)){const active=groups.find(g=>g.classList.contains('has-active'));if(active)active.open=true;}};
 nav.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{closeMobile();for(const group of groups)group.open=false;}));
 login?.addEventListener('click',()=>{closeMobile();for(const group of groups)group.open=false;});
 document.addEventListener('click',event=>{if(!header.contains(event.target)){for(const group of groups)group.open=false;closeMobile();}});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const open=groups.find(g=>g.open);for(const group of groups)group.open=false;if(nav.classList.contains('open')){closeMobile();toggle.focus();}else open?.querySelector('summary').focus();});
 matchMedia('(min-width:901px)').addEventListener('change',()=>{closeMobile();for(const group of groups)group.open=false;});
}
