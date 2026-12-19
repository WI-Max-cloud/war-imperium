const status=document.getElementById('card-history-status');
const frame=document.getElementById('card-history-table');
const date=new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'});
const percent=new Intl.NumberFormat('de-DE',{style:'percent',maximumFractionDigits:2});

try{
 const response=await fetch('/api/kartenstatistik');
 if(!response.ok)throw Error('Kartenstatistik konnte nicht geladen werden.');
 const {cards,start,end,players,rosterSize,games}=await response.json();
 const imported=Boolean(start&&end);
 status.textContent=imported
  ?`${date.format(new Date(start))} – ${date.format(new Date(end))} · ${players} von ${rosterSize} Profilen erfolgreich abgerufen · ${games} Einzelspiele ausgewertet`
  :'Für den 17-Tage-Zeitraum liegt noch kein CWStats-Import vor.';
 const table=document.createElement('table');
 table.className='war-card-table';
 const head=table.createTHead().insertRow();
 for(const label of ['Karte','Spiele','Siege','Niederl.','Siegquote']){
  const cell=document.createElement('th');
  cell.scope='col';
  cell.textContent=label;
  head.append(cell);
 }
 const body=table.createTBody();
 for(const card of cards){
  const row=body.insertRow(),name=document.createElement('th');
  name.scope='row';
  if(card.image){
   const image=document.createElement('img');
   image.src=card.image;
   image.alt='';
   image.loading='lazy';
   name.append(image);
  }
  name.append(card.name);
  if(card.variant){
   const variant=document.createElement('small');
   variant.textContent=card.variant;
   name.append(variant);
  }
  row.append(name);
  const values=imported?[card.used,card.wins,card.losses,card.used?percent.format(card.wins/card.used):'—']:['—','—','—','—'];
  for(const value of values)row.insertCell().textContent=value;
 }
 if(cards.length)frame.replaceChildren(table);
}catch(error){
 status.textContent=error.message;
}
