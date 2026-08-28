const AUDIUS_PUBLIC_API = 'https://discoveryprovider.audius.co/v1';
const AUDIUS_APP_NAME = 'Melora';

const $ = (q, root=document) => root.querySelector(q);
const $$ = (q, root=document) => [...root.querySelectorAll(q)];
const audio = $('#audio');
const state = {
  tracks: [], queue: [], current: null, currentIndex: -1,
  favorites: new Set(JSON.parse(localStorage.getItem('music:favorites') || '[]')),
  downloads: [],
  shuffle: false, repeat: false,
  libraryMode: 'browse',
};

const dbPromise = openDB();
function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('music-player-offline',1);
    req.onupgradeneeded=()=>{ const db=req.result; if(!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks',{keyPath:'id'}); };
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}
async function dbPut(v){const db=await dbPromise; return new Promise((r,j)=>{const tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').put(v);tx.oncomplete=r;tx.onerror=()=>j(tx.error)});}
async function dbGet(id){const db=await dbPromise; return new Promise((r,j)=>{const q=db.transaction('tracks').objectStore('tracks').get(String(id));q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});}
async function dbAll(){const db=await dbPromise; return new Promise((r,j)=>{const q=db.transaction('tracks').objectStore('tracks').getAll();q.onsuccess=()=>r(q.result||[]);q.onerror=()=>j(q.error)});}
async function dbDelete(id){const db=await dbPromise; return new Promise((r,j)=>{const tx=db.transaction('tracks','readwrite');tx.objectStore('tracks').delete(String(id));tx.oncomplete=r;tx.onerror=()=>j(tx.error)});}

const fallbackCover = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700"><defs><linearGradient id="g"><stop stop-color="#ef4f91"/><stop offset="1" stop-color="#18d8ff"/></linearGradient></defs><rect width="700" height="700" fill="url(#g)"/><circle cx="350" cy="330" r="150" fill="#111" fill-opacity=".72"/><text x="350" y="350" text-anchor="middle" font-size="130" fill="white" font-family="Arial">♪</text><text x="350" y="610" text-anchor="middle" font-size="54" fill="white" font-family="Arial">MELORA</text></svg>`)}`;

function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2200)}
function fmt(sec){if(!Number.isFinite(sec)||sec<0)return '0:00';const m=Math.floor(sec/60),s=Math.floor(sec%60);return `${m}:${String(s).padStart(2,'0')}`}
function savePrefs(){localStorage.setItem('music:style',document.body.dataset.style);localStorage.setItem('music:mode',document.body.dataset.mode);localStorage.setItem('music:accent',document.body.dataset.accent);localStorage.setItem('music:font',document.body.dataset.font)}
function loadPrefs(){document.body.dataset.style=localStorage.getItem('music:style')||'vibenote';document.body.dataset.mode=localStorage.getItem('music:mode')||'dark';document.body.dataset.accent=localStorage.getItem('music:accent')||'pink';document.body.dataset.font=localStorage.getItem('music:font')||'modern';$('#modeToggle').checked=document.body.dataset.mode==='light';$('#accentSelect').value=document.body.dataset.accent;$('#fontSelect').value=document.body.dataset.font;$$('#styleGrid button').forEach(b=>b.classList.toggle('selected',b.dataset.style===document.body.dataset.style));}

function normalizeAudius(t){
  const id=String(t.id||t.track_id||'');
  const artwork=t.artwork||{};
  const canDownload=t.is_downloadable===true && !t.is_stream_gated;
  return {
    id,
    name:t.title||'Unknown track',
    artist:t.user?.name||t.user?.handle||'Unknown artist',
    album:t.album_name||t.playlist_name||t.genre||'',
    image:artwork['480x480']||artwork['1000x1000']||artwork['150x150']||fallbackCover,
    audio:id?`${AUDIUS_PUBLIC_API}/tracks/${encodeURIComponent(id)}/stream?app_name=${encodeURIComponent(AUDIUS_APP_NAME)}`:'',
    download:canDownload&&id?`${AUDIUS_PUBLIC_API}/tracks/${encodeURIComponent(id)}/download?app_name=${encodeURIComponent(AUDIUS_APP_NAME)}`:'',
    downloadAllowed:canDownload,
    duration:Number(t.duration)||0,
    source:'audius',
    genre:t.genre||'',
  };
}
async function requestAudius(path,params={}){
  const url=new URL(`${AUDIUS_PUBLIC_API}${path}`);
  url.searchParams.set('app_name',AUDIUS_APP_NAME);
  Object.entries(params).forEach(([k,v])=>{if(v!==''&&v!=null)url.searchParams.set(k,String(v));});
  const res=await fetch(url,{headers:{Accept:'application/json'}});
  if(!res.ok) throw new Error(`Audius catalog error ${res.status}`);
  const body=await res.json();
  const rows=Array.isArray(body?.data)?body.data:Array.isArray(body)?body:[];
  return rows.map(normalizeAudius).filter(t=>t.id&&t.audio);
}
async function fetchTracks(query='hindi',limit=24){return requestAudius('/tracks/search',{query,limit});}
async function fetchPopular(limit=30){return requestAudius('/tracks/trending',{limit,time:'month'});}
async function fetchFeatured(tag='world',limit=20){return fetchTracks(tag,limit);}
function mergeUnique(...sets){const out=[],seen=new Set();for(const set of sets)for(const t of set||[]){if(t&&!seen.has(t.id)){seen.add(t.id);out.push(t)}}return out;}
async function loadIndianHome(){
  $('#homeTracks').innerHTML='<div class="status-line">Loading Indian-first music…</div>';
  try{
    const resultSets=await Promise.allSettled([
      fetchTracks('india',12),fetchTracks('hindi',12),fetchTracks('punjabi',12),
      fetchFeatured('world',14),fetchPopular(24)
    ]);
    const successful=resultSets.filter(r=>r.status==='fulfilled').map(r=>r.value);
    let merged=mergeUnique(...successful);
    if(!merged.length) merged=await fetchPopular(30);
    if(!merged.length) throw new Error('Catalog returned no playable tracks');
    state.tracks=merged;
    renderTracks($('#homeTracks'),merged.slice(0,18));
    renderTracks($('#discoverTracks'),merged.slice(0,30));
    $('#discoverStatus').textContent=`${merged.length} songs ready • Indian-first searches + Audius trending`;
    if(!state.current) setCurrent(merged[0],merged,0,false);
  }catch(e){
    console.error(e);
    const offline=await dbAll().catch(()=>[]);
    if(offline.length){state.tracks=offline;renderTracks($('#homeTracks'),offline);renderTracks($('#discoverTracks'),offline);$('#discoverStatus').textContent='Offline downloads';}
    else {const reason=escapeHtml(e?.message||'Unknown API error');$('#homeTracks').innerHTML=`<div class="status-line"><b>No songs loaded.</b><br>${reason}<br>Tap Refresh after checking the connection.</div>`;$('#discoverTracks').innerHTML=`<div class="status-line">Audius API error: ${reason}</div>`;$('#discoverStatus').textContent='Catalog connection failed';}
    toast('Audius catalog could not be reached');
  }
}

function trackRow(t){
  const fav=state.favorites.has(t.id);const downloaded=state.downloads.some(d=>d.id===t.id);
  return `<article class="track" data-id="${t.id}"><img src="${escapeAttr(t.image||fallbackCover)}" alt=""><div class="track-copy"><b>${escapeHtml(t.name)}</b><span>${escapeHtml(t.artist)}${downloaded?' • Offline':''}</span></div><div class="track-actions"><button class="fav ${fav?'active':''}" title="Favorite">${fav?'♥':'♡'}</button><button class="download ${downloaded?'active':''}" title="${downloaded?'Remove download':'Download'}">${downloaded?'✓':'⇩'}</button><button class="rowplay" title="Play">▶</button></div></article>`;
}
function renderTracks(el,tracks){el.innerHTML=tracks.length?tracks.map(trackRow).join(''):'<div class="status-line">Nothing here yet.</div>';}
function escapeHtml(s=''){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function escapeAttr(s=''){return escapeHtml(s)}

function setCurrent(t,queue=state.queue,index=null,autoplay=true){
  if(!t)return;state.current=t;state.queue=queue?.length?queue:[t];state.currentIndex=index??Math.max(0,state.queue.findIndex(x=>x.id===t.id));
  loadTrackSource(t).then(src=>{audio.src=src;audio.load();updateCurrentUI();setupMediaSession();if(autoplay) audio.play().catch(()=>toast('Tap play to start audio'));}).catch(()=>toast('This track could not be opened'));
}
async function loadTrackSource(t){const saved=await dbGet(t.id);if(saved?.blob)return URL.createObjectURL(saved.blob);if(!t.audio)throw new Error('No audio');return t.audio;}
function updateCurrentUI(){const t=state.current;if(!t)return;$('#mainCover').src=t.image||fallbackCover;$('#miniCover').src=t.image||fallbackCover;$('#mainSong').textContent=$('#miniSong').textContent=t.name;$('#mainArtist').textContent=$('#miniArtist').textContent=t.artist;$('#miniPlayer').classList.remove('hidden');const fav=state.favorites.has(t.id);$('#mainFavBtn').textContent=fav?'♥':'♡';$('#mainFavBtn').classList.toggle('active',fav)}
function togglePlay(){if(!state.current)return;audio.paused?audio.play().catch(()=>{}):audio.pause()}
function next(){if(!state.queue.length)return;let idx=state.shuffle?Math.floor(Math.random()*state.queue.length):(state.currentIndex+1)%state.queue.length;setCurrent(state.queue[idx],state.queue,idx,true)}
function prev(){if(audio.currentTime>4){audio.currentTime=0;return}if(!state.queue.length)return;const idx=(state.currentIndex-1+state.queue.length)%state.queue.length;setCurrent(state.queue[idx],state.queue,idx,true)}
function setupMediaSession(){if(!('mediaSession'in navigator)||!state.current)return;const t=state.current;navigator.mediaSession.metadata=new MediaMetadata({title:t.name,artist:t.artist,album:t.album||'Your Music',artwork:t.image?[{src:t.image,sizes:'300x300'}]:[]});navigator.mediaSession.setActionHandler('play',()=>audio.play());navigator.mediaSession.setActionHandler('pause',()=>audio.pause());navigator.mediaSession.setActionHandler('previoustrack',prev);navigator.mediaSession.setActionHandler('nexttrack',next);navigator.mediaSession.setActionHandler('seekto',d=>{if(Number.isFinite(d.seekTime))audio.currentTime=d.seekTime});}

function toggleFavorite(t=state.current){if(!t)return;state.favorites.has(t.id)?state.favorites.delete(t.id):state.favorites.add(t.id);localStorage.setItem('music:favorites',JSON.stringify([...state.favorites]));updateCurrentUI();refreshCounts();renderCurrentLibrary();}
async function toggleDownload(t){
  if(!t)return;const saved=await dbGet(t.id);if(saved){await dbDelete(t.id);toast('Removed from offline downloads');if(audio.src.startsWith('blob:')&&state.current?.id===t.id){audio.src=t.audio||'';}await refreshDownloads();renderCurrentLibrary();return;}
  if(!navigator.onLine){toast('Connect to internet to download');return}
  if(!t.downloadAllowed||!t.download){toast('Artist has not allowed downloading this track');return}
  try{toast('Downloading…');const res=await fetch(t.download);if(!res.ok)throw new Error();const blob=await res.blob();await dbPut({...t,blob});toast('Saved for offline listening');await refreshDownloads();renderCurrentLibrary();}
  catch{toast('Download was blocked or unavailable')}
}
async function refreshDownloads(){state.downloads=await dbAll();refreshCounts();$('#offlineSummary').textContent=`${state.downloads.length} downloaded`;}
function refreshCounts(){$('#favCount').textContent=state.favorites.size;$('#downloadCount').textContent=state.downloads.length}

function renderCurrentLibrary(){
  if(state.libraryMode==='favorites'){const all=[...state.tracks,...state.downloads];const map=new Map(all.map(t=>[t.id,t]));renderTracks($('#discoverTracks'),[...state.favorites].map(id=>map.get(id)).filter(Boolean));$('#discoverStatus').textContent='Your favorite tracks';}
  else if(state.libraryMode==='downloads'){renderTracks($('#discoverTracks'),state.downloads);$('#discoverStatus').textContent='Available without internet';}
  else if(!$('#discoverTracks').children.length){searchMusic('india bollywood')}
  if($('#homeTracks').children.length)renderTracks($('#homeTracks'),state.tracks.slice(0,14));
}
async function searchMusic(q){state.libraryMode='browse';setLibTab('browse');const term=(q||'india').trim();$('#discoverStatus').textContent=`Searching “${term}”…`;try{let results=await fetchTracks(term,30);if(!results.length)results=await fetchPopular(30);state.tracks=mergeUnique(results,state.tracks);renderTracks($('#discoverTracks'),results);$('#discoverStatus').textContent=results.length?`${results.length} playable tracks found`:'No matching tracks found';}catch(e){console.error(e);$('#discoverStatus').textContent='Search unavailable. Showing loaded/offline music.';renderTracks($('#discoverTracks'),state.tracks.length?state.tracks:state.downloads);}}
function setLibTab(mode){state.libraryMode=mode;$$('.lib-tab').forEach(b=>b.classList.toggle('active',b.dataset.library===mode));}

function installVisualizer(){const v=$('#visualizer'),m=$('#miniBars');for(let i=0;i<44;i++){v.append(document.createElement('i'));if(i<14)m.append(document.createElement('i'))}let tick=0;function frame(){tick+=.08;const active=!audio.paused;$$('i',v).forEach((b,i)=>{const wave=(Math.sin(tick+i*.67)+1)/2;const pulse=(Math.sin(tick*1.7+i*.31)+1)/2;b.style.height=`${active?8+wave*30+pulse*10:8+wave*4}px`});$$('i',m).forEach((b,i)=>{const wave=(Math.sin(tick+i*.8)+1)/2;b.style.height=`${active?6+wave*18:6}px`});requestAnimationFrame(frame)}requestAnimationFrame(frame)}

function navigate(page){$$('.page').forEach(p=>p.classList.remove('active'));$$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.page===page));const map={home:['#homePage','Now Playing'],discover:['#discoverPage','Discover'],profile:['#profilePage','Profile']};$(map[page][0]).classList.add('active');$('#pageTitle').textContent=map[page][1];}

$$('.nav-btn').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
$('#modeToggle').addEventListener('change',e=>{document.body.dataset.mode=e.target.checked?'light':'dark';savePrefs()});
$('#accentSelect').addEventListener('change',e=>{document.body.dataset.accent=e.target.value;savePrefs()});
$('#fontSelect').addEventListener('change',e=>{document.body.dataset.font=e.target.value;savePrefs()});
$$('#styleGrid button').forEach(b=>b.addEventListener('click',()=>{document.body.dataset.style=b.dataset.style;$$('#styleGrid button').forEach(x=>x.classList.toggle('selected',x===b));savePrefs()}));
$('#playBtn').addEventListener('click',togglePlay);$('#miniPlayBtn').addEventListener('click',togglePlay);$('#prevBtn').addEventListener('click',prev);$('#nextBtn').addEventListener('click',next);$('#miniNextBtn').addEventListener('click',next);
$('#mainFavBtn').addEventListener('click',()=>toggleFavorite());
$('#volume').addEventListener('input',e=>audio.volume=Number(e.target.value));audio.volume=.8;
$('#seek').addEventListener('input',e=>{if(audio.duration)audio.currentTime=audio.duration*(Number(e.target.value)/100)});
$('#shuffleBtn').addEventListener('click',()=>{state.shuffle=!state.shuffle;$('#shuffleBtn').classList.toggle('active',state.shuffle);toast(state.shuffle?'Shuffle on':'Shuffle off')});
$('#repeatBtn').addEventListener('click',()=>{state.repeat=!state.repeat;$('#repeatBtn').classList.toggle('active',state.repeat);toast(state.repeat?'Repeat one':'Repeat off')});
$('#refreshHomeBtn').addEventListener('click',loadIndianHome);
let searchTimer;$('#searchInput').addEventListener('input',e=>{clearTimeout(searchTimer);const q=e.target.value.trim();searchTimer=setTimeout(()=>q&&searchMusic(q),450)});$('#clearSearchBtn').addEventListener('click',()=>{$('#searchInput').value='';searchMusic('india bollywood')});
$$('#searchChips button').forEach(b=>b.addEventListener('click',()=>{$('#searchInput').value=b.dataset.query;searchMusic(b.dataset.query)}));
$$('.lib-tab').forEach(b=>b.addEventListener('click',()=>{setLibTab(b.dataset.library);renderCurrentLibrary()}));

document.addEventListener('click',async e=>{const row=e.target.closest('.track');if(!row)return;const id=row.dataset.id;const all=[...state.tracks,...state.downloads];const t=all.find(x=>x.id===id);if(!t)return;if(e.target.closest('.fav')){toggleFavorite(t);return}if(e.target.closest('.download')){await toggleDownload(t);return}if(e.target.closest('.rowplay')||e.target.closest('.track-copy')||e.target.closest('img')){const list=[...row.parentElement.querySelectorAll('.track')].map(r=>all.find(x=>x.id===r.dataset.id)).filter(Boolean);setCurrent(t,list,list.findIndex(x=>x.id===id),true)}});

audio.addEventListener('play',()=>{$('#playBtn').textContent=$('#miniPlayBtn').textContent='❚❚'});audio.addEventListener('pause',()=>{$('#playBtn').textContent=$('#miniPlayBtn').textContent='▶'});audio.addEventListener('timeupdate',()=>{$('#currentTime').textContent=fmt(audio.currentTime);$('#duration').textContent=fmt(audio.duration||state.current?.duration||0);$('#seek').value=audio.duration?(audio.currentTime/audio.duration)*100:0;if('mediaSession'in navigator&&Number.isFinite(audio.duration)&&audio.duration>0){try{navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:audio.playbackRate,position:Math.min(audio.currentTime,audio.duration)})}catch{}}});audio.addEventListener('ended',()=>state.repeat?(audio.currentTime=0,audio.play()):next());

let deferredPrompt=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;if(localStorage.getItem('music:installChoice')!=='dismissed'&&!window.matchMedia('(display-mode: standalone)').matches)$('#installBtn').classList.remove('hidden')});
$('#installBtn').addEventListener('click',async()=>{if(!deferredPrompt)return;deferredPrompt.prompt();const result=await deferredPrompt.userChoice;localStorage.setItem('music:installChoice',result.outcome==='accepted'?'accepted':'dismissed');$('#installBtn').classList.add('hidden');deferredPrompt=null});
window.addEventListener('appinstalled',()=>{localStorage.setItem('music:installChoice','accepted');$('#installBtn').classList.add('hidden');toast('App installed')});

if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
loadPrefs();installVisualizer();await refreshDownloads();refreshCounts();
if(navigator.onLine){await loadIndianHome();}else{state.tracks=state.downloads;renderTracks($('#homeTracks'),state.downloads);if(state.downloads.length)setCurrent(state.downloads[0],state.downloads,0,false);}
if(!$('#discoverTracks').children.length && state.tracks.length) renderTracks($('#discoverTracks'),state.tracks.slice(0,30));
