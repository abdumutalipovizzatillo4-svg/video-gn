const $ = (id) => document.getElementById(id);

const state = {
  file: null,
  language: 'auto',
  segments: [],
  view: 'segments',
  objectUrl: null,
};

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const SUPPORTED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm'];

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  $('toastContainer').appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

function showError(message) {
  $('errorMessage').textContent = message;
  $('errorAlert').classList.remove('hidden');
}

function clearError() {
  $('errorAlert').classList.add('hidden');
  $('errorMessage').textContent = '';
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatTimestamp(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTimestamp(seconds) {
  return formatTimestamp(seconds).replace(',', '.');
}

function setSelectedFile(file) {
  clearError();
  if (!file) return;

  const extension = file.name.split('.').pop()?.toLowerCase();
  const allowedExtensions = ['mp4', 'mov', 'webm', 'mkv', 'mp3', 'm4a', 'wav', 'ogg'];
  if (!SUPPORTED_TYPES.includes(file.type) && !allowedExtensions.includes(extension)) {
    showError('Faqat MP4, MOV, WEBM, MKV, MP3, M4A, WAV yoki OGG fayllarni yuklash mumkin.');
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    showError('Fayl 25 MB dan oshmasligi kerak. OpenAI Speech-to-Text API bu cheklovni qo‘llaydi.');
    return;
  }

  state.file = file;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = URL.createObjectURL(file);
  $('videoPreview').src = state.objectUrl;
  $('fileName').textContent = file.name;
  $('fileSize').textContent = formatSize(file.size);
  $('fileFormat').textContent = (extension || 'MEDIA').toUpperCase();
  $('previewBox').classList.remove('hidden');
  $('dropContent').classList.add('hidden');
  $('transcribeBtn').disabled = false;
}

function removeFile() {
  state.file = null;
  $('videoInput').value = '';
  $('previewBox').classList.add('hidden');
  $('dropContent').classList.remove('hidden');
  $('transcribeBtn').disabled = true;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = null;
  clearError();
}

function renderSegments() {
  const list = $('segmentsList');
  list.innerHTML = '';
  state.segments.forEach((segment, index) => {
    const item = document.createElement('article');
    item.className = 'segment-item';

    const time = document.createElement('button');
    time.type = 'button';
    time.className = 'segment-time';
    time.textContent = formatDuration(segment.start);
    time.addEventListener('click', () => {
      if (state.file && $('videoPreview')) {
        $('videoPreview').currentTime = segment.start;
        $('videoPreview').play().catch(() => {});
      }
    });

    const text = document.createElement('p');
    text.className = 'segment-text';
    text.textContent = segment.text;

    item.append(time, text);
    list.appendChild(item);

    if (index === 0) item.dataset.first = 'true';
  });
}

function paragraphText() {
  return state.segments.map((segment) => segment.text.trim()).filter(Boolean).join(' ');
}

function setView(view) {
  state.view = view;
  document.querySelectorAll('.view-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === view);
  });
  if (view === 'segments') {
    $('segmentsList').classList.remove('hidden');
    $('paragraphEditor').classList.add('hidden');
  } else {
    $('segmentsList').classList.add('hidden');
    $('paragraphEditor').classList.remove('hidden');
  }
}

function enableResultActions(enabled) {
  ['copyAllBtn', 'downloadTxtBtn', 'downloadSrtBtn', 'downloadVttBtn', 'selectAllBtn', 'editToggleBtn', 'clearTextBtn']
    .forEach((id) => { $(id).disabled = !enabled; });
}

function setBusy(busy) {
  $('transcribeBtn').disabled = busy || !state.file;
  $('btnSpinner').classList.toggle('hidden', !busy);
  $('transcribeBtnText').textContent = busy ? 'Transkripsiya qilinmoqda...' : 'Transcribe Video';
  $('progressContainer').classList.toggle('hidden', !busy);
  if (busy) {
    $('progressBarFill').style.width = '12%';
    $('progressPercent').textContent = '12%';
  }
}

async function transcribe() {
  if (!state.file) return;
  clearError();

  const form = new FormData();
  form.append('audio', state.file);
  form.append('language', state.language);

  const endpoint = $('apiEndpointInput').value.trim() || '/api/transcribe';
  setBusy(true);
  $('progressStatus').textContent = 'Fayl serverga yuborilmoqda...';
  $('resultMeta').textContent = 'Jarayonda';

  const xhr = new XMLHttpRequest();
  xhr.open('POST', endpoint);

  xhr.upload.onprogress = (event) => {
    if (!event.lengthComputable) return;
    const percent = Math.max(12, Math.round((event.loaded / event.total) * 100));
    $('progressStatus').textContent = 'Fayl yuklanmoqda...';
    $('progressBarFill').style.width = `${percent}%`;
    $('progressPercent').textContent = `${percent}%`;
  };

  xhr.onload = () => {
    let result;
    try {
      result = JSON.parse(xhr.responseText);
    } catch {
      result = null;
    }

    setBusy(false);
    if (xhr.status < 200 || xhr.status >= 300 || !result) {
      showError(result?.error || `Server xatosi (${xhr.status}).`);
      $('resultMeta').textContent = 'Xato';
      return;
    }

    state.segments = (result.segments || []).map((segment, index) => ({
      id: index + 1,
      start: Number(segment.start || 0),
      end: Number(segment.end || 0),
      text: String(segment.text || '').trim(),
    })).filter((segment) => segment.text);

    if (!state.segments.length) {
      showError('Nutq topilmadi yoki audio talaffuzi aniqlanmadi.');
      return;
    }

    $('emptyState').classList.add('hidden');
    $('segmentsList').classList.remove('hidden');
    $('paragraphEditor').value = paragraphText();
    renderSegments();
    setView(state.view);
    enableResultActions(true);
    $('detectedLangBadge').classList.remove('hidden');
    $('detectedLangText').textContent = (result.language || state.language).toUpperCase();
    $('resultMeta').textContent = `${state.segments.length} segment • Tayyor`;
    $('progressBarFill').style.width = '100%';
    $('progressPercent').textContent = '100%';
    saveHistory(result.language);
    showToast('Transkripsiya tayyor');
  };

  xhr.onerror = () => {
    setBusy(false);
    $('resultMeta').textContent = 'Xato';
    showError('Serverga ulanib bo‘lmadi. API manzilini va internet aloqasini tekshiring.');
  };

  xhr.send(form);
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function baseName() {
  return (state.file?.name || 'transkripsiya').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_');
}

function downloadSrt() {
  const content = state.segments.map((segment, index) =>
    `${index + 1}\n${formatTimestamp(segment.start)} --> ${formatTimestamp(segment.end)}\n${segment.text}`
  ).join('\n\n');
  download(`${baseName()}.srt`, content, 'application/x-subrip;charset=utf-8');
}

function downloadVtt() {
  const content = `WEBVTT\n\n${state.segments.map((segment) =>
    `${formatVttTimestamp(segment.start)} --> ${formatVttTimestamp(segment.end)}\n${segment.text}`
  ).join('\n\n')}`;
  download(`${baseName()}.vtt`, content, 'text/vtt;charset=utf-8');
}

function saveHistory(language) {
  const history = JSON.parse(localStorage.getItem('voxtextHistory') || '[]');
  history.unshift({
    name: state.file?.name || 'Nomsiz fayl',
    language,
    text: state.view === 'paragraph' ? $('paragraphEditor').value : paragraphText(),
    date: new Date().toISOString(),
  });
  localStorage.setItem('voxtextHistory', JSON.stringify(history.slice(0, 10)));
  renderHistory();
}

function renderHistory() {
  const history = JSON.parse(localStorage.getItem('voxtextHistory') || '[]');
  if (!history.length) {
    $('historyList').innerHTML = '<p class="muted-text">Saqlangan transkripsiyalar hozircha yo‘q.</p>';
    return;
  }
  $('historyList').innerHTML = history.map((item) => `
    <article class="history-item">
      <div>
        <strong>${escapeHtml(item.name)}</strong>
        <small>${escapeHtml(item.language || '—')} • ${new Date(item.date).toLocaleString()}</small>
      </div>
      <button type="button" class="btn btn-ghost btn-sm history-copy" data-text="${encodeURIComponent(item.text)}">Nusxalash</button>
    </article>
  `).join('');

  document.querySelectorAll('.history-copy').forEach((button) => {
    button.addEventListener('click', () => navigator.clipboard?.writeText(decodeURIComponent(button.dataset.text)));
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  })[char]);
}

$('browseBtn').addEventListener('click', () => $('videoInput').click());
$('replaceVideoBtn').addEventListener('click', () => $('videoInput').click());
$('videoInput').addEventListener('change', (event) => setSelectedFile(event.target.files[0]));
$('removeVideoBtn').addEventListener('click', removeFile);
$('dropZone').addEventListener('click', (event) => {
  if (!event.target.closest('button') && !state.file) $('videoInput').click();
});
$('dropZone').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') $('videoInput').click();
});
$('dropZone').addEventListener('dragover', (event) => {
  event.preventDefault();
  $('dropZone').classList.add('dragover');
});
$('dropZone').addEventListener('dragleave', () => $('dropZone').classList.remove('dragover'));
$('dropZone').addEventListener('drop', (event) => {
  event.preventDefault();
  $('dropZone').classList.remove('dragover');
  setSelectedFile(event.dataTransfer.files[0]);
});

$('videoPreview').addEventListener('loadedmetadata', () => {
  $('fileDuration').textContent = formatDuration($('videoPreview').duration);
});

document.querySelectorAll('.lang-option').forEach((option) => {
  option.addEventListener('click', () => {
    document.querySelectorAll('.lang-option').forEach((item) => item.classList.remove('active'));
    option.classList.add('active');
    state.language = option.dataset.lang;
  });
});

$('transcribeBtn').addEventListener('click', transcribe);

document.querySelectorAll('.view-tab').forEach((tab) => {
  tab.addEventListener('click', () => setView(tab.dataset.view));
});

$('copyAllBtn').addEventListener('click', async () => {
  const text = state.view === 'paragraph' ? $('paragraphEditor').value : paragraphText();
  await navigator.clipboard.writeText(text);
  showToast('Matn nusxalandi');
});

$('downloadTxtBtn').addEventListener('click', () => {
  const text = state.view === 'paragraph' ? $('paragraphEditor').value : paragraphText();
  download(`${baseName()}.txt`, text, 'text/plain;charset=utf-8');
});
$('downloadSrtBtn').addEventListener('click', downloadSrt);
$('downloadVttBtn').addEventListener('click', downloadVtt);

$('selectAllBtn').addEventListener('click', () => {
  setView('paragraph');
  $('paragraphEditor').focus();
  $('paragraphEditor').select();
});
$('editToggleBtn').addEventListener('click', () => {
  setView(state.view === 'segments' ? 'paragraph' : 'segments');
});
$('clearTextBtn').addEventListener('click', () => {
  state.segments = [];
  $('segmentsList').innerHTML = '';
  $('paragraphEditor').value = '';
  $('segmentsList').classList.add('hidden');
  $('emptyState').classList.remove('hidden');
  enableResultActions(false);
  $('detectedLangBadge').classList.add('hidden');
  $('resultMeta').textContent = 'Tayyor holatda';
});

$('clearHistoryBtn').addEventListener('click', () => {
  localStorage.removeItem('voxtextHistory');
  renderHistory();
});

$('themeToggle').addEventListener('click', () => {
  const root = document.documentElement;
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  localStorage.setItem('voxtextTheme', next);
});

$('mobileMenuBtn').addEventListener('click', () => $('navLinks').classList.toggle('open'));
$('uiLangSelect').addEventListener('change', (event) => {
  document.documentElement.lang = event.target.value;
});

const savedTheme = localStorage.getItem('voxtextTheme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
renderHistory();
