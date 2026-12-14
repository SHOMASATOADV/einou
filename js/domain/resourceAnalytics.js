// Pure Domain Analytics: Machine Fuel, Wear Parts, Repair Spans, Pesticide Categories & Seedlings (js/domain/resourceAnalytics.js)
function roundHour1_(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 10) / 10;
}

/**
 * 給油・修理時の実測アワーメーター値を機械マスタへ前方連動（currentHour を上回る場合のみ自動更新）する。
 * 過去日の後追い入力などで現在アワーより小さい値が入力された場合は巻き戻さない。
 */
function applyMachineMeterReading_(machine, reportedHour, options = {}) {
  if (!machine || typeof machine !== 'object') {
    return { updated: false, prevHour: 0, nextHour: 0, delta: 0 };
  }
  const allowForwardSync = options.allowForwardSync !== false;
  const prevHour = roundHour1_(machine.currentHour);
  const nextCandidate = roundHour1_(reportedHour);
  if (!allowForwardSync || nextCandidate <= prevHour) {
    return { updated: false, prevHour, nextHour: prevHour, delta: 0 };
  }
  machine.currentHour = nextCandidate;
  return {
    updated: true,
    prevHour,
    nextHour: nextCandidate,
    delta: roundHour1_(nextCandidate - prevHour)
  };
}

/**
 * 連動更新を行った燃料・修理記録を削除した際、現在アワーがその記録由来の値のままなら安全に復元する。
 * 削除後に他の作業記録等でさらにアワーが進んでいる場合は上書きしない。
 */
function rollbackMachineMeterReading_(machine, deletedLog, remainingFuelLogs = [], remainingRepairLogs = []) {
  if (!machine || !deletedLog || !deletedLog.hourSynced) {
    return { rolledBack: false, prevHour: roundHour1_(machine?.currentHour), nextHour: roundHour1_(machine?.currentHour) };
  }
  const reported = roundHour1_(deletedLog.hourAtFuel ?? deletedLog.hourAtRepair);
  const curHour = roundHour1_(machine.currentHour);
  if (Math.abs(curHour - reported) > 0.05) {
    return { rolledBack: false, prevHour: curHour, nextHour: curHour };
  }
  const machId = machine.id || deletedLog.machineId;
  const basePrev = roundHour1_(deletedLog.prevMachineHour);
  let maxRemaining = basePrev;
  (remainingFuelLogs || []).forEach(l => {
    if (l && l.machineId === machId && Number.isFinite(Number(l.hourAtFuel))) {
      maxRemaining = Math.max(maxRemaining, roundHour1_(l.hourAtFuel));
    }
  });
  (remainingRepairLogs || []).forEach(l => {
    if (l && l.machineId === machId && Number.isFinite(Number(l.hourAtRepair))) {
      maxRemaining = Math.max(maxRemaining, roundHour1_(l.hourAtRepair));
    }
  });
  const targetHour = Math.min(curHour, maxRemaining);
  machine.currentHour = targetHour;
  return {
    rolledBack: targetHour !== curHour,
    prevHour: curHour,
    nextHour: targetHour
  };
}

/**
 * 消耗部品の最終交換アワー・日付を修理履歴から一貫して再同期する（追加・削除両対応）。
 */
function reconcileMachinePartsFromRepairLogs_(machine, repairLogsList = [], partNameFilter = '') {
  if (!machine || !Array.isArray(machine.parts) || machine.parts.length === 0) return;
  const machId = machine.id;
  const machLogs = (repairLogsList || []).filter(l => l && l.machineId === machId);
  machine.parts.forEach(part => {
    if (!part || !part.name) return;
    const isMatchedName = (name) => name === part.name || name.includes(part.name) || part.name.includes(name);
    if (partNameFilter && !isMatchedName(partNameFilter)) return;
    const matchedLogs = machLogs.filter(l => l.partName && isMatchedName(String(l.partName)));
    if (matchedLogs.length === 0) {
      if (partNameFilter) {
        part.lastChangedH = roundHour1_(part.initialChangedH ?? 0);
        part.lastChangedDate = '';
      }
      return;
    }
    matchedLogs.sort((a, b) => {
      const hDiff = roundHour1_(b.hourAtRepair) - roundHour1_(a.hourAtRepair);
      if (hDiff !== 0) return hDiff;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    const latest = matchedLogs[0];
    part.lastChangedH = roundHour1_(latest.hourAtRepair);
    part.lastChangedDate = latest.date || '';
  });
}

/**
 * 機材IDごとに燃料・修理ログを1パスでグルーピングし、カード描画時の O(M*(F+R)) を O(M+F+R) に抑える。
 */
function buildMachineLogIndex_(fuelLogsList = [], repairLogsList = []) {
  const fuelByMach = new Map();
  const repairByMach = new Map();
  (fuelLogsList || []).forEach(l => {
    if (!l || !l.machineId) return;
    if (!fuelByMach.has(l.machineId)) fuelByMach.set(l.machineId, []);
    fuelByMach.get(l.machineId).push(l);
  });
  (repairLogsList || []).forEach(l => {
    if (!l || !l.machineId) return;
    if (!repairByMach.has(l.machineId)) repairByMach.set(l.machineId, []);
    repairByMach.get(l.machineId).push(l);
  });
  return { fuelByMach, repairByMach };
}

/**
 * 修理履歴を日付昇順で走査し、同一機材×同一部位の前回からの経過日数・経過アワーを付与して降順返却する。
 */
function enrichRepairLogsWithIntervals_(logs = [], filterMachId = 'ALL') {
  const filteredLogs = (logs || [])
    .filter(l => l && (filterMachId === 'ALL' || l.machineId === filterMachId))
    .sort((a, b) => {
      const dCmp = String(a.date || '').localeCompare(String(b.date || ''));
      if (dCmp !== 0) return dCmp;
      return roundHour1_(a.hourAtRepair) - roundHour1_(b.hourAtRepair);
    });

  const parseMs = (d) => (typeof parseLocalDateMs_ === 'function' ? parseLocalDateMs_(d) : new Date(String(d || '').replace(/\//g, '-')).getTime());
  const prevByKey = {};
  return filteredLogs.map(l => {
    const key = `${l.machineId}__${l.partName || ''}`;
    const prev = prevByKey[key];
    let intervalBadge = '';
    if (prev) {
      const m1 = parseMs(prev.date);
      const m2 = parseMs(l.date);
      const dDiff = (!isNaN(m1) && !isNaN(m2) && m2 >= m1) ? Math.round((m2 - m1) / 86400000) : null;
      const h1 = Number(prev.hourAtRepair);
      const h2 = Number(l.hourAtRepair);
      const hDiff = (Number.isFinite(h1) && Number.isFinite(h2) && h2 > h1)
        ? roundHour1_(h2 - h1)
        : null;
      const parts = [];
      if (dDiff !== null) parts.push(`${dDiff}日ぶり`);
      if (hDiff !== null) parts.push(`+${hDiff}h`);
      if (parts.length > 0) intervalBadge = `前回から ${parts.join(' / ')}`;
    }
    prevByKey[key] = l;
    return { ...l, intervalBadge };
  }).reverse();
}

function getDefaultFuelTypeForMachine_(m) {
  const cat = String(m?.cat || '');
  const name = String(m?.name || '');
  if (/ドローン|バッテリー|電動/.test(cat + name)) return '充電(kWh)';
  if (/刈払|2スト|チェーンソー/.test(cat + name)) return '混合油';
  if (/モア|草刈|田植|管理機|運搬/.test(cat + name)) return 'ガソリン';
  if (/乾燥/.test(cat + name)) return '灯油';
  return '軽油';
}

function getDefaultPartsForMachine_(m) {
  const cat = String(m?.cat || '');
  const name = String(m?.name || '');
  const curH = Number(m?.currentHour) || 0;
  if (/モア|草刈|刈払|スパイダー|ハンマー/.test(cat + name)) {
    return [
      { id: 'PT-BELT', name: 'Vベルト', intervalH: 50, lastChangedH: curH, lastChangedDate: '' },
      { id: 'PT-PULLEY', name: 'プーリー（テンション・駆動）', intervalH: 150, lastChangedH: curH, lastChangedDate: '' },
      { id: 'PT-BLADE', name: '刈刃・ナイフ', intervalH: 30, lastChangedH: curH, lastChangedDate: '' }
    ];
  }
  if (/トラクター|コンバイン|田植/.test(cat + name)) {
    return [
      { id: 'PT-BELT', name: 'ファン・駆動ベルト', intervalH: 200, lastChangedH: curH, lastChangedDate: '' }
    ];
  }
  return [];
}

function ensureMachineMaintenanceFields_(m) {
  if (!m || typeof m !== 'object') return m;
  if (!m.fuelType) m.fuelType = getDefaultFuelTypeForMachine_(m);
  if (!Array.isArray(m.parts)) {
    m.parts = getDefaultPartsForMachine_(m);
  }
  return m;
}

function calcMachineFuelStats_(machId, logs) {
  const list = (logs || []).filter(l => l && l.machineId === machId);
  const totalLiters = Math.round(list.reduce((s, l) => s + (Number(l.liters) || 0), 0) * 10) / 10;
  const totalCostYen = Math.round(list.reduce((s, l) => s + (Number(l.costYen) || 0), 0));
  const sorted = [...list].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const lastDate = sorted.length > 0 ? sorted[sorted.length - 1].date : '';
  let avgLitersPerHour = null;
  const withHours = sorted.filter(l => Number.isFinite(Number(l.hourAtFuel)) && Number(l.hourAtFuel) >= 0);
  if (withHours.length >= 2) {
    const hDiff = Number(withHours[withHours.length - 1].hourAtFuel) - Number(withHours[0].hourAtFuel);
    if (hDiff > 0) {
      const litersAfterFirst = withHours.slice(1).reduce((s, l) => s + (Number(l.liters) || 0), 0);
      avgLitersPerHour = Math.round((litersAfterFirst / hDiff) * 100) / 100;
    }
  }
  return { count: list.length, totalLiters, totalCostYen, lastDate, avgLitersPerHour };
}

function calcTotalFuelSummary_(logs) {
  const byType = {};
  let totalCostYen = 0;
  let totalLiters = 0;
  (logs || []).forEach(l => {
    if (!l) return;
    const t = l.fuelType || '軽油';
    const v = Number(l.liters) || 0;
    const c = Number(l.costYen) || 0;
    byType[t] = Math.round(((byType[t] || 0) + v) * 10) / 10;
    totalLiters += v;
    totalCostYen += c;
  });
  return {
    byType,
    totalLiters: Math.round(totalLiters * 10) / 10,
    totalCostYen: Math.round(totalCostYen),
    count: (logs || []).length
  };
}

function calcRepairSpanStats_(machId, logs, partName = '') {
  const list = (logs || [])
    .filter(l => l && (!machId || l.machineId === machId) && (!partName || l.partName === partName))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  if (list.length === 0) {
    return {
      count: 0,
      totalCostYen: 0,
      lastDate: '',
      daysSinceLast: null,
      hoursSinceLast: null,
      avgDaysSpan: null,
      avgHoursSpan: null
    };
  }

  const totalCostYen = Math.round(list.reduce((s, l) => s + (Number(l.costYen) || 0), 0));
  const last = list[list.length - 1];
  const parseMs = (d) => (typeof parseLocalDateMs_ === 'function' ? parseLocalDateMs_(d) : new Date(String(d || '').replace(/\//g, '-')).getTime());
  const todayMs = parseMs(typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : new Date().toISOString().slice(0, 10));
  const lastMs = parseMs(last.date);
  const daysSinceLast = (!isNaN(todayMs) && !isNaN(lastMs)) ? Math.max(0, Math.round((todayMs - lastMs) / 86400000)) : null;

  const mach = (machId && typeof machines !== 'undefined' && machines) ? machines[machId] : null;
  const lastH = Number(last.hourAtRepair);
  const hoursSinceLast = (mach && Number.isFinite(lastH) && lastH >= 0)
    ? Math.max(0, Math.round((Number(mach.currentHour || 0) - lastH) * 10) / 10)
    : null;

  let avgDaysSpan = null;
  let avgHoursSpan = null;
  if (list.length >= 2) {
    const dayDiffs = [];
    const hourDiffs = [];
    for (let i = 1; i < list.length; i++) {
      const m1 = parseMs(list[i - 1].date);
      const m2 = parseMs(list[i].date);
      if (!isNaN(m1) && !isNaN(m2) && m2 >= m1) {
        dayDiffs.push(Math.round((m2 - m1) / 86400000));
      }
      const h1 = Number(list[i - 1].hourAtRepair);
      const h2 = Number(list[i].hourAtRepair);
      if (Number.isFinite(h1) && Number.isFinite(h2) && h2 > h1) {
        hourDiffs.push(h2 - h1);
      }
    }
    if (dayDiffs.length > 0) {
      avgDaysSpan = Math.round(dayDiffs.reduce((s, v) => s + v, 0) / dayDiffs.length);
    }
    if (hourDiffs.length > 0) {
      avgHoursSpan = Math.round((hourDiffs.reduce((s, v) => s + v, 0) / hourDiffs.length) * 10) / 10;
    }
  }

  return {
    count: list.length,
    totalCostYen,
    lastDate: last.date || '',
    daysSinceLast,
    hoursSinceLast,
    avgDaysSpan,
    avgHoursSpan
  };
}

function buildRepairPartSpanBreakdown_(logs, filterMachId = 'ALL') {
  const filtered = (logs || []).filter(l => l && (filterMachId === 'ALL' || l.machineId === filterMachId));
  const keys = new Map();
  filtered.forEach(l => {
    const k = `${l.machineId}__${l.partName || 'その他'}`;
    if (!keys.has(k)) keys.set(k, { machineId: l.machineId, partName: l.partName || 'その他' });
  });
  return Array.from(keys.values()).map(({ machineId, partName }) => {
    const stats = calcRepairSpanStats_(machineId, filtered, partName);
    const machName = (typeof machines !== 'undefined' && machines[machineId]?.name) || machineId;
    return { machineId, machName, partName, ...stats };
  }).sort((a, b) => b.count - a.count || String(b.lastDate).localeCompare(String(a.lastDate)));
}

function getPestRiceCategoryMeta_(cat) {
  if (cat === 'limited') {
    return { label: '⭐ 限定米用', cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40' };
  }
  if (cat === 'both') {
    return { label: '🔄 一般・限定 共用', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40' };
  }
  return { label: '🌾 一般米用', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40' };
}

function calcSeedlingSummary_(orders) {
  const list = Array.isArray(orders) ? orders : [];
  let totalBoxes = 0;
  let deliveredBoxes = 0;
  let totalCostYen = 0;
  let generalBoxes = 0;
  let limitedBoxes = 0;
  let generalCostYen = 0;
  let limitedCostYen = 0;
  const byVariety = {};

  list.forEach(o => {
    if (!o) return;
    const ob = Math.max(0, Number(o.orderBoxes) || 0);
    const db = Math.min(ob, Math.max(0, Number(o.deliveredBoxes) || 0));
    const cost = Math.max(0, Number(o.totalCostYen) || Math.round(ob * (Number(o.unitPriceYen) || 0)));
    totalBoxes += ob;
    deliveredBoxes += db;
    totalCostYen += cost;
    if (o.riceCategory === 'limited') {
      limitedBoxes += ob;
      limitedCostYen += cost;
    } else {
      generalBoxes += ob;
      generalCostYen += cost;
    }
    const v = o.variety || '未指定';
    byVariety[v] = (byVariety[v] || 0) + ob;
  });

  const remainingBoxes = Math.max(0, totalBoxes - deliveredBoxes);
  const progressPct = totalBoxes > 0 ? Math.round((deliveredBoxes / totalBoxes) * 100) : 0;
  return {
    count: list.length,
    totalBoxes,
    deliveredBoxes,
    remainingBoxes,
    progressPct,
    totalCostYen: Math.round(totalCostYen),
    generalBoxes,
    limitedBoxes,
    generalCostYen: Math.round(generalCostYen),
    limitedCostYen: Math.round(limitedCostYen),
    byVariety
  };
}
