// Single State Store (AppState / UiState) & LocalStorage Persistence (js/storage.js)
const AppState = {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION !== 'undefined' ? CURRENT_SCHEMA_VERSION : 2,
  currentFiscalYear: new Date().getFullYear(),
  fiscalArchives: {},
  fieldsData: [],
  fertilizers: {},
  pesticides: {},
  machines: {},
  workCategories: typeof DEFAULT_WORK_CATEGORIES !== 'undefined' ? DEFAULT_WORK_CATEGORIES.map(c => ({ ...c })) : [],
  machineCategories: typeof DEFAULT_MACHINE_CATEGORIES !== 'undefined' ? [...DEFAULT_MACHINE_CATEGORIES] : [],
  materialCategories: typeof DEFAULT_MATERIAL_CATEGORIES !== 'undefined' ? [...DEFAULT_MATERIAL_CATEGORIES] : [],
  workers: typeof DEFAULT_WORKERS !== 'undefined' ? [...DEFAULT_WORKERS] : [],
  costSettings: { hourlyWageYen: 1500, ricePricePerTawaraYen: 18500, wasteRicePricePerKgYen: 50, limitedRiceMaxIngredientCount: 10 },
  workLogs: [],
  workOrders: [],
  fuelLogs: [],
  repairLogs: [],
  seedlingOrders: [],
  nurserySupplies: {
    seedPaddy: { name: '種籾', stockKg: 0, purchasedKg: 0, totalCostYen: 0, purchaseLogs: [] },
    bedSoil: { name: '培土', stockKg: 0, purchasedKg: 0, totalCostYen: 0, purchaseLogs: [] }
  },
  consumables: [],
  deletedLogIds: [],
  farmProfile: {
    farmName: '',
    defaultWorker: '',
    defaultCrop: 'コシヒカリ (BL)',
    defaultLat: 37.9161,
    defaultLng: 139.0364
  },
  gasWebhookUrl: '',
  gasSyncToken: '',
  cloudStorageMode: 'local',
  lastCloudSavedAt: ''
};

function getFarmProfile_() {
  const def = (typeof DEFAULT_STATE !== 'undefined' && DEFAULT_STATE.farmProfile)
    ? DEFAULT_STATE.farmProfile
    : { farmName: '', defaultWorker: '', defaultCrop: 'コシヒカリ (BL)', defaultLat: 37.9161, defaultLng: 139.0364 };
  return { ...def, ...(AppState.farmProfile || {}) };
}

function ensureNurserySupplies_(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const norm = (entry, defName) => {
    const e = (entry && typeof entry === 'object') ? entry : {};
    const logs = Array.isArray(e.purchaseLogs)
      ? e.purchaseLogs.filter(x => x && typeof x === 'object').map(x => ({
          id: String(x.id || generateUniqueId_('NS')),
          date: String(x.date || ''),
          qtyKg: Math.max(0, Number(x.qtyKg) || 0),
          costYen: Math.max(0, Math.round(Number(x.costYen) || 0)),
          memo: String(x.memo || '')
        }))
      : [];
    return {
      name: String(e.name || defName),
      stockKg: Math.max(0, Math.round((Number(e.stockKg) || 0) * 10) / 10),
      purchasedKg: Math.max(0, Math.round((Number(e.purchasedKg) || 0) * 10) / 10),
      totalCostYen: Math.max(0, Math.round(Number(e.totalCostYen) || 0)),
      purchaseLogs: logs
    };
  };
  return {
    seedPaddy: norm(src.seedPaddy, '種籾'),
    bedSoil: norm(src.bedSoil, '培土')
  };
}

const UiState = {
  selectedFieldIds: [],
  currentWorkCat: '\u65bd\u80a5',
  currentFertType: '\u521d\u671f',
  currentPestSubType: '\u30ab\u30e1\u30e0\u30b7',
  currentHerbSubType: '\u521d\u671f',
  currentNurseryStage: '\u50ac\u82bd',
  currentNurseryOwnership: 'own',
  selectedExtraWorkers: [],
  workerHoursMap: {},
  currentDuration: 2.0,
  currentBags: 10,
  currentHarvestBags: 180,
  isOfflineMode: false,
  currentHeatmapLayer: 'all',
  currentInspectedFieldId: '',
  editingLogId: null,
  pendingMigrationItems: [],
  pendingMigrationMode: 'fields',
  // RF-18: 分散していた window._* 状態を UiState へ一元管理
  aiAdvisorOpen: false,
  aiGeneratedTasks: [],
  lastSyncedFieldSig: null,
  paretoMetricMode: 'hours',
  paretoPeriodMode: 'month',
  paretoReductionPct: 20,
  paretoUseDemoData: false,
  portfolioAxisMode: 'median',
  portfolioUseDemoData: false,
  regressionUseDemoData: false,
  teamDispatchFilter: 'ALL',
  teamDispatchOpen: true,
  toastTimer: null,
  uploadedGeoPhotos: [],
  weatherDataState: null,
  weatherDrawerOpen: false,
  idbHydrated: false,
  dirtyBeforeHydrate: false,
  activeMainTab: 'input',
  dirtyTabs: new Set(),
  repairFilterMachineId: 'ALL',
  pestCategoryFilter: 'all',
  pestPurposeFilter: 'all',
  inputPestCategoryFilter: 'all',
  fieldManagerFilter: 'all',
  seedlingStatusFilter: 'ALL',
  resourceSubTab: 'all',
  materialsSubTab: 'all',
  exportDirHandle: null,
  fuelLogLimit: 12,
  repairLogLimit: 20
};

Object.keys(AppState).forEach((k) => {
  Object.defineProperty(window, k, {
    configurable: true,
    enumerable: true,
    get: () => AppState[k],
    set: (v) => { AppState[k] = v; }
  });
});
Object.keys(UiState).forEach((k) => {
  Object.defineProperty(window, k, {
    configurable: true,
    enumerable: true,
    get: () => UiState[k],
    set: (v) => { UiState[k] = v; }
  });
});

// =========================================================================
// IndexedDB + LocalStorage ハイブリッド永続化エンジン (TSK-020)
// =========================================================================
const IDB_NAME = 'rakuraku_einou_db';
const IDB_VERSION = 1;
const IDB_STORE_NAME = 'app_state';
const IDB_STATE_KEY = 'main_state';

let _idbAvailable = null;
let _idbWriteQueue = Promise.resolve();
let _lastStorageBackend = 'localStorage';

function openEinouDb_() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      _idbAvailable = false;
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      req.onsuccess = (ev) => {
        _idbAvailable = true;
        resolve(ev.target.result);
      };
      req.onerror = () => {
        _idbAvailable = false;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch (e) {
      _idbAvailable = false;
      resolve(null);
    }
  });
}

async function idbGetState_(key = IDB_STATE_KEY) {
  const db = await openEinouDb_();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch (e) {
      try { db.close(); } catch (_) {}
      resolve(null);
    }
  });
}

async function idbSetState_(val, key = IDB_STATE_KEY) {
  const db = await openEinouDb_();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(val, key);
      tx.oncomplete = () => {
        db.close();
        _lastStorageBackend = 'IndexedDB';
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch (e) {
      try { db.close(); } catch (_) {}
      resolve(false);
    }
  });
}

async function idbDeleteState_(key = IDB_STATE_KEY) {
  const db = await openEinouDb_();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch (e) {
      try { db.close(); } catch (_) {}
      resolve(false);
    }
  });
}

function getPersistPayload_() {
  return {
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
    costSettings,
    workLogs,
    workOrders,
    fuelLogs,
    repairLogs,
    seedlingOrders,
    nurserySupplies,
    consumables,
    deletedLogIds,
    farmProfile,
    gasWebhookUrl,
    gasSyncToken,
    cloudStorageMode: AppState.cloudStorageMode || 'local',
    lastCloudSavedAt: AppState.lastCloudSavedAt || '',
    _savedAt: new Date().toISOString()
  };
}

function sanitizeRecordArray_(arr, mapper) {
  if (!Array.isArray(arr)) return undefined;
  const seen = new Set();
  const res = [];
  arr.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const id = String(item.id || '').trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    res.push(mapper(item, id));
  });
  return res;
}

/**
 * 外部JSON（バックアップ・移行データ）の型・数値範囲・重複IDを検証＆サニタイズする
 */
function validateAndSanitizeBackupPayload_(parsed) {
  if (!parsed || typeof parsed !== 'object') return {};
  const out = { ...parsed };
  const profile = getFarmProfile_();

  if (Array.isArray(parsed.fieldsData)) {
    out.fieldsData = sanitizeRecordArray_(parsed.fieldsData, (f, id) => {
      const lat = Number(f.lat);
      const lng = Number(f.lng);
      const validPoly = Array.isArray(f.polygonCoords)
        ? f.polygonCoords.filter(pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
        : null;
      return {
        ...f,
        id,
        name: String(f.name || id).trim(),
        riceCategory: f.riceCategory === 'limited' ? 'limited' : 'general',
        area: Math.max(0.1, Number.isFinite(Number(f.area)) && Number(f.area) > 0 ? Number(f.area) : 20),
        lat: (Number.isFinite(lat) && lat >= -90 && lat <= 90) ? lat : profile.defaultLat,
        lng: (Number.isFinite(lng) && lng >= -180 && lng <= 180) ? lng : profile.defaultLng,
        polygonCoords: (validPoly && validPoly.length >= 3) ? validPoly : null
      };
    });
  }

  if (Array.isArray(parsed.workLogs)) {
    out.workLogs = sanitizeRecordArray_(parsed.workLogs, (l, id) => ({
      ...l,
      id,
      fieldIds: Array.isArray(l.fieldIds) ? l.fieldIds.map(x => String(x).trim()).filter(Boolean) : [],
      totalArea: Math.max(0, Number.isFinite(Number(l.totalArea)) ? Number(l.totalArea) : 0),
      duration: Math.max(0, Number.isFinite(Number(l.duration)) ? Number(l.duration) : 0)
    }));
  }

  if (Array.isArray(parsed.fuelLogs)) {
    out.fuelLogs = sanitizeRecordArray_(parsed.fuelLogs, (l, id) => ({
      ...l,
      id,
      date: String(l.date || ''),
      machineId: String(l.machineId || ''),
      fuelType: String(l.fuelType || '軽油'),
      liters: Math.max(0, Number.isFinite(Number(l.liters)) ? Number(l.liters) : 0),
      unitPriceYen: Math.max(0, Number.isFinite(Number(l.unitPriceYen)) ? Number(l.unitPriceYen) : 0),
      costYen: Math.max(0, Number.isFinite(Number(l.costYen)) ? Number(l.costYen) : 0),
      hourAtFuel: Math.max(0, Number.isFinite(Number(l.hourAtFuel)) ? Number(l.hourAtFuel) : 0),
      hourSynced: Boolean(l.hourSynced),
      prevMachineHour: Number.isFinite(Number(l.prevMachineHour)) ? Math.max(0, Number(l.prevMachineHour)) : undefined,
      memo: String(l.memo || '')
    }));
  }

  if (Array.isArray(parsed.repairLogs)) {
    out.repairLogs = sanitizeRecordArray_(parsed.repairLogs, (l, id) => ({
      ...l,
      id,
      date: String(l.date || ''),
      machineId: String(l.machineId || ''),
      partName: String(l.partName || 'その他修理'),
      hourAtRepair: Math.max(0, Number.isFinite(Number(l.hourAtRepair)) ? Number(l.hourAtRepair) : 0),
      hourSynced: Boolean(l.hourSynced),
      prevMachineHour: Number.isFinite(Number(l.prevMachineHour)) ? Math.max(0, Number(l.prevMachineHour)) : undefined,
      costYen: Math.max(0, Number.isFinite(Number(l.costYen)) ? Number(l.costYen) : 0),
      vendor: String(l.vendor || ''),
      memo: String(l.memo || '')
    }));
  }

  if (Array.isArray(parsed.seedlingOrders)) {
    out.seedlingOrders = sanitizeRecordArray_(parsed.seedlingOrders, (o, id) => {
      const orderBoxes = Math.max(1, Number.isFinite(Number(o.orderBoxes)) ? Math.round(Number(o.orderBoxes)) : 1);
      const deliveredBoxes = Math.min(orderBoxes, Math.max(0, Number.isFinite(Number(o.deliveredBoxes)) ? Math.round(Number(o.deliveredBoxes)) : 0));
      const unitPriceYen = Math.max(0, Number.isFinite(Number(o.unitPriceYen)) ? Math.round(Number(o.unitPriceYen)) : 0);
      return {
        ...o,
        id,
        orderType: o.orderType === 'entrusted' ? 'entrusted' : 'outsource',
        variety: String(o.variety || 'コシヒカリ (BL)'),
        riceCategory: o.riceCategory === 'limited' ? 'limited' : 'general',
        contractor: String(o.contractor || ''),
        orderBoxes,
        deliveredBoxes,
        unitPriceYen,
        totalCostYen: Math.max(0, Number.isFinite(Number(o.totalCostYen)) ? Math.round(Number(o.totalCostYen)) : orderBoxes * unitPriceYen),
        status: ['ordered', 'growing', 'delivered'].includes(o.status) ? o.status : 'ordered',
        memo: String(o.memo || '')
      };
    });
  }

  return out;
}

// =========================================================================
// スキーマバージョン管理＆段階的マイグレーション（schemaVersion: 1 -> 2）
// =========================================================================
const STATE_MIGRATIONS = {
  2: (state) => {
    const next = { ...state };
    if (!Array.isArray(next.fuelLogs)) next.fuelLogs = [];
    if (!Array.isArray(next.repairLogs)) next.repairLogs = [];
    if (!Array.isArray(next.seedlingOrders)) next.seedlingOrders = [];
    if (Array.isArray(next.fieldsData)) {
      next.fieldsData = next.fieldsData.map(f => (f && typeof f === 'object' ? { riceCategory: 'general', ...f } : f));
    }
    if (next.pesticides && typeof next.pesticides === 'object') {
      const pOut = {};
      Object.keys(next.pesticides).forEach(pid => {
        const p = next.pesticides[pid];
        pOut[pid] = p && typeof p === 'object' ? { riceCategory: 'general', ...p } : p;
      });
      next.pesticides = pOut;
    }
    next.schemaVersion = 2;
    return next;
  }
};

function migrateStateSchema_(parsed) {
  if (!parsed || typeof parsed !== 'object') return {};
  const targetVer = typeof CURRENT_SCHEMA_VERSION !== 'undefined' ? CURRENT_SCHEMA_VERSION : 2;
  let ver = Number(parsed.schemaVersion) || 1;
  let current = { ...parsed };
  while (ver < targetVer) {
    const nextVer = ver + 1;
    if (typeof STATE_MIGRATIONS[nextVer] === 'function') {
      current = STATE_MIGRATIONS[nextVer](current);
    }
    ver = nextVer;
  }
  current.schemaVersion = Math.max(ver, targetVer);
  return current;
}

function applyParsedState_(parsed) {
  const migrated = migrateStateSchema_(parsed);
  const safeParsed = validateAndSanitizeBackupPayload_(migrated);
  const def = JSON.parse(JSON.stringify(DEFAULT_STATE));
  schemaVersion = safeParsed.schemaVersion || (typeof CURRENT_SCHEMA_VERSION !== 'undefined' ? CURRENT_SCHEMA_VERSION : 2);
  currentFiscalYear = Number.isFinite(Number(parsed.currentFiscalYear)) && Number(parsed.currentFiscalYear) >= 2000
    ? Math.round(Number(parsed.currentFiscalYear))
    : new Date().getFullYear();
  fiscalArchives = (parsed.fiscalArchives && typeof parsed.fiscalArchives === 'object' && !Array.isArray(parsed.fiscalArchives))
    ? JSON.parse(JSON.stringify(parsed.fiscalArchives))
    : {};
  fieldsData = Array.isArray(safeParsed.fieldsData) ? safeParsed.fieldsData : def.fieldsData;
  // 既存データに headingDate / alerts 等がない場合はデフォルト値から補完
  fieldsData.forEach(f => {
    const defField = def.fieldsData.find(df => df.id === f.id);
    if (!f.headingDate) f.headingDate = defField?.headingDate || seasonDate_(f.group === 'yama' ? '08/14' : '08/08');
    if (!f.targetTempC) f.targetTempC = defField?.targetTempC || (String(f.crop || '').includes('つきあかり') ? 950 : 1000);
    if (!f.dailyMeanTempC) f.dailyMeanTempC = defField?.dailyMeanTempC || (f.group === 'yama' ? 23.2 : 25.5);
    if (!Array.isArray(f.alerts)) f.alerts = defField?.alerts ? JSON.parse(JSON.stringify(defField.alerts)) : [];
    f.ownership = f.ownership === 'entrusted' ? 'entrusted' : 'own';
    if (f.ownerName === undefined) f.ownerName = '';
  });

  fertilizers = (parsed.fertilizers && Object.keys(parsed.fertilizers).length > 0)
    ? parsed.fertilizers
    : def.fertilizers;
  Object.keys(fertilizers).forEach(fid => {
    if (!fertilizers[fid].priceYen) fertilizers[fid].priceYen = def.fertilizers[fid]?.priceYen || 2500;
    if (!fertilizers[fid].unitKg) fertilizers[fid].unitKg = def.fertilizers[fid]?.unitKg || 20;
  });

  pesticides = (parsed.pesticides && Object.keys(parsed.pesticides).length > 0)
    ? parsed.pesticides
    : def.pesticides;
  // P04が未追加の旧キャッシュにはP04を補完
  if (!pesticides.P04 && def.pesticides.P04 && !parsed._p04Removed) {
    pesticides.P04 = def.pesticides.P04;
  }
  Object.keys(pesticides).forEach(pid => {
    if (!pesticides[pid].activeIngredient && def.pesticides[pid]) {
      pesticides[pid].activeIngredient = def.pesticides[pid].activeIngredient;
    }
    if (!pesticides[pid].priceYen) pesticides[pid].priceYen = def.pesticides[pid]?.priceYen || 3000;
    if (!pesticides[pid].riceCategory) pesticides[pid].riceCategory = 'general';
    ensurePesticideInventoryFields_(pesticides[pid]);
  });

  machines = (parsed.machines && Object.keys(parsed.machines).length > 0)
    ? parsed.machines
    : def.machines;
  Object.keys(machines).forEach(mid => {
    if (!machines[mid].hourlyCostYen) machines[mid].hourlyCostYen = def.machines[mid]?.hourlyCostYen || 2500;
  });

  costSettings = { ...def.costSettings, ...(parsed.costSettings || {}) };
  if (Array.isArray(parsed.workCategories) && parsed.workCategories.length > 0) {
    const seenCat = new Set();
    const cleaned = [];
    parsed.workCategories.forEach(c => {
      if (!c || typeof c !== 'object') return;
      let id = String(c.id || c.label || '').trim();
      let label = String(c.label || id).trim();
      if (id === '防除') {
        id = '農薬散布';
        label = '農薬散布';
      } else if (id === '除草剤') {
        id = '除草';
        label = '除草';
      }
      if (!id || seenCat.has(id)) return;
      seenCat.add(id);
      const locked = id === '日誌のみ' || id === '育苗' || id === '施肥' || id === '農薬散布' || id === '除草' || id === '収穫' || id === '乾燥調整' || id === 'その他';
      cleaned.push({ id, label, icon: String(c.icon || '🛠️').trim(), ...(locked ? { locked: true } : {}) });
    });
    // 必須コア8種（日誌のみ・育苗・施肥・農薬散布・除草・収穫・乾燥調整・その他）を保証
    if (!seenCat.has('日誌のみ')) {
      const diaryDef = (def.workCategories || []).find(x => x.id === '日誌のみ');
      if (diaryDef) cleaned.unshift({ ...diaryDef });
    }
    ['育苗', '施肥', '農薬散布', '除草', '収穫', '乾燥調整', 'その他'].forEach(coreId => {
      if (!seenCat.has(coreId)) {
        const coreDef = (def.workCategories || []).find(x => x.id === coreId);
        if (coreDef) {
          if (coreId === '育苗') cleaned.splice(1, 0, { ...coreDef });
          else cleaned.push({ ...coreDef });
        }
      }
    });
    workCategories = cleaned;
  } else {
    workCategories = (def.workCategories || []).map(c => ({ ...c }));
  }
  if (Array.isArray(parsed.machineCategories) && parsed.machineCategories.length > 0) {
    const renameMap = {
      '乗用モア・草刈機': '草刈り機',
      'ドローン・防除機': '散布機',
      '乾燥機・その他': '米調整機'
    };
    const seenM = new Set();
    const cleanedM = [];
    parsed.machineCategories.forEach(raw => {
      const s = renameMap[String(raw || '').trim()] || String(raw || '').trim();
      if (!s || seenM.has(s)) return;
      seenM.add(s);
      cleanedM.push(s);
    });
    ['肥料散布機', '米調整機（乾燥機）', '米調整機（色彩選別）', '米調整機（籾摺り機）'].forEach(extraCat => {
      if (!seenM.has(extraCat)) {
        seenM.add(extraCat);
        const oIdx = cleanedM.indexOf('その他');
        if (oIdx >= 0) cleanedM.splice(oIdx, 0, extraCat);
        else cleanedM.push(extraCat);
      }
    });
    if (!seenM.has('その他')) cleanedM.push('その他');
    machineCategories = cleanedM;
  } else {
    machineCategories = Array.isArray(def.machineCategories) ? [...def.machineCategories] : ['トラクター', 'コンバイン', '田植機', '草刈り機', '散布機', '肥料散布機', '米調整機（乾燥機）', '米調整機（色彩選別）', '米調整機（籾摺り機）', 'その他'];
  }
  if (Array.isArray(parsed.materialCategories) && parsed.materialCategories.length > 0) {
    const seenMC = new Set();
    materialCategories = parsed.materialCategories
      .map(s => String(s || '').trim())
      .filter(s => { if (!s || seenMC.has(s)) return false; seenMC.add(s); return true; });
  } else {
    materialCategories = Array.isArray(def.materialCategories) ? [...def.materialCategories] : [];
  }
  if (Array.isArray(parsed.workers)) {
    const seenW = new Set();
    const cleanedW = [];
    parsed.workers.forEach(w => {
      const s = String(w || '').trim();
      if (!s || s === '佐藤 健一' || seenW.has(s)) return;
      seenW.add(s);
      cleanedW.push(s);
    });
    workers = cleanedW;
  } else {
    workers = [];
  }
  workLogs = Array.isArray(safeParsed.workLogs) ? safeParsed.workLogs : def.workLogs;
  workOrders = Array.isArray(safeParsed.workOrders) ? safeParsed.workOrders : (def.workOrders || []);
  fuelLogs = Array.isArray(safeParsed.fuelLogs) ? safeParsed.fuelLogs : (def.fuelLogs || []);
  repairLogs = Array.isArray(safeParsed.repairLogs) ? safeParsed.repairLogs : (def.repairLogs || []);
  seedlingOrders = Array.isArray(safeParsed.seedlingOrders) ? safeParsed.seedlingOrders : (def.seedlingOrders || []);
  nurserySupplies = ensureNurserySupplies_(parsed.nurserySupplies);
  consumables = Array.isArray(parsed.consumables)
    ? parsed.consumables.filter(c => c && typeof c === 'object' && c.id).map(c => ({
        id: String(c.id),
        name: String(c.name || ''),
        category: String(c.category || '消耗資材（手袋・小物）'),
        unit: String(c.unit || '個'),
        stock: Math.max(0, Math.round((Number(c.stock) || 0) * 10) / 10),
        unitPriceYen: Math.max(0, Math.round(Number(c.unitPriceYen) || 0)),
        purchaseDate: String(c.purchaseDate || ''),
        memo: String(c.memo || '')
      }))
    : [];
  deletedLogIds = Array.isArray(safeParsed.deletedLogIds) ? safeParsed.deletedLogIds : [];
  farmProfile = { ...(def.farmProfile || {}), ...(parsed.farmProfile || {}) };
  workLogs.forEach(l => {
    const defLog = def.workLogs.find(dl => dl.id === l.id);
    if (!l.weather) l.weather = defLog?.weather || '☀️ 晴れ';
    if (l.tempC === undefined) l.tempC = defLog?.tempC ?? 24;
    if (l.memo === undefined) l.memo = defLog?.memo || '';
  });
  gasWebhookUrl = parsed.gasWebhookUrl || '';
  // トークンは localStorage からの読込時のみ復元（JSONバックアップには含まれないため既存値を維持）
  if (typeof parsed.gasSyncToken === 'string') gasSyncToken = parsed.gasSyncToken;
  AppState.cloudStorageMode = parsed.cloudStorageMode === 'cloud' ? 'cloud' : 'local';
  AppState.lastCloudSavedAt = typeof parsed.lastCloudSavedAt === 'string' ? parsed.lastCloudSavedAt : '';
}

function loadStateFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      applyParsedState_(JSON.parse(raw));
      _lastStorageBackend = 'localStorage';
      return;
    }
  } catch (e) {}
  applyParsedState_(JSON.parse(JSON.stringify(DEFAULT_STATE)));
}

/**
 * IndexedDB から大容量データを非同期ロード（未移行時は localStorage から自動マイグレーション）
 * @return {Promise<boolean>} IndexedDB からの復元が行われた場合 true
 */
async function loadStateFromStorageAsync() {
  try {
    const idbData = await idbGetState_(IDB_STATE_KEY);
    if (UiState.dirtyBeforeHydrate) {
      // 起動直後にユーザー操作が行われた場合は上書きしない
      UiState.idbHydrated = true;
      return false;
    }
    if (idbData && (Array.isArray(idbData.fieldsData) || Array.isArray(idbData.workLogs))) {
      applyParsedState_(idbData);
      _lastStorageBackend = 'IndexedDB';
      UiState.idbHydrated = true;
      return true;
    }

    // IndexedDB が空の場合、既存の localStorage データを IndexedDB へ自動移行
    let migratedSource = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) migratedSource = JSON.parse(raw);
    } catch (e) {}

    if (migratedSource) {
      applyParsedState_(migratedSource);
      await idbSetState_(getPersistPayload_(), IDB_STATE_KEY);
      UiState.idbHydrated = true;
      return true;
    }

    // 新規状態も IndexedDB に保存しておく
    if (_idbAvailable !== false) {
      await idbSetState_(getPersistPayload_(), IDB_STATE_KEY);
    }
    UiState.idbHydrated = true;
    return false;
  } catch (_) {
    UiState.idbHydrated = true;
    return false;
  }
}

function enqueueIdbSave_(payload) {
  _idbWriteQueue = _idbWriteQueue
    .then(() => idbSetState_(payload, IDB_STATE_KEY))
    .then((ok) => {
      if (ok && typeof updateStorageInfoBadge === 'function') {
        updateStorageInfoBadge();
      }
      return ok;
    })
    .catch(() => false);
  return _idbWriteQueue;
}

function saveStateToStorage() {
  if (!UiState.idbHydrated) UiState.dirtyBeforeHydrate = true;
  const payload = getPersistPayload_();
  let lsSaved = false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    lsSaved = true;
  } catch (e) {
    lsSaved = false;
  }

  // IndexedDB へ非同期永続化（5MB上限を超える大容量データでも確実に保持）
  enqueueIdbSave_(payload).then((idbOk) => {
    if (!lsSaved && !idbOk && typeof showToast === 'function') {
      showToast(
        '⚠️ 端末内ストレージの保存上限に達しました',
        'データが失われないよう、タブ5「他社データ移行・設定」から「JSONバックアップを保存」してください。'
      );
    }
  });

  if (typeof updateSyncBadge === 'function') updateSyncBadge();
  if (typeof updateStorageInfoBadge === 'function') updateStorageInfoBadge();
  if (AppState.cloudStorageMode === 'cloud' && typeof scheduleCloudAutoSave_ === 'function') {
    scheduleCloudAutoSave_();
  }
}

async function clearStorageAsync() {
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  await _idbWriteQueue.catch(() => {});
  await idbDeleteState_(IDB_STATE_KEY);
}

async function getStorageStatsAsync() {
  const payload = getPersistPayload_();
  const jsonStr = JSON.stringify(payload);
  const bytes = new Blob([jsonStr]).size;
  const polygonPts = (fieldsData || []).reduce((sum, f) => {
    return sum + (Array.isArray(f.polygonCoords) ? f.polygonCoords.length : 0);
  }, 0);
  if (_idbAvailable === null) {
    const db = await openEinouDb_();
    if (db) db.close();
  }
  return {
    backend: _idbAvailable ? 'IndexedDB + localStorage (自動切替対応)' : 'localStorage',
    idbEnabled: Boolean(_idbAvailable),
    bytes,
    kb: Math.round((bytes / 1024) * 10) / 10,
    fieldCount: (fieldsData || []).length,
    workLogCount: (workLogs || []).length,
    polygonPts
  };
}

