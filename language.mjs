import {builtInTranslation,shouldTranslate} from './language-core.mjs';
const KEY='wi-language',records=new WeakMap(),attributes=new WeakMap(),cache=new Map();
let language='de';try{language=localStorage.getItem(KEY)==='en'?'en':'de';}catch{}
let version=0,timer,pending=false,blocked=false;
const label=document.createElement('label');label.className='wi-language';label.translate=false;label.append(document.createTextNode('🌐 '));
const select=document.createElement('select');select.setAttribute('aria-label','Sprache / Language');for(const [value,text]of [['de','Deutsch'],['en','English']]){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}select.value=language;label.append(select);
const notice=document.createElement('p');notice.className='wi-language-notice';notice.translate=false;notice.hidden=true;notice.setAttribute('role','status');
const ignored='script,style,noscript,code,pre,textarea,input,[translate="no"],.notranslate,.brand,.arena-clan-card h3,.family-clan-name,.player-name,.arena-player-name,.arena-player-label strong,.arena-path-score strong,.arena-history span,.pass-hero h2,.league-standings tbody td:nth-child(2),#finishes-rows td:first-child,#rows td:nth-child(2),.live-attack-groups li';
function ignoredNode(node){const parent=node.nodeType===3?node.parentElement:node;return !parent||!!parent.closest(ignored);}
function source(node){let r=records.get(node);if(!r||node.nodeValue!==r.output){r={source:node.nodeValue,output:node.nodeValue};records.set(node,r);}return r;}
function write(node,r,value){if(node.nodeValue!==value){r.output=value;node.nodeValue=value;}else r.output=value;}
function attrSource(node,key){let all=attributes.get(node);if(!all){all={};attributes.set(node,all);}let r=all[key];const value=node.getAttribute(key);if(!r||value!==r.output){r={source:value,output:value};all[key]=r;}return r;}
function message(text){notice.textContent=text;notice.hidden=!text;}
function collect(){
 const slots=[];const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){const node=walker.currentNode;if(ignoredNode(node))continue;const r=source(node);if(!shouldTranslate(r.source)||/#\w{5,}/.test(r.source))continue;slots.push({node,r,set:value=>write(node,r,value)});}
 for(const node of document.querySelectorAll('[title],[aria-label],[placeholder],[data-label]')){
  if(ignoredNode(node))continue;for(const key of ['title','aria-label','placeholder','data-label'])if(node.hasAttribute(key)){const r=attrSource(node,key);if(shouldTranslate(r.source))slots.push({node,r,set:value=>{r.output=value;if(node.getAttribute(key)!==value)node.setAttribute(key,value);}});}
 }
 return slots;
}
function localPass(slots){const missing=new Set();for(const slot of slots){const {r}=slot;if(language==='de'){slot.set(r.source);continue;}const value=builtInTranslation(r.source)??cache.get(r.source);if(value!==null&&value!==undefined)slot.set(value);else missing.add(r.source);}return [...missing];}
async function render(){
 clearTimeout(timer);const slots=collect(),texts=localPass(slots);document.documentElement.lang=language;
 if(language!=='en'||!texts.length||pending||blocked)return;
 pending=true;const generation=version;
 try{
  for(let offset=0;offset<texts.length;){
   if(generation!==version||language!=='en')break;
   const batch=[];let size=0;while(offset<texts.length&&batch.length<50&&size+texts[offset].length<=24000){const t=texts[offset++];batch.push(t);size+=t.length;}
   const r=await fetch('/api/translate',{method:'POST',headers:{'Content-Type':'application/json','X-War-Imperium':'local'},body:JSON.stringify({texts:batch})});const d=await r.json();if(!r.ok)throw Error(d.error||'Automatic translation is temporarily unavailable.');
   if(!Array.isArray(d.translations)||d.translations.length!==batch.length)throw Error('Automatic translation is temporarily unavailable.');
   batch.forEach((text,i)=>cache.set(text,d.translations[i]));
   if(generation===version&&language==='en')localPass(collect());
  }
  if(generation===version)message('');
 }catch(error){if(language==='en'&&generation===version){blocked=true;message(error.message+' Some text is still shown in German. Select Deutsch, then English to retry.');}}
 finally{pending=false;schedule();}
}
function schedule(){clearTimeout(timer);timer=setTimeout(render,180);}
select.onchange=()=>{language=select.value;version++;blocked=false;try{localStorage.setItem(KEY,language);}catch{}message('');render();document.dispatchEvent(new CustomEvent('wi-language-change',{detail:{language}}));};
function mount(){const nav=document.querySelector('.wi-grouped-nav,header nav');if(nav&&!label.isConnected)nav.append(label);if(!notice.isConnected)(document.querySelector('main')??document.body).prepend(notice);}
mount();
new MutationObserver(mutations=>{if(mutations.some(m=>m.type==='childList'||(m.type==='characterData'&&records.get(m.target)?.output!==m.target.nodeValue)||(m.type==='attributes'&&attributes.get(m.target)?.[m.attributeName]?.output!==m.target.getAttribute(m.attributeName)))){mount();schedule();}}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','placeholder','data-label']});
window.addEventListener('storage',e=>{if(e.key===KEY){select.value=e.newValue==='en'?'en':'de';select.dispatchEvent(new Event('change'));}});
render();
