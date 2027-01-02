/* SomniaScheds Block 04 — scoped offline PWA.
 * Update SHELL_VERSION whenever releasing a new app shell.
 * CacheStorage is origin-wide on GitHub Pages: never delete unrelated caches.
 */
'use strict';
const ROOT = new URL(self.registration.scope);
const ROOT_PATH = ROOT.pathname;
const PREFIX = 'somniascheds-pwa:' + ROOT_PATH + ':';
const SHELL_VERSION = '04.0';
const SHELL_CACHE = PREFIX + 'shell-' + SHELL_VERSION;
const ASSET_CACHE = PREFIX + 'assets-v1'; // existing downloaded sounds remain
const ART_CACHE = PREFIX + 'art-' + SHELL_VERSION;
const shellFiles = ['index.html','manifest.json','icon1.0.png','icon1.0-192.png','icon1.0-180.png','icon1.0-48.png','icon1.0-maskable.png'];
const imageFiles = ["library.png", "scheds1.png", "scheds2.png", "scheds3.png", "scheds4.png", "scheds5.png", "scheds6.png", "scheds7.png", "scheds8.png"];
const audioFiles = ['binarymusicbox.mp3','cat.mp3','clock.mp3','crickets.mp3','darkmusic1.mp3','fire.mp3','frogs.mp3','musicbox1.mp3','musicbox2.mp3','musicbox3.mp3','owls.mp3','rain.mp3','raven.mp3','simmeringpot.mp3','teacup.mp3','thunder.mp3','waves.mp3','windchimes.mp3','winterwind.mp3','xmasmusicbox1.mp3','xmasmusicbox2.mp3','xmasmusicbox3.mp3'];
const assetFiles = [...imageFiles,...audioFiles];
const shellSet = new Set(shellFiles), imageSet = new Set(imageFiles), audioSet = new Set(audioFiles);
const urlOf = file => new URL(file, ROOT).href;
const absoluteRequest = (file,options={}) => new Request(urlOf(file),options);
const offlineResponse = () => new Response('SomniaScheds is offline and this resource has not been saved yet. Connect to the internet and try again.',{status:503,statusText:'Offline',headers:{'Content-Type':'text/plain; charset=utf-8'}});
let packJob = null;

// Every shell file is required. Do not activate a broken or partial shell.
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(SHELL_CACHE);
    await cache.addAll(shellFiles.map(file=>absoluteRequest(file,{cache:'reload'})));
    // Artwork-only refresh: stage all nine new scenes before the update can
    // activate. Existing audio and the previous worker stay untouched.
    const art=await caches.open(ART_CACHE);
    for(const file of imageFiles){
      const res=await fetchTimed(absoluteRequest(file,{cache:'reload'}),25000);
      if(!res.ok||res.status!==200)throw Error('Updated room artwork unavailable: '+file);
      await art.put(urlOf(file),res);
    }
    // No skipWaiting on update: existing pages may contain an unsaved planner draft.
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>(k.startsWith(PREFIX+'shell-')&&k!==SHELL_CACHE) || ['somniascheds-v3-library-librarian-static','somniascheds-v3-library-librarian-runtime'].includes(k)).map(k=>caches.delete(k)));
    // New art is complete. Remove obsolete artwork copies in this app only.
    const oldAssets=await caches.open(ASSET_CACHE);
    await Promise.all(imageFiles.map(file=>oldAssets.delete(urlOf(file))));
    await Promise.all(keys.filter(k=>k.startsWith(PREFIX+'art-')&&k!==ART_CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

function localFile(request){
  const u=new URL(request.url);
  if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT_PATH))return null;
  const relative=u.pathname.slice(ROOT_PATH.length);
  return relative; // allowlist only, never arbitrary origin-wide fetches
}
async function fetchTimed(request,ms=5500){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),ms);
  try{return await fetch(request,{signal:controller.signal});}finally{clearTimeout(timeout);}
}
// Use a fresh page online (including index-only GitHub edits), and the saved
// shell offline. No stale cache is allowed to trap a user on an old page.
async function navigate(request){
  const cache=await caches.open(SHELL_CACHE);
  try{
    const res=await fetchTimed(new Request(request,{cache:'no-cache'}));
    if(res.ok&&res.status===200){try{await cache.put(urlOf('index.html'),res.clone());}catch(e){}return res;}
    return (await cache.match(urlOf('index.html'))) || res;
  }catch(e){return (await cache.match(urlOf('index.html'))) || offlineResponse();}
}
async function shellResource(request,file){
  const cache=await caches.open(SHELL_CACHE);
  try {
    const response=await fetchTimed(new Request(request,{cache:'no-cache'}));
    if(response.ok&&response.status===200){try{await cache.put(urlOf(file),response.clone());}catch(e){}return response;}
    return (await cache.match(urlOf(file))) || response;
  }catch(e){return (await cache.match(urlOf(file))) || offlineResponse();}
}
async function imageResource(request,file){
  const cache=await caches.open(ART_CACHE);
  // Artwork is swappable under the same name, so prefer the current online file.
  try{
    const res=await fetchTimed(new Request(request,{cache:'no-cache'}));
    if(res.ok&&res.status===200){try{await cache.put(urlOf(file),res.clone());}catch(e){}return res;}
    return (await cache.match(urlOf(file))) || res;
  }catch(e){return (await cache.match(urlOf(file))) || offlineResponse();}
}

// Browsers commonly stream MP3 using Range. A cached complete file can answer
// single byte-range requests offline, including suffix and open-ended ranges.
async function rangeResponse(request,complete){
  const range=request.headers.get('range');
  if(!range)return complete;
  const blob=await complete.blob(),total=blob.size;
  const fail=()=>new Response(null,{status:416,headers:{'Content-Range':'bytes */'+total,'Accept-Ranges':'bytes'}});
  const m=/^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if(!m||(!m[1]&&!m[2])||!total)return fail();
  let start,end;
  if(!m[1]){
    const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return fail();
    start=Math.max(0,total-suffix);end=total-1;
  }else{
    start=Number(m[1]);end=m[2]?Number(m[2]):total-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=total||end<start)return fail();
    end=Math.min(end,total-1);
  }
  const headers=new Headers({'Content-Type':complete.headers.get('Content-Type')||'audio/mpeg','Content-Range':`bytes ${start}-${end}/${total}`,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes'});
  return new Response(blob.slice(start,end+1),{status:206,statusText:'Partial Content',headers});
}
async function audioResource(request,file){
  const cache=await caches.open(ASSET_CACHE);
  const cached=await cache.match(urlOf(file));
  if(cached)return rangeResponse(request,cached);
  try{
    // Fetch the whole audio file once to make any subsequent Range request
    // (and WebAudio's full fetch) work offline.
    const response=await fetch(absoluteRequest(file));
    if(response.ok&&response.status===200){
      try{await cache.put(urlOf(file),response.clone());}catch(e){}
      return rangeResponse(request,response);
    }
    return response;
  }catch(e){return offlineResponse();}
}
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const file=localFile(req);
  if(file===null)return;
  if(req.mode==='navigate'&&(file===''||file==='index.html')){event.respondWith(navigate(req));return;}
  if(shellSet.has(file)){event.respondWith(shellResource(req,file));return;}
  if(imageSet.has(file)){event.respondWith(imageResource(req,file));return;}
  if(audioSet.has(file)){event.respondWith(audioResource(req,file));}
  // Custom uploads remain in IndexedDB, and weather/other origins are untouched.
});

async function getPackStatus(){
  const cache=await caches.open(ASSET_CACHE),art=await caches.open(ART_CACHE);
  let count=0;
  for(const f of assetFiles)if(await (imageSet.has(f)?art:cache).match(urlOf(f)))count++;
  return {count,total:assetFiles.length};
}
async function downloadPack(notify){
  if(packJob){notify({type:'PACK_BUSY'});await packJob;const s=await getPackStatus();notify({type:'PACK_DONE',...s});return;}
  packJob=(async()=>{
    const cache=await caches.open(ASSET_CACHE),art=await caches.open(ART_CACHE);
    let checked=0,failed=0;
    // Sequential downloads keep bandwidth and memory predictable on older laptops.
    for(const file of assetFiles){
      try{
        const response=await fetchTimed(absoluteRequest(file,{cache:'reload'}),25000);
        if(!response.ok||response.status!==200)throw Error('Missing asset');
        await (imageSet.has(file)?art:cache).put(urlOf(file),response);
      }catch(e){failed++;}
      checked++;notify({type:'PACK_PROGRESS',checked,total:assetFiles.length,failed});
    }
    const s=await getPackStatus();notify({type:'PACK_DONE',...s,failed});
  })();
  try{await packJob;}finally{packJob=null;}
}
self.addEventListener('message',event=>{
  const data=event.data||{};
  if(data.type==='SKIP_WAITING'){event.waitUntil(self.skipWaiting());return;}
  const port=event.ports&&event.ports[0];if(!port)return;
  const send=message=>{try{port.postMessage(message);}catch(e){}};
  if(data.type==='PACK_STATUS')event.waitUntil(getPackStatus().then(s=>send({type:'PACK_STATUS',...s})).catch(()=>send({type:'PACK_ERROR'})));
  if(data.type==='DOWNLOAD_PACK')event.waitUntil(downloadPack(send).catch(()=>send({type:'PACK_ERROR'})));
});
