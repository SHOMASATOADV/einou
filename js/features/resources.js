// Feature: Machine Hours, Parts Wear, Fuel Tracking, Repair Span Analytics & Material Inventory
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

  const mach = machId && machines ? machines[machId] : null;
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
    const machName = machines[machineId]?.name || machineId;
    return { machineId, machName, partName, ...stats };
  }).sort((a, b) => b.count - a.count || String(b.lastDate).localeCompare(String(a.lastDate)));
}

function completeMachineMaintenance(machId) {
  const m = machines[machId];
  if (!m) return;
  m.nextMaint = Math.round((m.currentHour + (m.interval || 50)) * 10) / 10;
  commitStateChange_();
  showToast(`🔧 ${m.name} の点検・オイル交換を記録しました`, `次回点検目安が ${m.nextMaint.toFixed(1)}h に更新されました。`);
}

function completeMachinePartReplacement(machId, partId) {
  const m = machines[machId];
  if (!m) return;
  ensureMachineMaintenanceFields_(m);
  const part = m.parts.find(p => p.id === partId);
  if (!part) return;
  const todayStr = typeof getTodayIsoDate === 'function' ? getTodayIsoDate().replace(/-/g, '/') : '';
  part.lastChangedH = Number(m.currentHour) || 0;
  part.lastChangedDate = todayStr;

  if (!Array.isArray(repairLogs)) repairLogs = [];
  repairLogs.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('RP') : ('RP-' + Date.now()),
    date: dateKey_(todayStr),
    machineId: machId,
    partName: part.name,
    hourAtRepair: Number(m.currentHour) || 0,
    costYen: 0,
    vendor: '自社交換',
    memo: `交換目安（${part.intervalH}hごと）に基づき交換完了`
  });

  commitStateChange_();
  showToast(`🔩 ${m.name}「${part.name}」の交換を記録しました`, `現在 ${m.currentHour.toFixed(1)}h でリセットし、修理・交換履歴へ自動登録しました。`);
}

function addMachinePartRule(machId) {
  const m = machines[machId];
  if (!m) return;
  ensureMachineMaintenanceFields_(m);
  const nameEl = document.getElementById(`newPartName-${machId}`);
  const intEl = document.getElementById(`newPartInt-${machId}`);
  const name = (nameEl?.value || '').trim();
  const intervalH = Math.max(5, Number(intEl?.value || 50));
  if (!name) {
    showToast('⚠️ 入力確認', '部品名を入力してください（例: Vベルト、プーリー、刈刃）。');
    return;
  }
  const newId = typeof generateUniqueId_ === 'function' ? generateUniqueId_('PT') : ('PT-' + Date.now());
  m.parts.push({
    id: newId,
    name,
    intervalH,
    lastChangedH: Number(m.currentHour) || 0,
    lastChangedDate: ''
  });
  commitStateChange_();
  showToast(`✅ 交換目安を追加しました`, `${m.name} に「${name}（${intervalH}hごと）」を登録しました。`);
}

function deleteMachinePartRule(machId, partId) {
  const m = machines[machId];
  if (!m || !Array.isArray(m.parts)) return;
  m.parts = m.parts.filter(p => p.id !== partId);
  commitStateChange_();
}

function addFuelLogRecord() {
  const machId = document.getElementById('fuelMachSelect')?.value || '';
  const dateRaw = document.getElementById('fuelDateInput')?.value || (typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '');
  const fuelType = document.getElementById('fuelTypeSelect')?.value || '軽油';
  const liters = Number(document.getElementById('fuelLitersInput')?.value || 0);
  const unitPriceYen = Math.max(0, Number(document.getElementById('fuelUnitPriceInput')?.value || 0));
  const memo = (document.getElementById('fuelMemoInput')?.value || '').trim();

  if (!machId || !machines[machId]) {
    showToast('⚠️ 機材を選択してください', '先に農機具・機材を1台以上登録してください。');
    return;
  }
  if (!Number.isFinite(liters) || liters <= 0) {
    showToast('⚠️ 燃料使用量を入力してください', '0より大きい数値（L）を入力してください。');
    return;
  }

  const m = machines[machId];
  const costYen = Math.round(liters * unitPriceYen);
  if (!Array.isArray(fuelLogs)) fuelLogs = [];
  fuelLogs.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('FL') : ('FL-' + Date.now()),
    date: dateKey_(dateRaw),
    machineId: machId,
    fuelType,
    liters: Math.round(liters * 10) / 10,
    unitPriceYen,
    costYen,
    hourAtFuel: Number(m.currentHour) || 0,
    memo
  });

  commitStateChange_();
  showToast(`⛽ ${m.name} の燃料使用（${liters}L）を記録しました`, costYen > 0 ? `燃料費: ¥${costYen.toLocaleString()}（${fuelType}）` : `${fuelType}として集計に反映しました。`);
}

function deleteFuelLogRecord(logId) {
  if (!Array.isArray(fuelLogs)) return;
  fuelLogs = fuelLogs.filter(l => l.id !== logId);
  commitStateChange_();
  showToast('🗑️ 燃料記録を削除しました', '');
}

function syncFuelFormDefaultsForMachine(machId) {
  const m = machines[machId];
  if (!m) return;
  ensureMachineMaintenanceFields_(m);
  const typeEl = document.getElementById('fuelTypeSelect');
  if (typeEl && m.fuelType) typeEl.value = m.fuelType;
}

function syncRepairFormDefaultsForMachine(machId) {
  const m = machines[machId];
  if (!m) return;
  const hourEl = document.getElementById('repairHourInput');
  if (hourEl) hourEl.value = (Number(m.currentHour) || 0).toFixed(1);
}

function setRepairFilterMachine(machId) {
  UiState.repairFilterMachineId = machId || 'ALL';
  renderResourcesTab();
}

function addRepairLogRecord() {
  const machId = document.getElementById('repairMachSelect')?.value || '';
  const dateRaw = document.getElementById('repairDateInput')?.value || (typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '');
  const partPreset = document.getElementById('repairPartSelect')?.value || '';
  const partCustom = (document.getElementById('repairPartCustomInput')?.value || '').trim();
  const partName = partCustom || partPreset || 'その他修理';
  const hourAtRepair = Math.max(0, Number(document.getElementById('repairHourInput')?.value ?? (machines[machId]?.currentHour || 0)));
  const costYen = Math.max(0, Number(document.getElementById('repairCostInput')?.value || 0));
  const vendor = (document.getElementById('repairVendorInput')?.value || '').trim() || '自社対応';
  const memo = (document.getElementById('repairMemoInput')?.value || '').trim();

  if (!machId || !machines[machId]) {
    showToast('⚠️ 機材を選択してください', '先に農機具・機材を1台以上登録してください。');
    return;
  }

  const m = machines[machId];
  ensureMachineMaintenanceFields_(m);
  const normalizedDate = dateKey_(dateRaw);

  if (!Array.isArray(repairLogs)) repairLogs = [];
  repairLogs.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('RP') : ('RP-' + Date.now()),
    date: normalizedDate,
    machineId: machId,
    partName,
    hourAtRepair: Math.round(hourAtRepair * 10) / 10,
    costYen: Math.round(costYen),
    vendor,
    memo
  });

  // 同名の消耗部品目安があれば最終交換アワー・日付も自動更新
  const matchedPart = (m.parts || []).find(p => p.name === partName || partName.includes(p.name) || p.name.includes(partName));
  if (matchedPart && hourAtRepair >= (Number(matchedPart.lastChangedH) || 0)) {
    matchedPart.lastChangedH = Math.round(hourAtRepair * 10) / 10;
    matchedPart.lastChangedDate = normalizedDate;
  }

  commitStateChange_();
  showToast(`🛠️ ${m.name}「${partName}」の修理・交換履歴を保存しました`, `費用 ¥${Math.round(costYen).toLocaleString()} ／ 修理スパン分析を更新しました。`);
}

function deleteRepairLogRecord(logId) {
  if (!Array.isArray(repairLogs)) return;
  repairLogs = repairLogs.filter(l => l.id !== logId);
  commitStateChange_();
  showToast('🗑️ 修理履歴を削除しました', '');
}

function restockMaterial(type, id, amount) {
  if (type === 'fert' && fertilizers[id]) {
    fertilizers[id].stock += amount;
    showToast(`📦 ${fertilizers[id].name} を +${amount}袋 入庫しました`, `現在庫: ${fertilizers[id].stock} 袋`);
  } else if (type === 'pest' && pesticides[id]) {
    const p = pesticides[id];
    ensurePesticideInventoryFields_(p);
    if (p.formulation === 'granule') {
      const addKg = Math.round(amount * p.unitSizeKg * 10) / 10;
      p.stockKg = Math.round((p.stockKg + addKg) * 10) / 10;
      ensurePesticideInventoryFields_(p);
      const st = formatPesticideStock_(p);
      showToast(`📦 ${p.name} を +${amount}袋（+${addKg}kg）入庫しました`, `現在庫: ${st.totalLabel}（${st.detailLabel}）`);
    } else {
      const addMl = Math.round(amount * p.unitSizeMl);
      p.stockMl = Math.round(p.stockMl + addMl);
      ensurePesticideInventoryFields_(p);
      const st = formatPesticideStock_(p);
      showToast(`📦 ${p.name} を +${amount}本（+${addMl.toLocaleString()}mL）入庫しました`, `現在庫: ${st.totalLabel}（${st.detailLabel}）`);
    }
  }
  saveStateToStorage();
  renderSelectOptions();
  renderResourcesTab();
  recalculatePreview();
}

function renderFuelManagementPanel_() {
  const host = document.getElementById('fuelManagementPanel');
  if (!host) return;
  const machineArr = Object.values(machines || {});
  const summary = calcTotalFuelSummary_(fuelLogs);
  const todayIso = typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '';
  const firstMach = machineArr[0];
  const defaultFuel = firstMach ? (ensureMachineMaintenanceFields_(firstMach).fuelType || '軽油') : '軽油';

  const typeChips = Object.keys(summary.byType).length > 0
    ? Object.entries(summary.byType).map(([k, v]) => safeHtml`
        <span class="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold">
          ⛽ ${k}: ${v.toFixed(1)} L
        </span>
      `).join('')
    : '<span class="text-xs text-[var(--muted-foreground)]">まだ燃料記録がありません</span>';

  const machOpts = machineArr.length > 0
    ? machineArr.map(m => safeHtml`<option value="${m.id}">${m.name} (${m.currentHour.toFixed(1)}h)</option>`).join('')
    : '<option value="">（先に機材を登録してください）</option>';

  const fuelTypes = ['軽油', 'ガソリン', '混合油', '灯油', '充電(kWh)'];
  const fuelTypeOpts = fuelTypes.map(ft => `<option value="${escapeHtml(ft)}"${ft === defaultFuel ? ' selected' : ''}>${escapeHtml(ft)}</option>`).join('');

  const recentLogs = [...(fuelLogs || [])]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 12);

  const logRows = recentLogs.length > 0
    ? recentLogs.map(l => {
        const mName = machines[l.machineId]?.name || l.machineId;
        const unit = l.fuelType === '充電(kWh)' ? 'kWh' : 'L';
        return safeHtml`
          <div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold text-[var(--foreground)] truncate">
                ${l.date} ／ ${mName}
                <span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">${l.fuelType} ${Number(l.liters).toFixed(1)}${unit}</span>
              </div>
              <div class="text-[11px] text-[var(--muted-foreground)]">
                ${l.costYen > 0 ? `¥${Number(l.costYen).toLocaleString()} (@${l.unitPriceYen}円)` : '金額未入力'}
                ${Number.isFinite(Number(l.hourAtFuel)) ? ` ／ アワー ${Number(l.hourAtFuel).toFixed(1)}h` : ''}
                ${l.memo ? ` ／ ${l.memo}` : ''}
              </div>
            </div>
            <button type="button" data-action="deleteFuelLogRecord" data-arg="${l.id}" class="px-2 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 text-[11px] font-bold shrink-0">🗑️</button>
          </div>
        `;
      }).join('')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">給油・燃料使用の履歴はまだありません。</div>';

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">⛽ 燃料使用量・給油管理</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">機材ごとの軽油・ガソリン・混合油の使用量と燃料費・燃費(L/h)を記録・集計します。</p>
      </div>
      <div class="text-right">
        <div class="text-xs font-bold text-amber-700 dark:text-amber-300">累計燃料費: ¥${summary.totalCostYen.toLocaleString()}</div>
        <div class="text-[11px] text-[var(--muted-foreground)]">記録 ${summary.count}件</div>
      </div>
    </div>
    <div class="flex flex-wrap gap-1.5 mb-3">${rawHtml(typeChips)}</div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div>
          <label class="block font-bold mb-1">給油日</label>
          <input type="date" id="fuelDateInput" value="${todayIso}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2 sm:col-span-2">
          <label class="block font-bold mb-1">対象機材</label>
          <select id="fuelMachSelect" data-change="syncFuelFormDefaultsForMachine" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            ${rawHtml(machOpts)}
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">燃料種別</label>
          <select id="fuelTypeSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            ${rawHtml(fuelTypeOpts)}
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">使用量 (L)</label>
          <input type="number" step="0.5" min="0.1" id="fuelLitersInput" value="10" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">単価 (円/L)</label>
          <input type="number" step="1" min="0" id="fuelUnitPriceInput" value="160" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
      </div>
      <div class="flex gap-2">
        <input type="text" id="fuelMemoInput" placeholder="メモ（任意：携行缶・JAスタンドなど）" class="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        <button type="button" data-action="addFuelLogRecord" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 transition">
          ＋ 燃料を記録
        </button>
      </div>
    </div>

    <div class="space-y-1.5 max-h-52 overflow-y-auto pr-1">${rawHtml(logRows)}</div>
  `;
}

function renderRepairHistoryPanel_() {
  const host = document.getElementById('repairHistoryPanel');
  if (!host) return;
  const machineArr = Object.values(machines || {});
  const filterId = UiState.repairFilterMachineId || 'ALL';
  const todayIso = typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '';
  const firstMach = machineArr[0];
  const defaultHour = firstMach ? (Number(firstMach.currentHour) || 0).toFixed(1) : '0.0';

  const filterOpts = [
    `<option value="ALL"${filterId === 'ALL' ? ' selected' : ''}>全機材を表示</option>`,
    ...machineArr.map(m => `<option value="${escapeHtml(m.id)}"${filterId === m.id ? ' selected' : ''}>${escapeHtml(m.name)}</option>`)
  ].join('');

  const machOpts = machineArr.length > 0
    ? machineArr.map(m => safeHtml`<option value="${m.id}">${m.name} (${m.currentHour.toFixed(1)}h)</option>`).join('')
    : '<option value="">（先に機材を登録してください）</option>';

  // 部位別 修理スパン分析
  const breakdown = buildRepairPartSpanBreakdown_(repairLogs, filterId);
  const breakdownHtml = breakdown.length > 0
    ? breakdown.map(b => {
        const spanTxt = b.avgDaysSpan !== null
          ? `平均 ${b.avgDaysSpan}日ごと${b.avgHoursSpan !== null ? ` ／ 平均 ${b.avgHoursSpan}hごと` : ''}`
          : '初回記録（2回目以降で平均スパン自動算出）';
        const sinceTxt = b.daysSinceLast !== null
          ? `前回から ${b.daysSinceLast}日経過${b.hoursSinceLast !== null ? ` (+${b.hoursSinceLast}h)` : ''}`
          : '';
        return safeHtml`
          <div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs">
            <div class="flex items-center justify-between flex-wrap gap-1">
              <span class="font-bold text-[var(--foreground)]">🔧 ${b.machName} ／ ${b.partName}</span>
              <span class="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">累計 ${b.count}回・¥${b.totalCostYen.toLocaleString()}</span>
            </div>
            <div class="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5">⏱️ 修理スパン: ${spanTxt}</div>
            <div class="text-[11px] text-[var(--muted-foreground)]">最終修理: ${b.lastDate} ${sinceTxt ? `（${sinceTxt}）` : ''}</div>
          </div>
        `;
      }).join('')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">修理・交換履歴を登録すると、部位ごとの平均修理スパン（日数・稼働時間）が自動表示されます。</div>';

  // 個別履歴（同じ機材×部位の前回からの間隔を計算して表示）
  const filteredLogs = (repairLogs || [])
    .filter(l => l && (filterId === 'ALL' || l.machineId === filterId))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const parseMs = (d) => (typeof parseLocalDateMs_ === 'function' ? parseLocalDateMs_(d) : new Date(String(d || '').replace(/\//g, '-')).getTime());
  const prevByKey = {};
  const enriched = filteredLogs.map(l => {
    const key = `${l.machineId}__${l.partName || ''}`;
    const prev = prevByKey[key];
    let intervalBadge = '';
    if (prev) {
      const m1 = parseMs(prev.date);
      const m2 = parseMs(l.date);
      const dDiff = (!isNaN(m1) && !isNaN(m2) && m2 >= m1) ? Math.round((m2 - m1) / 86400000) : null;
      const hDiff = (Number.isFinite(Number(prev.hourAtRepair)) && Number.isFinite(Number(l.hourAtRepair)) && Number(l.hourAtRepair) > Number(prev.hourAtRepair))
        ? Math.round((Number(l.hourAtRepair) - Number(prev.hourAtRepair)) * 10) / 10
        : null;
      const parts = [];
      if (dDiff !== null) parts.push(`${dDiff}日ぶり`);
      if (hDiff !== null) parts.push(`+${hDiff}h`);
      if (parts.length > 0) intervalBadge = `前回から ${parts.join(' / ')}`;
    }
    prevByKey[key] = l;
    return { ...l, intervalBadge };
  }).reverse();

  const historyRows = enriched.length > 0
    ? enriched.slice(0, 20).map(l => {
        const mName = machines[l.machineId]?.name || l.machineId;
        return safeHtml`
          <div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold text-[var(--foreground)] flex items-center flex-wrap gap-1.5">
                <span>${l.date}</span>
                <span>${mName}</span>
                <span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px]">${l.partName}</span>
                ${rawHtml(l.intervalBadge ? safeHtml`<span class="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">⏱️ ${l.intervalBadge}</span>` : '')}
              </div>
              <div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">
                アワー ${Number(l.hourAtRepair || 0).toFixed(1)}h ／ 費用 ¥${Number(l.costYen || 0).toLocaleString()} ／ ${l.vendor || '自社対応'}
                ${l.memo ? ` ／ ${l.memo}` : ''}
              </div>
            </div>
            <button type="button" data-action="deleteRepairLogRecord" data-arg="${l.id}" class="px-2 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 text-[11px] font-bold shrink-0">🗑️</button>
          </div>
        `;
      }).join('')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">過去の修理・交換履歴はまだありません。</div>';

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">🛠️ 修理・部品交換履歴 ＆ 修理スパン分析</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">過去の修理・交換を記録すると「何日・何時間スパンで修理しているか」を自動計算します。</p>
      </div>
      <select id="repairFilterMachSelect" data-change="setRepairFilterMachine" class="px-2.5 py-1.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-bold">
        ${rawHtml(filterOpts)}
      </select>
    </div>

    <div class="space-y-2 mb-3">${rawHtml(breakdownHtml)}</div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="font-bold text-[var(--foreground)]">➕ 修理・部品交換を記録</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div>
          <label class="block font-bold mb-1">修理日</label>
          <input type="date" id="repairDateInput" value="${todayIso}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2">
          <label class="block font-bold mb-1">対象機材</label>
          <select id="repairMachSelect" data-change="syncRepairFormDefaultsForMachine" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            ${rawHtml(machOpts)}
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">修理・交換部位</label>
          <select id="repairPartSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            <option value="Vベルト">Vベルト</option>
            <option value="プーリー（テンション・駆動）">プーリー（テンション・駆動）</option>
            <option value="刈刃・ナイフ">刈刃・ナイフ</option>
            <option value="エンジンオイル・フィルタ">エンジンオイル・フィルタ</option>
            <option value="キャブレター・燃料系">キャブレター・燃料系</option>
            <option value="タイヤ・クローラ">タイヤ・クローラ</option>
            <option value="電装・バッテリー">電装・バッテリー</option>
            <option value="その他修理">その他修理</option>
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">自由入力部位（任意）</label>
          <input type="text" id="repairPartCustomInput" placeholder="例: ワイヤー、ベアリング" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">発生時アワー (h)</label>
          <input type="number" step="0.5" min="0" id="repairHourInput" value="${defaultHour}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">修理費 (円)</label>
          <input type="number" step="100" min="0" id="repairCostInput" value="0" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2">
          <label class="block font-bold mb-1">対応先（農機具店 / 自社）</label>
          <input type="text" id="repairVendorInput" placeholder="例: JA農機センター / 自社DIY" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
      </div>
      <div class="flex gap-2">
        <input type="text" id="repairMemoInput" placeholder="症状・交換内容メモ（例: ベルトひび割れ、プーリー異音）" class="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        <button type="button" data-action="addRepairLogRecord" class="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shrink-0 transition">
          ＋ 修理履歴を保存
        </button>
      </div>
    </div>

    <div class="space-y-1.5 max-h-64 overflow-y-auto pr-1">${rawHtml(historyRows)}</div>
  `;
}

function renderResourcesTab() {
  const mList = document.getElementById('machineCardList');
  const machValues = Object.values(machines || {});
  if (machValues.length === 0) {
    mList.innerHTML = '<div class="p-4 rounded-2xl bg-[var(--background)] border border-dashed border-[var(--border)] text-xs text-[var(--muted-foreground)] text-center">まだ機材が登録されていません。右上の「＋ 新規機材を追加」からトラクターや草刈り機を登録してください。</div>';
  } else {
    mList.innerHTML = machValues.map(m => {
      ensureMachineMaintenanceFields_(m);
      const remain = Math.round((m.nextMaint - m.currentHour) * 10) / 10;
      const pct = Math.min(100, Math.max(0, Math.round((m.currentHour / (m.nextMaint || 1)) * 100)));
      const isWarn = remain <= 10;
      const badge = isWarn
        ? safeHtml`<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-600 border border-amber-500/40">⚠️ 要点検（残り ${remain}h）</span>`
        : safeHtml`<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600">正常（次回まで ${remain}h）</span>`;

      const fuelStats = calcMachineFuelStats_(m.id, fuelLogs);
      const fuelUnit = m.fuelType === '充電(kWh)' ? 'kWh' : 'L';
      const fuelBadge = fuelStats.count > 0
        ? `⛽ ${m.fuelType}: 累計 ${fuelStats.totalLiters.toFixed(1)}${fuelUnit}（¥${fuelStats.totalCostYen.toLocaleString()}${fuelStats.avgLitersPerHour !== null ? ` / 燃費 ${fuelStats.avgLitersPerHour}${fuelUnit}/h` : ''}）`
        : `⛽ 燃料: ${m.fuelType}（未記録）`;

      const repStats = calcRepairSpanStats_(m.id, repairLogs);
      const repBadge = repStats.count > 0
        ? `🛠️ 修理 ${repStats.count}件${repStats.avgDaysSpan !== null ? `（平均 ${repStats.avgDaysSpan}日${repStats.avgHoursSpan !== null ? ` / ${repStats.avgHoursSpan}h` : ''}ごと）` : `（最終: ${repStats.lastDate}）`}`
        : '🛠️ 修理履歴なし';

      const partsHtml = (m.parts || []).map(p => {
        const usedH = Math.max(0, Math.round((Number(m.currentHour || 0) - Number(p.lastChangedH || 0)) * 10) / 10);
        const remH = Math.round((Number(p.intervalH || 50) - usedH) * 10) / 10;
        const pWarn = remH <= Math.max(5, Number(p.intervalH || 50) * 0.2);
        const pOver = remH <= 0;
        const tone = pOver
          ? 'bg-red-500/15 text-red-700 border-red-500/40'
          : (pWarn ? 'bg-amber-500/15 text-amber-700 border-amber-500/40' : 'bg-[var(--card)] text-[var(--foreground)] border-[var(--border)]');
        const remLabel = pOver ? `交換超過 (${Math.abs(remH)}h超)` : `残 ${remH}h`;
        return safeHtml`
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] ${tone}">
            <div class="min-w-0">
              <span class="font-bold">🔩 ${p.name}</span>
              <span class="ml-1 opacity-80">(${usedH}h / 目安${p.intervalH}h ・ <strong>${remLabel}</strong>)</span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" data-action="completeMachinePartReplacement" data-arg="${m.id}" data-arg2="${p.id}" class="px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px]">
                ✅ 交換
              </button>
              <button type="button" data-action="deleteMachinePartRule" data-arg="${m.id}" data-arg2="${p.id}" class="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-red-600 text-[10px]" title="この部品目安を削除">
                ✕
              </button>
            </div>
          </div>
        `;
      }).join('');

      return safeHtml`
        <div class="p-4 rounded-2xl bg-[var(--background)] border border-[var(--border)] space-y-2.5">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <span class="text-[11px] font-bold text-emerald-600">[${m.cat || '農機具'}] 稼働単価: ${(Number(m.hourlyCostYen) || 2500).toLocaleString()}円/h</span>
              <div class="font-bold text-sm text-[var(--foreground)]">${m.name}</div>
            </div>
            <div class="flex items-center gap-1.5">
              ${rawHtml(badge)}
              <button data-action="completeMachineMaintenance" data-arg="${m.id}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition">
                🔧 点検完了
              </button>
              <button data-action="deleteMachineMaster" data-arg="${m.id}" class="px-2 py-1 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 text-xs font-bold hover:bg-red-500/20" title="機材を削除">
                🗑️
              </button>
            </div>
          </div>
          <div>
            <div class="flex justify-between text-xs text-[var(--muted-foreground)] mb-1">
              <span>現在アワーメーター: <strong class="text-[var(--foreground)]">${m.currentHour.toFixed(1)} h</strong></span>
              <span>次回点検目安: ${m.nextMaint.toFixed(1)} h</span>
            </div>
            <div class="w-full h-2.5 rounded-full bg-[var(--secondary)] overflow-hidden">
              <div class="h-full ${isWarn ? 'bg-amber-500' : 'bg-emerald-500'} rounded-full" style="width: ${pct}%"></div>
            </div>
          </div>

          <div class="flex flex-wrap gap-1.5 text-[11px]">
            <span class="px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold">${fuelBadge}</span>
            <span class="px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold">${repBadge}</span>
          </div>

          <!-- 消耗部品（ベルト・プーリー等）交換目安 -->
          <div class="pt-2 border-t border-[var(--border)] space-y-1.5">
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-bold text-[var(--muted-foreground)]">🔩 消耗部品の交換目安（ベルト・プーリー・刈刃 等）</span>
              <button type="button" data-action="toggleQuickAddPanel" data-arg="addPartBox-${m.id}" class="text-emerald-600 font-bold hover:underline">＋ 部品追加</button>
            </div>
            <div id="addPartBox-${m.id}" class="hidden flex gap-1.5 items-center text-[11px]">
              <input type="text" id="newPartName-${m.id}" placeholder="部品名（例: Vベルト、プーリー）" class="flex-1 px-2 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)]">
              <input type="number" id="newPartInt-${m.id}" value="50" min="5" step="5" class="w-20 px-2 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)]" title="交換目安(h)">
              <span class="text-[var(--muted-foreground)]">hごと</span>
              <button type="button" data-action="addMachinePartRule" data-arg="${m.id}" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold">追加</button>
            </div>
            <div class="space-y-1">${rawHtml(partsHtml || '<div class="text-[11px] text-[var(--muted-foreground)]">交換目安部品は未設定です（「＋ 部品追加」から登録可）</div>')}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  renderFuelManagementPanel_();
  renderRepairHistoryPanel_();

  const pestCatFilter = UiState.pestCategoryFilter || 'all';
  const pestCatBar = document.getElementById('pestCategoryFilterBar');
  if (pestCatBar) {
    const pestAll = Object.values(pesticides || {});
    const cntGen = pestAll.filter(p => (p.riceCategory || 'general') === 'general').length;
    const cntLim = pestAll.filter(p => p.riceCategory === 'limited').length;
    const cntBoth = pestAll.filter(p => p.riceCategory === 'both').length;
    const btnCls = (k) => (pestCatFilter === k
      ? (k === 'limited' ? 'bg-purple-600 text-white' : 'bg-emerald-600 text-white')
      : 'bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80');
    pestCatBar.innerHTML = safeHtml`
      <span class="text-xs font-bold text-[var(--muted-foreground)]">🏷️ 農薬カテゴリー表示:</span>
      <div class="flex items-center gap-1.5 flex-wrap">
        <button type="button" data-action="setPestCategoryFilter" data-arg="all" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('all')}">すべて (${pestAll.length})</button>
        <button type="button" data-action="setPestCategoryFilter" data-arg="general" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('general')}">🌾 一般米用 (${cntGen})</button>
        <button type="button" data-action="setPestCategoryFilter" data-arg="limited" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('limited')}">⭐ 限定米用 (${cntLim})</button>
        <button type="button" data-action="setPestCategoryFilter" data-arg="both" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('both')}">🔄 共用 (${cntBoth})</button>
      </div>
    `;
  }

  const sList = document.getElementById('materialStockList');
  const fertCards = Object.values(fertilizers).map(f => {
    const isLow = f.stock <= f.minStock;
    return safeHtml`
      <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2">
        <div>
          <span class="text-xs font-bold text-emerald-600">[肥料] N${f.n}-P${f.p}-K${f.k} (${f.unitKg || 20}kg/袋・${(Number(f.priceYen) || 2500).toLocaleString()}円)</span>
          <div class="font-bold text-sm text-[var(--foreground)]">${f.name}</div>
          <div class="text-xs text-[var(--muted-foreground)]">${isLow ? '⚠️ 発注点割れ（要補充）' : '在庫十分'}</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <div class="text-right mr-1">
            <div class="text-base font-bold ${isLow ? 'text-amber-600' : 'text-[var(--foreground)]'}">残 ${f.stock} 袋</div>
          </div>
          <button data-action="restockMaterial" data-arg="fert" data-arg2="${f.id}" data-arg3="10" class="px-2.5 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] text-xs font-bold border border-[var(--border)] hover:opacity-80">
            ＋10袋入庫
          </button>
          <button data-action="deleteMaterialMaster" data-arg="fert" data-arg2="${f.id}" class="px-2 py-1.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 text-xs font-bold hover:bg-red-500/20" title="肥料を削除">
            🗑️
          </button>
        </div>
      </div>
    `;
  }).join('');

  const filteredPests = Object.values(pesticides).filter(p => {
    const c = p.riceCategory || 'general';
    if (pestCatFilter === 'all') return true;
    return c === pestCatFilter;
  });

  const pestCards = filteredPests.map(p => {
    const st = formatPesticideStock_(p);
    const ingLabel = p.activeIngredient ? ` ／ 有効成分: ${p.activeIngredient}` : '';
    const specLabel = p.formulation === 'granule' ? `粒剤・粉剤 (${p.unitSizeKg}kg/袋)` : `液剤 (${p.unitSizeMl}mL/本)`;
    const unitBtn = p.formulation === 'granule' ? '袋' : '本';
    const lowHtml = st.isLow ? rawHtml('<span class="text-amber-600 font-bold">⚠️ 在庫少（2本・袋未満）</span>') : '在庫十分';
    const rCat = p.riceCategory || 'general';
    const catMeta = getPestRiceCategoryMeta_(rCat);
    return safeHtml`
      <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between flex-wrap gap-2">
        <div>
          <div class="flex items-center flex-wrap gap-1.5 mb-0.5">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${catMeta.cls}">${catMeta.label}</span>
            <span class="text-xs font-bold text-sky-600">[農薬・${specLabel}] ${p.regNo} (上限${p.maxUse}回)${ingLabel}</span>
          </div>
          <div class="font-bold text-sm text-[var(--foreground)]">${p.name}</div>
          <div class="text-xs text-[var(--muted-foreground)]">収穫前 ${p.phiDays} 日まで ／ 単価 ${(Number(p.priceYen) || 3000).toLocaleString()}円 ／ ${lowHtml}</div>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap shrink-0">
          <select data-change="updatePesticideRiceCategory" data-arg="${p.id}" title="一般米用 / 限定米用を切替" class="px-2 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-bold">
            <option value="general"${rawHtml(rCat === 'general' ? ' selected' : '')}>🌾 一般米用</option>
            <option value="limited"${rawHtml(rCat === 'limited' ? ' selected' : '')}>⭐ 限定米用</option>
            <option value="both"${rawHtml(rCat === 'both' ? ' selected' : '')}>🔄 共用</option>
          </select>
          <div class="text-right mr-1">
            <div class="text-base font-bold ${st.isLow ? 'text-amber-600' : 'text-[var(--foreground)]'}">残 ${st.totalLabel}</div>
            <div class="text-[11px] text-[var(--muted-foreground)]">(${st.detailLabel})</div>
          </div>
          <button data-action="restockMaterial" data-arg="pest" data-arg2="${p.id}" data-arg3="1" class="px-2 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] text-xs font-bold border border-[var(--border)] hover:opacity-80">
            ＋1${unitBtn}
          </button>
          <button data-action="restockMaterial" data-arg="pest" data-arg2="${p.id}" data-arg3="5" class="px-2 py-1.5 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] text-xs font-bold border border-[var(--border)] hover:opacity-80">
            ＋5${unitBtn}
          </button>
          <button data-action="deleteMaterialMaster" data-arg="pest" data-arg2="${p.id}" class="px-2 py-1.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-600 text-xs font-bold hover:bg-red-500/20" title="農薬を削除">
            🗑️
          </button>
        </div>
      </div>
    `;
  }).join('');

  sList.innerHTML = fertCards + pestCards;
  renderSeedlingManagementPanel_();
}


function toggleQuickAddPanel(panelId, forceOpen) {
  const el = document.getElementById(panelId);
  if (!el) return;
  const open = forceOpen !== undefined ? forceOpen : el.classList.contains('hidden');
  if (open) el.classList.remove('hidden');
  else el.classList.add('hidden');
}

function addNewFieldMaster() {
  const name = document.getElementById('newFieldName').value.trim();
  const lot = document.getElementById('newFieldLot').value.trim() || '地番未設定';
  const area = Math.max(1, Number(document.getElementById('newFieldArea').value || 20));
  const crop = document.getElementById('newFieldCrop').value.trim() || 'コシヒカリ (BL)';
  const group = document.getElementById('newFieldGroup')?.value || 'yama';
  const lat = Number(document.getElementById('newFieldLat')?.value || 37.9212);
  const lng = Number(document.getElementById('newFieldLng')?.value || 139.0482);

  if (!name) {
    showToast('⚠️ 入力確認', '圃場名（通称）を入力してください。');
    return;
  }

  const newId = generateNextId('F', fieldsData.map(f => f.id));
  fieldsData.push({
    id: newId,
    name: name,
    lot: lot,
    group: group,
    area: area,
    crop: crop,
    headingDate: seasonDate_(group === 'yama' ? '08/14' : '08/08'),
    targetTempC: crop.includes('つきあかり') ? 950 : 1000,
    dailyMeanTempC: group === 'yama' ? 23.2 : 25.5,
    harvest: seasonDate_('09/25'),
    stage: '未着手',
    lat: lat,
    lng: lng,
    polygonCoords: pickerDrawVertices.length >= 3 ? [...pickerDrawVertices] : null,
    doneCats: [],
    nPer10a: 0,
    pPer10a: 0,
    kPer10a: 0,
    pestCount: {},
    alerts: [],
    baseline: makeEmptyBaseline()
  });

  document.getElementById('newFieldName').value = '';
  document.getElementById('newFieldLot').value = '';
  if (document.getElementById('newFieldGmapUrl')) document.getElementById('newFieldGmapUrl').value = '';
  pickerDrawVertices = [];
  commitStateChange_();
  showToast(`✅ 新規圃場「${name} (${area}a)」を追加しました`, `GPS座標 (${lat.toFixed(4)}, ${lng.toFixed(4)}) でGoogleマップ航空写真＆GISカルテに即時反映されました。`);
}

function deleteFieldMaster(fieldId) {
  if (fieldsData.length <= 1) {
    showToast('⚠️ 削除不可', '最低1筆の圃場が必要です。');
    return;
  }
  const f = fieldsData.find(item => item.id === fieldId);
  if (!f) return;
  if (!confirm(`圃場「${f.name} (${f.area}a)」をマスタから削除しますか？`)) return;

  fieldsData = fieldsData.filter(item => item.id !== fieldId);
  selectedFieldIds = selectedFieldIds.filter(id => id !== fieldId);
  if (selectedFieldIds.length === 0 && fieldsData[0]) selectedFieldIds = [fieldsData[0].id];
  if (currentInspectedFieldId === fieldId && fieldsData[0]) currentInspectedFieldId = fieldsData[0].id;
  commitStateChange_();
  showToast(`🗑️ 圃場「${f.name}」を削除しました`, '');
}

function addNewFertilizerMaster(source) {
  const isQuick = source === 'quick';
  const nameEl = document.getElementById(isQuick ? 'quickFertName' : 'newFertName');
  const name = (nameEl?.value || '').trim();
  const n = Number(document.getElementById(isQuick ? 'quickFertN' : 'newFertN')?.value || 0);
  const p = Number(document.getElementById(isQuick ? 'quickFertP' : 'newFertP')?.value || 0);
  const k = Number(document.getElementById(isQuick ? 'quickFertK' : 'newFertK')?.value || 0);
  const unitKg = Math.max(1, Number(document.getElementById(isQuick ? 'quickFertUnitKg' : 'newFertUnitKg')?.value || 20));
  const stock = Math.max(0, Number(document.getElementById(isQuick ? 'quickFertStock' : 'newFertStock')?.value || 20));
  const priceYen = Math.max(0, Number(document.getElementById(isQuick ? 'quickFertPrice' : 'newFertPrice')?.value || 2500));

  if (!name) {
    showToast('⚠️ 入力確認', '肥料名称を入力してください。');
    return;
  }

  // 圃場ID(F01...)とのプレフィックス衝突を避けるため新規肥料は FT01... で採番
  const newId = generateNextId('FT', Object.keys(fertilizers));
  fertilizers[newId] = { id: newId, name, unitKg, n, p, k, stock, minStock: 10, priceYen };
  if (nameEl) nameEl.value = '';
  if (isQuick) toggleQuickAddPanel('quickFertForm', false);
  commitStateChange_();
  showToast(`✅ 新規肥料「${name} (N${n}-P${p}-K${k})」を追加しました`, '施肥入力リストおよび在庫・原価計算へ即時反映されました。');
}

function syncPestUnitPlaceholder(source) {
  const isQuick = source === 'quick';
  const formEl = document.getElementById(isQuick ? 'quickPestFormulation' : 'newPestFormulation');
  const labelEl = document.getElementById(isQuick ? 'quickPestUnitSizeLabel' : 'newPestUnitSizeLabel');
  const sizeEl = document.getElementById(isQuick ? 'quickPestUnitSize' : 'newPestUnitSize');
  if (!formEl || !labelEl || !sizeEl) return;
  if (formEl.value === 'granule') {
    labelEl.textContent = '1袋重量 (kg)';
    sizeEl.step = '0.5';
    if (Number(sizeEl.value) >= 50) sizeEl.value = '3';
  } else {
    labelEl.textContent = '1本容量 (mL)';
    sizeEl.step = '50';
    if (Number(sizeEl.value) < 50) sizeEl.value = '500';
  }
}

function addNewPesticideMaster(source) {
  const isQuick = source === 'quick';
  const nameEl = document.getElementById(isQuick ? 'quickPestName' : 'newPestName');
  const regEl = document.getElementById(isQuick ? 'quickPestRegNo' : 'newPestRegNo');
  const ingEl = document.getElementById(isQuick ? 'quickPestIngredient' : 'newPestIngredient');
  const formEl = document.getElementById(isQuick ? 'quickPestFormulation' : 'newPestFormulation');
  const sizeEl = document.getElementById(isQuick ? 'quickPestUnitSize' : 'newPestUnitSize');
  const name = (nameEl?.value || '').trim();
  const regNo = (regEl?.value || '').trim() || '登録番号未設定';
  const activeIngredient = (ingEl?.value || '').trim() || name;
  const formulation = formEl?.value === 'granule' ? 'granule' : 'liquid';
  const rawSize = Number(sizeEl?.value || (formulation === 'granule' ? 3 : 500));
  const maxUse = Math.max(1, Number(document.getElementById(isQuick ? 'quickPestMaxUse' : 'newPestMaxUse')?.value || 2));
  const phiDays = Math.max(1, Number(document.getElementById(isQuick ? 'quickPestPhiDays' : 'newPestPhiDays')?.value || 14));
  const stock = Math.max(0, Number(document.getElementById(isQuick ? 'quickPestStock' : 'newPestStock')?.value || 10));
  const priceYen = Math.max(0, Number(document.getElementById(isQuick ? 'quickPestPrice' : 'newPestPrice')?.value || 3000));
  const riceCategory = document.getElementById(isQuick ? 'quickPestRiceCategory' : 'newPestRiceCategory')?.value || 'general';

  if (!name) {
    showToast('⚠️ 入力確認', '農薬名称を入力してください。');
    return;
  }

  const newId = generateNextId('P', Object.keys(pesticides));
  const newPest = {
    id: newId,
    name,
    regNo,
    activeIngredient,
    formulation,
    riceCategory,
    maxUse,
    phiDays,
    stock,
    priceYen
  };
  if (formulation === 'granule') {
    newPest.unitSizeKg = Math.max(0.1, rawSize);
    newPest.stockKg = Math.round(stock * newPest.unitSizeKg * 10) / 10;
    newPest.unit = `袋(${newPest.unitSizeKg}kg)`;
  } else {
    newPest.unitSizeMl = Math.max(10, rawSize);
    newPest.stockMl = Math.round(stock * newPest.unitSizeMl);
    newPest.unit = `本(${newPest.unitSizeMl}mL)`;
  }
  ensurePesticideInventoryFields_(newPest);
  pesticides[newId] = newPest;
  if (nameEl) nameEl.value = '';
  if (regEl) regEl.value = '';
  if (ingEl) ingEl.value = '';
  if (isQuick) toggleQuickAddPanel('quickPestForm', false);
  commitStateChange_();
  showToast(`✅ 新規農薬「${name}（有効成分: ${activeIngredient}）」を追加しました`, `使用上限${maxUse}回・収穫前${phiDays}日(PHI)の安全基準チェックへ連動しました。`);
}

function addNewMachineMaster(source) {
  const isQuick = source === 'quick';
  const nameEl = document.getElementById(isQuick ? 'quickMachName' : 'newMachName');
  const name = (nameEl?.value || '').trim();
  const cat = document.getElementById(isQuick ? 'quickMachCat' : 'newMachCat')?.value || 'トラクター';
  const currentHour = Math.max(0, Number(document.getElementById(isQuick ? 'quickMachHour' : 'newMachHour')?.value || 0));
  const interval = Math.max(10, Number(document.getElementById(isQuick ? 'quickMachInterval' : 'newMachInterval')?.value || 50));
  const hourlyCostYen = Math.max(0, Number(document.getElementById(isQuick ? 'quickMachCost' : 'newMachCost')?.value || 2500));

  if (!name) {
    showToast('⚠️ 入力確認', '機材・農機具名称を入力してください。');
    return;
  }

  const newId = generateNextId('M', Object.keys(machines));
  const fuelType = document.getElementById(isQuick ? 'quickMachFuelType' : 'newMachFuelType')?.value || '';
  const newMach = {
    id: newId,
    name,
    cat,
    currentHour,
    nextMaint: Math.round((currentHour + interval) * 10) / 10,
    interval,
    hourlyCostYen,
    fuelType
  };
  ensureMachineMaintenanceFields_(newMach);
  machines[newId] = newMach;
  if (nameEl) nameEl.value = '';
  if (isQuick) toggleQuickAddPanel('quickMachineForm', false);
  commitStateChange_();
  showToast(`✅ 新規機材「${name} (${cat})」を追加しました`, `現在 ${currentHour}h ／ 次回点検 ${machines[newId].nextMaint}h でアワーメーター管理へ追加されました。`);
}

function deleteMachineMaster(machId) {
  if (Object.keys(machines).length <= 1) {
    showToast('⚠️ 削除不可', '最低1台の機材マスタが必要です。');
    return;
  }
  const m = machines[machId];
  if (!m) return;
  if (!confirm(`機材「${m.name}」をマスタから削除しますか？`)) return;
  delete machines[machId];
  commitStateChange_();
  showToast(`🗑️ 機材「${m.name}」を削除しました`, '');
}

function deleteMaterialMaster(type, id) {
  const dict = type === 'fert' ? fertilizers : pesticides;
  const label = type === 'fert' ? '肥料' : '農薬';
  if (Object.keys(dict).length <= 1) {
    showToast('⚠️ 削除不可', `最低1銘柄の${label}マスタが必要です。`);
    return;
  }
  const item = dict[id];
  if (!item) return;
  if (!confirm(`${label}「${item.name}」をマスタから削除しますか？`)) return;
  delete dict[id];
  commitStateChange_();
  showToast(`🗑️ ${label}「${item.name}」を削除しました`, '');
}

// =========================================================================
// 農薬カテゴリー（一般米用 / 限定米用 / 共用）＆ 苗生産委託管理
// =========================================================================
function getPestRiceCategoryMeta_(cat) {
  if (cat === 'limited') {
    return { label: '⭐ 限定米用', cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40' };
  }
  if (cat === 'both') {
    return { label: '🔄 一般・限定 共用', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40' };
  }
  return { label: '🌾 一般米用', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40' };
}

function setPestCategoryFilter(cat) {
  UiState.pestCategoryFilter = ['all', 'general', 'limited', 'both'].includes(cat) ? cat : 'all';
  renderResourcesTab();
}

function updatePesticideRiceCategory(pestId, cat) {
  const p = pesticides[pestId];
  if (!p) return;
  p.riceCategory = ['general', 'limited', 'both'].includes(cat) ? cat : 'general';
  commitStateChange_();
  const meta = getPestRiceCategoryMeta_(p.riceCategory);
  showToast(`🏷️ ${p.name} を「${meta.label}」へ変更しました`, '現場入力の農薬カテゴリー絞込へ即時反映されました。');
}

function calcSeedlingSummary_(orders) {
  const list = Array.isArray(orders) ? orders : [];
  let totalBoxes = 0;
  let deliveredBoxes = 0;
  let totalCostYen = 0;
  let generalBoxes = 0;
  let limitedBoxes = 0;
  const byVariety = {};

  list.forEach(o => {
    if (!o) return;
    const ob = Math.max(0, Number(o.orderBoxes) || 0);
    const db = Math.min(ob, Math.max(0, Number(o.deliveredBoxes) || 0));
    const cost = Math.max(0, Number(o.totalCostYen) || Math.round(ob * (Number(o.unitPriceYen) || 0)));
    totalBoxes += ob;
    deliveredBoxes += db;
    totalCostYen += cost;
    if (o.riceCategory === 'limited') limitedBoxes += ob;
    else generalBoxes += ob;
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
    byVariety
  };
}

function addSeedlingOrder() {
  const variety = (document.getElementById('seedlingVarietyInput')?.value || '').trim() || 'コシヒカリ (BL)';
  const riceCategory = document.getElementById('seedlingRiceCatSelect')?.value === 'limited' ? 'limited' : 'general';
  const contractor = (document.getElementById('seedlingContractorInput')?.value || '').trim();
  const orderBoxes = Math.max(1, Math.round(Number(document.getElementById('seedlingBoxesInput')?.value || 0)));
  const unitPriceYen = Math.max(0, Math.round(Number(document.getElementById('seedlingUnitPriceInput')?.value || 0)));
  const seedingDate = document.getElementById('seedlingSeedingDateInput')?.value || '';
  const deliveryDate = document.getElementById('seedlingDeliveryDateInput')?.value || '';
  const memo = (document.getElementById('seedlingMemoInput')?.value || '').trim();

  if (!contractor) {
    showToast('⚠️ 入力確認', '委託先（JA育苗センター・育苗農家名など）を入力してください。');
    return;
  }
  if (!Number.isFinite(orderBoxes) || orderBoxes <= 0) {
    showToast('⚠️ 入力確認', '委託箱数（1以上）を入力してください。');
    return;
  }

  if (!Array.isArray(seedlingOrders)) seedlingOrders = [];
  const totalCostYen = Math.round(orderBoxes * unitPriceYen);
  seedlingOrders.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('SD') : ('SD-' + Date.now()),
    variety,
    riceCategory,
    contractor,
    orderBoxes,
    deliveredBoxes: 0,
    unitPriceYen,
    totalCostYen,
    seedingDate: seedingDate ? dateKey_(seedingDate) : '',
    deliveryDate: deliveryDate ? dateKey_(deliveryDate) : '',
    status: 'ordered',
    targetAreaA: Math.round((orderBoxes / 20) * 10), // 20箱/10a 換算目安
    memo
  });

  commitStateChange_();
  showToast(`🌱 苗生産委託を登録しました（${variety} ${orderBoxes}箱）`, `委託先: ${contractor} ／ 委託費目安 ¥${totalCostYen.toLocaleString()}`);
}

function updateSeedlingOrderStatus(orderId, nextStatus) {
  const o = (seedlingOrders || []).find(item => item.id === orderId);
  if (!o) return;
  o.status = nextStatus;
  if (nextStatus === 'delivered') {
    o.deliveredBoxes = Number(o.orderBoxes) || 0;
  }
  commitStateChange_();
  const labels = { ordered: '発注済', growing: '育苗中', delivered: '納品完了' };
  showToast(`🌱 苗委託ステータスを更新しました`, `${o.variety} (${o.contractor}) → ${labels[nextStatus] || nextStatus}`);
}

function receiveSeedlingBoxes(orderId, addBoxes) {
  const o = (seedlingOrders || []).find(item => item.id === orderId);
  if (!o) return;
  const maxB = Number(o.orderBoxes) || 0;
  const nextB = Math.min(maxB, (Number(o.deliveredBoxes) || 0) + Math.max(1, Number(addBoxes) || 10));
  o.deliveredBoxes = nextB;
  if (nextB >= maxB && maxB > 0) {
    o.status = 'delivered';
  } else if (o.status === 'ordered') {
    o.status = 'growing';
  }
  commitStateChange_();
  showToast(`📦 苗を受領しました（${o.deliveredBoxes} / ${maxB}箱）`, `${o.variety} (${o.contractor})`);
}

function deleteSeedlingOrder(orderId) {
  if (!Array.isArray(seedlingOrders)) return;
  seedlingOrders = seedlingOrders.filter(o => o.id !== orderId);
  commitStateChange_();
  showToast('🗑️ 苗生産委託データを削除しました', '');
}

function setSeedlingStatusFilter(status) {
  UiState.seedlingStatusFilter = status || 'ALL';
  renderResourcesTab();
}

function renderSeedlingManagementPanel_() {
  const host = document.getElementById('seedlingManagementPanel');
  if (!host) return;
  const filterStatus = UiState.seedlingStatusFilter || 'ALL';
  const summary = calcSeedlingSummary_(seedlingOrders);
  const defaultSeeding = typeof seasonDate_ === 'function' ? seasonDate_('04/05', '-') : '';
  const defaultDelivery = typeof seasonDate_ === 'function' ? seasonDate_('05/03', '-') : '';

  const statusMeta = (st) => {
    if (st === 'delivered') return { label: '✅ 納品完了', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40' };
    if (st === 'growing') return { label: '🌱 育苗中', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40' };
    return { label: '📝 発注済', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40' };
  };

  const filtered = (seedlingOrders || []).filter(o => filterStatus === 'ALL' || o.status === filterStatus);
  const rowsHtml = filtered.length > 0
    ? filtered.map(o => {
        const sm = statusMeta(o.status);
        const cm = getPestRiceCategoryMeta_(o.riceCategory || 'general');
        const pct = o.orderBoxes > 0 ? Math.min(100, Math.round(((o.deliveredBoxes || 0) / o.orderBoxes) * 100)) : 0;
        const remain = Math.max(0, (o.orderBoxes || 0) - (o.deliveredBoxes || 0));
        return safeHtml`
          <div class="p-3 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2">
            <div class="flex items-center justify-between flex-wrap gap-1.5">
              <div class="flex items-center flex-wrap gap-1.5">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${sm.cls}">${sm.label}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${cm.cls}">${cm.label}</span>
                <span class="font-bold text-[var(--foreground)]">${o.variety}</span>
                <span class="text-[var(--muted-foreground)]">（委託先: ${o.contractor}）</span>
              </div>
              <div class="font-bold text-[var(--foreground)]">¥${Number(o.totalCostYen || 0).toLocaleString()}</div>
            </div>
            <div class="flex items-center justify-between text-[11px] text-[var(--muted-foreground)] flex-wrap gap-1">
              <span>納品進捗: <strong class="text-[var(--foreground)]">${o.deliveredBoxes || 0} / ${o.orderBoxes}箱</strong>（残 ${remain}箱・目安約${o.targetAreaA || Math.round((o.orderBoxes / 20) * 10)}a）</span>
              <span>${o.seedingDate ? `播種:${o.seedingDate}` : ''} ${o.deliveryDate ? `／ 納品予定:${o.deliveryDate}` : ''}</span>
            </div>
            <div class="w-full h-2 rounded-full bg-[var(--secondary)] overflow-hidden">
              <div class="h-full ${o.status === 'delivered' ? 'bg-emerald-500' : 'bg-sky-500'} rounded-full" style="width: ${pct}%"></div>
            </div>
            ${rawHtml(o.memo ? safeHtml`<div class="text-[11px] text-[var(--muted-foreground)]">📝 ${o.memo}</div>` : '')}
            <div class="flex items-center justify-end gap-1.5 flex-wrap pt-1">
              ${rawHtml(o.status === 'ordered' ? safeHtml`<button type="button" data-action="updateSeedlingOrderStatus" data-arg="${o.id}" data-arg2="growing" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold">🌱 育苗中へ</button>` : '')}
              ${rawHtml(o.status !== 'delivered' ? safeHtml`<button type="button" data-action="receiveSeedlingBoxes" data-arg="${o.id}" data-arg2="10" class="px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] text-[11px] font-bold hover:opacity-80">＋10箱受領</button>` : '')}
              ${rawHtml(o.status !== 'delivered' ? safeHtml`<button type="button" data-action="updateSeedlingOrderStatus" data-arg="${o.id}" data-arg2="delivered" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">✅ 全数納品完了</button>` : '')}
              <button type="button" data-action="deleteSeedlingOrder" data-arg="${o.id}" class="px-2 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 text-[11px] font-bold">🗑️</button>
            </div>
          </div>
        `;
      }).join('')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">苗生産委託の登録はまだありません。下のフォームからJA育苗センターや委託農家への発注箱数を管理できます。</div>';

  const fBtn = (st, label) => {
    const active = filterStatus === st ? 'bg-emerald-600 text-white' : 'bg-[var(--secondary)] text-[var(--secondary-foreground)]';
    return `<button type="button" data-action="setSeedlingStatusFilter" data-arg="${st}" class="px-2.5 py-1 rounded-lg text-[11px] font-bold ${active}">${label}</button>`;
  };

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">🌱 苗生産委託管理（育苗発注・納品進捗・委託費）</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">一般米・限定米ごとの委託箱数、播種/納品予定、分納受領と総委託費を一元管理します。</p>
      </div>
      <div class="text-right">
        <div class="text-xs font-bold text-emerald-700 dark:text-emerald-300">総委託費: ¥${summary.totalCostYen.toLocaleString()}</div>
        <div class="text-[11px] text-[var(--muted-foreground)]">納品済 ${summary.deliveredBoxes} / ${summary.totalBoxes}箱 (${summary.progressPct}%)</div>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
      <div class="flex flex-wrap gap-1.5 text-[11px]">
        <span class="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">🌾 一般米: ${summary.generalBoxes}箱</span>
        <span class="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-700 dark:text-purple-300 font-bold">⭐ 限定米: ${summary.limitedBoxes}箱</span>
        <span class="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">📦 未納品残: ${summary.remainingBoxes}箱</span>
      </div>
      <div class="flex items-center gap-1 flex-wrap">
        ${rawHtml(fBtn('ALL', 'すべて'))}
        ${rawHtml(fBtn('ordered', '発注済'))}
        ${rawHtml(fBtn('growing', '育苗中'))}
        ${rawHtml(fBtn('delivered', '納品完了'))}
      </div>
    </div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="font-bold text-[var(--foreground)]">➕ 苗生産委託を新規登録</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div>
          <label class="block font-bold mb-1">品種</label>
          <input type="text" id="seedlingVarietyInput" value="コシヒカリ (BL)" placeholder="例: コシヒカリ / つきあかり" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">区分（一般/限定）</label>
          <select id="seedlingRiceCatSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            <option value="general">🌾 一般米用</option>
            <option value="limited">⭐ 限定米用</option>
          </select>
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label class="block font-bold mb-1">委託先（育苗センター等）</label>
          <input type="text" id="seedlingContractorInput" placeholder="例: JA育苗センター / 〇〇育苗組合" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">委託箱数 (箱)</label>
          <input type="number" id="seedlingBoxesInput" value="100" min="1" step="10" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">単価 (円/箱)</label>
          <input type="number" id="seedlingUnitPriceInput" value="750" min="0" step="10" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">播種予定日</label>
          <input type="date" id="seedlingSeedingDateInput" value="${defaultSeeding}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">納品・田植予定日</label>
          <input type="date" id="seedlingDeliveryDateInput" value="${defaultDelivery}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2">
          <label class="block font-bold mb-1">備考（密苗・稚苗・箱施薬剤など）</label>
          <input type="text" id="seedlingMemoInput" placeholder="例: 密苗300g播き、箱施用剤あり" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
      </div>
      <button type="button" data-action="addSeedlingOrder" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition">
        ＋ 苗生産委託を登録する
      </button>
    </div>

    <div class="space-y-2 max-h-72 overflow-y-auto pr-1">${rawHtml(rowsHtml)}</div>
  `;
}

registerActionHandlers({
  completeMachinePartReplacement: (el) => completeMachinePartReplacement(el.dataset.arg, el.dataset.arg2),
  addMachinePartRule: (el) => addMachinePartRule(el.dataset.arg),
  deleteMachinePartRule: (el) => deleteMachinePartRule(el.dataset.arg, el.dataset.arg2),
  addFuelLogRecord: () => addFuelLogRecord(),
  deleteFuelLogRecord: (el) => deleteFuelLogRecord(el.dataset.arg),
  syncFuelFormDefaultsForMachine: (el) => syncFuelFormDefaultsForMachine(el.value),
  addRepairLogRecord: () => addRepairLogRecord(),
  deleteRepairLogRecord: (el) => deleteRepairLogRecord(el.dataset.arg),
  syncRepairFormDefaultsForMachine: (el) => syncRepairFormDefaultsForMachine(el.value),
  setRepairFilterMachine: (el) => setRepairFilterMachine(el.value),
  setInputPestCategoryFilter: (el) => setInputPestCategoryFilter(el.dataset.arg),
  setPestCategoryFilter: (el) => setPestCategoryFilter(el.dataset.arg),
  updatePesticideRiceCategory: (el) => updatePesticideRiceCategory(el.dataset.arg, el.value),
  addSeedlingOrder: () => addSeedlingOrder(),
  updateSeedlingOrderStatus: (el) => updateSeedlingOrderStatus(el.dataset.arg, el.dataset.arg2),
  receiveSeedlingBoxes: (el) => receiveSeedlingBoxes(el.dataset.arg, Number(el.dataset.arg2)),
  deleteSeedlingOrder: (el) => deleteSeedlingOrder(el.dataset.arg),
  setSeedlingStatusFilter: (el) => setSeedlingStatusFilter(el.dataset.arg)
});

