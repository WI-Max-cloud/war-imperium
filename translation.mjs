import {createHash} from 'node:crypto';
const fail=(message,status)=>Object.assign(new Error(message),{status});
export function translationService(storage,{env=process.env,fetchImpl=globalThis.fetch,now=()=>new Date()}={}){
 let queue=Promise.resolve();
 return texts=>{
  const task=queue.then(async()=>{
   if(!Array.isArray(texts)||!texts.length||texts.length>50||texts.some(t=>typeof t!=='string'||!t.trim()||t.length>12000)||texts.join('').length>24000)throw fail('Invalid translation request.',400);
   if(!env.DEEPL_API_KEY)throw fail('Automatic translation is not configured yet.',503);
   const month=now().toISOString().slice(0,7),saved=await storage.read('english-translations',{entries:{},month,characters:0});
   if(saved.month!==month){saved.month=month;saved.characters=0;}
   const hash=t=>createHash('sha256').update('DE:EN-GB:'+t).digest('hex'),unique=[...new Set(texts)],missing=unique.filter(t=>!saved.entries[hash(t)]);
   const count=missing.reduce((n,t)=>n+t.length,0),limit=Number(env.TRANSLATION_MONTHLY_LIMIT)||100000;
   if(saved.characters+count>limit)throw fail('The automatic translation limit has been reached.',429);
   if(missing.length){
    // Reserve usage before requesting: retries after ambiguous network failures must still count.
    saved.characters+=count;await storage.write('english-translations',saved);
    const origin=env.DEEPL_API_KEY.endsWith(':fx')?'https://api-free.deepl.com':'https://api.deepl.com';
    let r;try{r=await fetchImpl(origin+'/v2/translate',{method:'POST',headers:{Authorization:'DeepL-Auth-Key '+env.DEEPL_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({text:missing,source_lang:'DE',target_lang:'EN-GB',preserve_formatting:true}),signal:AbortSignal.timeout(20000),redirect:'error'});}catch{throw fail('Translation is temporarily unavailable. Please try again later.',502);}
    if(!r.ok)throw fail(r.status===456?'The DeepL translation quota has been reached.':'Translation is temporarily unavailable. Please check the DeepL configuration.',r.status===456?429:502);
    const d=await r.json();if(!Array.isArray(d.translations)||d.translations.length!==missing.length||d.translations.some(t=>typeof t.text!=='string'||t.text.length>50000))throw fail('Invalid translation response.',502);
    missing.forEach((text,i)=>saved.entries[hash(text)]=d.translations[i].text);
    const keys=Object.keys(saved.entries);for(const key of keys.slice(0,Math.max(0,keys.length-4000)))delete saved.entries[key];
    await storage.write('english-translations',saved);
    // Retain results for the current batch even when older cache entries were evicted.
    const fresh=new Map(missing.map((t,i)=>[t,d.translations[i].text]));
    return texts.map(t=>fresh.get(t)??saved.entries[hash(t)]??t);
   }
   return texts.map(t=>saved.entries[hash(t)]);
  });queue=task.catch(()=>{});return task;
 };
}
