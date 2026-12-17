// Feature: Seedling Consignment Management UI & CRUD (js/features/seedlingOps.js)
function addSeedlingOrder() {
  const orderType = document.getElementById('seedlingOrderTypeSelect')?.value === 'entrusted' ? 'entrusted' : 'outsource';
  const variety = (document.getElementById('seedlingVarietyInput')?.value || '').trim() || 'コシヒカリ (BL)';
  const riceCategory = document.getElementById('seedlingRiceCatSelect')?.value === 'limited' ? 'limited' : 'general';
  const contractor = (document.getElementById('seedlingContractorInput')?.value || '').trim();
  const orderBoxes = Math.max(1, Math.round(Number(document.getElementById('seedlingBoxesInput')?.value || 0)));
  const unitPriceYen = Math.max(0, Math.round(Number(document.getElementById('seedlingUnitPriceInput')?.value || 0)));
  const seedingDate = document.getElementById('seedlingSeedingDateInput')?.value || '';
  const deliveryDate = document.getElementById('seedlingDeliveryDateInput')?.value || '';
  const memo = (document.getElementById('seedlingMemoInput')?.value || '').trim();

  if (!contractor) {
    showToast('⚠️ 入力確認', orderType === 'entrusted' ? '受託元（依頼主・農家名など）を入力してください。' : '委託先（JA育苗センター・育苗農家名など）を入力してください。');
    return;
  }
  if (!Number.isFinite(orderBoxes) || orderBoxes <= 0) {
    showToast('⚠️ 入力確認', '箱数（1以上）を入力してください。');
    return;
  }

  if (!Array.isArray(seedlingOrders)) seedlingOrders = [];
  const totalCostYen = Math.round(orderBoxes * unitPriceYen);
  seedlingOrders.unshift({
    id: typeof generateUniqueId_ === 'function' ? generateUniqueId_('SD') : ('SD-' + Date.now()),
    orderType,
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
    targetAreaA: Math.round((orderBoxes / 20) * 10),
    memo
  });

  commitStateChange_();
  const typeLabel = orderType === 'entrusted' ? '苗生産受託' : '苗生産委託';
  const partnerLabel = orderType === 'entrusted' ? '受託元' : '委託先';
  const costLabel = orderType === 'entrusted' ? '受託金額' : '委託費';
  showToast(`🌱 ${typeLabel}を登録しました（${variety} ${orderBoxes}箱）`, `${partnerLabel}: ${contractor} ／ ${costLabel}目安 ¥${totalCostYen.toLocaleString()}`);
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
  renderSeedlingManagementPanel_();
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
        const isEntrusted = o.orderType === 'entrusted';
        const typeBadge = isEntrusted
          ? rawHtml('<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40">🤝 受託</span>')
          : rawHtml('<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40">📤 委託</span>');
        const partnerPrefix = isEntrusted ? '受託元' : '委託先';
        const pct = o.orderBoxes > 0 ? Math.min(100, Math.round(((o.deliveredBoxes || 0) / o.orderBoxes) * 100)) : 0;
        const remain = Math.max(0, (o.orderBoxes || 0) - (o.deliveredBoxes || 0));
        return safeHtml`
          <div class="p-3 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-2">
            <div class="flex items-center justify-between flex-wrap gap-1.5">
              <div class="flex items-center flex-wrap gap-1.5">
                ${typeBadge}
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${sm.cls}">${sm.label}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${cm.cls}">${cm.label}</span>
                <span class="font-bold text-[var(--foreground)]">${o.variety}</span>
                <span class="text-[var(--muted-foreground)]">（${partnerPrefix}: ${o.contractor}）</span>
              </div>
              <div class="font-bold ${isEntrusted ? 'text-indigo-600' : 'text-[var(--foreground)]'}">${isEntrusted ? '+' : ''}¥${Number(o.totalCostYen || 0).toLocaleString()}</div>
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

  const outsourceYen = (seedlingOrders || []).filter(o => o.orderType !== 'entrusted').reduce((s, o) => s + (Number(o.totalCostYen) || 0), 0);
  const entrustedYen = (seedlingOrders || []).filter(o => o.orderType === 'entrusted').reduce((s, o) => s + (Number(o.totalCostYen) || 0), 0);

  host.innerHTML = safeHtml`
    <div class="flex items-center justify-between flex-wrap gap-2 mb-2.5">
      <div>
        <h3 class="text-base font-bold text-[var(--foreground)]">🌱 育苗・苗生産 委託／受託管理（発注・請負・納品進捗）</h3>
        <p class="text-[11px] text-[var(--muted-foreground)]">一般米・限定米ごとの委託（外注）および受託（請負）の箱数、播種/納品予定、金額を一元管理します。</p>
      </div>
      <div class="text-right">
        <div class="text-xs font-bold text-emerald-700 dark:text-emerald-300">委託費: ¥${outsourceYen.toLocaleString()} ／ <span class="text-indigo-600 dark:text-indigo-300">受託額: ¥${entrustedYen.toLocaleString()}</span></div>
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
      <div class="font-bold text-[var(--foreground)]">➕ 育苗の委託／受託を新規登録</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div>
          <label class="block font-bold mb-1">委託／受託区分</label>
          <select id="seedlingOrderTypeSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
            <option value="outsource">📤 委託（他社へ育苗依頼）</option>
            <option value="entrusted">🤝 受託（他者から育苗請負）</option>
          </select>
        </div>
        <div>
          <label class="block font-bold mb-1">品種</label>
          <input type="text" id="seedlingVarietyInput" value="コシヒカリ (BL)" placeholder="例: コシヒカリ / つきあかり" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">米区分（一般/限定）</label>
          <select id="seedlingRiceCatSelect" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-semibold">
            <option value="general">🌾 一般米用</option>
            <option value="limited">⭐ 限定米用</option>
          </select>
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label class="block font-bold mb-1">相手先（委託先／受託元）</label>
          <input type="text" id="seedlingContractorInput" placeholder="例: JA育苗センター / 山田様" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">箱数 (箱)</label>
          <input type="number" id="seedlingBoxesInput" value="100" min="1" step="10" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)] font-bold">
        </div>
        <div>
          <label class="block font-bold mb-1">単価 (円/箱)</label>
          <input type="number" id="seedlingUnitPriceInput" value="750" min="0" step="10" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">播種予定日</label>
          <input type="date" lang="ja-JP" id="seedlingSeedingDateInput" value="${defaultSeeding}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div>
          <label class="block font-bold mb-1">納品・田植予定日</label>
          <input type="date" lang="ja-JP" id="seedlingDeliveryDateInput" value="${defaultDelivery}" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label class="block font-bold mb-1">備考（密苗・稚苗・箱施薬剤など）</label>
          <input type="text" id="seedlingMemoInput" placeholder="例: 密苗300g播き、箱施用剤あり" class="w-full px-2.5 py-1.5 rounded-xl bg-[var(--card)] border border-[var(--border)]">
        </div>
      </div>
      <button type="button" data-action="addSeedlingOrder" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition">
        ＋ 育苗の委託／受託を登録する
      </button>
    </div>

    <div class="space-y-2 max-h-72 overflow-y-auto pr-1">${rawHtml(rowsHtml)}</div>
  `;
}

registerActionHandlers({
  addSeedlingOrder: () => addSeedlingOrder(),
  updateSeedlingOrderStatus: (el) => updateSeedlingOrderStatus(el.dataset.arg, el.dataset.arg2),
  receiveSeedlingBoxes: (el) => receiveSeedlingBoxes(el.dataset.arg, Number(el.dataset.arg2)),
  deleteSeedlingOrder: (el) => deleteSeedlingOrder(el.dataset.arg),
  setSeedlingStatusFilter: (el) => setSeedlingStatusFilter(el.dataset.arg)
});
