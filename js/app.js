/**
 * ============================================================================
 * らくらく営農日誌 Next — UI制御・混用防除＆有効成分判定・動的GIS・帳票・移行 (js/app.js)
 * ============================================================================
 */

// PWA Service Worker 登録
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const ALL_MAIN_TABS_ = ['input', 'gis', 'resource', 'materials', 'report', 'settings'];

function renderTabView_(tabName) {
  if (tabName === 'input') {
    renderSelectOptions();
    renderInputFieldGrid();
    recalculatePreview();
    renderDiaryTimeline();
    if (typeof renderAiAdvisorPanel === 'function') renderAiAdvisorPanel();
    if (typeof renderTeamDispatchPanel === 'function') renderTeamDispatchPanel();
  } else if (tabName === 'gis') {
    renderGisHeatmap();
    inspectField(currentInspectedFieldId);
  } else if (tabName === 'resource' || tabName === 'materials') {
    renderResourcesTab();
    if (typeof renderFamicSyncStatus === 'function') renderFamicSyncStatus();
  } else if (tabName === 'report') {
    renderReportsTab();
  } else if (tabName === 'settings') {
    if (typeof renderFamicSyncStatus === 'function') renderFamicSyncStatus();
    if (typeof renderMachineCategorySelects_ === 'function') renderMachineCategorySelects_();
    if (typeof renderWorkerSelectUi_ === 'function') renderWorkerSelectUi_();
    if (typeof updateExportDirStatusBadge_ === 'function') updateExportDirStatusBadge_();
    renderFiscalYearUi_();
  }
  refreshInteractiveMaps_();
}

function refreshAllViews(forceAll = false) {
  updateSyncBadge();
  const activeTab = UiState.activeMainTab || 'input';
  if (forceAll) {
    UiState.dirtyTabs.clear();
    ALL_MAIN_TABS_.forEach(renderTabView_);
    return;
  }
  ALL_MAIN_TABS_.forEach((t) => {
    if (t === activeTab) {
      UiState.dirtyTabs.delete(t);
      renderTabView_(t);
    } else {
      UiState.dirtyTabs.add(t);
    }
  });
}

/**
 * 状態変更の永続化と画面更新を一元管理する単一窓口
 */
function commitStateChange_(options = {}) {
  if (options.recalc) recalculateFieldStats();
  saveStateToStorage();
  refreshAllViews(Boolean(options.forceAll));
}

function initApp() {
  loadStateFromStorage();
  ensureFieldBaselines();
  recalculateFieldStats();
  document.getElementById('gasWebhookUrl').value = gasWebhookUrl;
  if (document.getElementById('gasSyncToken')) document.getElementById('gasSyncToken').value = gasSyncToken;
  if (typeof loadTasteOcrSettings === 'function') loadTasteOcrSettings();
  if (document.getElementById('simRicePriceInput') && typeof costSettings === 'object') {
    document.getElementById('simRicePriceInput').value = costSettings.ricePricePerTawaraYen || 18500;
  }
  if (document.getElementById('simWastePriceInput') && typeof costSettings === 'object') {
    document.getElementById('simWastePriceInput').value = costSettings.wasteRicePricePerKgYen ?? 50;
  }
  if (document.getElementById('simHourlyWageInput') && typeof costSettings === 'object') {
    document.getElementById('simHourlyWageInput').value = costSettings.hourlyWageYen || 1500;
  }

  // 帳票出力日および作業日入力欄を本日の日付で動的初期化
  const now = new Date();
  const dateLabel = document.getElementById('jaHeaderDateLabel');
  if (dateLabel) {
    dateLabel.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
  }
  const todayIso = getTodayIsoDate();
  if (document.getElementById('workDateInput')) {
    document.getElementById('workDateInput').value = todayIso;
  }

  selectedFieldIds = fieldsData.length > 0 ? fieldsData.slice(0, 3).map(f => f.id) : [];
  renderSelectOptions();
  renderInputFieldGrid();
  selectWorkCat('施肥');
  recalculatePreview();
  renderDiaryTimeline();
  renderGisHeatmap();
  inspectField(fieldsData[0]?.id || '');
  renderResourcesTab();
  renderReportsTab();
  updateSyncBadge();
  setupDelegatedEvents_();

  // TSK-038: 気象API自動連携＆AI予察初期化
  if (typeof initWeatherAdvisory === 'function') {
    initWeatherAdvisory();
  }
  if (typeof renderAiAdvisorPanel === 'function') {
    renderAiAdvisorPanel();
  }
  if (typeof renderTeamDispatchPanel === 'function') {
    renderTeamDispatchPanel();
  }
  if (typeof renderFamicSyncStatus === 'function') {
    renderFamicSyncStatus();
  }
  applyOutdoorModeFromStorage_();
  applyFontSizeFromStorage_();
  if (typeof initJpDatePickers_ === 'function') initJpDatePickers_();
  checkAutoFiscalYearRollover_();
  renderFiscalYearUi_();

  // TSK-020: IndexedDB から大容量データを非同期ハイドレーション（初回は localStorage から自動移行）
  if (typeof loadStateFromStorageAsync === 'function') {
    loadStateFromStorageAsync().then((loadedFromIdb) => {
      if (loadedFromIdb) {
        ensureFieldBaselines();
        recalculateFieldStats();
        if (document.getElementById('gasWebhookUrl')) document.getElementById('gasWebhookUrl').value = gasWebhookUrl || '';
        if (document.getElementById('gasSyncToken')) document.getElementById('gasSyncToken').value = gasSyncToken || '';
        if (fieldsData.length > 0 && selectedFieldIds.length === 0) {
          selectedFieldIds = fieldsData.slice(0, 3).map(f => f.id);
        }
        checkAutoFiscalYearRollover_();
        renderFiscalYearUi_();
        refreshAllViews();
      }
      updateStorageInfoBadge();
      if (typeof updateCloudStorageUi_ === 'function') updateCloudStorageUi_();
      if (AppState.cloudStorageMode === 'cloud' && !isOfflineMode && gasWebhookUrl && typeof loadStateFromCloudDb === 'function') {
        loadStateFromCloudDb({ silent: true, onlyIfNewer: true }).catch(() => {});
      }
    }).catch(() => {});
  }
  if (typeof updateCloudStorageUi_ === 'function') updateCloudStorageUi_();
  if (typeof bindNetworkSyncListeners_ === 'function') bindNetworkSyncListeners_();
}

let _delegatedEventsBound = false;
function parseOptionalBool_(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  return undefined;
}

registerActionHandlers({
  switchMainTab: (el) => switchMainTab(el.dataset.arg),
  switchSettingsSubTab: (el) => switchSettingsSubTab(el.dataset.arg),
  switchMainTabAndPanel: (el) => {
    const pId = el.dataset.arg2;
    const tab = (el.dataset.arg === 'resource' && (pId === 'quickFertForm' || pId === 'quickPestForm')) ? 'materials' : el.dataset.arg;
    switchMainTab(tab);
    toggleQuickAddPanel(pId, true);
  },
  toggleUserManualModal: (el) => toggleUserManualModal(parseOptionalBool_(el.dataset.arg)),
  toggleHeaderMenu: () => toggleHeaderMenu(),
  resolveAppConfirm: (el, ev) => {
    if (el.id === 'appConfirmModal' && ev && ev.target !== el) return;
    resolveAppConfirm_(el.dataset.arg === 'true');
  },
  toggleOfflineMode: () => toggleOfflineMode(),
  syncWithGasBackend: () => syncWithGasBackend(),
  syncFromGasBackend: () => syncFromGasBackend(),
  setCloudStorageMode: (el) => setCloudStorageMode(el.dataset.arg),
  saveStateToCloudDb: () => saveStateToCloudDb(),
  loadStateFromCloudDb: () => loadStateFromCloudDb(),
  setTodayWorkDate: () => setTodayWorkDate(),
  applyPreset: (el) => applyPreset(el.dataset.arg),
  selectFieldGroup: (el) => selectFieldGroup(el.dataset.arg),
  detectGpsNearestFields: () => detectGpsNearestFields(),
  toggleInputGoogleMap: () => toggleInputGoogleMap(),
  openSelectedFieldsInGoogleMaps: () => openSelectedFieldsInGoogleMaps(),
  openFieldInGoogleMaps: (el) => openFieldInGoogleMaps(el.dataset.arg === 'current' ? currentInspectedFieldId : el.dataset.arg),
  toggleFieldSelection: (el) => toggleFieldSelection(el.dataset.arg),
  panGoogleMapToGroup: (el) => panGoogleMapToGroup(el.dataset.arg, el.dataset.arg2),
  toggleMapDrawMode: (el) => toggleMapDrawMode(parseOptionalBool_(el.dataset.arg)),
  clearMapDrawVertices: () => clearMapDrawVertices(),
  finishMapDrawField: () => finishMapDrawField(),
  selectWorkCat: (el) => selectWorkCat(el.dataset.arg),
  addCustomWorkCat: () => addCustomWorkCat(),
  deleteCustomWorkCat: (el) => deleteCustomWorkCat(el.dataset.arg),
  resetWorkCategories: () => resetWorkCategories(),
  selectFertType: (el) => selectFertType(el.dataset.arg),
  selectPestSubType: (el) => selectPestSubType(el.dataset.arg),
  selectHerbSubType: (el) => selectHerbSubType(el.dataset.arg),
  selectNurseryStage: (el) => selectNurseryStage(el.dataset.arg),
  selectNurseryOwnership: (el) => selectNurseryOwnership(el.dataset.arg),
  toggleWeatherDetailPanel: () => toggleWeatherDetailPanel(),
  syncAvgTempFromMinMax: () => syncAvgTempFromMinMax(),
  adjustDuration: (el) => adjustDuration(Number(el.dataset.arg)),
  adjustBags: (el) => adjustBags(Number(el.dataset.arg)),
  adjustHarvestBags: (el) => adjustHarvestBags(Number(el.dataset.arg)),
  setHarvestBagsFromInput: (el) => setHarvestBagsFromInput(el.value),
  adjustWasteRiceKg: (el) => adjustWasteRiceKg(Number(el.dataset.arg)),
  onPrimaryWorkerChange: () => onPrimaryWorkerChange(),
  toggleExtraWorker: (el) => toggleExtraWorker(el.dataset.arg),
  selectAllWorkers: (el) => selectAllWorkers(parseOptionalBool_(el.dataset.arg)),
  setWorkerIndividualHours: (el) => setWorkerIndividualHours(el.dataset.arg, el.value),
  resetWorkerIndividualHours: () => resetWorkerIndividualHours(),
  toggleQuickAddPanel: (el) => toggleQuickAddPanel(el.dataset.arg, parseOptionalBool_(el.dataset.arg2)),
  addNewFertilizerMaster: (el) => addNewFertilizerMaster(el.dataset.arg),
  addNewPesticideMaster: (el) => addNewPesticideMaster(el.dataset.arg),
  addNewMachineMaster: (el) => addNewMachineMaster(el.dataset.arg),
  addCustomMachineCategory: (el) => addCustomMachineCategory(el.dataset.arg),
  deleteCustomMachineCategory: (el) => deleteCustomMachineCategory(el.dataset.arg),
  addCustomWorker: (el) => addCustomWorker(el.dataset.arg),
  deleteCustomWorker: (el) => deleteCustomWorker(el.dataset.arg),
  addNewFieldMaster: () => addNewFieldMaster(),
  deleteFieldMaster: (el) => deleteFieldMaster(el.dataset.arg === 'current' ? currentInspectedFieldId : el.dataset.arg),
  deleteMachineMaster: (el) => deleteMachineMaster(el.dataset.arg),
  deleteMaterialMaster: (el) => deleteMaterialMaster(el.dataset.arg, el.dataset.arg2),
  completeMachineMaintenance: (el) => completeMachineMaintenance(el.dataset.arg),
  restockMaterial: (el) => restockMaterial(el.dataset.arg, el.dataset.arg2, Number(el.dataset.arg3)),
  appendDiaryQuickTag: (el) => appendDiaryQuickTag(el.dataset.arg),
  submitUnifiedWorkLog: () => submitUnifiedWorkLog(),
  cancelEditMode: () => cancelEditMode(),
  editWorkLog: (el) => editWorkLog(el.dataset.arg),
  editWorkLogFromList: (el) => editWorkLogFromList(el.dataset.arg),
  deleteWorkLog: (el) => deleteWorkLog(el.dataset.arg),
  renderDiaryTimeline: () => renderDiaryTimeline(),
  openLargeDiaryModal: () => openLargeDiaryModal(),
  closeLargeDiaryModal: () => closeLargeDiaryModal(),
  setLargeDiaryToday: () => setLargeDiaryToday(),
  syncLargeDiaryAvgTemp: () => syncLargeDiaryAvgTemp(),
  appendLargeDiaryTag: (el) => appendLargeDiaryTag(el.dataset.arg),
  submitLargeDiaryEntry: () => submitLargeDiaryEntry(),
  openDiaryListModal: () => openDiaryListModal(),
  closeDiaryListModal: () => closeDiaryListModal(),
  openLargeDiaryFromList: () => openLargeDiaryFromList(),
  renderDiaryListModal: () => renderDiaryListModal(),
  recalculatePreview: () => recalculatePreview(),
  setHeatmapLayer: (el) => setHeatmapLayer(el.dataset.arg),
  switchGisMapMode: (el) => switchGisMapMode(el.dataset.arg),
  inspectField: (el) => inspectField(el.dataset.arg),
  jumpToInputWithField: () => jumpToInputWithField(),
  updateFieldHeadingDate: (el) => updateFieldHeadingDate(el.value),
  addFieldAlert: () => addFieldAlert(),
  resolveFieldAlert: (el) => resolveFieldAlert(el.dataset.arg, el.dataset.arg2),
  switchReportType: (el) => switchReportType(el.dataset.arg),
  renderReportsTab: () => renderReportsTab(),
  updateCostSettingsFromUi: () => updateCostSettingsFromUi(),
  exportCsvData: () => exportCsvData(),
  exportYearComparisonExcel: () => exportYearComparisonExcel(),
  onWorkContractTypeChange: () => onWorkContractTypeChange(),
  recalcWorkContractAmountFromUnit: () => recalcWorkContractAmountFromUnit(),
  printPage: () => window.print(),
  loadMigrationSample: (el) => loadMigrationSample(el.dataset.arg),
  parseAndPreviewMigrationText: () => parseAndPreviewMigrationText(),
  executeMigrationImport: () => executeMigrationImport(),
  handleMigrationFileSelect: (el, ev) => handleMigrationFileSelect(ev),
  syncPestUnitPlaceholder: (el) => syncPestUnitPlaceholder(el.dataset.arg),
  toggleNewFieldMapPicker: (el) => toggleNewFieldMapPicker(parseOptionalBool_(el.dataset.arg)),
  clearPickerPolygonVertices: () => clearPickerPolygonVertices(),
  applyGoogleMapsUrlToFieldForm: (el) => applyGoogleMapsUrlToFieldForm(el.value),
  saveGasUrl: () => saveGasUrl(),
  saveTasteOcrSettings: () => saveTasteOcrSettings(),
  exportFullBackupJson: () => exportFullBackupJson(),
  importFullBackupJson: (el, ev) => importFullBackupJson(ev),
  selectExportDirectory: () => selectExportDirectory(),
  clearExportDirectory: () => clearExportDirectory(),
  resetToDefaultData: () => resetToDefaultData(),
  clickElement: (el) => document.getElementById(el.dataset.arg)?.click(),
  openTasteOcrModal: () => openTasteOcrModal(),
  closeTasteOcrModal: () => closeTasteOcrModal(),
  loadTasteOcrSample: (el) => loadTasteOcrSample(el.dataset.arg),
  runTasteOcrAnalysis: () => runTasteOcrAnalysis(),
  reparseTasteRawText: () => reparseTasteRawText(),
  applyTasteOcrToHarvestForm: () => applyTasteOcrToHarvestForm(),
  handleTasteImageSelect: (el, ev) => handleTasteImageSelect(ev),
  toggleOutdoorMode: () => toggleOutdoorMode(),
  cycleFontSize: () => cycleFontSize(),
  setFontSizeMode: (el) => setFontSizeMode(el.dataset.arg),
  switchFiscalYear: (el) => switchFiscalYear(Number(el.value || el.dataset.arg)),
  startNextFiscalYear: () => startNextFiscalYear(),
  quickSubmitFromBottomBar: () => quickSubmitFromBottomBar(),
  closeModalOnBackdrop: (el, ev) => {
    if (ev.target === el) ModalManager.close(el.id);
  }
});

function setupDelegatedEvents_() {
  if (_delegatedEventsBound) return;
  _delegatedEventsBound = true;

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el) return;
    if (el.dataset.stop === 'true') ev.stopPropagation();
    const fn = ACTION_HANDLERS[el.dataset.action];
    if (fn) fn(el, ev);
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target.closest('[data-change]');
    if (!el) return;
    const fn = ACTION_HANDLERS[el.dataset.change];
    if (fn) fn(el, ev);
  });

  const debouncedInputMap = {};
  const DEBOUNCED_INPUT_ACTIONS = new Set(['renderDiaryTimeline', 'renderDiaryListModal', 'renderFieldManagerModal', 'parseAndPreviewMigrationText', 'recalculatePreview', 'syncAvgTempFromMinMax', 'syncLargeDiaryAvgTemp', 'setHarvestBagsFromInput', 'setWorkerIndividualHours']);
  document.addEventListener('input', (ev) => {
    const el = ev.target.closest('[data-input]');
    if (!el) return;
    const actionKey = el.dataset.input;
    const fn = ACTION_HANDLERS[actionKey];
    if (!fn) return;
    if (DEBOUNCED_INPUT_ACTIONS.has(actionKey) && typeof debounce_ === 'function') {
      if (!debouncedInputMap[actionKey]) {
        debouncedInputMap[actionKey] = debounce_((targetEl, eventObj) => fn(targetEl, eventObj), 120);
      }
      debouncedInputMap[actionKey](el, ev);
    } else {
      fn(el, ev);
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ModalManager.closeAll();
      closeHeaderMenu_();
    }
  });

  document.addEventListener('click', (ev) => {
    const pop = document.getElementById('headerMenuPopover');
    const btn = document.getElementById('headerMenuBtn');
    if (!pop || pop.classList.contains('hidden')) return;
    if (btn && btn.contains(ev.target)) return;
    if (pop.contains(ev.target)) {
      if (ev.target.closest('button')) closeHeaderMenu_();
      return;
    }
    closeHeaderMenu_();
  });
}

function toggleHeaderMenu(forceOpen) {
  const pop = document.getElementById('headerMenuPopover');
  const btn = document.getElementById('headerMenuBtn');
  if (!pop) return;
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : pop.classList.contains('hidden');
  pop.classList.toggle('hidden', !shouldOpen);
  if (btn) btn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
}

function closeHeaderMenu_() {
  toggleHeaderMenu(false);
}

function applySettingsSubTabVisibility_() {
  const cur = UiState.settingsSubTab || 'sync';
  const root = document.getElementById('tab-settings');
  if (!root) return;
  root.querySelectorAll('[data-settings-group]').forEach(el => {
    const grp = el.getAttribute('data-settings-group');
    const visible = cur === 'all' || grp === cur;
    el.classList.toggle('hidden', !visible);
  });
  const colRight = document.getElementById('settingsColRight');
  if (colRight) {
    const rightVisible = cur !== 'migration';
    colRight.classList.toggle('hidden', !rightVisible);
    const fullSpan = cur === 'sync' || cur === 'display';
    colRight.classList.toggle('lg:col-span-2', fullSpan);
  }
  ['sync', 'migration', 'masters', 'display', 'all'].forEach(k => {
    const btn = document.getElementById('setSubBtn-' + k);
    if (!btn) return;
    btn.className = k === cur
      ? 'px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white'
      : 'px-3 py-2 rounded-xl text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80';
  });
}

function switchSettingsSubTab(subTab) {
  UiState.settingsSubTab = ['sync', 'migration', 'masters', 'display', 'all'].includes(subTab) ? subTab : 'sync';
  applySettingsSubTabVisibility_();
}

function switchMainTab(tabName) {
  UiState.activeMainTab = tabName;
  closeHeaderMenu_();
  ALL_MAIN_TABS_.forEach(t => {
    const sec = document.getElementById('tab-' + t);
    const btn = document.getElementById('tabBtn-' + t);
    if (!sec || !btn) return;
    if (t === tabName) {
      sec.classList.remove('hidden');
      if (t === 'gis' || t === 'resource' || t === 'settings') sec.classList.add('grid');
      btn.className = 'app-main-tab-btn is-active';
    } else {
      sec.classList.add('hidden');
      sec.classList.remove('grid');
      btn.className = 'app-main-tab-btn';
    }
  });
  const bottomBar = document.getElementById('mobileBottomActionBar');
  if (bottomBar) {
    bottomBar.classList.toggle('hidden', tabName !== 'input');
  }
  if (tabName === 'settings') {
    applySettingsSubTabVisibility_();
  }
  if (UiState.dirtyTabs && UiState.dirtyTabs.has(tabName)) {
    UiState.dirtyTabs.delete(tabName);
    renderTabView_(tabName);
  }
}

// オフライン・クラウド同期ステータス管理
function toggleOfflineMode() {
  isOfflineMode = !isOfflineMode;
  updateSyncBadge();
  if (isOfflineMode) {
    showToast('📡 電波圏外（オフラインモード）に切り替えました', '山間部でも全機能が動作し、入力データは端末LocalStorageに永続保存されます。');
  } else {
    showToast('☁️ オンライン復帰', '端末内に保存されたデータをいつでもスプレッドシートへ同期できます。');
  }
}

function updateSyncBadge() {
  const unsyncedCount = workLogs.filter(l => !l.synced).length;
  const badge = document.getElementById('syncBadge');
  const dot = document.getElementById('syncDot');
  const text = document.getElementById('syncText');
  if (!badge || !dot || !text) return;
  if (isOfflineMode) {
    badge.className = 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-600 text-[11px] font-bold transition hover:opacity-85';
    dot.className = 'w-2 h-2 rounded-full bg-amber-500 shrink-0';
    text.textContent = unsyncedCount > 0 ? `圏外・未送信 ${unsyncedCount}` : '圏外・保存済';
  } else {
    badge.className = 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 text-[11px] font-bold transition hover:opacity-85';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0';
    text.textContent = unsyncedCount > 0 ? `未同期 ${unsyncedCount}件` : '同期済';
  }
}

async function updateStorageInfoBadge() {
  const el = document.getElementById('storageStatusBadge');
  if (!el || typeof getStorageStatsAsync !== 'function') return;
  try {
    const stats = await getStorageStatsAsync();
    el.textContent = `保存先: ${stats.backend} ／ 使用量: ${stats.kb} KB（圃場 ${stats.fieldCount}筆・日誌 ${stats.workLogCount}件・ポリゴン頂点 ${stats.polygonPts}点）`;
  } catch (e) {}
}


const MODAL_IDS = ['tasteOcrModal', 'userManualModal', 'photoGpsModal', 'voiceInputModal', 'barcodeScanModal', 'largeDiaryModal', 'diaryListModal', 'fieldManagerModal', 'machineEditModal', 'appConfirmModal'];
let _appConfirmResolver = null;
function appConfirm_(message, opts = {}) {
  const modal = document.getElementById('appConfirmModal');
  const titleEl = document.getElementById('appConfirmTitle');
  const msgEl = document.getElementById('appConfirmMessage');
  const okBtn = document.getElementById('appConfirmOkBtn');
  if (!modal || !msgEl) {
    return Promise.resolve(typeof window.confirm === 'function' ? window.confirm(message) : true);
  }
  if (_appConfirmResolver) {
    const prev = _appConfirmResolver;
    _appConfirmResolver = null;
    prev(false);
  }
  if (titleEl) titleEl.textContent = opts.title || '⚠️ 確認';
  msgEl.textContent = String(message || '');
  if (okBtn) okBtn.textContent = opts.confirmLabel || '🗑️ 削除する';
  ModalManager.open('appConfirmModal');
  return new Promise((resolve) => {
    _appConfirmResolver = resolve;
  });
}

function resolveAppConfirm_(accepted) {
  const resolver = _appConfirmResolver;
  _appConfirmResolver = null;
  ModalManager.close('appConfirmModal');
  if (resolver) resolver(Boolean(accepted));
}
const ModalManager = {
  _lastFocusedEl: null,
  open(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    this._lastFocusedEl = document.activeElement;
    modal.classList.remove('hidden');
    const focusable = modal.querySelector('button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    if (focusable && typeof focusable.focus === 'function') {
      setTimeout(() => focusable.focus(), 0);
    }
  },
  close(id) {
    const modal = document.getElementById(id);
    if (modal) modal.classList.add('hidden');
    if (id === 'appConfirmModal' && _appConfirmResolver) {
      const resolver = _appConfirmResolver;
      _appConfirmResolver = null;
      resolver(false);
    }
    if (id === 'voiceInputModal' && typeof stopVoiceRecognition === 'function') {
      stopVoiceRecognition();
    }
    if (id === 'barcodeScanModal' && typeof stopBarcodeCamera === 'function') {
      stopBarcodeCamera();
    }
    if (this._lastFocusedEl && typeof this._lastFocusedEl.focus === 'function' && document.contains(this._lastFocusedEl)) {
      this._lastFocusedEl.focus();
      this._lastFocusedEl = null;
    }
  },
  toggle(id, forceOpen) {
    const modal = document.getElementById(id);
    if (!modal) return;
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : modal.classList.contains('hidden');
    modal.classList.toggle('hidden', !shouldOpen);
  },
  closeAll() {
    MODAL_IDS.forEach(id => this.close(id));
  }
};

function applyOutdoorModeFromStorage_() {
  let enabled = false;
  try { enabled = localStorage.getItem('rakuraku_outdoor_mode') === '1'; } catch (e) {}
  document.body.classList.toggle('outdoor-mode', enabled);
  const btn = document.getElementById('outdoorModeBtn');
  if (btn) {
    btn.textContent = enabled ? '☀️ 屋外モードON' : '☀️ 屋外高視認';
    btn.className = enabled
      ? 'header-menu-item border-2 border-black bg-amber-400 text-black font-extrabold'
      : 'header-menu-item border border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold';
  }
}

function toggleOutdoorMode() {
  const next = !document.body.classList.contains('outdoor-mode');
  try { localStorage.setItem('rakuraku_outdoor_mode', next ? '1' : '0'); } catch (e) {}
  applyOutdoorModeFromStorage_();
  showToast(
    next ? '☀️ 屋外ハイコントラストモード ON' : '🌤️ 通常表示モードに戻しました',
    next ? '直射日光下でも見やすい高コントラスト配色・太字枠・大きめ文字に切り替えました。' : '標準のライト／ダーク配色に戻しました。'
  );
}

const FONT_SIZE_LABELS_ = { normal: '標準', large: '大', xlarge: '特大' };

function applyFontSizeFromStorage_() {
  let mode = 'normal';
  try {
    const saved = localStorage.getItem('rakuraku_font_size');
    if (saved === 'large' || saved === 'xlarge' || saved === 'normal') mode = saved;
  } catch (e) {}
  document.documentElement.classList.toggle('font-size-large', mode === 'large');
  document.documentElement.classList.toggle('font-size-xlarge', mode === 'xlarge');

  const cycleBtn = document.getElementById('fontSizeCycleBtn');
  if (cycleBtn) {
    cycleBtn.textContent = `🔤 文字：${FONT_SIZE_LABELS_[mode]}`;
    cycleBtn.className = mode === 'normal'
      ? 'header-menu-item border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-bold'
      : 'header-menu-item border-2 border-indigo-600 bg-indigo-600 text-white font-extrabold';
  }

  ['normal', 'large', 'xlarge'].forEach((k) => {
    const btn = document.getElementById('fontSizeBtn-' + k);
    if (!btn) return;
    const sizeCls = k === 'xlarge' ? ' text-base' : (k === 'large' ? ' text-sm' : ' text-xs');
    btn.className = (k === mode
      ? 'py-2.5 px-3 rounded-xl bg-indigo-600 text-white font-bold shadow-sm transition'
      : 'py-2.5 px-3 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] font-bold border border-[var(--border)] transition') + sizeCls;
  });
}

function setFontSizeMode(mode) {
  const valid = (mode === 'large' || mode === 'xlarge') ? mode : 'normal';
  try { localStorage.setItem('rakuraku_font_size', valid); } catch (e) {}
  applyFontSizeFromStorage_();
  showToast(
    `🔤 文字サイズを「${FONT_SIZE_LABELS_[valid]}」に変更しました`,
    valid === 'normal' ? '標準サイズ（100%）に戻しました。' : '画面全体のフォントを見やすく拡大しました（A4印刷時は自動で標準に戻ります）。'
  );
}

function cycleFontSize() {
  let cur = 'normal';
  if (document.documentElement.classList.contains('font-size-xlarge')) cur = 'xlarge';
  else if (document.documentElement.classList.contains('font-size-large')) cur = 'large';
  const next = cur === 'normal' ? 'large' : (cur === 'large' ? 'xlarge' : 'normal');
  setFontSizeMode(next);
}

// =========================================================================
// 📅 年管理・自動翌年繰越エンジン（年ごとに完結・作業履歴クリア＆マスタ引継）
// =========================================================================
function formatReiwaYear_(year) {
  const y = Number(year) || new Date().getFullYear();
  const reiwa = y - 2018;
  return reiwa >= 1 ? `令和${reiwa}年 (${y}年)` : `${y}年`;
}

function resetFieldAnnualProgress_(targetYear) {
  const yStr = String(targetYear);
  (fieldsData || []).forEach(f => {
    f.doneCats = [];
    f.nPer10a = 0;
    f.pPer10a = 0;
    f.kPer10a = 0;
    f.pestCount = {};
    f.stage = '未着手';
    f.alerts = [];
    f.baseline = makeEmptyBaseline();
    if (f.headingDate) f.headingDate = String(f.headingDate).replace(/^\d{4}/, yStr);
    if (f.harvest) f.harvest = String(f.harvest).replace(/^\d{4}/, yStr);
  });
}

function renderFiscalYearUi_() {
  const curY = Number(currentFiscalYear) || new Date().getFullYear();
  const realY = new Date().getFullYear();
  const yearSet = new Set([curY, realY, curY + 1]);
  Object.keys(fiscalArchives || {}).forEach(k => {
    const n = Number(k);
    if (Number.isFinite(n) && n >= 2000) yearSet.add(n);
  });
  const sortedYears = Array.from(yearSet).sort((a, b) => b - a);

  const sel = document.getElementById('fiscalYearSelect');
  if (sel) {
    sel.innerHTML = sortedYears.map(y => {
      const arch = fiscalArchives?.[String(y)];
      const tag = y === curY
        ? `📅 ${y}年（表示中）`
        : (arch ? `📦 ${y}年（記録 ${(arch.workLogs || []).length}件）` : `🆕 ${y}年（新規）`);
      return `<option value="${y}"${y === curY ? ' selected' : ''}>${tag}</option>`;
    }).join('');
    sel.value = String(curY);
  }

  const jaTitle = document.getElementById('jaReportFiscalYearTitle');
  if (jaTitle) jaTitle.textContent = formatReiwaYear_(curY);
  const sumTitle = document.getElementById('summaryReportYearTitle');
  if (sumTitle) sumTitle.textContent = formatReiwaYear_(curY);

  const badge = document.getElementById('settingsFiscalYearBadge');
  if (badge) badge.textContent = formatReiwaYear_(curY);

  const listEl = document.getElementById('fiscalArchiveList');
  if (listEl) {
    listEl.innerHTML = sortedYears.map(y => {
      const isCur = y === curY;
      const cnt = isCur ? (workLogs || []).length : ((fiscalArchives?.[String(y)]?.workLogs) || []).length;
      const cls = isCur
        ? 'px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold shadow-sm'
        : 'px-3 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-semibold hover:opacity-80';
      return `<button type="button" data-action="switchFiscalYear" data-arg="${y}" class="${cls}">${isCur ? '● ' : ''}${y}年（日誌 ${cnt}件）</button>`;
    }).join('');
  }
}

function switchFiscalYear(targetYear, options = {}) {
  const nextY = Number(targetYear);
  const curY = Number(currentFiscalYear) || new Date().getFullYear();
  if (!Number.isFinite(nextY) || nextY < 2000 || nextY === curY) {
    renderFiscalYearUi_();
    return;
  }

  if (!fiscalArchives || typeof fiscalArchives !== 'object') fiscalArchives = {};
  // 現在の年の作業内容をアーカイブ保存
  fiscalArchives[String(curY)] = {
    workLogs: JSON.parse(JSON.stringify(workLogs || [])),
    workOrders: JSON.parse(JSON.stringify(workOrders || [])),
    archivedAt: new Date().toISOString()
  };

  currentFiscalYear = nextY;
  const targetArchive = fiscalArchives[String(nextY)];
  if (targetArchive) {
    workLogs = JSON.parse(JSON.stringify(targetArchive.workLogs || []));
    workOrders = JSON.parse(JSON.stringify(targetArchive.workOrders || []));
  } else {
    // 翌年：作業内容のみクリアし、圃場・資材・農機具・設定はすべて引き継ぐ
    workLogs = [];
    workOrders = [];
  }

  resetFieldAnnualProgress_(nextY);
  recalculateFieldStats();
  if (editingLogId) cancelEditMode(true);
  commitStateChange_({ forceAll: true });
  renderFiscalYearUi_();

  if (options.auto) {
    showToast(
      `📅 ${nextY}年へ自動繰越しました`,
      `${curY}年の作業履歴はアーカイブへ保存し、作業内容をクリアして圃場・資材・農機具マスタを引き継ぎました。`
    );
  } else if (targetArchive) {
    showToast(
      `📅 ${nextY}年の記録へ切り替えました`,
      `保存済みの作業日誌 ${workLogs.length}件・帳票を表示しています（${curY}年も自動保存済）。`
    );
  } else {
    showToast(
      `🆕 ${nextY}年を開始しました（作業履歴クリア＆マスタ引継）`,
      `${curY}年の履歴はアーカイブへ退避し、圃場・資材在庫・農機具・設定をそのまま引き継ぎました。`
    );
  }
}

function startNextFiscalYear() {
  const curY = Number(currentFiscalYear) || new Date().getFullYear();
  const nextY = curY + 1;
  const ok = typeof window.confirm === 'function'
    ? window.confirm(`${curY}年の作業履歴をアーカイブ保存し、${nextY}年へ繰り越しますか？\n\n・作業日誌・作業指示・圃場進捗：クリア（${curY}年アーカイブに保存）\n・圃場・資材在庫・農機具・各種設定：そのまま引き継ぎ`)
    : true;
  if (!ok) return;
  switchFiscalYear(nextY);
}

function checkAutoFiscalYearRollover_() {
  const realY = new Date().getFullYear();
  const curY = Number(currentFiscalYear) || realY;
  if (realY > curY) {
    switchFiscalYear(realY, { auto: true });
  }
}

function quickSubmitFromBottomBar() {
  switchMainTab('input');
  submitUnifiedWorkLog();
}

function toggleUserManualModal(forceOpen) {
  ModalManager.toggle('userManualModal', forceOpen);
}

function showToast(title, desc) {
  const box = document.getElementById('toastBox');
  document.getElementById('toastTitle').textContent = title;
  document.getElementById('toastDesc').textContent = desc;
  box.classList.remove('hidden');
  clearTimeout(UiState.toastTimer);
  UiState.toastTimer = setTimeout(() => {
    box.classList.add('hidden');
  }, 4500);
}

initApp();
