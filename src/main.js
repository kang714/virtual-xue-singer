import './style.css';
import { posterData } from './poster.js';
import { createStage } from './scene.js';

const $ = (id) => document.getElementById(id);
const dom = {
  wrap: $('scene-wrap'), canvas: $('stage-canvas'), poster: $('poster'), sceneStatus: $('scene-status'),
  empty: $('empty-overlay'), fileInput: $('file-input'), importButton: $('import-button'), emptyImport: $('empty-import'),
  helpButton: $('help-button'), helpDialog: $('help-dialog'), toast: $('toast'), shell: $('stage-shell'),
  songTitle: $('song-title'), songSubtitle: $('song-subtitle'), playerTitle: $('player-title'), playerStatus: $('player-status'),
  statusDot: document.querySelector('.status-dot'), play: $('play-button'), previous: $('previous-button'), next: $('next-button'),
  progress: $('progress'), currentTime: $('current-time'), duration: $('duration'), volume: $('volume'),
  lyricsTab: $('lyrics-tab'), playlistTab: $('playlist-tab'), lyricsView: $('lyrics-view'), playlistView: $('playlist-view'),
  lyricsEmpty: $('lyrics-empty'), lyricsList: $('lyrics-list'), playlist: $('playlist'), playlistEmpty: $('playlist-empty'),
  trackCount: $('track-count'), clearPlaylist: $('clear-playlist'), panelButton: $('panel-button'),
  resetCamera: $('reset-camera'), toggleEffects: $('toggle-effects'), fullscreen: $('fullscreen-button'),
};

dom.poster.src = posterData;
const stage = createStage({
  canvas: dom.canvas, wrap: dom.wrap, poster: dom.poster, status: dom.sceneStatus,
  onActivate: () => togglePlayback(),
});

const audio = new Audio();
audio.preload = 'metadata';
audio.volume = Number(dom.volume.value) / 100;

let tracks = [];
let currentIndex = -1;
let trackSequence = 0;
let lyricCues = [];
let activeLyricIndex = -2;
let pendingLyrics = new Map();
let toastTimer = null;
let clearTimer = null;
let clearArmed = false;
let playbackError = '';
let audioContext = null;
let audioSource = null;
let analyser = null;
let frequencyData = null;

function showToast(message, duration = 2800) {
  clearTimeout(toastTimer);
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), duration);
}

function baseName(name) {
  return String(name).replace(/\.[^.]+$/, '').trim().toLocaleLowerCase();
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function parseLRC(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  let offset = 0;
  const offsetMatch = source.match(/\[offset:([+-]?\d+)\]/i);
  if (offsetMatch) offset = Number(offsetMatch[1]) / 1000;
  const cues = [];
  for (const line of source.split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)];
    if (!stamps.length) continue;
    const content = line.replace(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g, '').trim();
    if (!content) continue;
    for (const stamp of stamps) {
      const time = Math.max(0, Number(stamp[1]) * 60 + Number(stamp[2]) + offset);
      cues.push({ time, text: content });
    }
  }
  return cues.sort((a, b) => a.time - b.time);
}

function currentTrack() {
  return tracks[currentIndex] || null;
}

function setLyricsEmpty(title, description) {
  const strong = document.createElement('strong');
  strong.textContent = title;
  const paragraph = document.createElement('p');
  paragraph.textContent = description;
  dom.lyricsEmpty.replaceChildren(strong, paragraph);
  dom.lyricsEmpty.hidden = false;
  dom.lyricsList.hidden = true;
}

function renderLyrics() {
  const track = currentTrack();
  lyricCues = parseLRC(track?.lyricsText);
  activeLyricIndex = -2;
  dom.lyricsList.replaceChildren();
  if (!track) {
    setLyricsEmpty('歌词会与旋律一起抵达', '将音频和同名 LRC 一起导入，即可逐句高亮。点击歌词可跳转到对应时间。');
    return;
  }
  if (!track.lyricsText) {
    setLyricsEmpty('这首歌还没有歌词', `导入名为“${track.title}.lrc”的文件后会自动匹配。`);
    return;
  }
  if (!lyricCues.length) {
    setLyricsEmpty('未找到有效歌词时间轴', '请检查 LRC 是否包含 [分:秒] 时间标记，例如 [00:12.30]。');
    return;
  }
  dom.lyricsEmpty.hidden = true;
  dom.lyricsList.hidden = false;
  const fragment = document.createDocumentFragment();
  lyricCues.forEach((cue, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.lyricIndex = String(index);
    button.textContent = cue.text;
    button.setAttribute('aria-label', `${formatTime(cue.time)}，${cue.text}`);
    item.append(button);
    fragment.append(item);
  });
  dom.lyricsList.append(fragment);
  updateLyrics(true);
}

function updateLyrics(force = false) {
  if (!lyricCues.length || dom.lyricsList.hidden) return;
  const now = audio.currentTime + 0.06;
  let low = 0;
  let high = lyricCues.length - 1;
  let active = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lyricCues[middle].time <= now) {
      active = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  if (!force && active === activeLyricIndex) return;
  activeLyricIndex = active;
  const buttons = dom.lyricsList.querySelectorAll('button');
  buttons.forEach((button, index) => {
    button.classList.toggle('active', index === active);
    button.classList.toggle('past', index < active);
    if (index === active) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
  const panelVisible = innerWidth > 800 || dom.shell.dataset.panelOpen === 'true';
  if (active >= 0 && buttons[active] && !dom.lyricsView.hidden && panelVisible) {
    const button = buttons[active];
    const viewRect = dom.lyricsView.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const top = dom.lyricsView.scrollTop + buttonRect.top - viewRect.top - viewRect.height / 2 + buttonRect.height / 2;
    dom.lyricsView.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

function renderPlaylist() {
  dom.playlist.replaceChildren();
  dom.playlistEmpty.hidden = tracks.length > 0;
  const fragment = document.createDocumentFragment();
  tracks.forEach((track, index) => {
    const item = document.createElement('li');
    const select = document.createElement('button');
    select.type = 'button';
    select.className = `playlist-select${index === currentIndex ? ' active' : ''}`;
    select.dataset.trackId = track.id;
    const title = document.createElement('strong');
    title.textContent = track.title;
    const meta = document.createElement('small');
    meta.textContent = `${track.extension.toUpperCase()} · ${track.lyricsText ? '已匹配 LRC' : '无歌词'}`;
    select.append(title, meta);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-track';
    remove.dataset.removeId = track.id;
    remove.setAttribute('aria-label', `移除 ${track.title}`);
    remove.textContent = '移除';
    item.append(select, remove);
    fragment.append(item);
  });
  dom.playlist.append(fragment);
}

function updateTimeline() {
  const duration = audio.duration;
  const current = audio.currentTime;
  dom.currentTime.textContent = formatTime(current);
  dom.duration.textContent = formatTime(duration);
  dom.progress.value = Number.isFinite(duration) && duration > 0 ? String(Math.round((current / duration) * 1000)) : '0';
  dom.progress.disabled = !currentTrack() || !Number.isFinite(duration) || duration <= 0;
}

function updateUI() {
  const track = currentTrack();
  const hasTracks = tracks.length > 0;
  const playing = !audio.paused && !audio.ended;
  dom.empty.hidden = hasTracks;
  document.body.dataset.session = hasTracks ? 'active' : 'empty';
  stage.setSessionActive(hasTracks);
  dom.trackCount.textContent = String(tracks.length);
  dom.play.disabled = !hasTracks;
  dom.previous.disabled = tracks.length < 2;
  dom.next.disabled = tracks.length < 2;
  dom.clearPlaylist.disabled = !hasTracks;
  dom.play.textContent = playing ? '暂停' : '播放';
  dom.play.setAttribute('aria-label', playing ? '暂停' : '播放');
  dom.statusDot.classList.toggle('playing', playing);
  dom.songTitle.textContent = track ? track.title : '等待一首歌曲';
  dom.playerTitle.textContent = track ? track.title : '尚未开始演出';
  dom.songSubtitle.textContent = track
    ? `第 ${currentIndex + 1} 首 / 共 ${tracks.length} 首 · ${track.lyricsText ? 'LRC 已匹配' : '未导入歌词'}`
    : '导入后，这里会显示当前演出';
  dom.playerStatus.textContent = playbackError || (playing ? '正在演出 · 节奏驱动舞台' : '本地会话 · 不上传音频');
  document.title = track ? `${track.title} · 虚拟薛之谦` : '虚拟薛之谦 · Virtual Live';
  updateTimeline();
}

async function ensureAudioGraph() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  if (!audioContext) {
    audioContext = new AudioContextClass();
    audioSource = audioContext.createMediaElementSource(audio);
    analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    frequencyData = new Uint8Array(analyser.frequencyBinCount);
    audioSource.connect(analyser);
    analyser.connect(audioContext.destination);
  }
  if (audioContext.state === 'suspended') await audioContext.resume();
}

function loadTrack(index, autoplay = false) {
  if (!tracks.length) return;
  currentIndex = Math.max(0, Math.min(index, tracks.length - 1));
  const track = currentTrack();
  playbackError = '';
  if (audio.dataset.trackId !== track.id) {
    audio.src = track.url;
    audio.dataset.trackId = track.id;
    audio.load();
  }
  renderLyrics();
  renderPlaylist();
  updateUI();
  if (autoplay) playCurrent();
}

async function playCurrent() {
  if (!tracks.length) {
    dom.fileInput.click();
    return;
  }
  if (!currentTrack()) loadTrack(0, false);
  try {
    await ensureAudioGraph();
  } catch {
    analyser = null;
  }
  try {
    playbackError = '';
    await audio.play();
  } catch {
    playbackError = '播放失败，请检查格式或重新导入';
    showToast('浏览器无法播放这个文件，请尝试 MP3、WAV 或 OGG 格式');
  }
  updateUI();
}

function togglePlayback() {
  if (!tracks.length) {
    dom.fileInput.click();
    return;
  }
  if (audio.paused) playCurrent();
  else audio.pause();
}

function changeTrack(direction, autoplay = true) {
  if (tracks.length < 2) return;
  const nextIndex = (currentIndex + direction + tracks.length) % tracks.length;
  loadTrack(nextIndex, autoplay);
}

function resetAudio() {
  audio.pause();
  audio.removeAttribute('src');
  delete audio.dataset.trackId;
  audio.load();
  playbackError = '';
}

function clearAllTracks() {
  resetAudio();
  tracks.forEach((track) => URL.revokeObjectURL(track.url));
  tracks = [];
  pendingLyrics = new Map();
  currentIndex = -1;
  lyricCues = [];
  activeLyricIndex = -2;
  renderLyrics();
  renderPlaylist();
  updateUI();
}

async function importFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const audioFiles = files.filter((file) => /\.(mp3|wav|ogg)$/i.test(file.name));
  const lyricFiles = files.filter((file) => /\.lrc$/i.test(file.name));
  const unsupported = files.length - audioFiles.length - lyricFiles.length;
  const wasEmpty = tracks.length === 0;
  const existingKeys = new Set(tracks.map((track) => track.key));
  let added = 0;
  let duplicates = 0;

  for (const file of audioFiles) {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (existingKeys.has(key)) {
      duplicates += 1;
      continue;
    }
    existingKeys.add(key);
    tracks.push({
      id: `local-track-${++trackSequence}`,
      key,
      file,
      url: URL.createObjectURL(file),
      title: file.name.replace(/\.[^.]+$/, ''),
      extension: file.name.split('.').pop() || 'audio',
      lyricsText: '',
    });
    added += 1;
  }

  let lyricReadFailures = 0;
  const lyricEntries = await Promise.all(lyricFiles.map(async (file) => {
    try {
      return { name: file.name, text: await file.text() };
    } catch {
      lyricReadFailures += 1;
      return null;
    }
  }));
  lyricEntries.filter(Boolean).forEach((entry) => {
    pendingLyrics.set(baseName(entry.name), entry.text);
  });

  let matched = 0;
  tracks.forEach((track) => {
    const key = baseName(track.file.name);
    if (pendingLyrics.has(key)) {
      track.lyricsText = pendingLyrics.get(key);
      pendingLyrics.delete(key);
      matched += 1;
    }
  });

  if (wasEmpty && tracks.length) loadTrack(0, false);
  else {
    renderLyrics();
    renderPlaylist();
    updateUI();
  }

  const notes = [];
  if (added) notes.push(`已导入 ${added} 首歌曲`);
  if (matched) notes.push(`匹配 ${matched} 份同名歌词`);
  if (duplicates) notes.push(`跳过 ${duplicates} 个重复文件`);
  if (pendingLyrics.size) notes.push(`${pendingLyrics.size} 份歌词等待同名音频`);
  if (lyricReadFailures) notes.push(`${lyricReadFailures} 份歌词读取失败`);
  if (unsupported) notes.push(`忽略 ${unsupported} 个不支持的文件`);
  showToast(notes.length ? notes.join('；') : '未选择可导入的音频或 LRC 文件', 4200);
}

function removeTrack(id) {
  const index = tracks.findIndex((track) => track.id === id);
  if (index < 0) return;
  const removingCurrent = index === currentIndex;
  const currentId = currentTrack()?.id;
  if (removingCurrent) resetAudio();
  const [removed] = tracks.splice(index, 1);
  URL.revokeObjectURL(removed.url);
  if (!tracks.length) {
    currentIndex = -1;
    lyricCues = [];
    renderLyrics();
  } else if (removingCurrent) {
    loadTrack(Math.min(index, tracks.length - 1), false);
  } else {
    currentIndex = tracks.findIndex((track) => track.id === currentId);
    renderLyrics();
  }
  renderPlaylist();
  updateUI();
  showToast(`已移除“${removed.title}”`);
}

function setTab(tab) {
  const lyricsActive = tab === 'lyrics';
  dom.lyricsTab.setAttribute('aria-selected', String(lyricsActive));
  dom.playlistTab.setAttribute('aria-selected', String(!lyricsActive));
  dom.lyricsView.hidden = !lyricsActive;
  dom.playlistView.hidden = lyricsActive;
  if (lyricsActive) updateLyrics(true);
}

function setPanel(open) {
  dom.shell.dataset.panelOpen = String(Boolean(open));
  dom.panelButton.setAttribute('aria-expanded', String(Boolean(open)));
}

function disarmClear() {
  clearArmed = false;
  clearTimeout(clearTimer);
  dom.clearPlaylist.textContent = '清空当前歌单';
}

function requestClear() {
  if (!tracks.length) return;
  if (!clearArmed) {
    clearArmed = true;
    dom.clearPlaylist.textContent = '再次点击确认清空';
    clearTimer = setTimeout(disarmClear, 3500);
    return;
  }
  disarmClear();
  clearAllTracks();
  showToast('当前会话的歌单与歌词已清空');
}

function analyseAudio() {
  let energy = 0;
  const playing = !audio.paused && !audio.ended && Boolean(currentTrack());
  if (playing && analyser && frequencyData) {
    analyser.getByteFrequencyData(frequencyData);
    let bass = 0;
    let middle = 0;
    let bassCount = 0;
    let middleCount = 0;
    for (let i = 2; i < 15; i += 1) {
      bass += frequencyData[i];
      bassCount += 1;
    }
    for (let i = 15; i < 48; i += 1) {
      middle += frequencyData[i];
      middleCount += 1;
    }
    const bassAverage = bassCount ? bass / bassCount / 255 : 0;
    const middleAverage = middleCount ? middle / middleCount / 255 : 0;
    energy = Math.min(1, (bassAverage * 0.68 + middleAverage * 0.32) * 1.55);
  }
  stage.setEnergy(energy, playing);
  updateTimeline();
  updateLyrics();
  requestAnimationFrame(analyseAudio);
}

for (const button of [dom.importButton, dom.emptyImport]) {
  button.addEventListener('click', () => dom.fileInput.click());
}
dom.fileInput.addEventListener('change', async () => {
  await importFiles(dom.fileInput.files);
  dom.fileInput.value = '';
});
dom.play.addEventListener('click', togglePlayback);
dom.previous.addEventListener('click', () => changeTrack(-1, true));
dom.next.addEventListener('click', () => changeTrack(1, true));
dom.clearPlaylist.addEventListener('click', requestClear);
dom.volume.addEventListener('input', () => { audio.volume = Number(dom.volume.value) / 100; });

dom.progress.addEventListener('input', () => {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  audio.currentTime = (Number(dom.progress.value) / 1000) * audio.duration;
  updateTimeline();
  updateLyrics(true);
});

dom.lyricsTab.addEventListener('click', () => setTab('lyrics'));
dom.playlistTab.addEventListener('click', () => setTab('playlist'));
for (const tab of [dom.lyricsTab, dom.playlistTab]) {
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const nextTab = tab === dom.lyricsTab ? 'playlist' : 'lyrics';
    setTab(nextTab);
    (nextTab === 'lyrics' ? dom.lyricsTab : dom.playlistTab).focus();
  });
}

dom.lyricsList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-lyric-index]');
  if (!button || !Number.isFinite(audio.duration)) return;
  const cue = lyricCues[Number(button.dataset.lyricIndex)];
  if (!cue) return;
  audio.currentTime = Math.min(cue.time, Math.max(0, audio.duration - 0.05));
  updateTimeline();
  updateLyrics(true);
});

dom.playlist.addEventListener('click', (event) => {
  const select = event.target.closest('[data-track-id]');
  const remove = event.target.closest('[data-remove-id]');
  if (select) {
    const index = tracks.findIndex((track) => track.id === select.dataset.trackId);
    if (index >= 0) loadTrack(index, true);
    setPanel(false);
  }
  if (remove) removeTrack(remove.dataset.removeId);
});

dom.helpButton.addEventListener('click', () => dom.helpDialog.showModal());
dom.helpDialog.addEventListener('click', (event) => {
  if (event.target === dom.helpDialog) dom.helpDialog.close();
});
dom.resetCamera.addEventListener('click', () => {
  stage.resetCamera();
  showToast('已回到正面视角');
});
dom.toggleEffects.addEventListener('click', () => {
  const enabled = !stage.effectsEnabled;
  stage.setEffects(enabled);
  dom.toggleEffects.textContent = `演出效果：${enabled ? '开' : '关'}`;
  dom.toggleEffects.setAttribute('aria-pressed', String(enabled));
});
dom.fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (dom.wrap.requestFullscreen) await dom.wrap.requestFullscreen();
    else showToast('当前浏览器不支持全屏显示');
  } catch {
    showToast('浏览器未允许进入全屏');
  }
});
document.addEventListener('fullscreenchange', () => {
  dom.fullscreen.textContent = document.fullscreenElement ? '退出全屏' : '全屏';
});
dom.panelButton.addEventListener('click', () => setPanel(dom.shell.dataset.panelOpen !== 'true'));
matchMedia('(min-width: 801px)').addEventListener('change', (event) => {
  if (event.matches) setPanel(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setPanel(false);
    disarmClear();
    return;
  }
  if (dom.helpDialog.open || event.target.closest('input, textarea, select, button, [contenteditable="true"]')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    changeTrack(1, true);
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    changeTrack(-1, true);
  }
});

audio.addEventListener('play', updateUI);
audio.addEventListener('pause', updateUI);
audio.addEventListener('loadedmetadata', updateTimeline);
audio.addEventListener('durationchange', updateTimeline);
audio.addEventListener('timeupdate', () => {
  updateTimeline();
  updateLyrics();
});
audio.addEventListener('ended', () => {
  if (tracks.length > 1) changeTrack(1, true);
  else {
    audio.currentTime = 0;
    updateUI();
  }
});
audio.addEventListener('error', () => {
  if (!audio.dataset.trackId || !currentTrack()) return;
  playbackError = '音频读取或解码失败';
  updateUI();
  showToast('音频读取失败，请检查文件是否完整');
});

window.addEventListener('beforeunload', () => {
  tracks.forEach((track) => URL.revokeObjectURL(track.url));
});

window.__APP_DEBUG__ = {
  get trackCount() { return tracks.length; },
  get currentIndex() { return currentIndex; },
  get currentTitle() { return currentTrack()?.title || ''; },
  get lyricCount() { return lyricCues.length; },
  get activeLyricIndex() { return activeLyricIndex; },
  get playing() { return !audio.paused && !audio.ended; },
  get currentTime() { return audio.currentTime; },
  get duration() { return audio.duration; },
  get volume() { return audio.volume; },
  get pendingLyrics() { return pendingLyrics.size; },
  get audioGraphReady() { return Boolean(analyser); },
};

renderLyrics();
renderPlaylist();
updateUI();
setPanel(false);
requestAnimationFrame(analyseAudio);
