// Feature: Work Input, Preview, Submit/Edit/Rollback, Diary Timeline
function setTodayWorkDate() {
  const el = document.getElementById('workDateInput');
  if (el) {
    el.value = getTodayIsoDate();
    recalculatePreview();
  }
}

function renderSelectOptions() {
  const mSel = document.getElementById('machineSelect');
  const curM = mSel.value;
  mSel.innerHTML = Object.values(machines).map(m => {
    const warn = (m.nextMaint - m.currentHour) <= 10 ? ' ⚠️点検近し' : '';
    return `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} (現在 ${m.currentHour.toFixed(1)}h${warn})</option>`;
  }).join('') + `<option value="NONE">機械なし（手作業・見回り）</option>`;
  mSel.value = machines[curM] ? curM : (Object.keys(machines)[0] || 'NONE');

  const fSel = document.getElementById('fertilizerSelect');
  const curF = fSel.value;
  const fertVals = Object.values(fertilizers);
  fSel.innerHTML = fertVals.length > 0
    ? fertVals.map(f =>
      `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)} (${f.unitKg}kg/袋 | N${f.n}-P${f.p}-K${f.k} | 残${f.stock}袋)</option>`
    ).join('')
    : `<option value="">未登録（＋追加 または 資源タブから登録）</option>`;
  fSel.value = fertilizers[curF] ? curF : (Object.keys(fertilizers)[0] || '');

  const pSel = document.getElementById('pesticideSelect');
  const curP = pSel.value;
  const catFilter = (typeof UiState !== 'undefined' && UiState.inputPestCategoryFilter) || 'all';
  const matchesPestCat = (p) => {
    const c = (p && p.riceCategory) || 'general';
    if (catFilter === 'all') return true;
    if (catFilter === 'limited') return c === 'limited' || c === 'both';
    if (catFilter === 'general') return c === 'general' || c === 'both';
    return true;
  };
  const pestCatTag = (p) => {
    const c = (p && p.riceCategory) || 'general';
    if (c === 'limited') return '[限定米用] ';
    if (c === 'both') return '[共用] ';
    return '[一般米用] ';
  };
  const pestVals = Object.values(pesticides).filter(matchesPestCat);
  pSel.innerHTML = pestVals.length > 0
    ? pestVals.map(p => {
      const ing = p.activeIngredient ? `成分:${p.activeIngredient} / ` : '';
      const st = formatPesticideStock_(p);
      return `<option value="${escapeHtml(p.id)}">${escapeHtml(pestCatTag(p))}${escapeHtml(p.name)} (${escapeHtml(p.regNo)} | ${escapeHtml(ing)}上限${p.maxUse}回・PHI${p.phiDays}日 | 残${st.totalLabel})</option>`;
    }).join('')
    : `<option value="">${Object.keys(pesticides).length > 0 ? '該当カテゴリーの農薬なし（タブ3で区分設定可）' : '未登録（＋追加 または 資源タブから登録）'}</option>`;
  pSel.value = pestVals.some(p => p.id === curP) ? curP : (pestVals[0]?.id || '');

  const pMixSel = document.getElementById('pesticideMixSelect');
  if (pMixSel) {
    const curMix = pMixSel.value || 'NONE';
    pMixSel.innerHTML = `<option value="NONE">混用なし（1剤単独散布）</option>` +
      pestVals.map(p => {
        const ing = p.activeIngredient ? `成分:${p.activeIngredient} / ` : '';
        return `<option value="${escapeHtml(p.id)}">＋混用: ${escapeHtml(pestCatTag(p))}${escapeHtml(p.name)} (${escapeHtml(ing)}上限${p.maxUse}回・収穫前${p.phiDays}日)</option>`;
      }).join('');
    pMixSel.value = pestVals.some(p => p.id === curMix) ? curMix : 'NONE';
  }

  renderWorkCatUi_();
  renderFertTypeButtons_();
  renderPestSubTypeButtons_();
  renderHerbSubTypeButtons_();
  renderNurseryStageButtons_();
  renderNurseryOwnershipButtons_();
  renderWorkerSelectUi_();

  const cSel = document.getElementById('workConsumableSelect');
  if (cSel) {
    const curC = cSel.value || 'NONE';
    const cList = Array.isArray(consumables) ? consumables : [];
    cSel.innerHTML = `<option value="NONE">なし（消耗資材の消費なし）</option>` +
      cList.map(c => `<option value="${escapeHtml(c.id)}">🧤 ${escapeHtml(c.name)}（残 ${c.stock}${escapeHtml(c.unit || '個')} / ${escapeHtml(c.category || '消耗品')}）</option>`).join('');
    cSel.value = cList.some(c => c.id === curC) ? curC : 'NONE';
  }
}

function getWorkers_() {
  return Array.isArray(workers) ? workers : [];
}

function renderWorkerSelectUi_(selectName) {
  const list = getWorkers_();
  const sel = document.getElementById('workerNameInput');
  if (sel) {
    const prev = selectName !== undefined ? selectName : sel.value;
    const opts = [...list];
    if (prev && !opts.includes(prev)) opts.push(prev);
    sel.innerHTML = opts.length > 0
      ? opts.map(w => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('')
      : `<option value="">作業者未登録（👤＋から追加）</option>`;
    sel.value = opts.includes(prev) ? prev : (opts[0] || '');
  }

  const chipHtml = list.length > 0
    ? list.map(w => {
        const delBtn = `<button type="button" data-action="deleteCustomWorker" data-arg="${escapeHtml(w)}" class="ml-1 px-1.5 py-0.5 rounded bg-red-500/15 hover:bg-red-500/30 text-red-600 font-bold" title="この作業者を削除">✕</button>`;
        return `<span class="inline-flex items-center px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] text-xs font-semibold">👤 ${escapeHtml(w)}${delBtn}</span>`;
      }).join('')
    : '<span class="text-xs text-[var(--muted-foreground)]">作業者が未登録です。上の入力欄から追加してください。</span>';

  ['quickWorkerChipList', 'settingsWorkerChipList'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = chipHtml;
  });
  renderMultiWorkerChips_();
}

function getSelectedWorkersList_() {
  const primary = (document.getElementById('workerNameInput')?.value || '').trim();
  const extras = Array.isArray(UiState.selectedExtraWorkers) ? UiState.selectedExtraWorkers : [];
  const res = [];
  if (primary) res.push(primary);
  extras.forEach(w => {
    const s = String(w || '').trim();
    if (s && !res.includes(s)) res.push(s);
  });
  return res;
}

function getSelectedWorkersDisplay_() {
  const list = getSelectedWorkersList_();
  if (list.length > 1) {
    const hrsMap = getSelectedWorkerHoursMap_();
    const hasDiff = list.some(w => hrsMap[w] !== currentDuration);
    if (hasDiff) {
      return list.map(w => `${w}(${Number(hrsMap[w]).toFixed(1)}h)`).join('・');
    }
    return list.join('・');
  }
  if (list.length === 1) return list[0];
  return getFarmProfile_().defaultWorker || '';
}

function getSelectedWorkerHoursMap_() {
  const list = getSelectedWorkersList_();
  const overrides = (UiState.workerHoursMap && typeof UiState.workerHoursMap === 'object') ? UiState.workerHoursMap : {};
  const out = {};
  list.forEach(w => {
    const ov = overrides[w];
    out[w] = (ov !== undefined && ov !== null && Number.isFinite(Number(ov)))
      ? Math.max(0, Math.round(Number(ov) * 10) / 10)
      : (Math.round((Number(currentDuration) || 0) * 10) / 10);
  });
  return out;
}

function renderMultiWorkerHoursUi_() {
  const box = document.getElementById('multiWorkerHoursBox');
  if (!box) return;
  const selList = getSelectedWorkersList_();
  if (selList.length < 2) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  const hrsMap = getSelectedWorkerHoursMap_();
  const totalManHours = Math.round(selList.reduce((s, w) => s + (Number(hrsMap[w]) || 0), 0) * 10) / 10;
  const hasOverride = Object.keys(UiState.workerHoursMap || {}).some(k => selList.includes(k));
  const inputsHtml = selList.map(w => {
    const hVal = Number(hrsMap[w] ?? currentDuration).toFixed(1);
    return `<label class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] font-semibold text-[11px] text-[var(--foreground)]">
      <span>👤 ${escapeHtml(w)}</span>
      <input type="number" step="0.5" min="0" max="24" value="${hVal}" data-input="setWorkerIndividualHours" data-change="setWorkerIndividualHours" data-arg="${escapeHtml(w)}" class="w-14 px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-center font-bold text-xs text-[var(--foreground)]">
      <span class="text-[var(--muted-foreground)]">h</span>
    </label>`;
  }).join('');
  const resetBtn = hasOverride
    ? `<button type="button" data-action="resetWorkerIndividualHours" class="px-2 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] text-[11px] font-bold hover:opacity-80">↺ 全員同じ時間に戻す</button>`
    : '';
  box.innerHTML = `<span class="font-bold text-[var(--muted-foreground)] shrink-0">⏱️ 個別作業時間:</span>${inputsHtml}<span class="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-extrabold">延べ ${totalManHours.toFixed(1)}h</span>${resetBtn}`;
}

function setWorkerIndividualHours(workerName, rawVal) {
  const w = String(workerName || '').trim();
  if (!w) return;
  if (!UiState.workerHoursMap || typeof UiState.workerHoursMap !== 'object') UiState.workerHoursMap = {};
  const v = Math.max(0, Math.round((Number(rawVal) || 0) * 10) / 10);
  UiState.workerHoursMap[w] = v;
  const box = document.getElementById('multiWorkerHoursBox');
  if (box) {
    const selList = getSelectedWorkersList_();
    const hrsMap = getSelectedWorkerHoursMap_();
    const totalManHours = Math.round(selList.reduce((s, name) => s + (Number(hrsMap[name]) || 0), 0) * 10) / 10;
    const badge = box.querySelector('span.rounded-full');
    if (badge) badge.textContent = `延べ ${totalManHours.toFixed(1)}h`;
  }
  recalculatePreview();
}

function resetWorkerIndividualHours() {
  UiState.workerHoursMap = {};
  renderMultiWorkerHoursUi_();
  recalculatePreview();
}

function renderMultiWorkerChips_() {
  const bar = document.getElementById('multiWorkerBar');
  const wrap = document.getElementById('multiWorkerChips');
  if (!bar || !wrap) return;
  const list = getWorkers_();
  const primary = (document.getElementById('workerNameInput')?.value || '').trim();
  const extras = Array.isArray(UiState.selectedExtraWorkers)
    ? UiState.selectedExtraWorkers.filter(w => w !== primary && list.includes(w))
    : [];
  UiState.selectedExtraWorkers = extras;

  if (list.length < 2) {
    bar.classList.add('hidden');
    wrap.innerHTML = '';
    return;
  }

  bar.classList.remove('hidden');
  const chips = list.map(w => {
    if (w === primary) {
      return `<span class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] shadow-sm">⭐ 主: ${escapeHtml(w)}</span>`;
    }
    const isSel = extras.includes(w);
    const cls = isSel
      ? 'px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500 font-bold text-[11px] transition'
      : 'px-2.5 py-1 rounded-lg bg-[var(--card)] text-[var(--muted-foreground)] border border-[var(--border)] hover:border-emerald-500/50 font-semibold text-[11px] transition';
    return `<button type="button" data-action="toggleExtraWorker" data-arg="${escapeHtml(w)}" class="${cls}">${isSel ? '☑️' : '＋'} ${escapeHtml(w)}</button>`;
  }).join('');

  const allSelected = extras.length >= list.length - (primary && list.includes(primary) ? 1 : 0);
  const bulkBtn = allSelected
    ? `<button type="button" data-action="selectAllWorkers" data-arg="false" class="px-2 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] text-[11px] font-bold hover:opacity-80">1名に戻す</button>`
    : `<button type="button" data-action="selectAllWorkers" data-arg="true" class="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[11px] font-bold hover:opacity-80">👥 全員選択</button>`;
  const countBadge = extras.length > 0
    ? `<span class="px-2 py-0.5 rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">計 ${getSelectedWorkersList_().length}名</span>`
    : '';
  wrap.innerHTML = chips + bulkBtn + countBadge;
  renderMultiWorkerHoursUi_();
}

function onPrimaryWorkerChange() {
  const primary = (document.getElementById('workerNameInput')?.value || '').trim();
  if (Array.isArray(UiState.selectedExtraWorkers)) {
    UiState.selectedExtraWorkers = UiState.selectedExtraWorkers.filter(w => w !== primary);
  }
  renderMultiWorkerChips_();
  recalculatePreview();
}

function toggleExtraWorker(workerName) {
  const w = String(workerName || '').trim();
  const primary = (document.getElementById('workerNameInput')?.value || '').trim();
  if (!w || w === primary) return;
  const cur = Array.isArray(UiState.selectedExtraWorkers) ? [...UiState.selectedExtraWorkers] : [];
  if (cur.includes(w)) {
    UiState.selectedExtraWorkers = cur.filter(x => x !== w);
  } else {
    cur.push(w);
    UiState.selectedExtraWorkers = cur;
  }
  renderMultiWorkerChips_();
  recalculatePreview();
}

function selectAllWorkers(enableAll) {
  const list = getWorkers_();
  const primary = (document.getElementById('workerNameInput')?.value || '').trim();
  UiState.selectedExtraWorkers = enableAll ? list.filter(w => w !== primary) : [];
  renderMultiWorkerChips_();
  recalculatePreview();
}

function addCustomWorker(source) {
  const isQuick = source === 'quick';
  const inputEl = document.getElementById(isQuick ? 'quickWorkerNewInput' : 'settingsWorkerNewInput');
  const name = (inputEl?.value || '').trim();
  if (!name) {
    showToast('⚠️ 入力確認', '登録する作業者名を入力してください（例：高橋 誠）。');
    return;
  }
  const list = getWorkers_();
  if (list.includes(name)) {
    showToast('⚠️ 重複エラー', `作業者「${name}」はすでにリストに登録されています。`);
    renderWorkerSelectUi_(name);
    recalculatePreview();
    return;
  }
  workers = [...list, name];
  if (inputEl) inputEl.value = '';
  commitStateChange_();
  renderWorkerSelectUi_(name);
  recalculatePreview();
  showToast(`✅ 作業者「${name}」をリストに追加しました`, 'プルダウンからすぐに選択できます。');
}

function deleteCustomWorker(workerName) {
  const list = getWorkers_();
  if (!list.includes(workerName)) return;
  workers = list.filter(w => w !== workerName);
  commitStateChange_();
  renderWorkerSelectUi_('');
  recalculatePreview();
  showToast(`🗑️ 作業者「${workerName}」をリストから削除しました`, '過去の日誌履歴の作業者名はそのまま保持されます。');
}

function getWorkCategories_() {
  if (Array.isArray(workCategories) && workCategories.length > 0) return workCategories;
  return typeof DEFAULT_WORK_CATEGORIES !== 'undefined' ? DEFAULT_WORK_CATEGORIES : [];
}

function renderWorkCatUi_() {
  const cats = getWorkCategories_();
  const btnWrap = document.getElementById('workCatButtons');
  if (btnWrap) {
    if (!cats.some(c => c.id === currentWorkCat) && cats.length > 0) {
      currentWorkCat = cats.find(c => c.id === '施肥')?.id || cats[0].id;
    }
    btnWrap.innerHTML = cats.map(c => {
      const isAct = c.id === currentWorkCat;
      const cls = isAct
        ? 'work-cat-btn py-2.5 px-2 rounded-xl border text-xs font-bold transition bg-emerald-600 text-white border-emerald-600 shadow-sm'
        : 'work-cat-btn py-2.5 px-2 rounded-xl border text-xs font-bold transition bg-[var(--card)] text-[var(--foreground)] border-[var(--border)] hover:bg-[var(--secondary)]';
      return `<button type="button" data-action="selectWorkCat" data-arg="${escapeHtml(c.id)}" data-cat="${escapeHtml(c.id)}" class="${cls}">${escapeHtml(c.icon || '🛠️')} ${escapeHtml(c.label || c.id)}</button>`;
    }).join('');
  }

  const chipWrap = document.getElementById('workCatChipList');
  if (chipWrap) {
    chipWrap.innerHTML = cats.map(c => {
      const delBtn = c.locked
        ? `<span class="text-[10px] text-[var(--muted-foreground)] ml-1" title="専用計算と連動しているため固定">🔒</span>`
        : `<button type="button" data-action="deleteCustomWorkCat" data-arg="${escapeHtml(c.id)}" class="ml-1 px-1.5 py-0.5 rounded bg-red-500/15 hover:bg-red-500/30 text-red-600 font-bold" title="この作業内容を削除">✕</button>`;
      return `<span class="inline-flex items-center px-2.5 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)]">${escapeHtml(c.icon || '🛠️')} ${escapeHtml(c.label || c.id)}${delBtn}</span>`;
    }).join('');
  }

  const filterSel = document.getElementById('diaryCatFilter');
  if (filterSel) {
    const prev = filterSel.value || 'ALL';
    filterSel.innerHTML = `<option value="ALL">すべての分類</option>` +
      cats.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon || '🛠️')} ${escapeHtml(c.label || c.id)}</option>`).join('');
    filterSel.value = [...filterSel.options].some(o => o.value === prev) ? prev : 'ALL';
  }
}

function addCustomWorkCat() {
  const nameEl = document.getElementById('newWorkCatName');
  const iconEl = document.getElementById('newWorkCatIcon');
  const rawName = (nameEl?.value || '').trim();
  const icon = (iconEl?.value || '🛠️').trim();
  if (!rawName) {
    showToast('⚠️ 入力確認', '追加する作業内容名を入力してください（例：水管理、中干し、溝切り）。');
    return;
  }
  const cats = getWorkCategories_();
  if (cats.some(c => c.id === rawName || c.label === rawName)) {
    showToast('⚠️ 重複エラー', `「${rawName}」はすでに登録されています。`);
    return;
  }
  workCategories = [...cats, { id: rawName, label: rawName, icon }];
  if (nameEl) nameEl.value = '';
  commitStateChange_();
  selectWorkCat(rawName);
  showToast(`✅ 作業内容「${icon} ${rawName}」を追加しました`, 'すぐに日誌入力・タイムライン絞り込み・チーム作業指示で使えます。');
}

function deleteCustomWorkCat(catId) {
  if (!catId) return;
  if (catId === '日誌のみ' || catId === '育苗' || catId === '施肥' || catId === '農薬散布' || catId === '除草' || catId === '収穫' || catId === '乾燥調整' || catId === 'その他') {
    showToast('🔒 削除できません', '「日誌のみ」「育苗」「施肥」「農薬散布」「除草」「収穫」「乾燥調整」「その他」は標準項目のため削除できません。');
    return;
  }
  const cats = getWorkCategories_();
  if (!cats.some(c => c.id === catId)) return;
  workCategories = cats.filter(c => c.id !== catId);
  if (currentWorkCat === catId) {
    currentWorkCat = '施肥';
  }
  commitStateChange_();
  selectWorkCat(currentWorkCat);
  showToast(`🗑️ 作業内容「${catId}」を削除しました`, '過去の作業履歴はそのまま保持されます。');
}

function resetWorkCategories() {
  if (typeof DEFAULT_WORK_CATEGORIES === 'undefined') return;
  workCategories = DEFAULT_WORK_CATEGORIES.map(c => ({ ...c }));
  if (!workCategories.some(c => c.id === currentWorkCat)) {
    currentWorkCat = '施肥';
  }
  commitStateChange_();
  selectWorkCat(currentWorkCat);
  showToast('↺ 作業内容を標準設定に戻しました', workCategories.map(c => c.label).join('・'));
}

function renderFertTypeButtons_() {
  const active = currentFertType || '初期';
  ['初期', '追肥', '土壌改良剤'].forEach(t => {
    const btn = document.getElementById('fertTypeBtn-' + t);
    if (!btn) return;
    if (t === active) {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow-sm transition';
    } else {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] transition';
    }
  });
}

function selectFertType(fertType) {
  const valid = ['初期', '追肥', '土壌改良剤'];
  currentFertType = valid.includes(fertType) ? fertType : '初期';
  renderFertTypeButtons_();
  recalculatePreview();
}

function renderPestSubTypeButtons_() {
  const active = currentPestSubType || 'カメムシ';
  ['カメムシ', '殺菌剤'].forEach(t => {
    const btn = document.getElementById('pestSubTypeBtn-' + t);
    if (!btn) return;
    if (t === active) {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 text-white shadow-sm transition';
    } else {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] transition';
    }
  });
}

function selectPestSubType(subType) {
  const valid = ['カメムシ', '殺菌剤'];
  currentPestSubType = valid.includes(subType) ? subType : 'カメムシ';
  renderPestSubTypeButtons_();
  recalculatePreview();
}

function renderHerbSubTypeButtons_() {
  const active = currentHerbSubType || '初期';
  ['初期', '中期'].forEach(t => {
    const btn = document.getElementById('herbSubTypeBtn-' + t);
    if (!btn) return;
    if (t === active) {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow-sm transition';
    } else {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] transition';
    }
  });
}

function selectHerbSubType(subType) {
  const valid = ['初期', '中期'];
  currentHerbSubType = valid.includes(subType) ? subType : '初期';
  renderHerbSubTypeButtons_();
  recalculatePreview();
}

function renderNurseryStageButtons_() {
  const active = currentNurseryStage || '催芽';
  ['催芽', '種まき', '育苗管理'].forEach(st => {
    const btn = document.getElementById('nurseryStageBtn-' + st);
    if (!btn) return;
    if (st === active) {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow-sm transition';
    } else {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] transition';
    }
  });
  const soakSec = document.getElementById('nurserySoakSection');
  const seedSec = document.getElementById('nurserySeedingSection');
  if (soakSec) soakSec.classList.toggle('hidden', active === '種まき');
  if (seedSec) seedSec.classList.toggle('hidden', active === '催芽');
}

function selectNurseryStage(stage) {
  const valid = ['催芽', '種まき', '育苗管理'];
  currentNurseryStage = valid.includes(stage) ? stage : '催芽';
  renderNurseryStageButtons_();
  recalculatePreview();
}

function getNurseryOwnershipLabel_(own) {
  if (own === 'outsource') return '委託';
  if (own === 'entrusted') return '受託';
  return '自前';
}

function renderNurseryOwnershipButtons_() {
  const active = currentNurseryOwnership || 'own';
  ['own', 'outsource', 'entrusted'].forEach(k => {
    const btn = document.getElementById('nurseryOwnBtn-' + k);
    if (!btn) return;
    if (k === active) {
      btn.className = k === 'own'
        ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white shadow-sm transition'
        : (k === 'outsource'
          ? 'px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 text-white shadow-sm transition'
          : 'px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-sm transition');
    } else {
      btn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)] transition';
    }
  });
  const sec = document.getElementById('nurseryContractSection');
  if (sec) sec.classList.toggle('hidden', active === 'own');
  const pLbl = document.getElementById('nurseryPartnerLabel');
  const aLbl = document.getElementById('nurseryAmountLabel');
  if (pLbl) pLbl.textContent = active === 'entrusted' ? '🤝 受託元（依頼主名）' : '📤 委託先（育苗センター等）';
  if (aLbl) aLbl.textContent = active === 'entrusted' ? '💴 受託金額 (円・任意)' : '💴 委託料 (円・任意)';
}

function selectNurseryOwnership(own) {
  const valid = ['own', 'outsource', 'entrusted'];
  currentNurseryOwnership = valid.includes(own) ? own : 'own';
  renderNurseryOwnershipButtons_();
  recalculatePreview();
}

function setInputPestCategoryFilter(cat) {
  UiState.inputPestCategoryFilter = (cat === 'general' || cat === 'limited') ? cat : 'all';
  ['all', 'general', 'limited'].forEach(k => {
    const btn = document.getElementById('inputPestCatBtn-' + k);
    if (!btn) return;
    if (k === UiState.inputPestCategoryFilter) {
      btn.className = k === 'limited'
        ? 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-600 text-white'
        : 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 text-white';
    } else {
      btn.className = 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)]';
    }
  });
  renderSelectOptions();
  recalculatePreview();
}

function getSelectedPesticideIdsFromUi_() {
  const p1 = document.getElementById('pesticideSelect')?.value || '';
  const p2 = document.getElementById('pesticideMixSelect')?.value || 'NONE';
  const ids = p1 ? [p1] : [];
  if (p2 && p2 !== 'NONE' && p2 !== p1) ids.push(p2);
  return ids;
}


function renderInputFieldGrid() {
  const container = document.getElementById('inputFieldGrid');
  if (!container) return;
  if (!Array.isArray(fieldsData) || fieldsData.length === 0) {
    container.innerHTML = `
      <div class="col-span-2 sm:col-span-3 p-4 rounded-2xl border-2 border-dashed border-emerald-500/40 bg-emerald-500/5 text-center space-y-1.5">
        <div class="text-xs font-bold text-emerald-700">🌱 まだ圃場（田んぼ）が登録されていません</div>
        <div class="text-[11px] text-[var(--muted-foreground)]">上の「🗺️ 航空写真マップで選択」から田んぼを囲んで新規追加するか、タブ5「🔄 他社データ移行・設定」からCSV/GeoJSONを取り込んでください。</div>
      </div>
    `;
    refreshInteractiveMaps_();
    return;
  }
  container.innerHTML = fieldsData.map(f => {
    const isSel = selectedFieldIds.includes(f.id);
    const activeCls = isSel
      ? 'border-2 border-emerald-600 bg-emerald-500/15 text-[var(--foreground)] shadow-sm'
      : 'border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:border-emerald-500/50';
    const checkIcon = isSel ? '☑️' : '⬜';
    const alertCnt = Array.isArray(f.alerts) ? f.alerts.length : 0;
    const alertBadge = alertCnt > 0 ? rawHtml(safeHtml`<span class="text-xs text-amber-600 font-bold ml-1" title="見回りアラート ${alertCnt}件">⚠️${alertCnt}</span>`) : '';
    const ownBadge = f.ownership === 'entrusted'
      ? rawHtml('<span class="px-1 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold ml-1">🤝受託</span>')
      : rawHtml('<span class="px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold ml-1">🏠保有</span>');
    const riceBadge = f.riceCategory === 'limited' ? rawHtml('<span class="px-1 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[10px] font-bold ml-1">⭐限定米</span>') : '';
    const distBadge = f._distM !== undefined ? rawHtml(safeHtml`<span class="text-xs text-sky-600 font-semibold ml-1">(${f._distM}m)</span>`) : '';
    return safeHtml`
      <div data-action="toggleFieldSelection" data-arg="${f.id}" role="button" tabindex="0" class="cursor-pointer p-2.5 rounded-xl text-left transition ${activeCls}">
        <div class="flex items-center justify-between gap-1">
          <span class="text-xs font-bold text-[var(--foreground)] truncate">${checkIcon} ${f.name}${ownBadge}${riceBadge}${alertBadge}</span>
          <span class="text-xs font-bold text-emerald-600 shrink-0">${f.area}a</span>
        </div>
        <div class="flex items-center justify-between gap-1 mt-1">
          <span class="text-xs text-[var(--muted-foreground)] truncate">${f.lot} ${distBadge}</span>
          <button type="button" data-action="openFieldInGoogleMaps" data-arg="${f.id}" data-stop="true" class="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 hover:bg-sky-500/25 text-[10px] font-bold shrink-0" title="Googleマップでこの圃場を開く">📍Map</button>
        </div>
      </div>
    `;
  }).join('');
  refreshInteractiveMaps_();
}


function applyPreset(presetType) {
  const catMap = { fertilizer: '施肥', pesticide: '農薬散布', tillage: '耕起' };
  const targetCat = catMap[presetType] || '施肥';
  const sortedLogs = [...workLogs].sort((a, b) => dateKey_(b.date).localeCompare(dateKey_(a.date)));
  const latestLog = sortedLogs.find(l => l.cat === targetCat || (targetCat === '農薬散布' && l.cat === '防除'));

  const validFieldIds = (ids) => {
    const filtered = (ids || []).filter(id => fieldsData.some(f => f.id === id));
    return filtered.length > 0 ? filtered : fieldsData.slice(0, 3).map(f => f.id);
  };
  const validMachId = (id, fallback) => {
    if (id && machines[id]) return id;
    if (fallback && machines[fallback]) return fallback;
    return Object.keys(machines)[0] || 'NONE';
  };

  if (presetType === 'fertilizer') {
    selectedFieldIds = validFieldIds(latestLog?.fieldIds || ['F01', 'F02', 'F03']);
    currentDuration = Number(latestLog?.duration) || 2.0;
    currentBags = Number(latestLog?.inputQty) || 10;
    document.getElementById('machineSelect').value = validMachId(latestLog?.machineId, 'M01');
    const fertId = (latestLog?.materialId && fertilizers[latestLog.materialId])
      ? latestLog.materialId
      : (fertilizers['F01'] ? 'F01' : Object.keys(fertilizers)[0] || '');
    if (fertId) document.getElementById('fertilizerSelect').value = fertId;
    selectFertType(latestLog?.fertType || '初期');
    selectWorkCat('施肥');
  } else if (presetType === 'pesticide') {
    selectedFieldIds = validFieldIds(latestLog?.fieldIds || ['F01', 'F02', 'F03']);
    currentDuration = Number(latestLog?.duration) || 1.5;
    document.getElementById('machineSelect').value = validMachId(latestLog?.machineId, 'M03');
    const logPids = latestLog ? getLogPesticideIds(latestLog).filter(id => pesticides[id]) : [];
    const allPestKeys = Object.keys(pesticides);
    const p1 = logPids[0] || (pesticides['P01'] ? 'P01' : allPestKeys[0] || '');
    const p2 = logPids[1] || (!latestLog && pesticides['P02'] ? 'P02' : 'NONE');
    if (p1) document.getElementById('pesticideSelect').value = p1;
    if (document.getElementById('pesticideMixSelect')) {
      document.getElementById('pesticideMixSelect').value = (p2 && p2 !== p1 && pesticides[p2]) ? p2 : 'NONE';
    }
    const dilSel = document.getElementById('dilutionSelect');
    if (latestLog?.dilutionRate && dilSel) {
      const opt = [...dilSel.options].find(o => o.value.split('_')[0] === String(latestLog.dilutionRate));
      if (opt) dilSel.value = opt.value;
    } else if (dilSel) {
      dilSel.value = '8_0.8';
    }
    if (latestLog?.pestSubType && (latestLog.pestSubType === 'カメムシ' || latestLog.pestSubType === '殺菌剤')) {
      selectPestSubType(latestLog.pestSubType);
    }
    selectWorkCat('農薬散布');
  } else if (presetType === 'tillage') {
    selectedFieldIds = validFieldIds(latestLog?.fieldIds || fieldsData.slice(0, 3).map(f => f.id));
    currentDuration = Number(latestLog?.duration) || 2.0;
    document.getElementById('machineSelect').value = validMachId(latestLog?.machineId, 'M01');
    const fallbackCat = getWorkCategories_().some(c => c.id === '耕起') ? '耕起' : (getWorkCategories_()[0]?.id || '施肥');
    selectWorkCat(fallbackCat);
  }
  document.getElementById('durationValue').textContent = currentDuration.toFixed(1);
  document.getElementById('bagCountValue').textContent = currentBags;
  renderInputFieldGrid();
  recalculatePreview();
  showToast(
    latestLog ? `⚡ 直近の「${targetCat}」履歴（${latestLog.date}）を呼び出しました` : `⚡ 「${targetCat}」の標準プリセットを呼び出しました`,
    '対象圃場や数量を確認し、1タップで登録できます。'
  );
}

function selectWorkCat(cat) {
  const normalizedCat = cat === '防除' ? '農薬散布' : (cat === '除草剤' ? '除草' : cat);
  currentWorkCat = normalizedCat;
  document.querySelectorAll('.work-cat-btn').forEach(btn => {
    if (btn.dataset.cat === normalizedCat) {
      btn.className = 'work-cat-btn py-2.5 px-2 rounded-xl border text-xs font-bold transition bg-emerald-600 text-white border-emerald-600 shadow-sm';
    } else {
      btn.className = 'work-cat-btn py-2.5 px-2 rounded-xl border text-xs font-bold transition bg-[var(--card)] text-[var(--foreground)] border-[var(--border)] hover:bg-[var(--secondary)]';
    }
  });

  const fertPanel = document.getElementById('fertilizerPanel');
  const pestPanel = document.getElementById('pesticidePanel');
  const pestSubBar = document.getElementById('pestSubTypeBar');
  const herbSubBar = document.getElementById('herbSubTypeBar');
  const harvPanel = document.getElementById('harvestPanel');
  const nurseryPanel = document.getElementById('nurseryPanel');
  const dryingPanel = document.getElementById('dryingPanel');
  const nonePanel = document.getElementById('noMaterialPanel');
  const secTitle = document.getElementById('materialSectionTitle');

  fertPanel.classList.add('hidden');
  pestPanel.classList.add('hidden');
  if (harvPanel) harvPanel.classList.add('hidden');
  if (nurseryPanel) nurseryPanel.classList.add('hidden');
  if (dryingPanel) dryingPanel.classList.add('hidden');
  nonePanel.classList.add('hidden');

  if (normalizedCat === '施肥') {
    fertPanel.classList.remove('hidden');
    secTitle.textContent = '使用肥料・NPK自動積算（袋数を入れるだけで成分量を自動計算）';
  } else if (normalizedCat === '農薬散布') {
    pestPanel.classList.remove('hidden');
    if (pestSubBar) pestSubBar.classList.remove('hidden');
    if (herbSubBar) herbSubBar.classList.add('hidden');
    renderPestSubTypeButtons_();
    secTitle.textContent = '使用農薬（カメムシ／殺菌剤・混用対応）・希釈逆算 ＆ 安全基準チェック';
    toggleWeatherDetailPanel(true);
  } else if (normalizedCat === '除草') {
    pestPanel.classList.remove('hidden');
    if (pestSubBar) pestSubBar.classList.add('hidden');
    if (herbSubBar) herbSubBar.classList.remove('hidden');
    renderHerbSubTypeButtons_();
    secTitle.textContent = '使用除草剤（初期／中期）・希釈逆算 ＆ 安全基準（有効成分回数・PHI）チェック';
    toggleWeatherDetailPanel(true);
  } else if (normalizedCat === '収穫') {
    if (harvPanel) harvPanel.classList.remove('hidden');
    secTitle.textContent = '収穫・刈取記録（袋数・屑米を入れるだけで10a反収［俵/kg］と圃場別収量を自動按分）';
  } else if (normalizedCat === '育苗') {
    if (nurseryPanel) nurseryPanel.classList.remove('hidden');
    renderNurseryStageButtons_();
    renderNurseryOwnershipButtons_();
    secTitle.textContent = '🌱 育苗工程（自前・委託・受託 ／ 催芽・積算温度120℃・種まき／圃場未選択でも記録可）';
  } else if (normalizedCat === '乾燥調整') {
    if (dryingPanel) dryingPanel.classList.remove('hidden');
    const dryDateEl = document.getElementById('dryingDateInput');
    if (dryDateEl && !dryDateEl.value) {
      dryDateEl.value = document.getElementById('workDateInput')?.value || getTodayIsoDate();
      dryDateEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
    secTitle.textContent = '🌬️ 乾燥調整記録（乾燥調整日・仕上がり水分・玄米袋数／圃場未選択でも記録可）';
  } else if (normalizedCat === '日誌のみ') {
    nonePanel.classList.remove('hidden');
    secTitle.textContent = '📝 日誌のみモード（圃場・資材・機械なしでも、天候とメモだけでそのまま記録できます）';
    const mSel = document.getElementById('machineSelect');
    if (mSel && !editingLogId) mSel.value = 'NONE';
  } else {
    nonePanel.classList.remove('hidden');
    secTitle.textContent = `使用資材（${normalizedCat}：資材消費なし・圃場未選択でも記録可）`;
  }
  recalculatePreview();
}

function syncAvgTempFromMinMax() {
  const minRaw = document.getElementById('workTempMinInput')?.value;
  const maxRaw = document.getElementById('workTempMaxInput')?.value;
  const avgEl = document.getElementById('workTempInput');
  if (avgEl && minRaw !== '' && maxRaw !== '' && minRaw !== undefined && maxRaw !== undefined) {
    const minV = Number(minRaw);
    const maxV = Number(maxRaw);
    if (Number.isFinite(minV) && Number.isFinite(maxV)) {
      avgEl.value = String(Math.round(((minV + maxV) / 2) * 10) / 10);
    }
  }
  recalculatePreview();
}

function toggleWeatherDetailPanel(forceOpen) {
  const panel = document.getElementById('weatherDetailPanel');
  const btn = document.getElementById('weatherDetailToggleBtn');
  if (!panel) return;
  const open = forceOpen !== undefined ? forceOpen : panel.classList.contains('hidden');
  if (open) {
    panel.classList.remove('hidden');
    if (btn) btn.textContent = '🌦️ 詳細気象（降水量・風向・風速）▲';
  } else {
    panel.classList.add('hidden');
    if (btn) btn.textContent = '🌦️ 詳細気象（降水量・風向・風速）▼';
  }
}

function adjustWasteRiceKg(delta) {
  const el = document.getElementById('harvestWasteKgInput');
  if (!el) return;
  const cur = Math.max(0, Number(el.value) || 0);
  el.value = Math.max(0, cur + delta);
  recalculatePreview();
}

function syncHarvestBagUi_() {
  const el = document.getElementById('harvestBagValue');
  if (!el) return;
  if (el.tagName === 'INPUT') el.value = String(currentHarvestBags);
  else el.textContent = String(currentHarvestBags);
}

function adjustHarvestBags(delta) {
  currentHarvestBags = Math.max(0, Math.round((Number(currentHarvestBags) || 0) + delta));
  syncHarvestBagUi_();
  recalculatePreview();
}

function setHarvestBagsFromInput(rawVal) {
  const n = Math.max(0, Math.round(Number(rawVal) || 0));
  currentHarvestBags = n;
  recalculatePreview();
}

function adjustDuration(delta) {
  currentDuration = Math.max(0, Math.round((currentDuration + delta) * 10) / 10);
  document.getElementById('durationValue').textContent = currentDuration.toFixed(1);
  if (typeof renderMultiWorkerHoursUi_ === 'function') renderMultiWorkerHoursUi_();
  recalculatePreview();
}

function adjustBags(delta) {
  currentBags = Math.max(1, currentBags + delta);
  document.getElementById('bagCountValue').textContent = currentBags;
  recalculatePreview();
}


function computeFertilizerPreview_(totalArea) {
  const fertId = document.getElementById('fertilizerSelect').value;
  const rawFert = fertilizers[fertId] || Object.values(fertilizers)[0];
  const fert = rawFert || { unitKg: 20, n: 0, p: 0, k: 0, name: '未登録', stock: 0 };
  const totalKg = currentBags * fert.unitKg;
  const fertPer10a = totalArea > 0 ? (totalKg / (totalArea / 10)) : 0;
  const nTotal = totalKg * (fert.n / 100);
  const pTotal = totalKg * (fert.p / 100);
  const kTotal = totalKg * (fert.k / 100);

  document.getElementById('totalKgValue').textContent = totalKg;
  document.getElementById('calcFertPer10a').textContent = fertPer10a.toFixed(1);
  document.getElementById('calcNPer10a').textContent = (fertPer10a * (fert.n / 100)).toFixed(2);
  document.getElementById('calcPPer10a').textContent = (fertPer10a * (fert.p / 100)).toFixed(2);
  document.getElementById('calcKPer10a').textContent = (fertPer10a * (fert.k / 100)).toFixed(2);
  document.getElementById('calcNTotal').textContent = nTotal.toFixed(1);
  document.getElementById('calcPTotal').textContent = pTotal.toFixed(1);
  document.getElementById('calcKTotal').textContent = kTotal.toFixed(1);
  return { rawFert, fert, totalKg, nTotal };
}

function computeHarvestPreview_(totalArea) {
  const harvTotalKg = currentHarvestBags * 30;
  const wasteKg = Math.max(0, Number(document.getElementById('harvestWasteKgInput')?.value) || 0);
  const wasteRatePct = (harvTotalKg + wasteKg) > 0 ? (wasteKg / (harvTotalKg + wasteKg)) * 100 : 0;
  const yieldKg10a = totalArea > 0 ? (harvTotalKg / (totalArea / 10)) : 0;
  const yieldTawara10a = yieldKg10a / 60;
  if (document.getElementById('calcHarvestTotalKg')) {
    document.getElementById('calcHarvestTotalKg').textContent = harvTotalKg.toLocaleString('ja-JP');
    document.getElementById('calcYieldKg10a').textContent = Math.round(yieldKg10a).toLocaleString('ja-JP');
    document.getElementById('calcYieldTawara10a').textContent = yieldTawara10a.toFixed(1);
    if (document.getElementById('calcHarvestWasteKg')) {
      document.getElementById('calcHarvestWasteKg').textContent = wasteKg.toLocaleString('ja-JP');
    }
    if (document.getElementById('calcHarvestWasteRate')) {
      document.getElementById('calcHarvestWasteRate').textContent = wasteRatePct.toFixed(1);
    }
  }
  return { harvTotalKg, wasteKg, wasteRatePct, yieldTawara10a };
}

function computeNurseryPreview_() {
  const stage = currentNurseryStage || '催芽';
  const ownership = currentNurseryOwnership || 'own';
  const ownershipLabel = getNurseryOwnershipLabel_(ownership);
  const partner = (document.getElementById('nurseryPartnerInput')?.value || '').trim();
  const amountYen = Math.max(0, Math.round(Number(document.getElementById('nurseryAmountInput')?.value || 0)));
  const workDate = document.getElementById('workDateInput')?.value || getTodayIsoDate();
  const soakStart = document.getElementById('nurserySoakStartInput')?.value || '';
  const waterTemp = Math.max(0, Number(document.getElementById('nurseryWaterTempInput')?.value) || 0);
  const manualDaysRaw = (document.getElementById('nurseryElapsedDaysInput')?.value ?? '').trim();
  let elapsedDays = 0;
  if (manualDaysRaw !== '') {
    elapsedDays = Math.max(0, Number(manualDaysRaw) || 0);
  } else if (soakStart) {
    const startMs = parseLocalDateMs_(soakStart);
    const workMs = parseLocalDateMs_(workDate);
    if (Number.isFinite(startMs) && Number.isFinite(workMs)) {
      elapsedDays = Math.max(1, Math.round((workMs - startMs) / 86400000) + 1);
    }
  }
  const targetTemp = 120;
  const accumTemp = Math.round(elapsedDays * waterTemp * 10) / 10;
  const pct = Math.min(100, Math.round((accumTemp / targetTemp) * 100));
  const remainingTemp = Math.max(0, Math.round((targetTemp - accumTemp) * 10) / 10);
  const remainingDays = (remainingTemp > 0 && waterTemp > 0) ? Math.ceil(remainingTemp / waterTemp) : 0;

  const variety = (document.getElementById('nurseryVarietyInput')?.value || '').trim() || getFarmProfile_().defaultCrop || 'コシヒカリ (BL)';
  const boxes = Math.max(0, Number(document.getElementById('nurseryBoxesInput')?.value) || 0);
  const seedUsedKg = Math.max(0, Math.round((Number(document.getElementById('nurserySeedUsedKgInput')?.value) || 0) * 10) / 10);
  const soilUsedKg = Math.max(0, Math.round((Number(document.getElementById('nurserySoilUsedKgInput')?.value) || 0) * 10) / 10);

  const supplies = typeof ensureNurserySupplies_ === 'function'
    ? ensureNurserySupplies_(typeof nurserySupplies !== 'undefined' ? nurserySupplies : null)
    : { seedPaddy: { stockKg: 0, purchasedKg: 0 }, bedSoil: { stockKg: 0, purchasedKg: 0 } };
  const seedBadge = document.getElementById('nurserySeedStockBadge');
  const soilBadge = document.getElementById('nurserySoilStockBadge');
  if (seedBadge) {
    seedBadge.textContent = `🌾 種籾：現在庫 ${supplies.seedPaddy.stockKg.toFixed(1)}kg（累計購入 ${supplies.seedPaddy.purchasedKg.toFixed(1)}kg）`;
  }
  if (soilBadge) {
    soilBadge.textContent = `🪴 培土：現在庫 ${supplies.bedSoil.stockKg.toFixed(1)}kg（累計購入 ${supplies.bedSoil.purchasedKg.toFixed(1)}kg）`;
  }

  const accumEl = document.getElementById('calcNurseryAccumTemp');
  const pctEl = document.getElementById('calcNurseryProgressPct');
  const barEl = document.getElementById('calcNurseryProgressBar');
  const statusEl = document.getElementById('calcNurseryStatusText');
  const daysHintEl = document.getElementById('calcNurseryDaysDisplay');

  if (accumEl) accumEl.textContent = accumTemp.toFixed(1);
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (daysHintEl) daysHintEl.textContent = `${elapsedDays}日`;
  if (barEl) {
    barEl.style.width = `${pct}%`;
    barEl.className = accumTemp >= targetTemp
      ? 'h-full rounded-full bg-emerald-600 transition-all'
      : 'h-full rounded-full bg-sky-500 transition-all';
  }
  if (statusEl) {
    if (accumTemp >= targetTemp) {
      statusEl.textContent = `✅ 積算120℃達成（${accumTemp.toFixed(1)}℃）！催芽・種まき適期です`;
      statusEl.className = 'text-xs font-bold text-emerald-700 dark:text-emerald-300';
    } else if (elapsedDays === 0) {
      statusEl.textContent = '💡 浸種開始日または浸種日数を入力すると積算温度（目標120℃）を自動計算します';
      statusEl.className = 'text-xs font-semibold text-[var(--muted-foreground)]';
    } else {
      statusEl.textContent = `⏳ 目標120℃まであと ${remainingTemp.toFixed(1)}℃${remainingDays > 0 ? `（水温${waterTemp.toFixed(1)}℃で約${remainingDays}日）` : ''}`;
      statusEl.className = 'text-xs font-bold text-sky-700 dark:text-sky-300';
    }
  }

  return { stage, ownership, ownershipLabel, partner, amountYen, soakStart, waterTemp, elapsedDays, accumTemp, targetTemp, pct, remainingTemp, remainingDays, variety, boxes, seedUsedKg, soilUsedKg, supplies };
}

function computeDryingPreview_() {
  const workDate = document.getElementById('workDateInput')?.value || getTodayIsoDate();
  const dryingDate = document.getElementById('dryingDateInput')?.value || workDate;
  const variety = (document.getElementById('dryingVarietyInput')?.value || '').trim() || getFarmProfile_().defaultCrop || 'コシヒカリ (BL)';
  const moisture = Number(document.getElementById('dryingMoistureInput')?.value || 14.8);
  const bags = Math.max(0, Math.round(Number(document.getElementById('dryingBagsInput')?.value || 0)));
  const totalKg = bags * 30;
  const kgEl = document.getElementById('calcDryingTotalKg');
  if (kgEl) kgEl.textContent = totalKg.toLocaleString('ja-JP');
  return { dryingDate, variety, moisture, bags, totalKg };
}

function getSelectedGranuleRateKgPer10a_(fallbackRate) {
  const sel = document.getElementById('granuleRateSelect');
  const customEl = document.getElementById('granuleCustomRateInput');
  if (!sel) return Math.max(0.1, Number(fallbackRate) || 1.0);
  if (sel.value === 'custom') {
    return Math.max(0.1, Number(customEl?.value) || Number(fallbackRate) || 1.0);
  }
  const v = Number(sel.value);
  if (customEl && Number.isFinite(v) && v > 0) customEl.value = String(v);
  return Number.isFinite(v) && v > 0 ? v : (Math.max(0.1, Number(fallbackRate) || 1.0));
}

function renderPesticideAlertBox_(selectedFields, selectedPests, safetyResult, weatherInfo) {
  const { weatherVal, rainfallVal, windDirVal, windSpeedVal } = weatherInfo;
  const weatherWarnings = [];
  if (windSpeedVal >= 5.0 || weatherVal.includes('強風')) {
    weatherWarnings.push(`🌬️ <strong>強風ドリフト警戒（風速 ${windSpeedVal}m/s・${escapeHtml(windDirVal)}）</strong>：農薬飛散リスクが高いため散布中止・時間帯変更を推奨します。`);
  } else if (windSpeedVal >= 3.0) {
    weatherWarnings.push(`⚠️ <strong>風速注意（${windSpeedVal}m/s・${escapeHtml(windDirVal)}）</strong>：隣接圃場へのドリフトに注意して散布してください。`);
  }
  if (rainfallVal > 0 || weatherVal.includes('雨')) {
    weatherWarnings.push(`🌧️ <strong>降雨・流亡注意（降水量 ${rainfallVal}mm）</strong>：薬液の流亡・効果低下のおそれがあります。`);
  }

  const alertBox = document.getElementById('safetyAlertBox');
  const summaryLabels = selectedPests.map(p =>
    `${escapeHtml(p.name)}［成分:${escapeHtml(p.activeIngredient || '-')} 上限${p.maxUse}回・収穫前${p.phiDays}日］`
  ).join(' ＋ ');

  if (!safetyResult.ok) {
    alertBox.className = 'p-3 rounded-xl border border-red-500/50 bg-red-500/15 text-xs font-bold text-red-600 space-y-1';
    alertBox.innerHTML = [...safetyResult.allMessages, ...weatherWarnings].map(m => `<div>${m}</div>`).join('');
  } else if (weatherWarnings.length > 0) {
    alertBox.className = 'p-3 rounded-xl border border-amber-500/50 bg-amber-500/15 text-xs font-semibold text-amber-800 space-y-1';
    alertBox.innerHTML = `<div>✅ 農薬・有効成分 安全基準OK（${summaryLabels}）</div>` + weatherWarnings.map(m => `<div>${m}</div>`).join('');
  } else {
    alertBox.className = 'p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-600';
    alertBox.innerHTML = `✅ 農薬・有効成分・気象条件OK（風速 ${windSpeedVal}m/s / 降水 ${rainfallVal}mm）：選択された全 ${selectedFields.length} 圃場で ${summaryLabels} の基準を満たしています。`;
  }
}

function computePesticidePreview_(selectedFields, totalArea, weatherInfo) {
  const selectedPestIds = getSelectedPesticideIdsFromUi_();
  const selectedPests = selectedPestIds.map(id => pesticides[id]).filter(Boolean);
  const hasGranule = selectedPests.some(p => isGranulePesticide_(p));
  const granuleRateKgPer10a = getSelectedGranuleRateKgPer10a_(selectedPests.find(p => isGranulePesticide_(p))?.rateKgPer10a || 1.0);
  const granulePanel = document.getElementById('granuleRatePanel');
  if (granulePanel) granulePanel.classList.toggle('hidden', !hasGranule);
  const granuleNeededKg = Math.round(((Math.max(0, totalArea) / 10) * granuleRateKgPer10a) * 10) / 10;
  const gLbl = document.getElementById('calcGranuleNeededLabel');
  if (gLbl) gLbl.textContent = `必要粒剤量: ${granuleNeededKg.toFixed(1)} kg（${granuleRateKgPer10a}kg/10a）`;

  const [dilRate, waterPer10a] = document.getElementById('dilutionSelect').value.split('_').map(Number);
  const totalWaterL = (totalArea / 10) * waterPer10a;
  const totalChemMl = (totalWaterL * 1000) / dilRate;

  document.getElementById('pestAreaDisplay').textContent = totalArea;
  document.getElementById('calcWaterL').textContent = hasGranule && selectedPests.every(p => isGranulePesticide_(p))
    ? '粒剤（水不要）'
    : totalWaterL.toLocaleString('ja-JP', { maximumFractionDigits: 1 });
  document.getElementById('calcChemMl').textContent = hasGranule && selectedPests.every(p => isGranulePesticide_(p))
    ? `${granuleNeededKg.toFixed(1)} kg (${granuleRateKgPer10a}kg/10a)`
    : (selectedPests.length > 1
      ? `各 ${Math.round(totalChemMl).toLocaleString('ja-JP')} mL (${selectedPests.length}剤混用)`
      : `${Math.round(totalChemMl).toLocaleString('ja-JP')} mL`);

  const workDateStr = document.getElementById('workDateInput').value || getTodayIsoDate();
  const safetyResult = evaluatePesticideSafety_(selectedFields, selectedPestIds, workDateStr);
  renderPesticideAlertBox_(selectedFields, selectedPests, safetyResult, weatherInfo);
  return { selectedPests, totalWaterL, totalChemMl, hasGranule, granuleRateKgPer10a, granuleNeededKg };
}

const PESTICIDE_PREVIEW_HANDLER_ = {
  header: '按分散布液量 (薬量)',
  formatCell: (ratio, ctx) => {
    const fWater = ctx.pestPreview.totalWaterL * ratio;
    const fChem = ctx.pestPreview.totalChemMl * ratio;
    const mixSuffix = ctx.pestPreview.selectedPests.length > 1 ? `×${ctx.pestPreview.selectedPests.length}剤` : '';
    return rawHtml(`${fWater.toFixed(1)}L <span class="text-sky-600 font-semibold">(${Math.round(fChem)}mL${mixSuffix})</span>`);
  },
  stockSummary: (ctx) => {
    const tag = (currentWorkCat === '除草' || currentWorkCat === '除草剤')
      ? `[除草・${currentHerbSubType || '初期'}] `
      : `[${currentPestSubType || 'カメムシ'}] `;
    return ctx.pestPreview.selectedPests.length > 0
      ? tag + ctx.pestPreview.selectedPests.map(p => {
        const effPest = isGranulePesticide_(p) ? { ...p, rateKgPer10a: ctx.pestPreview.granuleRateKgPer10a } : p;
        const unitInfo = calcPesticideUnitQty(effPest, ctx.totalArea, ctx.pestPreview.totalChemMl);
        if (unitInfo.isLiquid) {
          const curMl = Math.round(Number(p.stockMl) || 0);
          const nextMl = Math.max(0, curMl - unitInfo.neededMl);
          return `${p.name}: 残${curMl.toLocaleString()}mL → ${nextMl.toLocaleString()}mL (-${unitInfo.neededMl.toLocaleString()}mL)`;
        }
        const curKg = Math.round((Number(p.stockKg) || 0) * 10) / 10;
        const nextKg = Math.max(0, Math.round((curKg - unitInfo.neededKg) * 10) / 10);
        return `${p.name} [${ctx.pestPreview.granuleRateKgPer10a}kg/10a]: 残${curKg}kg → ${nextKg}kg (-${unitInfo.neededKg}kg)`;
      }).join(' ／ ')
      : '農薬・除草剤マスタ未登録（＋追加 または 資材タブから登録してください）';
  }
};

const PREVIEW_HANDLERS = {
  '施肥': {
    header: '按分施肥量 (N成分)',
    formatCell: (ratio, ctx) => {
      const fKg = ctx.fertPreview.totalKg * ratio;
      const fN = ctx.fertPreview.nTotal * ratio;
      return rawHtml(`${fKg.toFixed(1)}kg <span class="text-emerald-600 font-semibold">(N:${fN.toFixed(1)}kg)</span>`);
    },
    stockSummary: (ctx) => ctx.fertPreview.rawFert
      ? `[${currentFertType || '初期'}] ${ctx.fertPreview.fert.name}: 現在庫 ${ctx.fertPreview.fert.stock}袋 → 登録後 ${Math.max(0, ctx.fertPreview.fert.stock - currentBags)}袋`
      : '肥料マスタ未登録（＋追加 または 資源タブから登録してください）'
  },
  '農薬散布': PESTICIDE_PREVIEW_HANDLER_,
  '除草': PESTICIDE_PREVIEW_HANDLER_,
  '除草剤': PESTICIDE_PREVIEW_HANDLER_,
  '防除': PESTICIDE_PREVIEW_HANDLER_,
  '収穫': {
    header: '按分収量 (反収)',
    formatCell: (ratio, ctx) => {
      const { harvTotalKg, wasteKg, yieldTawara10a } = ctx.harvPreview;
      const fHarvKg = Math.round(harvTotalKg * ratio);
      const fWasteKg = Math.round(wasteKg * ratio);
      const wasteStr = wasteKg > 0 ? ` <span class="text-slate-500">+ 屑${fWasteKg}kg</span>` : '';
      return rawHtml(`${fHarvKg.toLocaleString()}kg${wasteStr} <span class="text-amber-600 font-semibold">(${yieldTawara10a.toFixed(1)}俵/10a)</span>`);
    },
    stockSummary: (ctx) => {
      const { harvTotalKg, wasteKg, wasteRatePct, yieldTawara10a } = ctx.harvPreview;
      const grade = document.getElementById('harvestGradeSelect')?.value || '1等';
      const moist = document.getElementById('harvestMoistureInput')?.value || '14.8';
      const tasteSummary = typeof formatTasteSummary_ === 'function'
        ? formatTasteSummary_({
          tasteScore: document.getElementById('harvestTasteScoreInput')?.value,
          protein: document.getElementById('harvestProteinInput')?.value,
          wholeGrainRate: document.getElementById('harvestWholeGrainInput')?.value,
          amylose: document.getElementById('harvestAmyloseInput')?.value
        })
        : '';
      const tasteNote = tasteSummary ? ` / ${tasteSummary}` : '';
      const wasteNote = wasteKg > 0 ? ` / 屑米${wasteKg}kg(${wasteRatePct.toFixed(1)}%)` : '';
      return `収穫玄米: ${currentHarvestBags}袋 (${harvTotalKg}kg)${wasteNote} / 水分${moist}% / ${grade}${tasteNote} (${yieldTawara10a.toFixed(1)}俵/10a)`;
    }
  },
  '育苗': {
    header: '育苗工程',
    formatCell: (_ratio, ctx) => {
      const np = ctx.nurseryPreview;
      if (np.stage === '種まき') return `${np.stage} (${np.boxes}箱)`;
      return `${np.stage} (積算${np.accumTemp.toFixed(1)}℃)`;
    },
    stockSummary: (ctx) => {
      const np = ctx.nurseryPreview;
      const ownTag = np.ownership !== 'own'
        ? `【${np.ownershipLabel}${np.partner ? `:${np.partner}` : ''}${np.amountYen > 0 ? ` ¥${np.amountYen.toLocaleString()}` : ''}】`
        : '【自前】';
      if (np.stage === '催芽') {
        const badge = np.accumTemp >= np.targetTemp ? '✅120℃達成' : `残${np.remainingTemp.toFixed(1)}℃`;
        return `${ownTag}[催芽] 水温${np.waterTemp.toFixed(1)}℃ × ${np.elapsedDays}日 ＝ 積算${np.accumTemp.toFixed(1)}℃ / 120℃ (${badge})`;
      }
      if (np.stage === '種まき') {
        const useParts = [];
        if (np.seedUsedKg > 0) useParts.push(`種籾 ${np.seedUsedKg}kg（残${Math.max(0, Math.round((np.supplies.seedPaddy.stockKg - np.seedUsedKg) * 10) / 10)}kg）`);
        if (np.soilUsedKg > 0) useParts.push(`培土 ${np.soilUsedKg}kg（残${Math.max(0, Math.round((np.supplies.bedSoil.stockKg - np.soilUsedKg) * 10) / 10)}kg）`);
        return `${ownTag}[種まき] ${np.variety} ${np.boxes}箱${useParts.length > 0 ? ` ／ ${useParts.join('・')}` : ''}`;
      }
      const mParts = [];
      if (np.seedUsedKg > 0) mParts.push(`種籾 ${np.seedUsedKg}kg`);
      if (np.soilUsedKg > 0) mParts.push(`培土 ${np.soilUsedKg}kg`);
      return `${ownTag}[育苗管理] ${np.variety} ${np.boxes}箱${mParts.length > 0 ? ` ／ ${mParts.join('・')}` : ''}${np.accumTemp > 0 ? ` ／ 積算温度 ${np.accumTemp.toFixed(1)}℃` : ''}`;
    }
  },
  '乾燥調整': {
    header: '乾燥調整',
    formatCell: (_ratio, ctx) => `乾燥調整 (${ctx.dryingPreview.moisture}%)`,
    stockSummary: (ctx) => {
      const dp = ctx.dryingPreview;
      const bagStr = dp.bags > 0 ? ` ／ 玄米 ${dp.bags}袋 (${dp.totalKg}kg)` : '';
      return `乾燥調整日: ${dateKey_(dp.dryingDate)} ／ ${dp.variety} ／ 仕上げ水分 ${dp.moisture}%${bagStr}`;
    }
  }
};

function recalculatePreview() {
  const selectedFields = fieldsData.filter(f => selectedFieldIds.includes(f.id));
  const totalArea = selectedFields.reduce((sum, f) => sum + f.area, 0);

  document.getElementById('selectedCountLabel').textContent = selectedFields.length;
  document.getElementById('selectedTotalAreaLabel').textContent = totalArea;
  document.getElementById('selectedTotalTanLabel').textContent = (totalArea / 10).toFixed(1);

  const weatherInfo = {
    weatherVal: document.getElementById('workWeatherSelect')?.value || '☀️ 晴れ',
    weatherDetailVal: (document.getElementById('workWeatherDetailInput')?.value || '').trim(),
    tempMinVal: document.getElementById('workTempMinInput')?.value ?? '',
    tempMaxVal: document.getElementById('workTempMaxInput')?.value ?? '',
    tempVal: document.getElementById('workTempInput')?.value ?? '',
    rainfallVal: Math.max(0, Number(document.getElementById('workRainfallInput')?.value) || 0),
    windDirVal: document.getElementById('workWindDirSelect')?.value || '静穏',
    windSpeedVal: Math.max(0, Number(document.getElementById('workWindSpeedInput')?.value) || 0)
  };

  const ctx = {
    totalArea,
    fertPreview: computeFertilizerPreview_(totalArea),
    harvPreview: computeHarvestPreview_(totalArea),
    nurseryPreview: computeNurseryPreview_(),
    dryingPreview: computeDryingPreview_(),
    pestPreview: computePesticidePreview_(selectedFields, totalArea, weatherInfo)
  };

  const cSelEl = document.getElementById('workConsumableSelect');
  const cUnitEl = document.getElementById('workConsumableUnitLabel');
  if (cSelEl && cUnitEl) {
    const cObj = (Array.isArray(consumables) ? consumables : []).find(c => c.id === cSelEl.value);
    cUnitEl.textContent = cObj ? (cObj.unit || '個') : '個';
  }

  const handler = PREVIEW_HANDLERS[currentWorkCat];
  document.getElementById('allocColHeader').textContent = handler ? handler.header : '更新ステータス';
  const previewBody = document.getElementById('allocationPreviewBody');
  if (selectedFields.length === 0) {
    const needsField = currentWorkCat === '施肥' || currentWorkCat === '農薬散布' || currentWorkCat === '除草' || currentWorkCat === '除草剤' || currentWorkCat === '収穫';
    previewBody.innerHTML = needsField
      ? `<tr><td colspan="5" class="p-3 text-center text-xs text-amber-600 font-bold">⚠️ 「${escapeHtml(currentWorkCat)}」は面積按分のため圃場を1筆以上選択してください（メモだけ残す場合は「📝 日誌のみ」を選択）</td></tr>`
      : `<tr><td colspan="5" class="p-3 text-center text-xs text-emerald-700 dark:text-emerald-300 font-semibold">📝 圃場指定なし（全体日誌・見回り・メモとしてそのまま登録できます）</td></tr>`;
  } else {
    previewBody.innerHTML = selectedFields.map(f => {
      const ratio = totalArea > 0 ? (f.area / totalArea) : 0;
      const allocHr = currentDuration * ratio;
      const rightCell = handler ? handler.formatCell(ratio, ctx) : `${currentWorkCat}済`;
      return safeHtml`
        <tr class="hover:bg-[var(--secondary)]/50">
          <td class="p-2.5 font-semibold text-[var(--foreground)]">${f.name}</td>
          <td class="p-2.5 text-right">${f.area}a</td>
          <td class="p-2.5 text-right font-mono">${(ratio * 100).toFixed(0)}%</td>
          <td class="p-2.5 text-right font-semibold">${allocHr.toFixed(2)}h</td>
          <td class="p-2.5 text-right">${rightCell}</td>
        </tr>
      `;
    }).join('');
  }

  const workDateJpEl = document.getElementById('workDateJpLabel');
  const workDateVal = document.getElementById('workDateInput')?.value || '';
  if (workDateJpEl && typeof formatJapaneseDate_ === 'function') {
    workDateJpEl.textContent = workDateVal ? formatJapaneseDate_(workDateVal, true) : '';
  }

  const workerName = typeof getSelectedWorkersDisplay_ === 'function'
    ? (getSelectedWorkersDisplay_() || '未設定')
    : (document.getElementById('workerNameInput').value || '未設定');
  const memoVal = (document.getElementById('workDiaryMemoInput')?.value || '').trim();
  const memoPreview = memoVal ? ` ／ 📔メモ: ${memoVal}` : '';
  const weatherSummary = formatWeatherSummary_({
    weather: weatherInfo.weatherVal,
    weatherDetail: weatherInfo.weatherDetailVal,
    tempMinC: weatherInfo.tempMinVal,
    tempMaxC: weatherInfo.tempMaxVal,
    tempC: weatherInfo.tempVal,
    rainfallMm: weatherInfo.rainfallVal,
    windDir: weatherInfo.windDirVal,
    windSpeedMs: weatherInfo.windSpeedVal
  });
  const catLabel = currentWorkCat === '施肥'
    ? `施肥（${currentFertType || '初期'}）`
    : (currentWorkCat === '農薬散布'
      ? `農薬散布（${currentPestSubType || 'カメムシ'}）`
      : ((currentWorkCat === '除草' || currentWorkCat === '除草剤')
        ? `除草（${currentHerbSubType || '初期'}）`
        : (currentWorkCat === '育苗' ? `育苗（${getNurseryOwnershipLabel_(currentNurseryOwnership)}・${currentNurseryStage || '催芽'}）` : currentWorkCat)));
  const fieldCountNote = selectedFields.length > 0 ? `${selectedFields.length}筆へ按分` : '圃場指定なし・全体日誌';
  document.getElementById('previewDiarySummary').textContent =
    `天候: ${weatherSummary} / 作業者: ${workerName} / 分類: ${catLabel} / 合計: ${currentDuration.toFixed(1)}h (${fieldCountNote})${memoPreview}`;

  const machId = document.getElementById('machineSelect').value;
  if (machId !== 'NONE' && machines[machId]) {
    const m = machines[machId];
    document.getElementById('previewMachineSummary').textContent =
      `${m.name}: ${m.currentHour.toFixed(1)}h → ${(m.currentHour + currentDuration).toFixed(1)}h (次回点検目安 ${m.nextMaint}h)`;
  } else {
    document.getElementById('previewMachineSummary').textContent = '機械使用なし（手作業）';
  }

  document.getElementById('previewStockSummary').textContent = handler
    ? handler.stockSummary(ctx)
    : '資材消費なし（在庫変動なし）';
  syncWorkContractUiFromFields_(selectedFields, totalArea);
}

// TSK-051: 受託・委託 区分＆金額入力UIの連動制御
function syncWorkContractUiFromFields_(selectedFields, totalArea) {
  const typeEl = document.getElementById('workContractTypeSelect');
  const rowEl = document.getElementById('workContractFieldsRow');
  const hintEl = document.getElementById('workContractAutoHint');
  const partnerEl = document.getElementById('workContractPartnerInput');
  const partnerLbl = document.getElementById('workContractPartnerLabel');
  const amtLbl = document.getElementById('workContractAmountLabel');
  if (!typeEl || !rowEl) return;

  const entrustedFields = (selectedFields || []).filter(f => f && f.ownership === 'entrusted');
  if (entrustedFields.length > 0 && typeEl.dataset.userTouched !== '1' && typeEl.value === 'none') {
    typeEl.value = 'entrusted';
  }
  const cType = typeEl.value || 'none';
  rowEl.classList.toggle('hidden', cType === 'none');

  // 受託圃場選択時・メモ/消耗資材入力時に詳細アコーディオンの状態バッジを更新＆受託時は自動展開
  const optBody = document.getElementById('optionalWorkDetailsBody');
  if (optBody && entrustedFields.length > 0 && cType === 'entrusted') {
    optBody.classList.remove('hidden');
  }
  const optBadge = document.getElementById('optionalWorkDetailsBadge');
  if (optBadge) {
    const flags = [];
    if ((document.getElementById('workDiaryMemoInput')?.value || '').trim()) flags.push('メモあり');
    const cSel = document.getElementById('workConsumableSelect')?.value || 'NONE';
    if (cSel !== 'NONE') flags.push('消耗資材あり');
    if (cType === 'entrusted') flags.push('🤝受託');
    else if (cType === 'outsource') flags.push('📤委託');
    optBadge.textContent = flags.length > 0 ? flags.join('・') : '任意';
  }

  if (partnerLbl) {
    partnerLbl.textContent = cType === 'outsource' ? '📤 委託先（作業依頼先）' : '🤝 委託者（受託元・地主名）';
  }
  if (amtLbl) {
    amtLbl.textContent = cType === 'outsource' ? '💴 委託費 合計 (円)' : '💴 受託金額 合計 (円)';
  }
  if (partnerEl && cType === 'entrusted' && !partnerEl.value.trim() && entrustedFields.length > 0) {
    const owners = Array.from(new Set(entrustedFields.map(f => String(f.ownerName || '').trim()).filter(Boolean)));
    if (owners.length > 0) partnerEl.value = owners.join('・');
  }
  if (hintEl) {
    if (entrustedFields.length > 0) {
      const eArea = entrustedFields.reduce((s, f) => s + (Number(f.area) || 0), 0);
      hintEl.textContent = `選択中の受託圃場: ${entrustedFields.length}筆 (${eArea}a)`;
    } else if (totalArea > 0 && cType !== 'none') {
      hintEl.textContent = `対象合計面積: ${totalArea}a (${(totalArea / 10).toFixed(1)}反)`;
    } else {
      hintEl.textContent = '';
    }
  }
}

function onWorkContractTypeChange() {
  const typeEl = document.getElementById('workContractTypeSelect');
  if (typeEl) typeEl.dataset.userTouched = '1';
  recalculatePreview();
}

function recalcWorkContractAmountFromUnit() {
  const unitEl = document.getElementById('workContractUnitPriceInput');
  const amtEl = document.getElementById('workContractAmountInput');
  if (!unitEl || !amtEl) return;
  const unitYen = Math.max(0, Number(unitEl.value) || 0);
  const selectedFields = fieldsData.filter(f => selectedFieldIds.includes(f.id));
  const totalArea = selectedFields.reduce((s, f) => s + (Number(f.area) || 0), 0);
  if (unitYen > 0 && totalArea > 0) {
    amtEl.value = String(Math.round(unitYen * (totalArea / 10)));
  }
  recalculatePreview();
}

