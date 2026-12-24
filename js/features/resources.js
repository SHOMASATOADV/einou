// Feature: Machine Hours, Wear Parts, Fuel & Repair Ops, Material Inventory & Master CRUD (Domain: js/domain/resourceAnalytics.js, Seedlings: js/features/seedlingOps.js)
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

const STANDARD_REPAIR_PART_PRESETS_ = [
  'Vベルト',
  'プーリー（テンション・駆動）',
  '刈刃・ナイフ',
  'エンジンオイル・フィルタ',
  'キャブレター・燃料系',
  'タイヤ・クローラ',
  '電装・バッテリー',
  'その他修理'
];

function resolveSelectedMachine_(selectId) {
  const machineArr = Object.values(machines || {});
  const prevMachId = document.getElementById(selectId)?.value || '';
  const selectedMach = (prevMachId && machines[prevMachId]) ? machines[prevMachId] : (machineArr[0] || null);
  return { machineArr, selectedMach };
}

function buildMachineSelectOptions_(machineArr, selectedMach) {
  if (!machineArr || machineArr.length === 0) {
    return '<option value="">（先に機材を登録してください）</option>';
  }
  return machineArr.map(m => safeHtml`<option value="${m.id}"${rawHtml(selectedMach && m.id === selectedMach.id ? ' selected' : '')}>${m.name} (${roundHour1_(m.currentHour).toFixed(1)}h)</option>`).join('');
}

function buildRepairPartSelectOptions_(machine, currentVal = '') {
  const seen = new Set();
  const names = [];
  if (machine && Array.isArray(machine.parts)) {
    machine.parts.forEach(p => {
      if (p && p.name && !seen.has(p.name)) {
        seen.add(p.name);
        names.push(p.name);
      }
    });
  }
  STANDARD_REPAIR_PART_PRESETS_.forEach(n => {
    if (!seen.has(n)) {
      seen.add(n);
      names.push(n);
    }
  });
  return names.map(n => safeHtml`<option value="${n}"${rawHtml(currentVal === n ? ' selected' : '')}>${n}</option>`).join('');
}

function addFuelLogRecord() {
  const machId = document.getElementById('fuelMachSelect')?.value || '';
  const dateRaw = document.getElementById('fuelDateInput')?.value || (typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '');
  const fuelType = document.getElementById('fuelTypeSelect')?.value || '軽油';
  const costYen = Math.round(Number(document.getElementById('fuelCostInput')?.value || 0));
  const memo = (document.getElementById('fuelMemoInput')?.value || '').trim();

  if (!Number.isFinite(costYen) || costYen <= 0) {
    showToast('⚠️ 購入価格を入力してください', '1円以上の購入価格を入力してください。');
    return;
  }

  const m = (machId && machines[machId]) ? machines[machId] : null;
  const normDate = dateKey_(dateRaw);

  if (!Array.isArray(fuelLogs)) fuelLogs = [];
  fuelLogs.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('FL') : ('FL-' + Date.now()),
    date: normDate,
    machineId: m ? machId : '',
    machineName: m ? m.name : '共通購入',
    fuelType,
    liters: 0,
    unitPriceYen: 0,
    costYen,
    hourAtFuel: m ? roundHour1_(m.currentHour) : 0,
    hourSynced: false,
    memo
  });

  if (document.getElementById('fuelCostInput')) document.getElementById('fuelCostInput').value = '';
  if (document.getElementById('fuelMemoInput')) document.getElementById('fuelMemoInput').value = '';
  commitStateChange_();
  showToast(
    `⛽ ${fuelType} の購入（¥${costYen.toLocaleString()}）を記録しました`,
    `購入日: ${normDate}${m ? ` ／ 対象機材: ${m.name}` : ' ／ 共通購入'}`
  );
}

function deleteFuelLogRecord(logId) {
  if (!Array.isArray(fuelLogs)) return;
  const target = fuelLogs.find(l => l && l.id === logId);
  fuelLogs = fuelLogs.filter(l => l.id !== logId);
  const mach = target && machines[target.machineId];
  const rb = mach ? rollbackMachineMeterReading_(mach, target, fuelLogs, repairLogs) : { rolledBack: false };
  commitStateChange_();
  showToast(
    '🗑️ 燃料記録を削除しました',
    rb.rolledBack ? `${mach.name} のアワーを ${rb.prevHour.toFixed(1)}h → ${rb.nextHour.toFixed(1)}h へ復元しました。` : ''
  );
}

function syncFuelFormDefaultsForMachine(machId) {
  const m = machines[machId];
  if (!m) return;
  ensureMachineMaintenanceFields_(m);
  const typeEl = document.getElementById('fuelTypeSelect');
  if (typeEl && m.fuelType) typeEl.value = m.fuelType;
  const hourEl = document.getElementById('fuelHourInput');
  if (hourEl) hourEl.value = roundHour1_(m.currentHour).toFixed(1);
  const hintEl = document.getElementById('fuelCurrentHourHint');
  if (hintEl) hintEl.textContent = `現在 ${roundHour1_(m.currentHour).toFixed(1)}h`;
}

function syncRepairFormDefaultsForMachine(machId) {
  const m = machines[machId];
  if (!m) return;
  ensureMachineMaintenanceFields_(m);
  const hourEl = document.getElementById('repairHourInput');
  if (hourEl) hourEl.value = roundHour1_(m.currentHour).toFixed(1);
  const hintEl = document.getElementById('repairCurrentHourHint');
  if (hintEl) hintEl.textContent = `現在 ${roundHour1_(m.currentHour).toFixed(1)}h`;
  const partEl = document.getElementById('repairPartSelect');
  if (partEl) {
    partEl.innerHTML = buildRepairPartSelectOptions_(m, partEl.value);
  }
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
  const hourInputVal = document.getElementById('repairHourInput')?.value;
  const syncCheckEl = document.getElementById('repairSyncHourCheck');
  const allowForwardSync = syncCheckEl ? syncCheckEl.checked : true;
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
  const hourAtRepair = (hourInputVal !== undefined && hourInputVal !== '' && Number.isFinite(Number(hourInputVal)))
    ? roundHour1_(hourInputVal)
    : roundHour1_(m.currentHour);

  const syncRes = applyMachineMeterReading_(m, hourAtRepair, { allowForwardSync });

  if (!Array.isArray(repairLogs)) repairLogs = [];
  repairLogs.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('RP') : ('RP-' + Date.now()),
    date: normalizedDate,
    machineId: machId,
    machineName: m.name,
    partName,
    hourAtRepair,
    hourSynced: syncRes.updated,
    prevMachineHour: syncRes.prevHour,
    costYen: Math.round(costYen),
    vendor,
    memo
  });

  // 同名の消耗部品目安があれば最終交換アワー・日付を履歴から一貫同期
  reconcileMachinePartsFromRepairLogs_(m, repairLogs, partName);

  commitStateChange_();
  const syncMsg = syncRes.updated
    ? ` ／ 機械アワー連動: ${syncRes.prevHour.toFixed(1)}h → ${syncRes.nextHour.toFixed(1)}h (+${syncRes.delta.toFixed(1)}h)`
    : '';
  showToast(
    `🛠️ ${m.name}「${partName}」の修理・交換履歴を保存しました`,
    `費用 ¥${Math.round(costYen).toLocaleString()} ／ 修理スパン分析を更新しました。${syncMsg}`
  );
}

function deleteRepairLogRecord(logId) {
  if (!Array.isArray(repairLogs)) return;
  const target = repairLogs.find(l => l && l.id === logId);
  repairLogs = repairLogs.filter(l => l.id !== logId);
  const mach = target && machines[target.machineId];
  const rb = mach ? rollbackMachineMeterReading_(mach, target, fuelLogs, repairLogs) : { rolledBack: false };
  if (mach && target) {
    reconcileMachinePartsFromRepairLogs_(mach, repairLogs, target.partName);
  }
  commitStateChange_();
  showToast(
    '🗑️ 修理履歴を削除しました',
    rb.rolledBack ? `${mach.name} のアワーを ${rb.prevHour.toFixed(1)}h → ${rb.nextHour.toFixed(1)}h へ復元しました。` : ''
  );
}

// 資材入庫・消耗資材・育苗資材・肥料/農薬CRUDは js/features/materialOps.js へ分離済

function renderFuelManagementPanel_() {
  const host = document.getElementById('fuelManagementPanel');
  if (!host) return;
  const { machineArr, selectedMach } = resolveSelectedMachine_('fuelMachSelect');
  const summary = calcTotalFuelSummary_(fuelLogs);
  const todayIso = typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '';
  const defaultFuel = selectedMach ? (ensureMachineMaintenanceFields_(selectedMach).fuelType || '軽油') : '軽油';

  const costByType = {};
  (fuelLogs || []).forEach(l => {
    if (!l) return;
    const ft = l.fuelType === '充電(kWh)' ? '電気' : (l.fuelType || '軽油');
    costByType[ft] = (costByType[ft] || 0) + (Number(l.costYen) || 0);
  });

  const typeChips = Object.keys(costByType).length > 0
    ? Object.entries(costByType).map(([k, v]) => safeHtml`
        <span class="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold">
          ⛽ ${k}: ¥${Math.round(v).toLocaleString()}
        </span>
      `).join('')
    : '<span class="text-xs text-[var(--muted-foreground)]">まだ燃料購入記録がありません</span>';

  const curMachVal = document.getElementById('fuelMachSelect')?.value || '';
  const machOpts = `<option value="">共通購入（機材指定なし）</option>` +
    machineArr.map(m => safeHtml`<option value="${m.id}"${rawHtml(m.id === curMachVal ? ' selected' : '')}>${m.name}</option>`).join('');

  const fuelTypes = ['軽油', 'ガソリン', '混合油', '灯油', '電気'];
  const fuelTypeOpts = fuelTypes.map(ft => safeHtml`<option value="${ft}"${rawHtml(ft === defaultFuel ? ' selected' : '')}>${ft}</option>`).join('');

  const sortedFuelLogs = [...(fuelLogs || [])]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const fuelLimit = Math.max(12, Number(UiState.fuelLogLimit) || 12);
  const recentLogs = sortedFuelLogs.slice(0, fuelLimit);
  const fuelRemain = Math.max(0, sortedFuelLogs.length - recentLogs.length);

  const logRows = recentLogs.length > 0
    ? recentLogs.map(l => {
        const mName = l.machineId ? (machines[l.machineId]?.name || l.machineName || l.machineId) : (l.machineName || '共通購入');
        const ftLabel = l.fuelType === '充電(kWh)' ? '電気' : (l.fuelType || '軽油');
        const unit = (l.fuelType === '電気' || l.fuelType === '充電(kWh)') ? 'kWh' : 'L';
        const legacyQty = Number(l.liters) > 0 ? `（旧記録: ${Number(l.liters).toFixed(1)}${unit}）` : '';
        return safeHtml`
          <div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold text-[var(--foreground)] truncate">
                📅 ${typeof formatJapaneseDate_ === 'function' ? formatJapaneseDate_(l.date, true) : l.date}
                <span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">${ftLabel}</span>
                <span class="ml-1.5 text-amber-700 dark:text-amber-300">¥${Number(l.costYen || 0).toLocaleString()}</span>
              </div>
              <div class="text-[11px] text-[var(--muted-foreground)]">
                🚜 ${mName}${legacyQty}${l.memo ? ` ／ ${l.memo}` : ''}
              </div>
            </div>
            <button type="button" data-action="deleteFuelLogRecord" data-arg="${l.id}" class="px-2 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 text-[11px] font-bold shrink-0">🗑️</button>
          </div>
        `;
      }).join('') + (fuelRemain > 0 ? `<button type="button" data-action="loadMoreFuelLogs" class="w-full py-2 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] text-xs font-bold hover:opacity-80">▼ もっと見る（残り ${fuelRemain}件）</button>` : '')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">燃料の購入履歴はまだありません。</div>';

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">⛽ 燃料購入管理（購入日・購入価格）</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">燃料を買った日付と購入価格を記録し、累計燃料費および経営原価へ自動集計します。</p>
      </div>
      <div class="text-right">
        <div class="text-xs font-bold text-amber-700 dark:text-amber-300">累計購入費: ¥${summary.totalCostYen.toLocaleString()}</div>
        <div class="text-[11px] text-[var(--muted-foreground)]">記録 ${summary.count}件</div>
      </div>
    </div>
    <div class="flex flex-wrap gap-1.5 mb-3">${rawHtml(typeChips)}</div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div>
          <label class="block font-bold mb-1">買った日付（購入日）</label>
          <input type="date" lang="ja-JP" id="fuelDateInput" value="${todayIso}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">購入価格 (円)</label>
          <input type="number" step="10" min="1" id="fuelCostInput" placeholder="例: 3200" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">燃料種別</label>
          <select id="fuelTypeSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            ${rawHtml(fuelTypeOpts)}
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">対象機材（任意）</label>
          <select id="fuelMachSelect" data-change="syncFuelFormDefaultsForMachine" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            ${rawHtml(machOpts)}
          </select>
        </div>
      </div>
      <div class="flex gap-2">
        <input type="text" id="fuelMemoInput" placeholder="メモ（任意：JAスタンド・携行缶・レシート番号など）" class="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        <button type="button" data-action="addFuelLogRecord" class="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 transition">
          ＋ 購入を記録
        </button>
      </div>
    </div>

    <div class="space-y-1.5 max-h-52 overflow-y-auto pr-1">${rawHtml(logRows)}</div>
  `;
}

function renderRepairHistoryPanel_() {
  const host = document.getElementById('repairHistoryPanel');
  if (!host) return;
  const { machineArr, selectedMach } = resolveSelectedMachine_('repairMachSelect');
  const prevPartVal = document.getElementById('repairPartSelect')?.value || '';
  const filterId = UiState.repairFilterMachineId || 'ALL';
  const todayIso = typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : '';
  const defaultHour = selectedMach ? roundHour1_(selectedMach.currentHour).toFixed(1) : '0.0';

  const filterOpts = [
    `<option value="ALL"${filterId === 'ALL' ? ' selected' : ''}>全機材を表示</option>`,
    ...machineArr.map(m => safeHtml`<option value="${m.id}"${rawHtml(filterId === m.id ? ' selected' : '')}>${m.name}</option>`)
  ].join('');

  const machOpts = buildMachineSelectOptions_(machineArr, selectedMach);
  const partOpts = buildRepairPartSelectOptions_(selectedMach, prevPartVal);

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

  // 個別履歴（ドメイン層で前回からの間隔を計算）
  const enriched = enrichRepairLogsWithIntervals_(repairLogs, filterId);

  const repairLimit = Math.max(20, Number(UiState.repairLogLimit) || 20);
  const repairRemain = Math.max(0, enriched.length - repairLimit);
  const historyRows = enriched.length > 0
    ? enriched.slice(0, repairLimit).map(l => {
        const mName = machines[l.machineId]?.name || l.machineName || l.machineId;
        const syncBadge = l.hourSynced
          ? safeHtml`<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">🔄 メーター連動</span>`
          : '';
        return safeHtml`
          <div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold text-[var(--foreground)] flex items-center flex-wrap gap-1.5">
                <span>${l.date}</span>
                <span>${mName}</span>
                <span class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px]">${l.partName}</span>
                ${rawHtml(syncBadge)}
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
      }).join('') + (repairRemain > 0 ? `<button type="button" data-action="loadMoreRepairLogs" class="w-full py-2 rounded-xl bg-[var(--secondary)] text-[var(--secondary-foreground)] text-xs font-bold hover:opacity-80">▼ もっと見る（残り ${repairRemain}件）</button>` : '')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">過去の修理・交換履歴はまだありません。</div>';

  host.innerHTML = safeHtml`
      <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">🛠️ 点検修理・部品交換履歴 ＆ 点検修理スパン分析</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">点検修理・交換を記録すると機械アワー・消耗部品目安・平均点検修理スパンが自動連動します。</p>
      </div>
      <select id="repairFilterMachSelect" data-change="setRepairFilterMachine" class="px-2.5 py-1.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-bold">
        ${rawHtml(filterOpts)}
      </select>
    </div>

    <div class="space-y-2 mb-3">${rawHtml(breakdownHtml)}</div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="font-bold text-[var(--foreground)]">➕ 点検修理・部品交換を記録</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div>
          <label class="block font-bold mb-1">点検修理日</label>
          <input type="date" lang="ja-JP" id="repairDateInput" value="${todayIso}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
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
            ${rawHtml(partOpts)}
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">自由入力部位（任意）</label>
          <input type="text" id="repairPartCustomInput" placeholder="例: ワイヤー、ベアリング" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="flex items-center justify-between font-bold mb-1">
            <span>発生時アワー (h)</span>
            <span id="repairCurrentHourHint" class="text-[10px] font-semibold text-emerald-600">現在 ${defaultHour}h</span>
          </label>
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
        <div class="col-span-2 sm:col-span-3">
          <label class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted-foreground)] cursor-pointer select-none">
            <input type="checkbox" id="repairSyncHourCheck" checked class="rounded border-[var(--border)] text-indigo-600">
            <span>🔄 発生時アワーが現在値を超えたら機械メーターを自動更新</span>
          </label>
        </div>
      </div>
      <div class="flex gap-2">
        <input type="text" id="repairMemoInput" placeholder="症状・交換内容メモ（例: ベルトひび割れ、プーリー異音）" class="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        <button type="button" data-action="addRepairLogRecord" class="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shrink-0 transition">
          ＋ 点検修理履歴を保存
        </button>
      </div>
    </div>

    <div class="space-y-1.5 max-h-64 overflow-y-auto pr-1">${rawHtml(historyRows)}</div>
  `;
}

function renderResourcesTab() {
  renderMachineCategorySelects_();
  const mList = document.getElementById('machineCardList');
  const curSubTab = UiState.resourceSubTab || 'all';
  const allMachValues = Object.values(machines || {});
  const machValues = curSubTab === 'other'
    ? allMachValues.filter(m => (m.cat || 'その他') === 'その他')
    : (curSubTab === 'machines' ? allMachValues.filter(m => (m.cat || '') !== 'その他') : allMachValues);
  if (machValues.length === 0) {
    mList.innerHTML = curSubTab === 'other'
      ? '<div class="p-4 rounded-2xl bg-[var(--background)] border border-dashed border-[var(--border)] text-xs text-[var(--muted-foreground)] text-center">分類「その他」に登録された農機具はまだありません。右上の「＋ 新規機材を追加」から分類「その他」を選んで登録できます。</div>'
      : '<div class="p-4 rounded-2xl bg-[var(--background)] border border-dashed border-[var(--border)] text-xs text-[var(--muted-foreground)] text-center">まだ機材が登録されていません。右上の「＋ 新規機材を追加」からトラクターや草刈り機を登録してください。</div>';
  } else {
    const { fuelByMach, repairByMach } = buildMachineLogIndex_(fuelLogs, repairLogs);
    mList.innerHTML = machValues.map(m => {
      ensureMachineMaintenanceFields_(m);
      const remain = Math.round((m.nextMaint - m.currentHour) * 10) / 10;
      const pct = Math.min(100, Math.max(0, Math.round((m.currentHour / (m.nextMaint || 1)) * 100)));
      const isWarn = remain <= 10;
      const badge = isWarn
        ? safeHtml`<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-600 border border-amber-500/40">⚠️ 要点検（残り ${remain}h）</span>`
        : safeHtml`<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600">正常（次回まで ${remain}h）</span>`;

      const fuelStats = calcMachineFuelStats_(m.id, fuelByMach.get(m.id) || []);
      const fuelUnit = (m.fuelType === '電気' || m.fuelType === '充電(kWh)') ? 'kWh' : 'L';
      const fuelBadge = fuelStats.count > 0
        ? `⛽ ${m.fuelType}: 累計 ${fuelStats.totalLiters.toFixed(1)}${fuelUnit}（¥${fuelStats.totalCostYen.toLocaleString()}${fuelStats.avgLitersPerHour !== null ? ` / 燃費 ${fuelStats.avgLitersPerHour}${fuelUnit}/h` : ''}）`
        : `⛽ 燃料: ${m.fuelType}（未記録）`;

      const repStats = calcRepairSpanStats_(m.id, repairByMach.get(m.id) || []);
      const repBadge = repStats.count > 0
        ? `🛠️ 点検修理 ${repStats.count}件${repStats.avgDaysSpan !== null ? `（平均 ${repStats.avgDaysSpan}日${repStats.avgHoursSpan !== null ? ` / ${repStats.avgHoursSpan}h` : ''}ごと）` : `（最終: ${repStats.lastDate}）`}`
        : '🛠️ 点検修理履歴なし';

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

      const purchaseBits = [];
      if (m.purchaseDate) purchaseBits.push(`📅 購入日: ${typeof formatJapaneseDate_ === 'function' ? formatJapaneseDate_(m.purchaseDate, false) : m.purchaseDate}`);
      if (Number(m.purchasePriceYen) > 0) purchaseBits.push(`💴 購入価格: ¥${Number(m.purchasePriceYen).toLocaleString()}`);
      const purchaseBadgeHtml = purchaseBits.length > 0
        ? rawHtml(safeHtml`<span class="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">${purchaseBits.join(' ／ ')}</span>`)
        : '';

      return safeHtml`
        <div class="p-4 rounded-2xl bg-[var(--background)] border border-[var(--border)] space-y-2.5">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <span class="text-[11px] font-bold text-emerald-600">[${m.cat || '農機具'}] 使用燃料: ${m.fuelType === '充電(kWh)' ? '電気' : (m.fuelType || '軽油')}</span>
              <div class="font-bold text-sm text-[var(--foreground)]">${m.name}</div>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              ${rawHtml(badge)}
              <button type="button" data-action="openMachineEditModal" data-arg="${m.id}" class="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 transition">
                ✏️ 編集
              </button>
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
            ${purchaseBadgeHtml}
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
    const pestPurposeFilter = UiState.pestPurposeFilter || 'all';
    const pBtnCls = (k) => (pestPurposeFilter === k
      ? 'bg-sky-600 text-white'
      : 'bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80');
    pestCatBar.innerHTML = safeHtml`
      <div class="w-full flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="text-xs font-bold text-[var(--muted-foreground)]">🏷️ 米区分:</span>
          <button type="button" data-action="setPestCategoryFilter" data-arg="all" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('all')}">すべて (${pestAll.length})</button>
          <button type="button" data-action="setPestCategoryFilter" data-arg="general" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('general')}">🌾 一般米用 (${cntGen})</button>
          <button type="button" data-action="setPestCategoryFilter" data-arg="limited" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('limited')}">⭐ 限定米用 (${cntLim})</button>
          <button type="button" data-action="setPestCategoryFilter" data-arg="both" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${btnCls('both')}">🔄 共用 (${cntBoth})</button>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="text-xs font-bold text-[var(--muted-foreground)]">🛡️ 用途分類:</span>
          <button type="button" data-action="setPestPurposeFilter" data-arg="all" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${pBtnCls('all')}">全用途</button>
          <button type="button" data-action="setPestPurposeFilter" data-arg="殺虫剤・カメムシ" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${pBtnCls('殺虫剤・カメムシ')}">🪲 殺虫剤・カメムシ</button>
          <button type="button" data-action="setPestPurposeFilter" data-arg="殺菌剤" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${pBtnCls('殺菌剤')}">🦠 殺菌剤</button>
          <button type="button" data-action="setPestPurposeFilter" data-arg="除草剤" class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${pBtnCls('除草剤')}">🌿 除草剤（別枠）</button>
        </div>
      </div>
    `;
  }

  const sList = document.getElementById('materialStockList');
  const fertCards = Object.values(fertilizers).map(f => {
    const isLow = f.stock <= f.minStock;
    const fCatBadge = f.fertCategory
      ? rawHtml(safeHtml`<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 mr-1">${f.fertCategory}</span>`)
      : '';
    return safeHtml`
      <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2">
        <div>
          <div class="flex items-center flex-wrap gap-1 mb-0.5">
            ${fCatBadge}
            <span class="text-xs font-bold text-emerald-600">[肥料] N${f.n}-P${f.p}-K${f.k} (${f.unitKg || 20}kg/袋・${(Number(f.priceYen) || 2500).toLocaleString()}円)</span>
          </div>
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

  const pestPurposeFilterVal = UiState.pestPurposeFilter || 'all';
  const filteredPests = Object.values(pesticides).filter(p => {
    const c = p.riceCategory || 'general';
    if (pestCatFilter !== 'all' && c !== pestCatFilter) return false;
    if (pestPurposeFilterVal !== 'all' && (p.pestPurpose || '') !== pestPurposeFilterVal) return false;
    return true;
  });

  const pestCards = filteredPests.map(p => {
    const st = formatPesticideStock_(p);
    const ingLabel = p.activeIngredient ? ` ／ 有効成分: ${p.activeIngredient}` : '';
    const specLabel = p.formulation === 'granule' ? `粒剤・粉剤 (${p.unitSizeKg}kg/袋)` : `液剤 (${p.unitSizeMl}mL/本)`;
    const unitBtn = p.formulation === 'granule' ? '袋' : '本';
    const lowHtml = st.isLow ? rawHtml('<span class="text-amber-600 font-bold">⚠️ 在庫少（2本・袋未満）</span>') : '在庫十分';
    const rCat = p.riceCategory || 'general';
    const catMeta = getPestRiceCategoryMeta_(rCat);
    const purposeBadge = p.pestPurpose
      ? rawHtml(safeHtml`<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${p.pestPurpose === '除草剤' ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30' : 'bg-sky-500/15 text-sky-700 border-sky-500/30'} border">${p.pestPurpose}</span>`)
      : '';
    return safeHtml`
      <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between flex-wrap gap-2">
        <div>
          <div class="flex items-center flex-wrap gap-1.5 mb-0.5">
            ${purposeBadge}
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
  renderCustomMaterialCategoriesUi_();
  renderNurserySuppliesPanel_();
  renderConsumablesPanel_();
  renderSeedlingManagementPanel_();
  applyResourceSubTabVisibility_();
  applyMaterialsSubTabVisibility_();
}

// =========================================================================
// 資材分類・消耗資材・種籾/培土管理は js/features/materialOps.js へ分離済

function applyResourceSubTabVisibility_() {
  const cur = UiState.resourceSubTab || 'all';
  const toggle = (id, visible) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (visible) el.classList.remove('hidden');
    else el.classList.add('hidden');
  };
  toggle('resColLeft', true);
  toggle('resMachineSection', cur === 'all' || cur === 'machines' || cur === 'other');
  toggle('fuelManagementPanel', cur === 'all' || cur === 'fuel');
  toggle('repairHistoryPanel', cur === 'all' || cur === 'repair');

  const secTitle = document.querySelector('#resMachineSection h2');
  if (secTitle) {
    secTitle.textContent = cur === 'other'
      ? '📦 その他の農機具・機材（別タブ管理）'
      : '🚜 農機具アワーメーター・点検修理記録';
  }

  ['all', 'machines', 'fuel', 'repair', 'other'].forEach(k => {
    const btn = document.getElementById('resSubBtn-' + k);
    if (!btn) return;
    btn.className = k === cur
      ? 'px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white'
      : 'px-3 py-2 rounded-xl text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80';
  });
}

function switchResourceSubTab(subTab) {
  UiState.resourceSubTab = ['all', 'machines', 'fuel', 'repair', 'other'].includes(subTab) ? subTab : 'all';
  renderResourcesTab();
}

function toggleQuickAddPanel(panelId, forceOpen) {
  const el = document.getElementById(panelId);
  if (!el) return;
  const open = forceOpen !== undefined ? forceOpen : el.classList.contains('hidden');
  if (open) el.classList.remove('hidden');
  else el.classList.add('hidden');
}

// 圃場マスタCRUDは fieldManager.js、肥料/農薬/消耗資材CRUDは materialOps.js へ分離済

function getMachineCategories_() {
  if (Array.isArray(machineCategories) && machineCategories.length > 0) return machineCategories;
  return typeof DEFAULT_MACHINE_CATEGORIES !== 'undefined'
    ? [...DEFAULT_MACHINE_CATEGORIES]
    : ['トラクター', 'コンバイン', '田植機', '草刈り機', '散布機', '米調整機', 'その他'];
}

function renderMachineCategorySelects_(selectValue) {
  const cats = getMachineCategories_();
  ['quickMachCat', 'newMachCat', 'editMachCatSelect'].forEach(selId => {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const prev = selectValue || sel.value;
    sel.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    sel.value = cats.includes(prev) ? prev : cats[0];
  });

  const chipHtml = cats.map(c => {
    const delBtn = cats.length > 1 && c !== 'その他'
      ? `<button type="button" data-action="deleteCustomMachineCategory" data-arg="${escapeHtml(c)}" class="ml-1 px-1 rounded bg-red-500/15 hover:bg-red-500/30 text-red-600 font-bold" title="この分類を削除">✕</button>`
      : '';
    return `<span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] text-[11px] font-semibold">${escapeHtml(c)}${delBtn}</span>`;
  }).join('');

  ['quickMachCatChipList', 'newMachCatChipList'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = chipHtml;
  });
}

function addCustomMachineCategory(source) {
  const isQuick = source === 'quick';
  const inputEl = document.getElementById(isQuick ? 'quickMachCatNewInput' : 'newMachCatNewInput');
  const raw = (inputEl?.value || '').trim();
  if (!raw) {
    showToast('⚠️ 入力確認', '追加する農機具の分類名を入力してください（例：軽トラ、運搬車、溝切機）。');
    return;
  }
  const cats = getMachineCategories_();
  if (cats.includes(raw)) {
    showToast('⚠️ 重複エラー', `分類「${raw}」はすでに登録されています。`);
    renderMachineCategorySelects_(raw);
    return;
  }
  // 「その他」がある場合はその直前に挿入して見やすくする
  const otherIdx = cats.indexOf('その他');
  const nextCats = [...cats];
  if (otherIdx >= 0) nextCats.splice(otherIdx, 0, raw);
  else nextCats.push(raw);
  machineCategories = nextCats;
  if (inputEl) inputEl.value = '';
  commitStateChange_();
  renderMachineCategorySelects_(raw);
  showToast(`✅ 農機具の分類「${raw}」を追加しました`, 'そのまま分類プルダウンに選択済みです。');
}

function deleteCustomMachineCategory(catName) {
  if (!catName || catName === 'その他') return;
  const cats = getMachineCategories_();
  if (cats.length <= 1 || !cats.includes(catName)) return;
  machineCategories = cats.filter(c => c !== catName);
  commitStateChange_();
  renderMachineCategorySelects_();
  showToast(`🗑️ 農機具の分類「${catName}」を削除しました`, 'すでに登録済みの機材データはそのまま保持されます。');
}

function addNewMachineMaster(source) {
  const isQuick = source === 'quick';
  const nameEl = document.getElementById(isQuick ? 'quickMachName' : 'newMachName');
  const name = (nameEl?.value || '').trim();
  const cat = document.getElementById(isQuick ? 'quickMachCat' : 'newMachCat')?.value || 'トラクター';
  const currentHour = Math.max(0, Number(document.getElementById(isQuick ? 'quickMachHour' : 'newMachHour')?.value || 0));
  const interval = Math.max(10, Number(document.getElementById(isQuick ? 'quickMachInterval' : 'newMachInterval')?.value || 50));
  const hourlyCostYen = 0;

  if (!name) {
    showToast('⚠️ 入力確認', '機材・農機具名称を入力してください。');
    return;
  }

  const newId = generateNextId('M', Object.keys(machines));
  const fuelType = document.getElementById(isQuick ? 'quickMachFuelType' : 'newMachFuelType')?.value || '';
  const purchaseDateRaw = (document.getElementById(isQuick ? 'quickMachPurchaseDate' : 'newMachPurchaseDate')?.value || '').trim();
  const purchaseDate = purchaseDateRaw ? dateKey_(purchaseDateRaw.replace(/-/g, '/')) : '';
  const purchasePriceYen = Math.max(0, Math.round(Number(document.getElementById(isQuick ? 'quickMachPurchasePrice' : 'newMachPurchasePrice')?.value || 0)));
  const newMach = {
    id: newId,
    name,
    cat,
    currentHour,
    nextMaint: Math.round((currentHour + interval) * 10) / 10,
    interval,
    hourlyCostYen,
    fuelType,
    purchaseDate,
    purchasePriceYen
  };
  ensureMachineMaintenanceFields_(newMach);
  machines[newId] = newMach;
  if (nameEl) nameEl.value = '';
  const pDateEl = document.getElementById(isQuick ? 'quickMachPurchaseDate' : 'newMachPurchaseDate');
  const pPriceEl = document.getElementById(isQuick ? 'quickMachPurchasePrice' : 'newMachPurchasePrice');
  if (pDateEl) pDateEl.value = '';
  if (pPriceEl) pPriceEl.value = '';
  if (isQuick) toggleQuickAddPanel('quickMachineForm', false);
  commitStateChange_();
  const pNote = purchasePriceYen > 0 ? ` ／ 購入価格 ¥${purchasePriceYen.toLocaleString()}` : '';
  showToast(`✅ 新規機材「${name} (${cat})」を追加しました`, `現在 ${currentHour}h ／ 次回点検 ${machines[newId].nextMaint}h${pNote}`);
}

function openMachineEditModal(machId) {
  const m = machines[machId];
  if (!m) return;
  renderMachineCategorySelects_(m.cat || 'トラクター');
  const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setV('editMachIdInput', m.id);
  setV('editMachNameInput', m.name || '');
  const catSel = document.getElementById('editMachCatSelect');
  if (catSel) {
    if (m.cat && ![...catSel.options].some(o => o.value === m.cat)) {
      catSel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(m.cat)}">${escapeHtml(m.cat)}</option>`);
    }
    catSel.value = m.cat || catSel.options[0]?.value || 'その他';
  }
  const normFuel = m.fuelType === '充電(kWh)' ? '電気' : (m.fuelType === '混合油(2スト)' ? '混合油' : (m.fuelType || '軽油'));
  setV('editMachFuelTypeSelect', normFuel);
  setV('editMachHourInput', String(Number(m.currentHour) || 0));
  setV('editMachIntervalInput', String(Number(m.interval) || 50));
  setV('editMachNextMaintInput', String(Number(m.nextMaint) || 0));
  const pDateEl = document.getElementById('editMachPurchaseDateInput');
  if (pDateEl) {
    pDateEl.value = m.purchaseDate ? dateKey_(m.purchaseDate).replace(/\//g, '-') : '';
    pDateEl.dispatchEvent(new Event('change', { bubbles: true }));
  }
  setV('editMachPurchasePriceInput', Number(m.purchasePriceYen) > 0 ? String(Number(m.purchasePriceYen)) : '');
  ModalManager.open('machineEditModal');
}

function closeMachineEditModal() {
  ModalManager.close('machineEditModal');
}

function saveEditedMachineMaster() {
  const machId = (document.getElementById('editMachIdInput')?.value || '').trim();
  const m = machines[machId];
  if (!m) return;
  const name = (document.getElementById('editMachNameInput')?.value || '').trim();
  if (!name) {
    showToast('⚠️ 入力確認', '機材・農機具名を入力してください。');
    return;
  }
  const cat = document.getElementById('editMachCatSelect')?.value || m.cat || 'その他';
  const fuelType = document.getElementById('editMachFuelTypeSelect')?.value || '軽油';
  const currentHour = Math.max(0, Math.round((Number(document.getElementById('editMachHourInput')?.value || 0)) * 10) / 10);
  const interval = Math.max(5, Math.round(Number(document.getElementById('editMachIntervalInput')?.value || 50)));
  const nextMaintRaw = document.getElementById('editMachNextMaintInput')?.value;
  const nextMaint = (nextMaintRaw !== '' && nextMaintRaw !== undefined && Number.isFinite(Number(nextMaintRaw)))
    ? Math.max(0, Math.round(Number(nextMaintRaw) * 10) / 10)
    : Math.round((currentHour + interval) * 10) / 10;
  const pDateRaw = (document.getElementById('editMachPurchaseDateInput')?.value || '').trim();
  const purchaseDate = pDateRaw ? dateKey_(pDateRaw.replace(/-/g, '/')) : '';
  const purchasePriceYen = Math.max(0, Math.round(Number(document.getElementById('editMachPurchasePriceInput')?.value || 0)));

  m.name = name;
  m.cat = cat;
  m.fuelType = fuelType;
  m.currentHour = currentHour;
  m.interval = interval;
  m.nextMaint = nextMaint;
  m.purchaseDate = purchaseDate;
  m.purchasePriceYen = purchasePriceYen;

  commitStateChange_();
  closeMachineEditModal();
  showToast(`💾 農機具「${name}」を更新しました`, `分類: ${cat} ／ 現在 ${currentHour}h ／ 次回点検 ${nextMaint}h`);
}

async function deleteMachineMaster(machId) {
  if (Object.keys(machines).length <= 1) {
    showToast('⚠️ 削除不可', '最低1台の機材マスタが必要です。');
    return;
  }
  const m = machines[machId];
  if (!m) return;
  const relFuel = (fuelLogs || []).filter(l => l && l.machineId === machId);
  const relRepair = (repairLogs || []).filter(l => l && l.machineId === machId);
  const relNote = (relFuel.length > 0 || relRepair.length > 0)
    ? `\n（※関連する燃料記録 ${relFuel.length}件・修理履歴 ${relRepair.length}件は「旧: ${m.name}」として履歴保持されます）`
    : '';
  const ok = await appConfirm_(
    `機材「${m.name}」をマスタから削除しますか？${relNote}`,
    { title: '⚠️ 機材削除の確認', confirmLabel: '🗑️ 削除する' }
  );
  if (!ok) return;
  // 関連履歴が孤立IDのみにならないよう機材名スナップショットを保存
  relFuel.forEach(l => { if (!l.machineName) l.machineName = `旧: ${m.name}`; });
  relRepair.forEach(l => { if (!l.machineName) l.machineName = `旧: ${m.name}`; });
  delete machines[machId];
  commitStateChange_();
  showToast(`🗑️ 機材「${m.name}」を削除しました`, relNote ? '過去の燃料・修理履歴はアーカイブとして保持しました。' : '');
}

function loadMoreFuelLogs() {
  UiState.fuelLogLimit = (Number(UiState.fuelLogLimit) || 12) + 20;
  renderFuelManagementPanel_();
}

function loadMoreRepairLogs() {
  UiState.repairLogLimit = (Number(UiState.repairLogLimit) || 20) + 20;
  renderRepairHistoryPanel_();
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
  switchResourceSubTab: (el) => switchResourceSubTab(el.dataset.arg),
  loadMoreFuelLogs: () => loadMoreFuelLogs(),
  loadMoreRepairLogs: () => loadMoreRepairLogs(),
  openFieldManagerModal: () => openFieldManagerModal(),
  closeFieldManagerModal: () => closeFieldManagerModal(),
  setFieldManagerFilter: (el) => setFieldManagerFilter(el.dataset.arg),
  renderFieldManagerModal: () => renderFieldManagerModal(),
  saveFieldFromManager: () => saveFieldFromManager(),
  editFieldInManager: (el) => editFieldInManager(el.dataset.arg),
  resetFieldManagerForm: () => resetFieldManagerForm(),
  toggleFieldOwnership: (el) => toggleFieldOwnership(el.dataset.arg),
  deleteFieldFromManager: (el) => deleteFieldFromManager(el.dataset.arg),
  addNurserySupplyPurchase: (el) => addNurserySupplyPurchase(el.dataset.arg),
  deleteNurserySupplyPurchase: (el) => deleteNurserySupplyPurchase(el.dataset.arg, el.dataset.arg2),
  openMachineEditModal: (el) => openMachineEditModal(el.dataset.arg),
  closeMachineEditModal: () => closeMachineEditModal(),
  saveEditedMachineMaster: () => saveEditedMachineMaster(),
  switchMaterialsSubTab: (el) => switchMaterialsSubTab(el.dataset.arg),
  addCustomMaterialCategory: () => addCustomMaterialCategory(),
  deleteCustomMaterialCategory: (el) => deleteCustomMaterialCategory(el.dataset.arg),
  setPestPurposeFilter: (el) => setPestPurposeFilter(el.dataset.arg),
  addConsumableMaster: () => addConsumableMaster(),
  adjustConsumableStock: (el) => adjustConsumableStock(el.dataset.arg, Number(el.dataset.arg2)),
  deleteConsumableMaster: (el) => deleteConsumableMaster(el.dataset.arg)
});
