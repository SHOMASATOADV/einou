// =========================================================================
// Feature: 音声入力（TSK-029 音声コマンド入力 / TSK-039-4 日誌メモ音声書き起こし）
//   - Web Speech API (SpeechRecognition / webkitSpeechRecognition, ja-JP)
//   - 「本場1号から3号まで草刈り2時間」等の発話を解析してフォームへ自動セット
//   - 非対応ブラウザ・圏外時は「文章入力」で同じ解析を利用可能
// =========================================================================

// =========================================================================
function applyVoiceCommandToForm(result) {
  if (!result) return 0;
  let applied = 0;

  if (result.fieldIds.length > 0) {
    selectedFieldIds = [...result.fieldIds];
    applied++;
  }
  if (result.cat) {
    selectWorkCat(result.cat);
    applied++;
  }
  if (result.duration !== null) {
    currentDuration = result.duration;
    const el = document.getElementById('durationValue');
    if (el) el.textContent = currentDuration.toFixed(1);
    applied++;
  }
  if (result.bags !== null) {
    const cat = result.cat || currentWorkCat;
    if (cat === '収穫') {
      currentHarvestBags = Math.max(10, result.bags);
      const el = document.getElementById('harvestBagValue');
      if (el) el.textContent = currentHarvestBags;
    } else {
      currentBags = Math.max(1, result.bags);
      const el = document.getElementById('bagCountValue');
      if (el) el.textContent = currentBags;
    }
    applied++;
  }
  if (result.dateOffset !== null) {
    const d = new Date();
    d.setDate(d.getDate() + result.dateOffset);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const el = document.getElementById('workDateInput');
    if (el) el.value = iso;
    applied++;
  }
  if (result.weather) {
    const el = document.getElementById('workWeatherSelect');
    if (el && [...el.options].some(o => o.value === result.weather)) {
      el.value = result.weather;
      applied++;
    }
  }
  if (result.machineId) {
    const el = document.getElementById('machineSelect');
    if (el && [...el.options].some(o => o.value === result.machineId)) {
      el.value = result.machineId;
      applied++;
    }
  }
  if (result.memo) {
    const el = document.getElementById('workDiaryMemoInput');
    if (el) {
      const cur = el.value.trim();
      el.value = cur ? `${cur} ／ ${result.memo}` : result.memo;
      applied++;
    }
  }

  renderInputFieldGrid();
  recalculatePreview();
  return applied;
}

// =========================================================================
// Web Speech API ラッパー
// =========================================================================
const VoiceState = {
  recognizer: null,
  mode: null, // 'command' | 'memo'
  listening: false,
  lastResult: null,
  interim: ''
};

function getSpeechRecognitionCtor_() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function isVoiceRecognitionSupported() {
  return !!getSpeechRecognitionCtor_();
}

function stopVoiceRecognition() {
  if (VoiceState.recognizer) {
    try { VoiceState.recognizer.stop(); } catch (e) {}
  }
}

function startVoiceRecognition_(mode) {
  const Ctor = getSpeechRecognitionCtor_();
  if (!Ctor) {
    showToast('🎤 このブラウザは音声認識に未対応です', 'Chrome / Edge / Safari（iPhone）をご利用ください。下の入力欄に文章を打ち込んでも同じように解析できます。');
    return false;
  }
  if (typeof isOfflineMode !== 'undefined' && isOfflineMode) {
    showToast('📡 圏外モード中は音声認識を利用できません', '音声認識はブラウザのクラウド認識を使うため、電波のある場所でお使いください（文章入力は圏外でも使えます）。');
    return false;
  }
  if (VoiceState.listening) stopVoiceRecognition();

  const rec = new Ctor();
  rec.lang = 'ja-JP';
  rec.interimResults = true;
  rec.continuous = mode === 'memo';
  rec.maxAlternatives = 1;

  let finalText = '';
  rec.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const transcript = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) {
        finalText += transcript;
        if (mode === 'memo') appendMemoTranscript_(transcript);
      } else {
        interim += transcript;
      }
    }
    VoiceState.interim = interim;
    renderVoiceLiveText_(mode === 'memo' ? interim : (finalText + interim));
  };
  rec.onerror = (ev) => {
    const messages = {
      'not-allowed': 'マイクの使用が許可されていません。ブラウザのアドレスバー横の設定からマイクを「許可」にしてください。',
      'service-not-allowed': 'マイクの使用が許可されていません。端末の設定をご確認ください。',
      'no-speech': '音声が聞き取れませんでした。マイクに近づいてもう一度お話しください。',
      'network': '音声認識サーバーに接続できません。電波状況をご確認ください。',
      'audio-capture': 'マイクが見つかりません。'
    };
    if (ev.error !== 'aborted') {
      showToast('🎤 音声認識エラー', messages[ev.error] || `エラー: ${ev.error}`);
    }
  };
  rec.onend = () => {
    VoiceState.listening = false;
    VoiceState.recognizer = null;
    updateVoiceButtonsState_();
    if (mode === 'command' && finalText.trim()) {
      const input = document.getElementById('voiceTextInput');
      if (input) input.value = finalText.trim();
      runVoiceCommandText_(finalText.trim(), true);
    }
    if (mode === 'memo') renderVoiceLiveText_('');
  };

  try {
    rec.start();
  } catch (e) {
    showToast('🎤 音声認識を開始できませんでした', String(e && e.message ? e.message : e));
    return false;
  }
  VoiceState.recognizer = rec;
  VoiceState.mode = mode;
  VoiceState.listening = true;
  if (navigator.vibrate) navigator.vibrate(30);
  updateVoiceButtonsState_();
  return true;
}

function appendMemoTranscript_(transcript) {
  const el = document.getElementById('workDiaryMemoInput');
  if (!el) return;
  const t = String(transcript || '').trim();
  if (!t) return;
  const cur = el.value.trim();
  el.value = cur ? `${cur} ${t}` : t;
  recalculatePreview();
}

function renderVoiceLiveText_(text) {
  const live = document.getElementById(VoiceState.mode === 'memo' ? 'memoVoiceLiveText' : 'voiceLiveText');
  if (!live) return;
  live.textContent = text || (VoiceState.listening ? '🎙️ 聞き取り中…' : '');
}

function updateVoiceButtonsState_() {
  const listeningCmd = VoiceState.listening && VoiceState.mode === 'command';
  const listeningMemo = VoiceState.listening && VoiceState.mode === 'memo';

  const mainMic = document.getElementById('voiceMicMainBtn');
  if (mainMic) {
    mainMic.classList.toggle('voice-listening', listeningCmd);
    mainMic.setAttribute('aria-pressed', listeningCmd ? 'true' : 'false');
    const label = document.getElementById('voiceMicMainLabel');
    if (label) label.textContent = listeningCmd ? '聞き取り中…（タップで停止）' : 'タップして話す';
  }
  const memoBtn = document.getElementById('memoVoiceBtn');
  if (memoBtn) {
    memoBtn.classList.toggle('voice-listening', listeningMemo);
    memoBtn.textContent = listeningMemo ? '⏹️ 書き起こし停止' : '🎤 音声でメモ';
  }
  document.querySelectorAll('[data-voice-indicator]').forEach(el => {
    el.classList.toggle('voice-listening', VoiceState.listening);
  });
  if (VoiceState.listening) renderVoiceLiveText_('');
}

// =========================================================================
// UI（音声入力パネル）
// =========================================================================
function openVoiceInputModal() {
  if (typeof switchMainTab === 'function') switchMainTab('input');
  ModalManager.open('voiceInputModal');
  const support = document.getElementById('voiceSupportStatus');
  if (support) {
    support.textContent = isVoiceRecognitionSupported()
      ? '✅ この端末は音声認識に対応しています（オンライン時に利用可能）'
      : '⚠️ このブラウザは音声認識に未対応です。下の欄に文章を入力すると同じように解析できます。';
    support.className = isVoiceRecognitionSupported()
      ? 'text-[11px] font-semibold text-emerald-600'
      : 'text-[11px] font-semibold text-amber-600';
  }
  renderVoiceParseResult_(VoiceState.lastResult);
}

function closeVoiceInputModal() {
  stopVoiceRecognition();
  ModalManager.close('voiceInputModal');
}

function toggleVoiceCommandListening() {
  if (VoiceState.listening && VoiceState.mode === 'command') {
    stopVoiceRecognition();
    return;
  }
  startVoiceRecognition_('command');
}

function toggleMemoDictation() {
  if (VoiceState.listening && VoiceState.mode === 'memo') {
    stopVoiceRecognition();
    return;
  }
  startVoiceRecognition_('memo');
}

function runVoiceCommandText_(text, autoApply) {
  const result = parseVoiceCommand(text, fieldsData, machines);
  VoiceState.lastResult = result;
  renderVoiceParseResult_(result);
  if (autoApply && result.labels.length > 0) {
    const n = applyVoiceCommandToForm(result);
    showToast(`🎤 音声の内容を ${n} 項目フォームへ反映しました`, result.labels.join(' ／ '));
  }
  return result;
}

function parseVoiceTextFromInput() {
  const input = document.getElementById('voiceTextInput');
  const text = input ? input.value.trim() : '';
  if (!text) {
    showToast('🎤 入力が空です', '例：「本場1号から3号まで草刈り2時間」');
    return;
  }
  runVoiceCommandText_(text, true);
}

function useVoiceExample(text) {
  const input = document.getElementById('voiceTextInput');
  if (input) input.value = text;
  runVoiceCommandText_(text, true);
}

function applyVoiceResultAndSubmit() {
  const result = VoiceState.lastResult;
  if (!result || result.labels.length === 0) {
    showToast('🎤 先に音声または文章で内容を入力してください', '例：「上山田団地 防除 1時間半 ドローン」');
    return;
  }
  closeVoiceInputModal();
  submitUnifiedWorkLog();
}

function renderVoiceParseResult_(result) {
  const box = document.getElementById('voiceParseResult');
  const submitBtn = document.getElementById('voiceSubmitBtn');
  if (!box) return;
  if (!result || !result.rawText) {
    box.innerHTML = '<div class="text-xs text-[var(--muted-foreground)]">まだ解析結果はありません。マイクボタンを押して話すか、文章を入力してください。</div>';
    if (submitBtn) submitBtn.disabled = true;
    return;
  }
  const chips = result.labels.length > 0
    ? result.labels.map(l => safeHtml`<span class="inline-block px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-xs font-bold">${l}</span>`).join('')
    : '<span class="text-xs font-bold text-amber-600">⚠️ 圃場名・作業名・時間などを読み取れませんでした。言い方を変えてお試しください。</span>';
  const fieldHint = (result.fieldIds.length === 0 && fieldsData.length > 0)
    ? '<div class="text-[11px] text-[var(--muted-foreground)] mt-1">※ 圃場が特定できない場合は、現在選択中の圃場のまま登録されます。</div>'
    : '';
  box.innerHTML = safeHtml`
    <div class="text-[11px] text-[var(--muted-foreground)] mb-1.5">認識テキスト：「${result.rawText}」</div>
    <div class="flex flex-wrap gap-1.5">${rawHtml(chips)}</div>
    ${rawHtml(fieldHint)}
  `;
  if (submitBtn) submitBtn.disabled = result.labels.length === 0;
}

registerActionHandlers({
  openVoiceInputModal: () => openVoiceInputModal(),
  closeVoiceInputModal: () => closeVoiceInputModal(),
  toggleVoiceCommandListening: () => toggleVoiceCommandListening(),
  toggleMemoDictation: () => toggleMemoDictation(),
  parseVoiceTextFromInput: () => parseVoiceTextFromInput(),
  useVoiceExample: (el) => useVoiceExample(el.dataset.arg),
  applyVoiceResultAndSubmit: () => applyVoiceResultAndSubmit()
});
