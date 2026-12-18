const V='scanpro-v31';
const CORE=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
const OPT=['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js','https://cdn.jsdelivr.net/npm/zxing-wasm@2.2.1/dist/iife/reader/index.js','https://cdn.jsdelivr.net/npm/zxing-wasm@2.2.1/dist/reader/zxing_reader.wasm'];

/* Install only succeeds when every core file was saved. If GitHub is mid-deploy or the
   network is poor, the install fails and the previous working copy stays in charge. */
self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(V);
    await Promise.all(CORE.map(async u=>{
      const r=await fetch(new Request(u,{cache:'reload'}));
      if(!r.ok)throw new Error('precache failed: '+u);
      await c.put(u,r);
    }));
    await Promise.all(OPT.map(u=>c.add(u).catch(()=>{})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V&&x!=='scanpro-share').map(x=>caches.delete(x)))).then(()=>self.clients.claim()));
});

const OFFLINE='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;padding:24px"><h2>You are offline</h2><p>Open Daniel Scanner Pro once while connected to the internet so it can save itself, then it will open without internet.</p>';
async function clean(r){return r.redirected?new Response(await r.blob(),{status:200,headers:r.headers}):r}

self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method==='POST'&&u.pathname.endsWith('/share-target')){
    e.respondWith((async()=>{
      try{
        const fd=await e.request.formData(),files=fd.getAll('media').filter(f=>f&&f.size);
        const c=await caches.open('scanpro-share');
        for(const k of await c.keys())await c.delete(k);
        await Promise.all(files.map((f,i)=>c.put(new URL('shared-'+i,self.registration.scope).href,new Response(f,{headers:{'Content-Type':f.type||'application/octet-stream','X-Name':encodeURIComponent(f.name||'')}}))));
        return Response.redirect(new URL('./index.html?shared='+files.length,self.registration.scope).href,303);
      }catch(err){return Response.redirect(new URL('./index.html',self.registration.scope).href,303)}
    })());
    return;
  }
  if(e.request.method!=='GET')return;
  e.respondWith((async()=>{
    const c=await caches.open(V),hit=await c.match(e.request,{ignoreSearch:true});
    /* serve the saved copy at once, and refresh it quietly in the background */
    const net=fetch(e.request).then(r=>{if(r&&(r.status===200||r.type==='opaque')&&!r.redirected)c.put(e.request,r.clone());return r}).catch(()=>null);
    if(hit){e.waitUntil(net);return hit}
    const r=await net;
    if(r)return e.request.mode==='navigate'?clean(r):r;
    if(e.request.mode==='navigate'){
      const f=await c.match('./index.html');
      return f||new Response(OFFLINE,{status:200,headers:{'Content-Type':'text/html; charset=utf-8'}});
    }
    return Response.error();
  })());
});
