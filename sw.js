/* Cinema Bete service worker — አፑ (shell) ከመስመር ውጭ እንዲከፈት። ቪዲዮዎች አይቀመጡም። */
var V="cb-shell-v1",SHELL=["./","index.html","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png"];
self.addEventListener("install",function(e){e.waitUntil(caches.open(V).then(function(c){return c.addAll(SHELL)}).then(function(){return self.skipWaiting()}))});
self.addEventListener("activate",function(e){e.waitUntil(caches.keys().then(function(k){return Promise.all(k.filter(function(x){return x!==V}).map(function(x){return caches.delete(x)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener("fetch",function(e){
 var r=e.request,u=new URL(r.url);
 if(r.method!=="GET"||r.headers.has("range")||r.destination==="video"||r.destination==="audio"||u.origin!==location.origin)return; /* ቪዲዮና ሌሎች ጣቢያዎች — በቀጥታ ከኔትወርክ */
 e.respondWith(fetch(r).then(function(res){var cp=res.clone();caches.open(V).then(function(c){c.put(r,cp)});return res}).catch(function(){return caches.match(r).then(function(m){return m||caches.match("index.html")})}));
});
