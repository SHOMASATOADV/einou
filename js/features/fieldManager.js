// Feature: Field Master CRUD & Field List Manager Modal (TSK-050) (extracted from resources.js)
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
    ownership: document.getElementById('newFieldOwnership')?.value === 'entrusted' ? 'entrusted' : 'own',
    ownerName: (document.getElementById('newFieldOwnerName')?.value || '').trim(),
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

async function deleteFieldMaster(fieldId) {
  const f = fieldsData.find(item => item.id === fieldId);
  if (!f) return;
  const ok = await appConfirm_(
    `圃場「${f.name} (${f.area}a)」をマスタから削除しますか？`,
    { title: '⚠️ 圃場削除の確認', confirmLabel: '🗑️ 削除する' }
  );
  if (!ok) return;

  fieldsData = fieldsData.filter(item => item.id !== fieldId);
  selectedFieldIds = selectedFieldIds.filter(id => id !== fieldId);
  if (selectedFieldIds.length === 0 && fieldsData[0]) selectedFieldIds = [fieldsData[0].id];
  if (currentInspectedFieldId === fieldId) currentInspectedFieldId = fieldsData[0]?.id || '';
  commitStateChange_();
  const fmModal = document.getElementById('fieldManagerModal');
  if (fmModal && !fmModal.classList.contains('hidden')) renderFieldManagerModal();
  showToast(`🗑️ 圃場「${f.name}」を削除しました`, '');
}

// =========================================================================
// 📋 圃場一覧・作成・編集・削除 ＆「保有／受託」グループ管理（TSK-050）
// =========================================================================
function openFieldManagerModal() {
  resetFieldManagerForm();
  renderFieldManagerModal();
  ModalManager.open('fieldManagerModal');
}

function closeFieldManagerModal() {
  ModalManager.close('fieldManagerModal');
}

function setFieldManagerFilter(filterVal) {
  UiState.fieldManagerFilter = ['all', 'own', 'entrusted'].includes(filterVal) ? filterVal : 'all';
  renderFieldManagerModal();
}

function resetFieldManagerForm() {
  const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setV('fmFieldIdInput', '');
  setV('fmFieldNameInput', '');
  setV('fmFieldOwnershipSelect', 'own');
  setV('fmFieldAreaInput', '20');
  setV('fmFieldCropInput', getFarmProfile_().defaultCrop || 'コシヒカリ (BL)');
  setV('fmFieldLotInput', '');
  setV('fmFieldOwnerNameInput', '');
  setV('fmFieldRiceCatSelect', 'general');
  const titleEl = document.getElementById('fmFormTitle');
  if (titleEl) titleEl.textContent = '➕ 新しい圃場をかんたん追加';
  const btnEl = document.getElementById('fmSaveBtn');
  if (btnEl) btnEl.textContent = '➕ 新規圃場を登録';
  const cancelBtn = document.getElementById('fmCancelEditBtn');
  if (cancelBtn) cancelBtn.classList.add('hidden');
}

function editFieldInManager(fieldId) {
  const f = fieldsData.find(item => item.id === fieldId);
  if (!f) return;
  const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setV('fmFieldIdInput', f.id);
  setV('fmFieldNameInput', f.name || '');
  setV('fmFieldOwnershipSelect', f.ownership === 'entrusted' ? 'entrusted' : 'own');
  setV('fmFieldAreaInput', String(f.area || 10));
  setV('fmFieldCropInput', f.crop || 'コシヒカリ (BL)');
  setV('fmFieldLotInput', f.lot || '');
  setV('fmFieldOwnerNameInput', f.ownerName || '');
  setV('fmFieldRiceCatSelect', f.riceCategory === 'limited' ? 'limited' : 'general');
  const titleEl = document.getElementById('fmFormTitle');
  if (titleEl) titleEl.textContent = `✏️ 圃場「${f.name}」を編集中`;
  const btnEl = document.getElementById('fmSaveBtn');
  if (btnEl) btnEl.textContent = '💾 変更を保存する';
  const cancelBtn = document.getElementById('fmCancelEditBtn');
  if (cancelBtn) cancelBtn.classList.remove('hidden');
  document.getElementById('fmFieldNameInput')?.focus();
}

function saveFieldFromManager() {
  const editId = (document.getElementById('fmFieldIdInput')?.value || '').trim();
  const name = (document.getElementById('fmFieldNameInput')?.value || '').trim();
  const ownership = document.getElementById('fmFieldOwnershipSelect')?.value === 'entrusted' ? 'entrusted' : 'own';
  const area = Math.max(1, Number(document.getElementById('fmFieldAreaInput')?.value || 0));
  const crop = (document.getElementById('fmFieldCropInput')?.value || '').trim() || 'コシヒカリ (BL)';
  const lot = (document.getElementById('fmFieldLotInput')?.value || '').trim() || '地番未設定';
  const ownerName = (document.getElementById('fmFieldOwnerNameInput')?.value || '').trim();
  const riceCategory = document.getElementById('fmFieldRiceCatSelect')?.value === 'limited' ? 'limited' : 'general';

  if (!name) {
    showToast('⚠️ 入力確認', '圃場名を入力してください（例：本場1号、山田様 受託田）。');
    return;
  }

  if (editId) {
    const f = fieldsData.find(item => item.id === editId);
    if (!f) return;
    f.name = name;
    f.ownership = ownership;
    f.area = area;
    f.crop = crop;
    f.lot = lot;
    f.ownerName = ownerName;
    f.riceCategory = riceCategory;
    commitStateChange_({ recalc: true });
    resetFieldManagerForm();
    renderFieldManagerModal();
    showToast(`💾 圃場「${name} (${area}a)」を更新しました`, `${ownership === 'entrusted' ? '🤝 受託' : '🏠 保有'}グループへ反映されました。`);
    return;
  }

  const newId = generateNextId('F', fieldsData.map(f => f.id));
  const prof = getFarmProfile_();
  fieldsData.push({
    id: newId,
    name,
    lot,
    group: 'gps',
    ownership,
    ownerName,
    riceCategory,
    area,
    crop,
    headingDate: seasonDate_('08/08'),
    targetTempC: crop.includes('つきあかり') ? 950 : 1000,
    dailyMeanTempC: 25.5,
    harvest: seasonDate_('09/25'),
    stage: '未着手',
    lat: Number(prof.defaultLat) || 37.9161,
    lng: Number(prof.defaultLng) || 139.0364,
    polygonCoords: null,
    doneCats: [],
    nPer10a: 0,
    pPer10a: 0,
    kPer10a: 0,
    pestCount: {},
    alerts: [],
    baseline: makeEmptyBaseline()
  });

  if (selectedFieldIds.length === 0) selectedFieldIds = [newId];
  if (!currentInspectedFieldId) currentInspectedFieldId = newId;
  commitStateChange_();
  resetFieldManagerForm();
  renderFieldManagerModal();
  showToast(`✅ 新規圃場「${name} (${area}a)」を登録しました`, `${ownership === 'entrusted' ? '🤝 受託' : '🏠 保有'}グループとして追加されました。`);
}

function toggleFieldOwnership(fieldId) {
  const f = fieldsData.find(item => item.id === fieldId);
  if (!f) return;
  f.ownership = f.ownership === 'entrusted' ? 'own' : 'entrusted';
  commitStateChange_();
  renderFieldManagerModal();
  showToast(
    `🔄 ${f.name} を「${f.ownership === 'entrusted' ? '🤝 受託' : '🏠 保有'}」に変更しました`,
    '作業入力のグループ選択・一覧に即時反映されました。'
  );
}

async function deleteFieldFromManager(fieldId) {
  await deleteFieldMaster(fieldId);
  const editId = (document.getElementById('fmFieldIdInput')?.value || '').trim();
  if (editId === fieldId) resetFieldManagerForm();
}

function renderFieldManagerModal() {
  const body = document.getElementById('fieldManagerListBody');
  const summaryEl = document.getElementById('fieldManagerSummaryBar');
  if (!body) return;

  const filter = UiState.fieldManagerFilter || 'all';
  ['all', 'own', 'entrusted'].forEach(k => {
    const btn = document.getElementById('fmFilterBtn-' + k);
    if (!btn) return;
    if (k === filter) {
      btn.className = k === 'entrusted'
        ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-sm'
        : 'px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white shadow-sm';
    } else {
      btn.className = 'px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] hover:opacity-80';
    }
  });

  const allFields = Array.isArray(fieldsData) ? fieldsData : [];
  const ownFields = allFields.filter(f => (f.ownership || 'own') !== 'entrusted');
  const entFields = allFields.filter(f => f.ownership === 'entrusted');
  const sumArea = (arr) => arr.reduce((s, f) => s + (Number(f.area) || 0), 0);

  if (summaryEl) {
    summaryEl.innerHTML = safeHtml`
      <span class="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] font-bold">全 ${allFields.length}筆 (${sumArea(allFields)}a)</span>
      <span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">🏠 保有: ${ownFields.length}筆 (${sumArea(ownFields)}a)</span>
      <span class="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold">🤝 受託: ${entFields.length}筆 (${sumArea(entFields)}a)</span>
    `;
  }

  const q = (document.getElementById('fieldManagerSearchInput')?.value || '').trim().toLowerCase();
  const filtered = allFields.filter(f => {
    const own = f.ownership === 'entrusted' ? 'entrusted' : 'own';
    if (filter !== 'all' && own !== filter) return false;
    if (!q) return true;
    const hay = `${f.name} ${f.lot || ''} ${f.crop || ''} ${f.ownerName || ''} ${own === 'entrusted' ? '受託' : '保有'}`.toLowerCase();
    return hay.includes(q);
  });

  if (filtered.length === 0) {
    body.innerHTML = `<div class="p-6 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-center text-xs text-[var(--muted-foreground)]">該当する圃場がありません。上のフォームから新規追加できます。</div>`;
    return;
  }

  const renderGroupSection = (title, badgeCls, items) => {
    if (items.length === 0) return '';
    const cardsHtml = items.map(f => {
      const isEnt = f.ownership === 'entrusted';
      const ownTag = isEnt
        ? rawHtml('<span class="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">🤝 受託</span>')
        : rawHtml('<span class="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">🏠 保有</span>');
      const riceTag = f.riceCategory === 'limited'
        ? rawHtml('<span class="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[10px] font-bold">⭐限定米</span>')
        : '';
      const ownerNote = f.ownerName ? ` ／ 委託者: ${f.ownerName}` : '';
      return safeHtml`
        <div class="p-3 rounded-2xl bg-[var(--card)] border border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div class="space-y-0.5">
            <div class="flex items-center flex-wrap gap-1.5">
              ${ownTag}
              <span class="font-extrabold text-sm text-[var(--foreground)]">${f.name}</span>
              <span class="font-bold text-emerald-600">${f.area}a (${(f.area / 10).toFixed(1)}反)</span>
              ${riceTag}
            </div>
            <div class="text-[var(--muted-foreground)]">🌾 ${f.crop || '未設定'} ／ 📍 ${f.lot || '地番未設定'}${ownerNote}</div>
          </div>
          <div class="flex items-center flex-wrap gap-1.5 shrink-0">
            <button type="button" data-action="toggleFieldOwnership" data-arg="${f.id}" class="px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] font-bold hover:opacity-80" title="保有と受託を切り替え">🔄 ${isEnt ? '保有へ' : '受託へ'}</button>
            <button type="button" data-action="editFieldInManager" data-arg="${f.id}" class="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold hover:bg-sky-700">✏️ 編集</button>
            <button type="button" data-action="deleteFieldFromManager" data-arg="${f.id}" class="px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 font-bold hover:bg-red-500/20">🗑️ 削除</button>
          </div>
        </div>
      `;
    }).join('');
    return safeHtml`
      <div class="space-y-2">
        <div class="flex items-center justify-between text-xs font-extrabold px-1">
          <span class="${badgeCls}">${title}（${items.length}筆 ／ 計${sumArea(items)}a）</span>
        </div>
        <div class="space-y-2">${rawHtml(cardsHtml)}</div>
      </div>
    `;
  };

  const fOwn = filtered.filter(f => (f.ownership || 'own') !== 'entrusted');
  const fEnt = filtered.filter(f => f.ownership === 'entrusted');
  body.innerHTML =
    renderGroupSection('🏠 保有圃場グループ', 'text-emerald-700 dark:text-emerald-300', fOwn) +
    renderGroupSection('🤝 受託圃場グループ', 'text-indigo-700 dark:text-indigo-300', fEnt);
}
