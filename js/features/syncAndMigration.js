// Feature: External App Migration, GAS Sync & JSON Backup/Restore
function saveGasUrl() {
  gasWebhookUrl = document.getElementById('gasWebhookUrl').value.trim();
  const tokenEl = document.getElementById('gasSyncToken');
  if (tokenEl) gasSyncToken = tokenEl.value.trim();
  saveStateToStorage();
}

async function syncWithGasBackend() {
  if (isOfflineMode) {
    showToast('📡 現在オフラインモード中です', 'オンラインに復帰してからスプレッドシート同期を実行してください。');
    return;
  }

  saveGasUrl();
  const unsynced = workLogs.filter(l => !l.synced);
  const url = gasWebhookUrl;

  // URL未設定時は送信したことにしない（以前は全件を同期済にしていたため、後から送信されなくなっていた）
  if (!url) {
    showToast(
      '⚙️ GASウェブアプリURLが未設定です',
      `未送信の作業日誌 ${unsynced.length} 件は端末内に保存されたままです。タブ5「他社データ移行・設定」でURLとトークンを設定してから同期してください。`
    );
    return;
  }

  // TSK-019: 未同期0件かつ削除予約0件・圃場/燃料/修理/苗委託の変更なしの時は重複POST送信をスキップ
  const pendingDeletes = Array.isArray(AppState.deletedLogIds) ? [...AppState.deletedLogIds] : [];
  const currentFieldSig = [
    fieldsData.map(f => f.id).sort().join(','),
    (fuelLogs || []).length,
    (repairLogs || []).length,
    (seedlingOrders || []).map(o => `${o.id}:${o.status}:${o.deliveredBoxes}`).join(',')
  ].join('|');
  if (unsynced.length === 0 && pendingDeletes.length === 0 && UiState.lastSyncedFieldSig === currentFieldSig) {
    showToast(
      '✅ 未送信の作業日誌は0件です（重複送信をスキップしました）',
      'クラウド側の最新マスタを取り込む場合は、設定タブの「☁️ スプレッドシートから最新マスタを取得」をご利用ください。'
    );
    return;
  }

  let resJson = null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        token: gasSyncToken,
        fields: fieldsData,
        logs: unsynced,
        deletedLogIds: pendingDeletes,
        fuelLogs: fuelLogs || [],
        repairLogs: repairLogs || [],
        seedlingOrders: seedlingOrders || []
      })
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    try {
      resJson = await response.json();
    } catch (parseErr) {
      // GASのログイン画面HTMLなどが返った場合（デプロイ設定ミス）
      throw new Error('GASからの応答がJSONではありません（デプロイのアクセス権限設定を確認してください）');
    }
  } catch (err) {
    showToast(
      '⚠️ 同期できませんでした（データは端末内に安全に保存されています）',
      `${err.message || err} ／ 電波状況・GAS URLを確認後、再度同期ボタンを押してください。`
    );
    return;
  }

  if (!resJson || resJson.status !== 'ok') {
    showToast(
      '⚠️ スプレッドシート側でエラーが発生しました（未送信のまま保持しています）',
      (resJson && resJson.message) ? String(resJson.message) : '不明なエラー応答です。'
    );
    return;
  }

  UiState.lastSyncedFieldSig = currentFieldSig;

  // GASが受理を明示したIDだけを同期済にする（acceptedIds が無い応答では何も同期済にしない）
  const acceptedSet = new Set(Array.isArray(resJson.acceptedIds) ? resJson.acceptedIds : []);
  let markedCount = 0;
  workLogs.forEach(l => {
    if (!l.synced && acceptedSet.has(l.id)) {
      l.synced = true;
      l.updated = false;
      markedCount++;
    }
  });
  if (pendingDeletes.length > 0 && Array.isArray(AppState.deletedLogIds)) {
    const deletedDone = new Set(pendingDeletes);
    AppState.deletedLogIds = AppState.deletedLogIds.filter(id => !deletedDone.has(id));
  }
  commitStateChange_();

  const remain = unsynced.length - markedCount;
  showToast(
    unsynced.length > 0
      ? `☁️ Googleスプレッドシートへ ${markedCount} 件を同期しました${remain > 0 ? `（未受理 ${remain} 件は端末に保持）` : ''}`
      : `☁️ 圃場マスタを同期確認しました（新規圃場 ${Number(resJson.insertedFieldsCount) || 0} 筆）`,
    `新規 ${Number(resJson.syncedCount) || 0} 件 ／ 登録済みのため重複スキップ ${Number(resJson.skippedCount) || 0} 件。自動面積按分・JA帳票更新が実行されました。`
  );
}

/**
 * TSK-019: GAS doGet エンドポイントから最新マスタ（圃場・肥料・農薬・機械）を取得・統合
 */
async function syncFromGasBackend() {
  if (isOfflineMode) {
    showToast('📡 現在オフラインモード中です', 'オンラインに復帰してからマスタ取得を実行してください。');
    return;
  }

  saveGasUrl();
  const url = gasWebhookUrl;
  if (!url) {
    showToast(
      '⚙️ GASウェブアプリURLが未設定です',
      'タブ5「他社データ移行・設定」でGASウェブアプリURLと同期用トークンを入力してください。'
    );
    return;
  }

  // トークンをURLクエリへ露出させないよう POST ボディでマスタ取得を要求
  let resJson = null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'masters', token: gasSyncToken || '' })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    try {
      resJson = await response.json();
    } catch (parseErr) {
      throw new Error('GASからの応答がJSONではありません（doGet デプロイ設定・アクセス権限を確認してください）');
    }
  } catch (err) {
    showToast(
      '⚠️ クラウドからマスタを取得できませんでした',
      `${err.message || err} ／ 電波状況・GAS URLを確認してください。`
    );
    return;
  }

  if (!resJson || resJson.status !== 'ok') {
    showToast(
      '⚠️ スプレッドシート側で取得エラーが発生しました',
      (resJson && resJson.message) ? String(resJson.message) : '不明なエラー応答です。'
    );
    return;
  }

  // 1. 圃場マスタのマージ（既存の polygonCoords や alerts 等は保持）
  let fieldAdded = 0, fieldUpdated = 0;
  if (Array.isArray(resJson.fields)) {
    resJson.fields.forEach(rf => {
      if (!rf || !rf.id) return;
      const existing = fieldsData.find(f => f.id === rf.id);
      if (existing) {
        existing.name = rf.name || existing.name;
        existing.lot = rf.lot || existing.lot;
        existing.area = Number(rf.area) || existing.area;
        existing.crop = rf.crop || existing.crop;
        existing.harvest = rf.harvest || existing.harvest;
        if (rf.lat) existing.lat = Number(rf.lat);
        if (rf.lng) existing.lng = Number(rf.lng);
        fieldUpdated++;
      } else {
        fieldsData.push({
          id: rf.id,
          name: rf.name || rf.id,
          lot: rf.lot || '-',
          group: rf.group || 'honba',
          area: Number(rf.area) || 20,
          crop: rf.crop || 'コシヒカリ (BL)',
          headingDate: seasonDate_('08/08'),
          targetTempC: String(rf.crop || '').includes('つきあかり') ? 950 : 1000,
          dailyMeanTempC: rf.group === 'yama' ? 23.2 : 25.5,
          harvest: rf.harvest || seasonDate_('09/20'),
          stage: rf.stage || '未着手',
          lat: Number(rf.lat) || 37.9165,
          lng: Number(rf.lng) || 139.0370,
          doneCats: [],
          nPer10a: Number(rf.nPer10a) || 0,
          pPer10a: Number(rf.pPer10a) || 0,
          kPer10a: Number(rf.kPer10a) || 0,
          pestCount: {},
          alerts: [],
          baseline: makeEmptyBaseline()
        });
        fieldAdded++;
      }
    });
  }

  // 2. 肥料・農薬・機械マスタのマージ
  if (resJson.fertilizers && typeof resJson.fertilizers === 'object') {
    Object.keys(resJson.fertilizers).forEach(fid => {
      const rf = resJson.fertilizers[fid];
      const existing = fertilizers[fid] || {};
      fertilizers[fid] = {
        priceYen: existing.priceYen || 2500,
        ...existing,
        ...rf
      };
    });
  }
  if (resJson.pesticides && typeof resJson.pesticides === 'object') {
    Object.keys(resJson.pesticides).forEach(pid => {
      const rp = resJson.pesticides[pid];
      const existing = pesticides[pid] || {};
      pesticides[pid] = {
        priceYen: existing.priceYen || 3000,
        ...existing,
        ...rp
      };
      ensurePesticideInventoryFields_(pesticides[pid]);
    });
  }
  if (resJson.machines && typeof resJson.machines === 'object') {
    Object.keys(resJson.machines).forEach(mid => {
      const rm = resJson.machines[mid];
      const existing = machines[mid] || {};
      machines[mid] = {
        hourlyCostYen: existing.hourlyCostYen || 2500,
        ...existing,
        ...rm
      };
    });
  }

  // 3. チーム作業指示（TSK-031）のマージ
  if (Array.isArray(resJson.workOrders) && typeof mergeWorkOrders_ === 'function') {
    workOrders = mergeWorkOrders_(workOrders || [], resJson.workOrders);
  }

  // 4. 燃料・修理・苗生産委託履歴のマージ（IDベース重複排除）
  const mergeById_ = (localArr, remoteArr) => {
    const map = new Map();
    (localArr || []).forEach(item => { if (item && item.id) map.set(String(item.id), item); });
    (remoteArr || []).forEach(item => {
      if (item && item.id) {
        const id = String(item.id);
        map.set(id, { ...(map.get(id) || {}), ...item, id });
      }
    });
    return Array.from(map.values());
  };
  if (Array.isArray(resJson.fuelLogs)) fuelLogs = mergeById_(fuelLogs, resJson.fuelLogs);
  if (Array.isArray(resJson.repairLogs)) repairLogs = mergeById_(repairLogs, resJson.repairLogs);
  if (Array.isArray(resJson.seedlingOrders)) seedlingOrders = mergeById_(seedlingOrders, resJson.seedlingOrders);

  ensureFieldBaselines();
  recalculateFieldStats();
  commitStateChange_();

  const fCnt = (resJson.fields || []).length;
  showToast(
    `☁️ スプレッドシートから最新マスタ・履歴を取得しました`,
    `圃場 ${fCnt}筆（新規+${fieldAdded} / 更新${fieldUpdated}）・資材/機械/燃料/修理/苗委託を最新化しました。`
  );
}


function updateExportDirStatusBadge_() {
  const badge = document.getElementById('exportDirStatusBadge');
  const clearBtn = document.getElementById('clearExportDirBtn');
  const dir = UiState.exportDirHandle;
  if (badge) {
    if (dir && dir.name) {
      badge.textContent = `📂 指定出力先フォルダ：「${dir.name}」（JSONバックアップ・CSVをここへ自動保存）`;
      badge.className = 'mb-3 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold';
    } else if (typeof window.showSaveFilePicker === 'function') {
      badge.textContent = '📂 出力先：保存時に毎回フォルダを選択（名前を付けて保存ダイアログ）';
      badge.className = 'mb-3 px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] text-xs font-semibold';
    } else {
      badge.textContent = '📂 出力先：ブラウザのダウンロードフォルダへ保存（フォルダ指定非対応ブラウザ）';
      badge.className = 'mb-3 px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] text-xs font-semibold';
    }
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !dir);
  }
}

async function selectExportDirectory() {
  if (typeof window.showDirectoryPicker !== 'function') {
    showToast(
      '💡 フォルダ固定指定に非対応のブラウザです',
      typeof window.showSaveFilePicker === 'function'
        ? '保存ボタンを押すと毎回「名前を付けて保存」で出力先フォルダを選択できます。'
        : '保存時はブラウザ設定のダウンロード先へ保存されます（Chrome / Edge でフォルダ選択に対応）。'
    );
    return;
  }
  try {
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    UiState.exportDirHandle = dirHandle;
    updateExportDirStatusBadge_();
    showToast(
      `📁 出力先フォルダを「${dirHandle.name}」に設定しました`,
      'JSONバックアップやCSV出力を実行すると、このフォルダへ直接保存されます。'
    );
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    showToast('⚠️ フォルダを選択できませんでした', String(err && err.message ? err.message : err));
  }
}

function clearExportDirectory() {
  UiState.exportDirHandle = null;
  updateExportDirStatusBadge_();
  showToast('↺ 出力先フォルダの固定指定を解除しました', '次回保存時は「名前を付けて保存」で出力先を選べます。');
}

async function exportFullBackupJson() {
  const payload = {
    schemaVersion: typeof CURRENT_SCHEMA_VERSION !== 'undefined' ? CURRENT_SCHEMA_VERSION : 2,
    currentFiscalYear,
    fiscalArchives,
    fieldsData,
    fertilizers,
    pesticides,
    machines,
    workCategories,
    machineCategories,
    materialCategories,
    workers,
    workLogs,
    workOrders,
    fuelLogs,
    repairLogs,
    seedlingOrders,
    nurserySupplies: typeof ensureNurserySupplies_ === 'function' ? ensureNurserySupplies_(nurserySupplies) : nurserySupplies,
    consumables: Array.isArray(consumables) ? consumables : [],
    costSettings,
    farmProfile,
    gasWebhookUrl
  };
  const dateTag = typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : 'backup';
  const suggestedName = `rakuraku_einou_backup_${dateTag}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const res = await saveBlobWithLocationPicker_(blob, {
    suggestedName,
    mimeType: 'application/json',
    extension: '.json',
    description: 'らくらく営農日誌 JSONバックアップ'
  });
  if (res.status === 'cancelled') {
    showToast('キャンセルしました', 'バックアップファイルの保存は中止されました。');
    return;
  }
  const destMsg = res.status === 'saved-dir'
    ? `指定フォルダ「${res.locationLabel}」へ保存しました。`
    : (res.status === 'saved-picker'
      ? `選択した出力先「${res.locationLabel}」へ保存しました。`
      : '機種変更やPC移行時も「📤 JSONバックアップから復元」で1クリック復元できます。');
  showToast('💾 全データのJSONバックアップを保存しました', destMsg);
}

function importFullBackupJson(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed || (!Array.isArray(parsed.fieldsData) && !Array.isArray(parsed.workLogs))) {
        showToast('⚠️ バックアップ形式エラー', '有効な「らくらく営農日誌」JSONバックアップファイルを選択してください。');
        return;
      }
      applyParsedState_(parsed);
      ensureFieldBaselines();
      recalculateFieldStats();
      saveStateToStorage();
      document.getElementById('gasWebhookUrl').value = gasWebhookUrl || '';
      if (document.getElementById('simRicePriceInput') && costSettings) {
        document.getElementById('simRicePriceInput').value = costSettings.ricePricePerTawaraYen || 18500;
      }
      if (document.getElementById('simWastePriceInput') && costSettings) {
        document.getElementById('simWastePriceInput').value = costSettings.wasteRicePricePerKgYen ?? 50;
      }
      if (document.getElementById('simHourlyWageInput') && costSettings) {
        document.getElementById('simHourlyWageInput').value = costSettings.hourlyWageYen || 1500;
      }
      refreshAllViews();
      showToast(
        '📤 JSONバックアップから全データを復元しました！',
        `圃場 ${fieldsData.length}筆 ／ 作業日誌 ${workLogs.length}件のマスタ・在庫・履歴を完全復元しました。`
      );
    } catch (err) {
      showToast('⚠️ JSON読込エラー', 'JSONファイルの解析に失敗しました。ファイル内容を確認してください。');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file, 'UTF-8');
}

async function resetToDefaultData() {
  if (typeof clearStorageAsync === 'function') {
    await clearStorageAsync();
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
  UiState.lastSyncedFieldSig = null;
  initApp();
  showToast('🔄 初期サンプルデータにリセットしました', 'すべてのマスタ・履歴が初期状態に戻りました（IndexedDBも初期化済）。');
}

// =========================================================================
// ☁️ TSK-053: クラウドDB（GAS APP_CLOUD_DB）主保存先モード・自動同期
// =========================================================================
let _cloudAutoSaveTimer = null;
let _cloudSavePromise = null;

function updateCloudStorageUi_() {
  const isCloud = AppState.cloudStorageMode === 'cloud';
  const localBtn = document.getElementById('storageModeBtn-local');
  const cloudBtn = document.getElementById('storageModeBtn-cloud');
  if (localBtn) {
    localBtn.className = !isCloud
      ? 'py-2 px-3 rounded-xl bg-emerald-600 text-white font-bold text-xs shadow-sm transition'
      : 'py-2 px-3 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-bold text-xs transition';
  }
  if (cloudBtn) {
    cloudBtn.className = isCloud
      ? 'py-2 px-3 rounded-xl bg-sky-600 text-white font-bold text-xs shadow-sm transition'
      : 'py-2 px-3 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-bold text-xs transition';
  }
  const badge = document.getElementById('cloudStorageStatusBadge');
  if (badge) {
    const lastStr = AppState.lastCloudSavedAt
      ? `（最終クラウド保存: ${String(AppState.lastCloudSavedAt).replace('T', ' ').slice(0, 16)}）`
      : '（クラウド未保存）';
    if (isCloud) {
      badge.textContent = gasWebhookUrl
        ? `☁️ 主保存先：クラウドDB自動同期ON ${lastStr} ※オフライン時は端末キャッシュへ自動退避`
        : '⚠️ クラウドDBモードONですが、上のGASウェブアプリURLが未設定です（設定後に自動同期されます）';
      badge.className = gasWebhookUrl
        ? 'mb-3 px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-300 text-xs font-bold'
        : 'mb-3 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-xs font-bold';
    } else {
      badge.textContent = `💾 主保存先：端末ローカル（IndexedDB）${AppState.lastCloudSavedAt ? ` ${lastStr}` : ''}`;
      badge.className = 'mb-3 px-3 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] text-xs font-semibold';
    }
  }
}

function setCloudStorageMode(mode) {
  const next = mode === 'cloud' ? 'cloud' : 'local';
  AppState.cloudStorageMode = next;
  saveStateToStorage();
  updateCloudStorageUi_();
  if (next === 'cloud') {
    if (!gasWebhookUrl) {
      showToast('☁️ クラウドDBモードを有効にしました', '上の「GAS ウェブアプリ URL」と「同期用トークン」を設定すると自動保存が開始されます。');
    } else {
      showToast('☁️ クラウドDB自動同期モードに切替えました', '変更のたびにクラウドDBへ自動保存されます（オフライン時も端末キャッシュで安全に動作）。');
      saveStateToCloudDb({ silent: true });
    }
  } else {
    showToast('💾 端末ローカル保存モードへ切替えました', '必要に応じて手動でクラウド保存・復元を利用できます。');
  }
}

function scheduleCloudAutoSave_() {
  if (AppState.cloudStorageMode !== 'cloud' || isOfflineMode || !gasWebhookUrl) return;
  if (_cloudAutoSaveTimer) clearTimeout(_cloudAutoSaveTimer);
  _cloudAutoSaveTimer = setTimeout(() => {
    _cloudAutoSaveTimer = null;
    saveStateToCloudDb({ silent: true });
  }, 2500);
}

let _networkListenersBound = false;
async function handleNetworkOnline_() {
  if (isOfflineMode) {
    isOfflineMode = false;
    if (typeof updateSyncBadge === 'function') updateSyncBadge();
  }
  if (!gasWebhookUrl) return { ok: true, synced: false, reason: 'no-url' };

  let cloudSynced = false;
  if (AppState.cloudStorageMode === 'cloud') {
    const res = await saveStateToCloudDb({ silent: true });
    cloudSynced = Boolean(res && res.ok);
  }
  const unsyncedCount = (workLogs || []).filter(l => l && !l.synced).length;
  if (unsyncedCount > 0) {
    await syncWithGasBackend();
    return { ok: true, synced: true, cloudSynced, unsyncedCount };
  }
  if (cloudSynced && typeof showToast === 'function') {
    showToast('☁️ オンライン復帰・自動クラウド同期完了', 'オフライン中の変更をクラウドDBへ自動保存しました。');
  }
  return { ok: true, synced: cloudSynced, cloudSynced, unsyncedCount: 0 };
}

function handleNetworkOffline_() {
  if (!isOfflineMode) {
    isOfflineMode = true;
    if (typeof updateSyncBadge === 'function') updateSyncBadge();
    if (typeof showToast === 'function') {
      showToast('📡 オフラインを検知しました', '入力データは端末内に自動保存され、オンライン復帰時に自動同期されます。');
    }
  }
}

function bindNetworkSyncListeners_() {
  if (_networkListenersBound || typeof window === 'undefined') return;
  _networkListenersBound = true;
  window.addEventListener('online', () => { handleNetworkOnline_().catch(() => {}); });
  window.addEventListener('offline', () => { handleNetworkOffline_(); });
}

async function saveStateToCloudDb(opts = {}) {
  const silent = Boolean(opts && opts.silent);
  if (isOfflineMode) {
    if (!silent) showToast('📡 オフラインモード中です', 'オンライン復帰後にクラウドDBへ自動保存されます。');
    return { ok: false, reason: 'offline' };
  }
  saveGasUrl();
  if (!gasWebhookUrl) {
    if (!silent) showToast('⚙️ GASウェブアプリURLが未設定です', 'URLと同期トークンを入力してからクラウド保存を実行してください。');
    return { ok: false, reason: 'no-url' };
  }
  if (_cloudSavePromise) return _cloudSavePromise;
  _cloudSavePromise = (async () => {
    try {
      const snap = getPersistPayload_();
      delete snap.gasSyncToken;
      const res = await fetch(gasWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'cloudSave',
          token: gasSyncToken || '',
          snapshot: snap
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || data.status !== 'ok') {
        throw new Error((data && data.message) || 'クラウド保存に失敗しました');
      }
      AppState.lastCloudSavedAt = data.savedAt || new Date().toISOString();
      try {
        const p = getPersistPayload_();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
      } catch (_) {}
      updateCloudStorageUi_();
      if (!silent) {
        showToast(
          '☁️ 全データをクラウドDBへ保存しました',
          `他端末からも「⬇️ クラウドDBから全データ復元」でそのまま引き継げます（${Math.round((Number(data.bytes) || 0) / 1024)}KB）。`
        );
      }
      return { ok: true, savedAt: AppState.lastCloudSavedAt };
    } catch (err) {
      if (!silent) {
        showToast('⚠️ クラウドDB保存エラー', `${err.message || err}（データは端末内に安全に保持されています）`);
      }
      return { ok: false, error: String(err && err.message ? err.message : err) };
    } finally {
      _cloudSavePromise = null;
    }
  })();
  return _cloudSavePromise;
}

async function loadStateFromCloudDb(opts = {}) {
  const silent = Boolean(opts && opts.silent);
  const onlyIfNewer = Boolean(opts && opts.onlyIfNewer);
  if (isOfflineMode) {
    if (!silent) showToast('📡 オフラインモード中です', 'オンライン復帰後にクラウドDBから復元してください。');
    return { ok: false, reason: 'offline' };
  }
  if (!silent) saveGasUrl();
  if (!gasWebhookUrl) {
    if (!silent) showToast('⚙️ GASウェブアプリURLが未設定です', 'URLと同期トークンを入力してからクラウド復元を実行してください。');
    return { ok: false, reason: 'no-url' };
  }
  try {
    const res = await fetch(gasWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'cloudLoad',
        token: gasSyncToken || ''
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || data.status !== 'ok') {
      throw new Error((data && data.message) || 'クラウド読込に失敗しました');
    }
    if (!data.found || !data.snapshot) {
      if (!silent) showToast('☁️ クラウドDBに保存データがありません', '先に「☁️ 全データをクラウドDBへ保存」を実行してください。');
      return { ok: false, reason: 'empty' };
    }
    if (onlyIfNewer && AppState.lastCloudSavedAt && data.savedAt && String(data.savedAt) <= String(AppState.lastCloudSavedAt)) {
      return { ok: true, skipped: true };
    }
    const keepUrl = gasWebhookUrl;
    const keepToken = gasSyncToken;
    const keepMode = AppState.cloudStorageMode;
    applyParsedState_(data.snapshot);
    gasWebhookUrl = keepUrl;
    gasSyncToken = keepToken;
    AppState.cloudStorageMode = keepMode;
    AppState.lastCloudSavedAt = data.savedAt || new Date().toISOString();
    ensureFieldBaselines();
    recalculateFieldStats();
    // クラウド復元時は自動再保存ループを避けてローカル永続化のみ行う
    const prevMode = AppState.cloudStorageMode;
    AppState.cloudStorageMode = 'local';
    saveStateToStorage();
    AppState.cloudStorageMode = prevMode;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(getPersistPayload_())); } catch (_) {}
    refreshAllViews();
    updateCloudStorageUi_();
    if (!silent) {
      showToast(
        '☁️ クラウドDBから全データを復元しました！',
        `圃場 ${fieldsData.length}筆 ／ 作業日誌 ${workLogs.length}件を最新化しました。`
      );
    }
    return { ok: true, restored: true };
  } catch (err) {
    if (!silent) {
      showToast('⚠️ クラウドDB復元エラー', String(err && err.message ? err.message : err));
    }
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}
