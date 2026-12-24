// Feature: Fertilizer, Pesticide, Consumables & Nursery Supply Management (Tab 4) (extracted from resources.js)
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
  commitStateChange_();
}

// =========================================================================
// 🏷️ 資材分類の自作管理（TSK-046）＆ 🧤 消耗資材管理（TSK-047）
// =========================================================================
function getMaterialCategories_() {
  if (Array.isArray(materialCategories) && materialCategories.length > 0) return materialCategories;
  return typeof DEFAULT_MATERIAL_CATEGORIES !== 'undefined' ? DEFAULT_MATERIAL_CATEGORIES : ['消耗資材（手袋・小物）'];
}

function renderCustomMaterialCategoriesUi_() {
  const cats = getMaterialCategories_();
  const chipWrap = document.getElementById('materialCatChipList');
  if (chipWrap) {
    chipWrap.innerHTML = cats.map(c => {
      const isDefault = (typeof DEFAULT_MATERIAL_CATEGORIES !== 'undefined') && DEFAULT_MATERIAL_CATEGORIES.includes(c);
      const delBtn = !isDefault
        ? rawHtml(safeHtml`<button type="button" data-action="deleteCustomMaterialCategory" data-arg="${c}" class="ml-1 px-1 rounded bg-red-500/15 hover:bg-red-500/30 text-red-600 font-bold" title="この分類を削除">✕</button>`)
        : '';
      return safeHtml`<span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold">${c}${delBtn}</span>`;
    }).join('');
  }

  const customOnly = cats.filter(c => !(typeof DEFAULT_MATERIAL_CATEGORIES !== 'undefined' && DEFAULT_MATERIAL_CATEGORIES.includes(c)));
  const fertSel = document.getElementById('quickFertCategory');
  if (fertSel) {
    const prev = fertSel.value || '初期';
    const baseOpts = [
      { v: '初期', l: '🌱 初期（基肥）' },
      { v: '追肥', l: '🌾 追肥' },
      { v: '土壌改良剤', l: '🪨 土壌改良剤' },
      ...customOnly.map(c => ({ v: c, l: `🏷️ ${c}` }))
    ];
    fertSel.innerHTML = baseOpts.map(o => safeHtml`<option value="${o.v}">${o.l}</option>`).join('');
    fertSel.value = baseOpts.some(o => o.v === prev) ? prev : '初期';
  }
  const pestSel = document.getElementById('quickPestPurpose');
  if (pestSel) {
    const prev = pestSel.value || '殺虫剤・カメムシ';
    const baseOpts = [
      { v: '殺虫剤・カメムシ', l: '🪲 殺虫剤／カメムシ' },
      { v: '殺菌剤', l: '🦠 殺菌剤' },
      { v: '除草剤', l: '🌿 除草剤（別枠）' },
      ...customOnly.map(c => ({ v: c, l: `🏷️ ${c}` }))
    ];
    pestSel.innerHTML = baseOpts.map(o => safeHtml`<option value="${o.v}">${o.l}</option>`).join('');
    pestSel.value = baseOpts.some(o => o.v === prev) ? prev : '殺虫剤・カメムシ';
  }
}

function addCustomMaterialCategory() {
  const input = document.getElementById('newMaterialCatInput');
  const raw = (input?.value || '').trim();
  if (!raw) {
    showToast('⚠️ 入力確認', '追加する資材分類名を入力してください（例: 葉面散布剤、結束資材、作業着）。');
    return;
  }
  const cats = getMaterialCategories_();
  if (cats.includes(raw)) {
    showToast('⚠️ 重複エラー', `資材分類「${raw}」はすでに登録されています。`);
    return;
  }
  materialCategories = [...cats, raw];
  if (input) input.value = '';
  commitStateChange_();
  showToast(`✅ 資材分類「${raw}」を追加しました`, '肥料・農薬・消耗資材の分類プルダウンからすぐに選択できます。');
}

function deleteCustomMaterialCategory(catName) {
  if (!catName) return;
  materialCategories = getMaterialCategories_().filter(c => c !== catName);
  commitStateChange_();
  showToast(`🗑️ 資材分類「${catName}」を削除しました`, '登録済み資材のデータはそのまま保持されます。');
}

function setPestPurposeFilter(purpose) {
  UiState.pestPurposeFilter = purpose || 'all';
  renderResourcesTab();
}

function addConsumableMaster() {
  const nameEl = document.getElementById('consumableNameInput');
  const name = (nameEl?.value || '').trim();
  const category = document.getElementById('consumableCatSelect')?.value || '消耗資材（手袋・小物）';
  const unit = (document.getElementById('consumableUnitInput')?.value || '').trim() || '双';
  const stock = Math.max(0, Math.round((Number(document.getElementById('consumableStockInput')?.value || 0)) * 10) / 10);
  const unitPriceYen = Math.max(0, Math.round(Number(document.getElementById('consumablePriceInput')?.value || 0)));
  const purchaseDateRaw = (document.getElementById('consumableDateInput')?.value || '').trim();
  const purchaseDate = purchaseDateRaw ? dateKey_(purchaseDateRaw.replace(/-/g, '/')) : dateKey_(getTodayIsoDate());
  const memo = (document.getElementById('consumableMemoInput')?.value || '').trim();

  if (!name) {
    showToast('⚠️ 入力確認', '消耗資材名を入力してください（例: 作業用手袋、防除用マスク、PPロープ）。');
    return;
  }
  if (!Array.isArray(consumables)) consumables = [];
  consumables.unshift({
    id: generateUniqueId_('CS'),
    name,
    category,
    unit,
    stock,
    unitPriceYen,
    purchaseDate,
    memo
  });
  if (nameEl) nameEl.value = '';
  if (document.getElementById('consumableMemoInput')) document.getElementById('consumableMemoInput').value = '';
  commitStateChange_();
  showToast(`🧤 消耗資材「${name} (${stock}${unit})」を登録しました`, 'タブ1の日誌入力からも使用数を記録・在庫引落できます。');
}

function adjustConsumableStock(itemId, delta) {
  if (!Array.isArray(consumables)) return;
  const item = consumables.find(c => c.id === itemId);
  if (!item) return;
  item.stock = Math.max(0, Math.round((Number(item.stock || 0) + Number(delta || 0)) * 10) / 10);
  commitStateChange_();
  showToast(`🧤 ${item.name} の在庫を更新しました`, `現在庫: ${item.stock}${item.unit || '個'}`);
}

function deleteConsumableMaster(itemId) {
  if (!Array.isArray(consumables)) return;
  const item = consumables.find(c => c.id === itemId);
  if (!item) return;
  consumables = consumables.filter(c => c.id !== itemId);
  commitStateChange_();
  showToast(`🗑️ 消耗資材「${item.name}」を削除しました`, '');
}

function renderConsumablesPanel_() {
  const host = document.getElementById('consumablesManagementPanel');
  if (!host) return;
  const list = Array.isArray(consumables) ? consumables : [];
  const cats = getMaterialCategories_();
  const todayIso = getTodayIsoDate();
  const totalAssetYen = list.reduce((s, c) => s + Math.round((Number(c.stock) || 0) * (Number(c.unitPriceYen) || 0)), 0);

  const cardsHtml = list.length > 0
    ? list.map(c => safeHtml`
        <div class="p-3 rounded-2xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between flex-wrap gap-2 text-xs">
          <div>
            <div class="flex items-center flex-wrap gap-1.5">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">${c.category || '消耗資材'}</span>
              <span class="font-extrabold text-sm text-[var(--foreground)]">🧤 ${c.name}</span>
            </div>
            <div class="text-[11px] text-[var(--muted-foreground)] mt-0.5">
              単価 ¥${Number(c.unitPriceYen || 0).toLocaleString()}/${c.unit || '個'}${c.purchaseDate ? ` ／ 購入日:${c.purchaseDate}` : ''}${c.memo ? ` ／ ${c.memo}` : ''}
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="font-extrabold text-sm text-emerald-600 mr-1">残 ${c.stock} ${c.unit || '個'}</span>
            <button type="button" data-action="adjustConsumableStock" data-arg="${c.id}" data-arg2="-1" class="px-2 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-bold">-1</button>
            <button type="button" data-action="adjustConsumableStock" data-arg="${c.id}" data-arg2="1" class="px-2 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-bold">+1</button>
            <button type="button" data-action="adjustConsumableStock" data-arg="${c.id}" data-arg2="5" class="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold">+5</button>
            <button type="button" data-action="deleteConsumableMaster" data-arg="${c.id}" class="px-2 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 font-bold">🗑️</button>
          </div>
        </div>
      `).join('')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">まだ消耗資材（手袋・マスク・結束紐など）は登録されていません。下のフォームから追加できます。</div>';

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">🧤 消耗資材管理（手袋・マスク・結束資材・小物等）</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">農薬・肥料以外の細かな資材を登録・在庫管理し、タブ1の日誌登録時に使用数を引き落とせます。</p>
      </div>
      <span class="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-bold">登録 ${list.length}品目 ／ 在庫評価 ¥${totalAssetYen.toLocaleString()}</span>
    </div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="font-bold text-[var(--foreground)]">➕ 消耗資材（手袋・小物等）を新規登録</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div class="col-span-2 sm:col-span-1">
          <label class="block font-bold mb-1">資材名 *</label>
          <input type="text" id="consumableNameInput" placeholder="例: 作業用手袋 / 防除マスク" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">分類</label>
          <select id="consumableCatSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            ${rawHtml(cats.map(c => safeHtml`<option value="${c}"${rawHtml(c.includes('消耗') ? ' selected' : '')}>${c}</option>`).join(''))}
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">単位</label>
          <input type="text" id="consumableUnitInput" value="双" placeholder="双 / 個 / 箱 / 巻" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">数量・在庫</label>
          <input type="number" step="1" min="0" id="consumableStockInput" value="10" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">単価 (円)</label>
          <input type="number" step="10" min="0" id="consumablePriceInput" value="300" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">購入日</label>
          <input type="date" id="consumableDateInput" value="${todayIso}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2 sm:col-span-3">
          <input type="text" id="consumableMemoInput" placeholder="備考（メーカー・サイズ・購入店など・任意）" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
      </div>
      <button type="button" data-action="addConsumableMaster" class="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition">
        ＋ 消耗資材を登録する
      </button>
    </div>

    <div class="space-y-2 max-h-64 overflow-y-auto pr-1">${rawHtml(cardsHtml)}</div>
  `;
}

// =========================================================================
// 🌾 種籾・育苗培土の購入(kg)・在庫管理（タブ1「育苗・種まき」と自動連動）
// =========================================================================
function addNurserySupplyPurchase(source) {
  const isQuick = source === 'quick';
  const typeKey = document.getElementById(isQuick ? 'quickNurserySupplyType' : 'resNurserySupplyType')?.value === 'bedSoil'
    ? 'bedSoil'
    : 'seedPaddy';
  const dateRaw = document.getElementById(isQuick ? 'quickNurserySupplyDate' : 'resNurserySupplyDate')?.value || getTodayIsoDate();
  const qtyKg = Math.round((Number(document.getElementById(isQuick ? 'quickNurserySupplyKg' : 'resNurserySupplyKg')?.value || 0)) * 10) / 10;
  const costYen = Math.max(0, Math.round(Number(document.getElementById(isQuick ? 'quickNurserySupplyCost' : 'resNurserySupplyCost')?.value || 0)));
  const memo = (document.getElementById(isQuick ? 'quickNurserySupplyMemo' : 'resNurserySupplyMemo')?.value || '').trim();

  if (!Number.isFinite(qtyKg) || qtyKg <= 0) {
    showToast('⚠️ 入力確認', '購入量（0より大きいkg数）を入力してください。');
    return;
  }

  nurserySupplies = ensureNurserySupplies_(nurserySupplies);
  const target = nurserySupplies[typeKey];
  target.purchaseLogs.unshift({
    id: generateUniqueId_('NS'),
    date: dateKey_(dateRaw.replace(/-/g, '/')),
    qtyKg,
    costYen,
    memo
  });
  target.purchasedKg = Math.round((target.purchasedKg + qtyKg) * 10) / 10;
  target.stockKg = Math.round((target.stockKg + qtyKg) * 10) / 10;
  target.totalCostYen = Math.round(target.totalCostYen + costYen);

  const qtyEl = document.getElementById(isQuick ? 'quickNurserySupplyKg' : 'resNurserySupplyKg');
  const costEl = document.getElementById(isQuick ? 'quickNurserySupplyCost' : 'resNurserySupplyCost');
  const memoEl = document.getElementById(isQuick ? 'quickNurserySupplyMemo' : 'resNurserySupplyMemo');
  if (qtyEl) qtyEl.value = '';
  if (costEl) costEl.value = '';
  if (memoEl) memoEl.value = '';
  if (isQuick) toggleQuickAddPanel('quickNurserySupplyForm', false);

  commitStateChange_();
  showToast(
    `✅ ${target.name} ${qtyKg}kg の購入を資材管理へ登録しました`,
    `現在庫: ${target.stockKg}kg（累計購入 ${target.purchasedKg}kg${costYen > 0 ? ` / 今回 ¥${costYen.toLocaleString()}` : ''}）`
  );
}

function deleteNurserySupplyPurchase(supplyKey, logId) {
  nurserySupplies = ensureNurserySupplies_(nurserySupplies);
  const target = nurserySupplies[supplyKey];
  if (!target) return;
  const idx = target.purchaseLogs.findIndex(l => l.id === logId);
  if (idx === -1) return;
  const [removed] = target.purchaseLogs.splice(idx, 1);
  target.purchasedKg = Math.max(0, Math.round((target.purchasedKg - (Number(removed.qtyKg) || 0)) * 10) / 10);
  target.stockKg = Math.max(0, Math.round((target.stockKg - (Number(removed.qtyKg) || 0)) * 10) / 10);
  target.totalCostYen = Math.max(0, Math.round(target.totalCostYen - (Number(removed.costYen) || 0)));
  commitStateChange_();
  showToast(`🗑️ ${target.name} の購入記録（${removed.qtyKg}kg）を削除しました`, `現在庫: ${target.stockKg}kg`);
}

function renderNurserySuppliesPanel_() {
  const host = document.getElementById('nurserySuppliesPanel');
  if (!host) return;
  nurserySupplies = ensureNurserySupplies_(nurserySupplies);
  const seed = nurserySupplies.seedPaddy;
  const soil = nurserySupplies.bedSoil;
  const todayIso = getTodayIsoDate();

  const allLogs = [
    ...seed.purchaseLogs.map(l => ({ ...l, key: 'seedPaddy', label: '🌾 種籾', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' })),
    ...soil.purchaseLogs.map(l => ({ ...l, key: 'bedSoil', label: '🪴 培土', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' }))
  ].sort((a, b) => dateKey_(b.date).localeCompare(dateKey_(a.date)));

  const logsHtml = allLogs.length > 0
    ? allLogs.slice(0, 15).map(l => safeHtml`
        <div class="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs">
          <div class="flex items-center flex-wrap gap-1.5">
            <span class="px-2 py-0.5 rounded-md font-bold text-[11px] ${l.cls}">${l.label}</span>
            <span class="font-bold text-[var(--foreground)]">${typeof formatJapaneseDate_ === 'function' ? formatJapaneseDate_(l.date, false) : l.date}</span>
            <span class="font-extrabold text-emerald-600">${l.qtyKg} kg</span>
            ${rawHtml(l.costYen > 0 ? safeHtml`<span class="text-[var(--muted-foreground)]">¥${l.costYen.toLocaleString()}</span>` : '')}
            ${rawHtml(l.memo ? safeHtml`<span class="text-[var(--muted-foreground)]">(${l.memo})</span>` : '')}
          </div>
          <button type="button" data-action="deleteNurserySupplyPurchase" data-arg="${l.key}" data-arg2="${l.id}" class="px-2 py-0.5 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 font-bold text-[11px]">🗑️</button>
        </div>
      `).join('')
    : '<div class="text-xs text-[var(--muted-foreground)] text-center py-2">まだ種籾・培土の購入記録はありません。下のフォームまたはタブ1「育苗・種まき」から登録できます。</div>';

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">🌾 種籾・育苗培土 購入(kg)・在庫管理</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">種籾・培土の購入キロ数と在庫を管理し、タブ1「🌱 育苗 → 種まき」の使用量と自動連動します。</p>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3 text-xs">
      <div class="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
        <div class="font-bold text-amber-700 dark:text-amber-300">🌾 種籾（種子）</div>
        <div class="mt-1 text-lg font-extrabold text-[var(--foreground)]">現在庫 ${seed.stockKg.toFixed(1)} <span class="text-xs font-normal">kg</span></div>
        <div class="text-[11px] text-[var(--muted-foreground)]">累計購入: ${seed.purchasedKg.toFixed(1)} kg ／ 購入総額: ¥${seed.totalCostYen.toLocaleString()}</div>
      </div>
      <div class="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
        <div class="font-bold text-emerald-700 dark:text-emerald-300">🪴 育苗培土</div>
        <div class="mt-1 text-lg font-extrabold text-[var(--foreground)]">現在庫 ${soil.stockKg.toFixed(1)} <span class="text-xs font-normal">kg</span></div>
        <div class="text-[11px] text-[var(--muted-foreground)]">累計購入: ${soil.purchasedKg.toFixed(1)} kg ／ 購入総額: ¥${soil.totalCostYen.toLocaleString()}</div>
      </div>
    </div>

    <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2.5 mb-3">
      <div class="font-bold text-[var(--foreground)]">➕ 種籾・培土の購入 (kg) を記録</div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div>
          <label class="block font-bold mb-1">資材種別</label>
          <select id="resNurserySupplyType" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
            <option value="seedPaddy">🌾 種籾</option>
            <option value="bedSoil">🪴 育苗培土</option>
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">購入日</label>
          <input type="date" id="resNurserySupplyDate" value="${todayIso}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">購入量 (kg) *</label>
          <input type="number" step="0.5" min="0" id="resNurserySupplyKg" placeholder="例: 40" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">購入価格 (円・任意)</label>
          <input type="number" step="100" min="0" id="resNurserySupplyCost" placeholder="例: 24000" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2 sm:col-span-4">
          <label class="block font-bold mb-1">銘柄・メモ（任意）</label>
          <input type="text" id="resNurserySupplyMemo" placeholder="例: コシヒカリBL種子 / 粒状培土 20kg×20袋" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
      </div>
      <button type="button" data-action="addNurserySupplyPurchase" data-arg="resource" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition">
        ＋ 購入を記録して在庫へ加算する
      </button>
    </div>

    <div class="space-y-1.5 max-h-48 overflow-y-auto pr-1">${rawHtml(logsHtml)}</div>
  `;
}

function applyMaterialsSubTabVisibility_() {
  const cur = UiState.materialsSubTab || 'all';
  const toggle = (id, visible) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (visible) el.classList.remove('hidden');
    else el.classList.add('hidden');
  };
  toggle('resColRight', true);
  toggle('resMaterialsSection', cur === 'all' || cur === 'materials');
  toggle('nurserySuppliesPanel', cur === 'all' || cur === 'nursery');
  toggle('consumablesManagementPanel', cur === 'all' || cur === 'consumables');
  toggle('seedlingManagementPanel', cur === 'all' || cur === 'seedling');

  ['all', 'materials', 'nursery', 'consumables', 'seedling'].forEach(k => {
    const btn = document.getElementById('matSubBtn-' + k);
    if (!btn) return;
    btn.className = k === cur
      ? 'px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white'
      : 'px-3 py-2 rounded-xl text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80';
  });
}

function switchMaterialsSubTab(subTab) {
  UiState.materialsSubTab = ['all', 'materials', 'nursery', 'consumables', 'seedling'].includes(subTab) ? subTab : 'all';
  applyMaterialsSubTabVisibility_();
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

  const fertCategory = document.getElementById(isQuick ? 'quickFertCategory' : 'newFertCategory')?.value || '初期';
  const newId = generateNextId('FT', Object.keys(fertilizers));
  fertilizers[newId] = { id: newId, name, fertCategory, unitKg, n, p, k, stock, minStock: 10, priceYen };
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
  const pestPurpose = document.getElementById(isQuick ? 'quickPestPurpose' : 'newPestPurpose')?.value || '殺虫剤・カメムシ';
  const newPest = {
    id: newId,
    name,
    pestPurpose,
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

async function deleteMaterialMaster(type, id) {
  const dict = type === 'fert' ? fertilizers : pesticides;
  const label = type === 'fert' ? '肥料' : '農薬';
  if (Object.keys(dict).length <= 1) {
    showToast('⚠️ 削除不可', `最低1銘柄の${label}マスタが必要です。`);
    return;
  }
  const item = dict[id];
  if (!item) return;
  const ok = await appConfirm_(
    `${label}「${item.name}」をマスタから削除しますか？`,
    { title: `⚠️ ${label}削除の確認`, confirmLabel: '🗑️ 削除する' }
  );
  if (!ok) return;
  delete dict[id];
  commitStateChange_();
  showToast(`🗑️ ${label}「${item.name}」を削除しました`, '');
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
