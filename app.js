// Mantén aquí tu URL pública de Apps Script, terminada en /exec.
const API_URL = 'https://script.google.com/macros/s/AKfycbwLRvYIG4mAzU66vWsI8bXNm_ZGIRGWKAJKEoZF2KevLmf8SlBsvRyxSgOotlPDHCDbyA/exec';
const REFRESH_MINUTES = 5;
const $ = id => document.getElementById(id);
let videos = [], queue = [], played = new Set();
let lastId = null, current = null, player = null;
let ready = false, started = false, progressTimer = null;
let volume = Number(localStorage.getItem('obsMusicVolume') ?? 70);
volume = Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : 70;

const say = text => { $('status').textContent = text; console.log('[OBS Music Player]', text); };
const notice = text => { $('notice').textContent = text; $('notice').classList.remove('hidden'); };
function shuffle(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function mergeQueue() {
  const valid = new Set(videos.map(v => v.id));
  queue = queue.filter(id => valid.has(id));
  played = new Set([...played].filter(id => valid.has(id)));
  const pending = new Set(queue);
  const additions = videos.map(v => v.id).filter(id =>
    !pending.has(id) && !played.has(id) && id !== current?.id
  );
  queue = shuffle([...queue, ...additions]);
}
async function refresh() {
  try {
    const url = API_URL + (API_URL.includes('?') ? '&' : '?') + 't=' + Date.now();
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw Error('HTTP ' + response.status);
    const data = await response.json();
    if (!data.success || !Array.isArray(data.videos)) throw Error('Respuesta incorrecta');
    videos = [...new Map(data.videos.filter(v => /^[\w-]{11}$/.test(v.id || '')).map(v => [v.id, v])).values()];
    if (!videos.length) throw Error('Lista vacía');
    mergeQueue();
    say('Playlist cargada: ' + videos.length + ' canciones');
    if (ready && started && !current) next();
  } catch (error) {
    say('Error consultando playlist: ' + error.message);
    notice('Error de playlist. Consulta la consola.');
  }
}
function next() {
  if (!ready || !videos.length) return;
  if (!queue.length) {
    played.clear();
    queue = shuffle(videos.map(v => v.id));
    if (queue.length > 1 && queue[0] === lastId) {
      const i = 1 + Math.floor(Math.random() * (queue.length - 1));
      [queue[0], queue[i]] = [queue[i], queue[0]];
    }
  }
  const id = queue.shift();
  current = videos.find(v => v.id === id);
  if (!current) { next(); return; }
  lastId = id;
  played.add(id);
  $('title').textContent = current.title || 'Sin título';
  $('artist').textContent = current.channel || 'YouTube';
  $('cover').src = current.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  $('count').textContent = played.size + ' / ' + videos.length;
  $('bar').style.width = '0%';
  notice('Cargando videoclip…');
  say('Reproduciendo: ' + current.title);
  player.loadVideoById(id);
  player.setVolume(volume);
  if (volume === 0) player.mute(); else player.unMute();
}
function applyVolume(value) {
  volume = Math.max(0, Math.min(100, Number(value) || 0));
  $('volume').value = String(volume);
  $('volume-value').textContent = volume + '%';
  try { localStorage.setItem('obsMusicVolume', String(volume)); } catch (_) {}
  if (ready && player) {
    player.setVolume(volume);
    if (volume === 0) player.mute(); else player.unMute();
  }
}
function loadYT() {
  window.onYouTubeIframeAPIReady = () => {
    say('API de YouTube cargada');
    player = new YT.Player('yt', {
      width: '440', height: '248',
      playerVars: {
        playsinline: 1,
        controls: 0,
        autoplay: 0,
        rel: 0,
        fs: 0,
        disablekb: 1,
        iv_load_policy: 3
      },
      events: {
        onReady: event => {
          ready = true;
          say('Reproductor preparado');
          event.target.setVolume(volume);
          if (volume === 0) event.target.mute();
          $('start').disabled = false;
          notice('Pulsa Iniciar música para comenzar');
        },
        onStateChange: event => {
          if (event.data === YT.PlayerState.PLAYING) {
            $('notice').classList.add('hidden');
            say('Reproduciendo');
          }
          if (event.data === YT.PlayerState.ENDED) next();
        },
        onError: event => {
          say('Error YouTube ' + event.data + '; saltando vídeo');
          setTimeout(next, 1500);
        },
        onAutoplayBlocked: () => {
          say('Autoplay con sonido bloqueado: pulsa Iniciar música');
          notice('Pulsa Iniciar música');
        }
      }
    });
  };
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => say('No se pudo cargar la API de YouTube');
  document.head.appendChild(script);
  setTimeout(() => {
    if (!ready) say('El reproductor no ha confirmado onReady; revisa consola');
  }, 15000);
}
$('start').disabled = true;
$('start').addEventListener('click', () => {
  if (!ready) return;
  started = true;
  if (!current) next(); else player.playVideo();
});
$('skip').addEventListener('click', () => {
  if (ready) { started = true; next(); }
});
$('volume').addEventListener('input', event => applyVolume(event.target.value));
applyVolume(volume);

if (API_URL === 'PEGA_AQUI_TU_URL_EXEC') {
  notice('Configura API_URL en app.js');
  say('Falta URL /exec');
} else {
  refresh();
  loadYT();
  setInterval(refresh, REFRESH_MINUTES * 60000);
  progressTimer = setInterval(() => {
    if (!ready || !current) return;
    try {
      const duration = player.getDuration();
      const time = player.getCurrentTime();
      if (duration > 0) $('bar').style.width = Math.min(100, time / duration * 100) + '%';
    } catch (_) {}
  }, 500);
}
