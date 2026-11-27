// IMPORTANTE: pega tu URL completa de Google Apps Script, terminada en /exec.
const API_URL = 'https://script.google.com/macros/s/AKfycbwLRvYIG4mAzU66vWsI8bXNm_ZGIRGWKAJKEoZF2KevLmf8SlBsvRyxSgOotlPDHCDbyA/exec';
const REFRESH_MINUTES = 5;
const $ = id => document.getElementById(id);
const fmt = n => {n=Math.max(0,Math.floor(n||0));return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`};
const shuffle = arr => {const a=[...arr];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
let player,ready=false,songs=[],queue=[],current=null,started=false,pendingStart=false,lastId=null,playedIds=new Set(),skipTimeout=null,videoSerial=0;
function status(s){$('status').textContent=s||''}
const ICONS={play:'<path d="M8 5l11 7-11 7z"/>',pause:'<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',next:'<path d="M5 5l9 7-9 7z"/><path d="M14 5l7 7-7 7z"/>',sound:'<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15 9a5 5 0 010 6M18 6a9 9 0 010 12"/>',muted:'<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M16 9l5 6m0-6l-5 6"/>'};
function icon(name){return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`}
function setPlayIcon(playing){$('play').innerHTML=icon(playing?'pause':'play')}
function setMuteIcon(muted){$('mute').innerHTML=icon(muted?'muted':'sound')}
$('next').innerHTML=icon('next');setPlayIcon(false);setMuteIcon(false);
function setTitle(s){
 const outer=$('marquee'),inner=$('marqueeInner');
 outer.classList.remove('scrolling');inner.replaceChildren();
 const first=document.createElement('span');first.className='title-text';first.textContent=s;inner.appendChild(first);
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const width=first.getBoundingClientRect().width, available=outer.clientWidth;
  if(width>available+2){
   const copy=first.cloneNode(true);copy.setAttribute('aria-hidden','true');inner.appendChild(copy);
   const distance=width+34;
   inner.style.setProperty('--marquee-distance',distance+'px');
   inner.style.setProperty('--marquee-duration',Math.max(12,distance/21+3)+'s');
   outer.classList.add('scrolling');
  }
 }));
}
let ambientLayer=0, paletteRequest=0;
function updateAmbient(video){
 const url=`https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
 const target=$(ambientLayer?'ambientA':'ambientB');
 target.style.backgroundImage=`url("${url}")`;
 requestAnimationFrame(()=>{target.style.opacity='.85';$(ambientLayer?'ambientB':'ambientA').style.opacity='0'});
 ambientLayer=1-ambientLayer;
 paletteFromImage(url,++paletteRequest);
}
function paletteFromImage(url,serial){
 const img=new Image();img.crossOrigin='anonymous';
 img.onload=()=>{
  if(serial!==paletteRequest)return;
  try{
   const c=document.createElement('canvas');c.width=48;c.height=48;
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,48,48);
   const data=ctx.getImageData(0,0,48,48).data;
   let candidates=[];
   for(let i=0;i<data.length;i+=16){
    const r=data[i],g=data[i+1],b=data[i+2];
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),sat=hi-lo;
    if(hi<32||hi>245||sat<18)continue;
    candidates.push({r,g,b,score:sat*(0.5+hi/510)});
   }
   candidates.sort((a,b)=>b.score-a.score);
   const subset=candidates.slice(0,Math.max(1,Math.floor(candidates.length*.4)));
   let r=0,g=0,b=0;
   for(const x of subset){r+=x.r;g+=x.g;b+=x.b}
   if(!subset.length)throw Error('Sin colores representativos');
   const n=subset.length;
   const rgb=[r/n,g/n,b/n].map(v=>Math.round(Math.max(30,Math.min(185,v*.75))));
   document.documentElement.style.setProperty('--r',rgb[0]);
   document.documentElement.style.setProperty('--g',rgb[1]);
   document.documentElement.style.setProperty('--b',rgb[2]);
   document.documentElement.style.setProperty('--accent',`rgb(${rgb.map(v=>Math.min(235,v+65)).join(',')})`);
  }catch(e){console.debug('Color ambiental: se mantiene el fondo difuminado',e)}
 };
 img.onerror=()=>console.debug('Miniatura no accesible para análisis de color');
 img.src=url;
}
function rangeFill(el){el.style.setProperty('--fill',((+el.value-(+el.min||0))/(+el.max-(+el.min||0)))*100+'%')}
rangeFill($('volume'));rangeFill($('seek'));
function refillQueue(){const candidates=songs.filter(v=>!playedIds.has(v.id));queue=shuffle(candidates);if(!queue.length){playedIds.clear();queue=shuffle(songs)}if(queue.length>1&&queue[0].id===lastId){const j=queue.findIndex(v=>v.id!==lastId);if(j>0)[queue[0],queue[j]]=[queue[j],queue[0]]}}
async function loadSongs(){if(!API_URL.startsWith('https://')){status('Configura API_URL en app.js');return}try{const r=await fetch(API_URL,{redirect:'follow'});if(!r.ok)throw Error('HTTP '+r.status);const data=await r.json();if(!data.success||!Array.isArray(data.videos))throw Error('Respuesta no válida');const unique=new Map();for(const v of data.videos){if(/^[\w-]{11}$/.test(v.id||''))unique.set(v.id,v)}songs=[...unique.values()];if(!songs.length)throw Error('Playlist vacía');const valid=new Set(songs.map(v=>v.id));playedIds=new Set([...playedIds].filter(id=>valid.has(id)));queue=queue.filter(v=>valid.has(v.id));if(!queue.length)refillQueue();if(!started){setTitle('Playlist preparada');$('artist').textContent=`${songs.length} canciones · pulsa ▶`}$('count').textContent=`${playedIds.size}/${songs.length}`;status('');if(pendingStart&&ready){pendingStart=false;nextSong()}}catch(e){status('Error de playlist: '+e.message);console.error(e)}}
function nextSong(){if(!ready||!songs.length){pendingStart=true;return}clearTimeout(skipTimeout);if(!queue.length)refillQueue();const v=queue.shift();if(!v)return;current=v;lastId=v.id;playedIds.add(v.id);started=true;videoSerial++;setTitle(v.title||'Sin título');$('artist').textContent=v.channel||'YouTube';$('count').textContent=`${playedIds.size}/${songs.length}`;$('seek').value=0;$('elapsed').textContent='0:00';$('duration').textContent='0:00';updateAmbient(v);$('placeholder').style.display='none';setPlayIcon(true);status('');player.loadVideoById(v.id);player.setVolume(+$('volume').value)}
window.onYouTubeIframeAPIReady=function(){player=new YT.Player('youtube',{width:190,height:107,playerVars:{autoplay:0,controls:0,disablekb:1,playsinline:1,rel:0,iv_load_policy:3,fs:0,origin:location.origin},events:{onReady:()=>{ready=true;let v=70;try{const saved=localStorage.getItem('obsMiniVolume');if(saved!==null)v=Math.max(0,Math.min(100,Number(saved)||0))}catch(e){}$('volume').value=v;rangeFill($('volume'));player.setVolume(v);if(pendingStart&&songs.length){pendingStart=false;nextSong()}},onStateChange:e=>{if(e.data===YT.PlayerState.ENDED)nextSong();else if(e.data===YT.PlayerState.PLAYING){setPlayIcon(true);status('')}else if(e.data===YT.PlayerState.PAUSED)setPlayIcon(false)},onError:e=>{console.warn('YouTube',e.data,current);status('Vídeo no disponible ('+e.data+'). Saltando…');const serial=videoSerial;skipTimeout=setTimeout(()=>{if(serial===videoSerial&&songs.length>1)nextSong()},1800)},onAutoplayBlocked:()=>status('Pulsa ▶ para iniciar la reproducción')}})};
$('play').addEventListener('click',()=>{if(!started){pendingStart=true;if(ready&&songs.length){pendingStart=false;nextSong()}else status('Preparando reproductor…');return}if(!ready)return;if(player.getPlayerState()===YT.PlayerState.PLAYING)player.pauseVideo();else player.playVideo()});
$('next').addEventListener('click',nextSong);
$('volume').addEventListener('input',e=>{const v=+e.target.value;rangeFill(e.target);try{localStorage.setItem('obsMiniVolume',String(v))}catch(err){}if(ready){player.setVolume(v);if(v>0&&player.isMuted())player.unMute()}setMuteIcon(!v)});
$('mute').addEventListener('click',()=>{if(!ready)return;if(player.isMuted()){player.unMute();setMuteIcon(false)}else{player.mute();setMuteIcon(true)}});
$('seek').addEventListener('input',e=>rangeFill(e.target));$('seek').addEventListener('change',e=>{if(ready&&started){const d=player.getDuration();if(d>0)player.seekTo(d*(+e.target.value/1000),true)}});
setInterval(()=>{if(!ready||!started)return;try{const d=player.getDuration()||0,t=player.getCurrentTime()||0;$('elapsed').textContent=fmt(t);$('duration').textContent=fmt(d);if(d&&document.activeElement!==$('seek')){$('seek').value=Math.round(1000*t/d);rangeFill($('seek'))}}catch(e){}},500);
loadSongs();setInterval(loadSongs,REFRESH_MINUTES*60000);
