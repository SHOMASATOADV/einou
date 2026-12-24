// Feature: Work Log Submit, Resource Rollback, Edit & Diary Timeline (RF-21A)
// =========================================================================
// 作業履歴の資源反映（機械アワー・資材在庫）／取消・修正
// =========================================================================
function applyLogResourceEffects_(log, sign) {
  if (log.machineId && machines[log.machineId]) {
    const m = machines[log.machineId];
    m.currentHour = Math.max(0, Math.round((m.currentHour + sign * (Number(log.duration) || 0)) * 10) / 10);
  }
  if (log.type === 'fertilizer' && log.materialId && fertilizers[log.materialId]) {
    const qty = log.stockDeducted !== undefined ? Number(log.stockDeducted) : (Number(log.inputQty) || 0);
    fertilizers[log.materialId].stock = Math.max(0, fertilizers[log.materialId].stock - sign * qty);
  } else if (log.type === 'pesticide') {
    const pids = getLogPesticideIds(log);
    pids.forEach(pid => {
      const pObj = pesticides[pid];
      if (!pObj) return;
      ensurePesticideInventoryFields_(pObj);
      const usedMlMap = log.usedMlByMap || {};
      const usedKgMap = log.usedKgByMap || {};
      const deductedMap = log.stockDeductedByMap || {};

      if (pObj.formulation === 'granule') {
        const usedKg = usedKgMap[pid] !== undefined
          ? Number(usedKgMap[pid])
          : ((deductedMap[pid] !== undefined ? Number(deductedMap[pid]) : (Number(log.stockDeducted ?? log.inputQty) || 0)) * pObj.unitSizeKg);
        pObj.stockKg = Math.max(0, Math.round((pObj.stockKg - sign * usedKg) * 10) / 10);
      } else {
        const usedMl = usedMlMap[pid] !== undefined
          ? Number(usedMlMap[pid])
          : ((deductedMap[pid] !== undefined ? Number(deductedMap[pid]) : (Number(log.stockDeducted ?? log.inputQty) || 0)) * pObj.unitSizeMl);
        pObj.stockMl = Math.max(0, Math.round(pObj.stockMl - sign * usedMl));
      }
      ensurePesticideInventoryFields_(pObj);
    });
  } else if (log.type === 'nursery' && typeof ensureNurserySupplies_ === 'function') {
    nurserySupplies = ensureNurserySupplies_(nurserySupplies);
    const seedUsed = Math.max(0, Number(log.nurserySeedUsedKg) || 0);
    const soilUsed = Math.max(0, Number(log.nurserySoilUsedKg) || 0);
    if (seedUsed > 0) {
      nurserySupplies.seedPaddy.stockKg = Math.max(0, Math.round((nurserySupplies.seedPaddy.stockKg - sign * seedUsed) * 10) / 10);
    }
    if (soilUsed > 0) {
      nurserySupplies.bedSoil.stockKg = Math.max(0, Math.round((nurserySupplies.bedSoil.stockKg - sign * soilUsed) * 10) / 10);
    }
  }
  if (log.consumableId && Number(log.consumableQty) > 0 && Array.isArray(consumables)) {
    const cObj = consumables.find(c => c.id === log.consumableId);
    if (cObj) {
      cObj.stock = Math.max(0, Math.round((Number(cObj.stock || 0) - sign * Number(log.consumableQty)) * 10) / 10);
    }
  }
}

function removeWorkLog_(logId) {
  const idx = workLogs.findIndex(l => l.id === logId);
  if (idx === -1) return null;
  const [log] = workLogs.splice(idx, 1);
  applyLogResourceEffects_(log, -1);
  recalculateFieldStats();
  return { log, idx };
}

function restoreWorkLog_(backup) {
  if (!backup) return;
  workLogs.splice(backup.idx, 0, backup.log);
  applyLogResourceEffects_(backup.log, +1);
  recalculateFieldStats();
}

async function deleteWorkLog(logId) {
  const log = workLogs.find(l => l.id === logId);
  if (!log) return;
  const wasSynced = Boolean(log.synced);
  const syncedNote = wasSynced
    ? '\n\n※この履歴はスプレッドシートへ同期済みです。次回の「スプレッドシート同期」実行時にクラウド側の該当行も自動で削除されます。'
    : '';
  const ok = await appConfirm_(
    `${log.date} 「${log.cat}」の作業履歴を取り消しますか？\n機械アワー・資材在庫・圃場の累計値も元に戻ります。${syncedNote}`,
    { title: '⚠️ 作業履歴の取消確認', confirmLabel: '🗑️ 取り消す' }
  );
  if (!ok) return;

  removeWorkLog_(logId);
  if (wasSynced) {
    if (!Array.isArray(AppState.deletedLogIds)) AppState.deletedLogIds = [];
    if (!AppState.deletedLogIds.includes(logId)) AppState.deletedLogIds.push(logId);
  }
  if (editingLogId === logId) cancelEditMode(true);
  commitStateChange_();
  showToast('🗑️ 作業履歴を取り消しました', '機械アワー・資材在庫・圃場の累計NPK／農薬使用回数を再計算しました。');
}

function editWorkLog(logId) {
  const log = workLogs.find(l => l.id === logId);
  if (!log) return;
  editingLogId = logId;

  document.getElementById('workDateInput').value = dateKey_(log.date).replace(/\//g, '-');
  const logWorkers = Array.isArray(log.workers) && log.workers.length > 0
    ? log.workers
    : String(log.worker || '').split('・').map(s => s.replace(/\([0-9.]+h\)$/, '').trim()).filter(Boolean);
  const primaryW = logWorkers[0] || '';
  UiState.selectedExtraWorkers = logWorkers.slice(1);
  UiState.workerHoursMap = (log.workerHours && typeof log.workerHours === 'object') ? { ...log.workerHours } : {};
  if (typeof renderWorkerSelectUi_ === 'function') {
    renderWorkerSelectUi_(primaryW);
  } else {
    document.getElementById('workerNameInput').value = primaryW;
  }
  if (document.getElementById('workWeatherSelect')) {
    document.getElementById('workWeatherSelect').value = log.weather || '☀️ 晴れ';
  }
  if (document.getElementById('workWeatherDetailInput')) {
    document.getElementById('workWeatherDetailInput').value = log.weatherDetail || '';
  }
  if (document.getElementById('workTempMinInput')) {
    document.getElementById('workTempMinInput').value = (log.tempMinC !== undefined && log.tempMinC !== null) ? log.tempMinC : '';
  }
  if (document.getElementById('workTempMaxInput')) {
    document.getElementById('workTempMaxInput').value = (log.tempMaxC !== undefined && log.tempMaxC !== null) ? log.tempMaxC : '';
  }
  if (document.getElementById('workTempInput')) {
    document.getElementById('workTempInput').value = (log.tempC !== undefined && log.tempC !== null) ? log.tempC : '';
  }
  if (document.getElementById('workRainfallInput')) {
    document.getElementById('workRainfallInput').value = log.rainfallMm !== undefined ? log.rainfallMm : 0;
  }
  if (document.getElementById('workWindDirSelect')) {
    document.getElementById('workWindDirSelect').value = log.windDir || '静穏';
  }
  if (document.getElementById('workWindSpeedInput')) {
    document.getElementById('workWindSpeedInput').value = log.windSpeedMs !== undefined ? log.windSpeedMs : 1.5;
  }
  if (document.getElementById('workDiaryMemoInput')) {
    document.getElementById('workDiaryMemoInput').value = log.memo || '';
  }
  const origFieldIds = Array.isArray(log.fieldIds) ? log.fieldIds : [];
  selectedFieldIds = origFieldIds.filter(id => fieldsData.some(f => f.id === id));
  currentDuration = Number(log.duration) || 0;
  document.getElementById('durationValue').textContent = currentDuration.toFixed(1);
  document.getElementById('machineSelect').value = (log.machineId && machines[log.machineId]) ? log.machineId : 'NONE';

  if (log.type === 'fertilizer' && fertilizers[log.materialId]) {
    document.getElementById('fertilizerSelect').value = log.materialId;
    currentBags = Number(log.inputQty) || 1;
    document.getElementById('bagCountValue').textContent = currentBags;
    if (typeof selectFertType === 'function') selectFertType(log.fertType || '初期');
  } else if (log.type === 'pesticide') {
    const pids = getLogPesticideIds(log);
    if (pids[0] && pesticides[pids[0]]) {
      document.getElementById('pesticideSelect').value = pids[0];
    }
    if (document.getElementById('pesticideMixSelect')) {
      document.getElementById('pesticideMixSelect').value = (pids[1] && pesticides[pids[1]]) ? pids[1] : 'NONE';
    }
    const dilSel = document.getElementById('dilutionSelect');
    const opt = [...dilSel.options].find(o => o.value.split('_')[0] === String(log.dilutionRate));
    if (opt) dilSel.value = opt.value;
    if (typeof selectPestSubType === 'function' && (log.pestSubType === 'カメムシ' || log.pestSubType === '殺菌剤')) {
      selectPestSubType(log.pestSubType);
    }
    if (typeof selectHerbSubType === 'function' && (log.cat === '除草' || log.cat === '除草剤')) {
      const hSub = log.herbSubType || (String(log.pestSubType || '').includes('中期') ? '中期' : '初期');
      selectHerbSubType(hSub);
    }
  } else if (log.type === 'harvest') {
    currentHarvestBags = Math.max(0, Number(log.harvestBags) || Math.round((Number(log.totalKg) || 0) / 30));
    if (typeof syncHarvestBagUi_ === 'function') syncHarvestBagUi_();
    else {
      const hEl = document.getElementById('harvestBagValue');
      if (hEl) { if (hEl.tagName === 'INPUT') hEl.value = String(currentHarvestBags); else hEl.textContent = String(currentHarvestBags); }
    }
    if (document.getElementById('harvestWasteKgInput')) {
      document.getElementById('harvestWasteKgInput').value = Number(log.wasteRiceKg) || 0;
    }
    if (log.grade) document.getElementById('harvestGradeSelect').value = log.grade;
    if (log.moisture) document.getElementById('harvestMoistureInput').value = log.moisture;
    const setOpt = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v !== undefined && v !== null) ? v : ''; };
    setOpt('harvestTasteScoreInput', log.tasteScore);
    setOpt('harvestProteinInput', log.protein);
    setOpt('harvestWholeGrainInput', log.wholeGrainRate);
    setOpt('harvestAmyloseInput', log.amylose);
    setOpt('harvestFattyAcidInput', log.fattyAcid);
    setOpt('harvestTasteLotNoInput', log.tasteLotNo);
    setOpt('harvestTasteOcrSourceInput', log.tasteOcrSource || 'manual');
  } else if (log.type === 'nursery') {
    if (typeof selectNurseryStage === 'function') selectNurseryStage(log.nurseryStage || '催芽');
    if (typeof selectNurseryOwnership === 'function') selectNurseryOwnership(log.nurseryOwnership || 'own');
    const setN = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v !== undefined && v !== null) ? v : ''; };
    setN('nurseryPartnerInput', log.nurseryPartner || '');
    setN('nurseryAmountInput', log.nurseryAmountYen > 0 ? log.nurseryAmountYen : '');
    setN('nurserySoakStartInput', log.nurserySoakStartDate ? dateKey_(log.nurserySoakStartDate).replace(/\//g, '-') : '');
    setN('nurseryWaterTempInput', log.nurseryWaterTempC !== undefined ? log.nurseryWaterTempC : 12.0);
    setN('nurseryElapsedDaysInput', log.nurseryElapsedDays !== undefined && log.nurseryElapsedDays > 0 ? log.nurseryElapsedDays : '');
    setN('nurseryVarietyInput', log.nurseryVariety || '');
    setN('nurseryBoxesInput', log.nurseryBoxes !== undefined ? log.nurseryBoxes : 150);
    setN('nurserySeedUsedKgInput', log.nurserySeedUsedKg !== undefined ? log.nurserySeedUsedKg : 0);
    setN('nurserySoilUsedKgInput', log.nurserySoilUsedKg !== undefined ? log.nurserySoilUsedKg : 0);
  } else if (log.type === 'drying') {
    const setD = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v !== undefined && v !== null) ? v : ''; };
    setD('dryingDateInput', log.dryingDate ? dateKey_(log.dryingDate).replace(/\//g, '-') : '');
    setD('dryingVarietyInput', log.dryingVariety || '');
    setD('dryingMoistureInput', log.dryingMoisture !== undefined ? log.dryingMoisture : 14.8);
    setD('dryingBagsInput', log.dryingBags !== undefined ? log.dryingBags : 0);
  }

  if (document.getElementById('workConsumableSelect')) {
    document.getElementById('workConsumableSelect').value = (log.consumableId && (consumables || []).some(c => c.id === log.consumableId)) ? log.consumableId : 'NONE';
  }
  if (document.getElementById('workConsumableQtyInput')) {
    document.getElementById('workConsumableQtyInput').value = Number(log.consumableQty) > 0 ? log.consumableQty : 1;
  }

  // TSK-051: 受託・委託 区分＆金額の復元
  const cTypeEl = document.getElementById('workContractTypeSelect');
  if (cTypeEl) {
    cTypeEl.value = (log.contractType === 'entrusted' || log.contractType === 'outsource') ? log.contractType : 'none';
    cTypeEl.dataset.userTouched = '1';
  }
  if (document.getElementById('workContractPartnerInput')) {
    document.getElementById('workContractPartnerInput').value = log.contractPartner || '';
  }
  if (document.getElementById('workContractUnitPriceInput')) {
    document.getElementById('workContractUnitPriceInput').value = Number(log.contractUnitPricePer10a) > 0 ? log.contractUnitPricePer10a : '';
  }
  if (document.getElementById('workContractAmountInput')) {
    document.getElementById('workContractAmountInput').value = Number(log.contractAmountYen) > 0 ? log.contractAmountYen : '';
  }

  selectWorkCat(log.cat);
  renderInputFieldGrid();
  recalculatePreview();

  const banner = document.getElementById('editModeBanner');
  document.getElementById('editModeText').textContent =
    `✏️ 修正モード：${log.date}「${log.cat}」の履歴を編集中です。内容を直して下の登録ボタンを押すと置き換えられます。` +
    (log.synced ? '（同期済み履歴のため、スプレッドシート側の旧行は手動で削除してください）' : '');
  banner.classList.remove('hidden');
  switchMainTab('input');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cancelEditMode(silent) {
  editingLogId = null;
  document.getElementById('editModeBanner').classList.add('hidden');
  if (!silent) showToast('修正モードを終了しました', '履歴は変更されていません。');
}

// 一括登録実行 ＆ LocalStorage永続化（RF-11: 入力収集・分類別ペイロード生成・保存を分割）
function collectBaseWorkLog_(selectedFields, totalArea, editingBackup) {
  const machId = document.getElementById('machineSelect').value;
  const machineName = (machId !== 'NONE' && machines[machId]) ? machines[machId].name : 'なし（手作業）';
  const workDateRaw = document.getElementById('workDateInput').value || getTodayIsoDate();
  const workerList = typeof getSelectedWorkersList_ === 'function' ? getSelectedWorkersList_() : [];
  const workerName = typeof getSelectedWorkersDisplay_ === 'function'
    ? getSelectedWorkersDisplay_()
    : (document.getElementById('workerNameInput').value || getFarmProfile_().defaultWorker);
  const workerHours = (workerList.length > 1 && typeof getSelectedWorkerHoursMap_ === 'function')
    ? getSelectedWorkerHoursMap_()
    : null;
  const totalWorkerHours = workerHours
    ? Math.round(Object.values(workerHours).reduce((s, v) => s + (Number(v) || 0), 0) * 10) / 10
    : currentDuration;
  const wasSyncedEdit = Boolean(editingBackup && editingBackup.log && editingBackup.log.synced);

  const cId = document.getElementById('workConsumableSelect')?.value || 'NONE';
  const cObj = cId !== 'NONE' && Array.isArray(consumables) ? consumables.find(c => c.id === cId) : null;
  const cQty = cObj ? Math.max(0, Math.round((Number(document.getElementById('workConsumableQtyInput')?.value || 0)) * 10) / 10) : 0;
  const consumablePayload = (cObj && cQty > 0)
    ? { consumableId: cObj.id, consumableName: cObj.name, consumableQty: cQty, consumableUnit: cObj.unit || '個', consumableUnitPriceYen: Number(cObj.unitPriceYen) || 0, consumableCostYen: Math.round((Number(cObj.unitPriceYen) || 0) * cQty) }
    : {};

  // TSK-051: 受託・委託 区分＆金額の収集
  const rawCType = document.getElementById('workContractTypeSelect')?.value || 'none';
  const contractType = (rawCType === 'entrusted' || rawCType === 'outsource') ? rawCType : 'none';
  const contractPartner = (document.getElementById('workContractPartnerInput')?.value || '').trim();
  const contractUnitPricePer10a = Math.max(0, Math.round(Number(document.getElementById('workContractUnitPriceInput')?.value) || 0));
  const rawContractAmt = Math.max(0, Math.round(Number(document.getElementById('workContractAmountInput')?.value) || 0));
  const contractAmountYen = rawContractAmt > 0
    ? rawContractAmt
    : (contractUnitPricePer10a > 0 && totalArea > 0 ? Math.round(contractUnitPricePer10a * (totalArea / 10)) : 0);
  const contractPayload = contractType !== 'none'
    ? { contractType, contractPartner, contractUnitPricePer10a, contractAmountYen }
    : {};

  return {
    id: (editingBackup && editingBackup.log && editingBackup.log.id) ? editingBackup.log.id : generateUniqueId_('WL'),
    date: dateKey_(workDateRaw.replace(/-/g, '/')),
    cat: currentWorkCat,
    worker: workerName,
    workers: workerList.length > 0 ? workerList : (workerName ? [workerName] : []),
    ...(workerHours ? { workerHours, totalWorkerHours } : {}),
    ...consumablePayload,
    ...contractPayload,
    weather: document.getElementById('workWeatherSelect')?.value || '☀️ 晴れ',
    weatherDetail: (document.getElementById('workWeatherDetailInput')?.value || '').trim(),
    tempMinC: (document.getElementById('workTempMinInput')?.value ?? '').trim() !== '' ? Number(document.getElementById('workTempMinInput').value) : null,
    tempMaxC: (document.getElementById('workTempMaxInput')?.value ?? '').trim() !== '' ? Number(document.getElementById('workTempMaxInput').value) : null,
    tempC: (document.getElementById('workTempInput')?.value ?? '').trim() !== '' ? Number(document.getElementById('workTempInput').value) : null,
    rainfallMm: Math.max(0, Number(document.getElementById('workRainfallInput')?.value) || 0),
    windDir: document.getElementById('workWindDirSelect')?.value || '静穏',
    windSpeedMs: Math.max(0, Number(document.getElementById('workWindSpeedInput')?.value) || 0),
    memo: (document.getElementById('workDiaryMemoInput')?.value || '').trim(),
    fieldIds: selectedFields.map(f => f.id),
    totalArea,
    duration: currentDuration,
    machineId: machId !== 'NONE' ? machId : '',
    machineName,
    machineHourlyCostYen: (machId !== 'NONE' && machines[machId]) ? (Number(machines[machId].hourlyCostYen) || 0) : 0,
    materialSummary: currentWorkCat === '日誌のみ' ? '📝 営農日誌（メモ・天候記録）' : `${currentWorkCat}作業完了`,
    type: 'general',
    synced: false,
    updated: wasSyncedEdit
  };
}

function applyFertilizerPayload_(newLog, totalArea) {
  const fertId = document.getElementById('fertilizerSelect').value;
  const fert = fertilizers[fertId] || Object.values(fertilizers)[0];
  if (!fert) throw new Error('有効な肥料マスタが選択されていません。');
  const totalKg = currentBags * fert.unitKg;
  const per10aKg = totalKg / (totalArea / 10);
  const fertType = currentFertType || '初期';

  Object.assign(newLog, {
    type: 'fertilizer',
    fertType,
    materialId: fert.id || fertId,
    inputQty: currentBags,
    stockDeducted: Math.min(fert.stock, currentBags),
    unitPriceYen: Number(fert.priceYen) || 0,
    fertName: fert.name,
    npkLabel: `${fert.n}-${fert.p}-${fert.k}`,
    totalKg,
    per10aKg,
    n10a: per10aKg * (fert.n / 100),
    p10a: per10aKg * (fert.p / 100),
    k10a: per10aKg * (fert.k / 100),
    materialSummary: `[${fertType}] ${fert.name} (${currentBags}袋 / ${totalKg}kg)`
  });
}

function applyPesticidePayload_(newLog, totalArea) {
  const selectedPestIds = getSelectedPesticideIdsFromUi_();
  const selectedPests = selectedPestIds.map(id => pesticides[id]).filter(Boolean);
  if (selectedPests.length === 0) throw new Error('有効な農薬マスタが選択されていません。');

  const [dilRate, waterPer10a] = document.getElementById('dilutionSelect').value.split('_').map(Number);
  const totalWaterL = (totalArea / 10) * waterPer10a;
  const totalChemMl = (totalWaterL * 1000) / dilRate;
  const hasGranule = selectedPests.some(p => isGranulePesticide_(p));
  const granuleRateKgPer10a = hasGranule && typeof getSelectedGranuleRateKgPer10a_ === 'function'
    ? getSelectedGranuleRateKgPer10a_(selectedPests.find(p => isGranulePesticide_(p))?.rateKgPer10a || 1.0)
    : null;
  const effPrimary = (granuleRateKgPer10a !== null && isGranulePesticide_(selectedPests[0]))
    ? { ...selectedPests[0], rateKgPer10a: granuleRateKgPer10a }
    : selectedPests[0];
  const primaryUnitInfo = calcPesticideUnitQty(effPrimary, totalArea, totalChemMl);

  const stockDeductedByMap = {};
  const usedMlByMap = {};
  const usedKgByMap = {};
  const unitPriceByMap = {};
  const activeIngredientByMap = {};
  selectedPests.forEach(p => {
    const effP = (granuleRateKgPer10a !== null && isGranulePesticide_(p)) ? { ...p, rateKgPer10a: granuleRateKgPer10a } : p;
    const uInfo = calcPesticideUnitQty(effP, totalArea, totalChemMl);
    if (uInfo.isLiquid) {
      const actualUsedMl = Math.min(Math.round(Number(p.stockMl) || 0), uInfo.neededMl);
      usedMlByMap[p.id] = actualUsedMl;
      stockDeductedByMap[p.id] = Math.round((actualUsedMl / (uInfo.unitSizeMl || 500)) * 100) / 100;
    } else {
      const actualUsedKg = Math.min(Math.round((Number(p.stockKg) || 0) * 10) / 10, uInfo.neededKg);
      usedKgByMap[p.id] = actualUsedKg;
      stockDeductedByMap[p.id] = Math.round((actualUsedKg / (uInfo.unitSizeKg || 3)) * 100) / 100;
    }
    unitPriceByMap[p.id] = Number(p.priceYen) || 0;
    activeIngredientByMap[p.id] = p.activeIngredient || p.name;
  });

  const summaryNames = selectedPests.map(p => p.name).join('＋');
  const isHerb = newLog.cat === '除草' || newLog.cat === '除草剤';
  const herbSubType = isHerb ? (currentHerbSubType || '初期') : undefined;
  const pestSubType = isHerb ? `除草・${herbSubType}` : (currentPestSubType || 'カメムシ');
  const rateDetail = hasGranule && selectedPests.every(p => isGranulePesticide_(p))
    ? `粒剤 ${granuleRateKgPer10a}kg/10a`
    : `${dilRate}倍${selectedPests.length > 1 ? `・${selectedPests.length}剤混用` : ''} / 液量${totalWaterL}L${granuleRateKgPer10a !== null ? `・粒剤${granuleRateKgPer10a}kg/10a` : ''}`;
  Object.assign(newLog, {
    type: 'pesticide',
    pestSubType,
    ...(isHerb ? { herbSubType } : {}),
    ...(granuleRateKgPer10a !== null ? { granuleRateKgPer10a } : {}),
    materialId: selectedPestIds.join(','),
    materialIds: selectedPestIds,
    inputQty: primaryUnitInfo.qty,
    stockDeducted: primaryUnitInfo.qty,
    stockDeductedByMap,
    usedMlByMap,
    usedKgByMap,
    unitPriceByMap,
    activeIngredientByMap,
    dilutionRate: dilRate,
    pestName: selectedPests.map(p => `${p.name} (${p.regNo})`).join(' ＋ '),
    dilution: hasGranule && selectedPests.every(p => isGranulePesticide_(p))
      ? `粒剤 ${granuleRateKgPer10a}kg/10a`
      : `${dilRate}倍${selectedPests.length > 1 ? ' (混用)' : ''}`,
    waterL: totalWaterL,
    chemAmount: hasGranule && selectedPests.every(p => isGranulePesticide_(p))
      ? `${primaryUnitInfo.neededKg} kg`
      : `${Math.round(totalChemMl).toLocaleString()} mL`,
    useCountLabel: selectedPests.map(p => `${p.activeIngredient || p.name}:上限${p.maxUse}回`).join(' / '),
    safetyOk: true,
    materialSummary: `[${pestSubType}] ${summaryNames} (${rateDetail})`
  });
}

function applyHarvestPayload_(newLog, totalArea) {
  const harvTotalKg = currentHarvestBags * 30;
  const wasteKg = Math.max(0, Number(document.getElementById('harvestWasteKgInput')?.value) || 0);
  const wasteRatePct = (harvTotalKg + wasteKg) > 0 ? Math.round((wasteKg / (harvTotalKg + wasteKg)) * 1000) / 10 : 0;
  const yieldTawara10a = totalArea > 0 ? (harvTotalKg / (totalArea / 10)) / 60 : 0;
  const grade = document.getElementById('harvestGradeSelect')?.value || '1等';
  const moist = document.getElementById('harvestMoistureInput')?.value || '14.8';
  const readOptNum = (id) => {
    const v = document.getElementById(id)?.value;
    return (v !== undefined && v !== null && String(v).trim() !== '') ? Number(v) : null;
  };
  const tasteScore = readOptNum('harvestTasteScoreInput');
  const protein = readOptNum('harvestProteinInput');
  const wholeGrainRate = readOptNum('harvestWholeGrainInput');
  const amylose = readOptNum('harvestAmyloseInput');
  const fattyAcid = readOptNum('harvestFattyAcidInput');
  const tasteLotNo = (document.getElementById('harvestTasteLotNoInput')?.value || '').trim();
  const tasteOcrSource = document.getElementById('harvestTasteOcrSourceInput')?.value || 'manual';
  const wasteNote = wasteKg > 0 ? ` / 屑米 ${wasteKg}kg (${wasteRatePct.toFixed(1)}%)` : '';

  Object.assign(newLog, {
    type: 'harvest',
    totalKg: harvTotalKg,
    wasteRiceKg: wasteKg,
    wasteRatePct,
    harvestBags: currentHarvestBags,
    yieldTawara10a: Number(yieldTawara10a.toFixed(1)),
    grade,
    moisture: moist
  });
  if (tasteScore !== null) newLog.tasteScore = tasteScore;
  if (protein !== null) newLog.protein = protein;
  if (wholeGrainRate !== null) newLog.wholeGrainRate = wholeGrainRate;
  if (amylose !== null) newLog.amylose = amylose;
  if (fattyAcid !== null) newLog.fattyAcid = fattyAcid;
  if (tasteLotNo) newLog.tasteLotNo = tasteLotNo;
  if (tasteScore !== null || protein !== null || wholeGrainRate !== null || amylose !== null) {
    newLog.tasteOcrSource = tasteOcrSource;
  }
  const tasteStr = typeof formatTasteSummary_ === 'function' ? formatTasteSummary_(newLog) : '';
  newLog.materialSummary = `玄米 ${currentHarvestBags}袋 (${harvTotalKg}kg)${wasteNote} / 反収 ${yieldTawara10a.toFixed(1)}俵/10a / 水分${moist}% / ${grade}${tasteStr ? ` / ${tasteStr}` : ''}`;

  ['harvestTasteScoreInput', 'harvestProteinInput', 'harvestWholeGrainInput', 'harvestAmyloseInput', 'harvestFattyAcidInput', 'harvestTasteLotNoInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  if (document.getElementById('harvestTasteOcrSourceInput')) document.getElementById('harvestTasteOcrSourceInput').value = 'manual';
}

function applyNurseryPayload_(newLog) {
  const np = typeof computeNurseryPreview_ === 'function' ? computeNurseryPreview_() : {
    stage: currentNurseryStage || '催芽',
    ownership: currentNurseryOwnership || 'own',
    ownershipLabel: '自前',
    partner: '',
    amountYen: 0,
    soakStart: '',
    waterTemp: 12.0,
    elapsedDays: 0,
    accumTemp: 0,
    targetTemp: 120,
    variety: '',
    boxes: 0,
    seedUsedKg: 0,
    soilUsedKg: 0
  };

  const ownTag = np.ownership !== 'own'
    ? `【${np.ownershipLabel}${np.partner ? `:${np.partner}` : ''}${np.amountYen > 0 ? ` ¥${np.amountYen.toLocaleString()}` : ''}】`
    : '【自前】';

  const matParts = [];
  if (np.seedUsedKg > 0) matParts.push(`種籾 ${np.seedUsedKg}kg`);
  if (np.soilUsedKg > 0) matParts.push(`培土 ${np.soilUsedKg}kg`);
  const matSuffix = matParts.length > 0 ? `（${matParts.join('・')}）` : '';

  let summary = '';
  if (np.stage === '催芽') {
    const status = np.accumTemp >= np.targetTemp ? '✅120℃達成' : `目標120℃まで残${Math.max(0, Math.round((np.targetTemp - np.accumTemp) * 10) / 10).toFixed(1)}℃`;
    const startNote = np.soakStart ? `開始:${dateKey_(np.soakStart)} / ` : '';
    summary = `${ownTag}[催芽] ${startNote}水温${np.waterTemp.toFixed(1)}℃ × ${np.elapsedDays}日 ＝ 積算${np.accumTemp.toFixed(1)}℃ (${status})`;
  } else if (np.stage === '種まき') {
    summary = `${ownTag}[種まき] ${np.variety} ${np.boxes}箱${matSuffix}`;
  } else {
    summary = `${ownTag}[育苗管理] ${np.variety} ${np.boxes}箱${matSuffix}${np.accumTemp > 0 ? ` ／ 積算温度 ${np.accumTemp.toFixed(1)}℃` : ''}`;
  }

  Object.assign(newLog, {
    type: 'nursery',
    nurseryStage: np.stage,
    nurseryOwnership: np.ownership,
    nurseryPartner: np.ownership !== 'own' ? np.partner : '',
    nurseryAmountYen: np.ownership !== 'own' ? np.amountYen : 0,
    nurserySoakStartDate: np.soakStart ? dateKey_(np.soakStart) : '',
    nurseryWaterTempC: np.waterTemp,
    nurseryElapsedDays: np.elapsedDays,
    nurseryAccumTempC: np.accumTemp,
    nurseryVariety: np.variety,
    nurseryBoxes: np.boxes,
    nurserySeedUsedKg: np.seedUsedKg,
    nurserySoilUsedKg: np.soilUsedKg,
    materialSummary: summary
  });
}

function applyDryingPayload_(newLog) {
  const dp = typeof computeDryingPreview_ === 'function' ? computeDryingPreview_() : {
    dryingDate: newLog.date,
    variety: '',
    moisture: 14.8,
    bags: 0,
    totalKg: 0
  };
  const dKey = dateKey_(String(dp.dryingDate || newLog.date).replace(/-/g, '/'));
  const bagStr = dp.bags > 0 ? ` ／ 玄米 ${dp.bags}袋 (${dp.totalKg}kg)` : '';
  Object.assign(newLog, {
    type: 'drying',
    dryingDate: dKey,
    dryingVariety: dp.variety,
    dryingMoisture: dp.moisture,
    dryingBags: dp.bags,
    dryingTotalKg: dp.totalKg,
    materialSummary: `🌬️ 乾燥調整日: ${dKey} ／ ${dp.variety} ／ 水分 ${dp.moisture}%${bagStr}`
  });
}

const SUBMIT_PAYLOAD_BUILDERS = {
  '育苗': applyNurseryPayload_,
  '乾燥調整': applyDryingPayload_,
  '施肥': applyFertilizerPayload_,
  '農薬散布': applyPesticidePayload_,
  '除草': applyPesticidePayload_,
  '除草剤': applyPesticidePayload_,
  '防除': applyPesticidePayload_,
  '収穫': applyHarvestPayload_
};

function submitUnifiedWorkLog() {
  const selectedFields = fieldsData.filter(f => selectedFieldIds.includes(f.id));
  const totalArea = selectedFields.reduce((sum, f) => sum + f.area, 0);
  const workDateRaw = document.getElementById('workDateInput').value || getTodayIsoDate();
  const requiresField = currentWorkCat === '施肥' || currentWorkCat === '農薬散布' || currentWorkCat === '除草' || currentWorkCat === '除草剤' || currentWorkCat === '防除' || currentWorkCat === '収穫';

  if (requiresField && (selectedFields.length === 0 || totalArea <= 0)) {
    showToast('⚠️ 入力確認', `「${currentWorkCat}」は面積按分のため圃場を1筆以上選択してください（圃場なしでメモだけ残す場合は「📝 日誌のみ」を選んでください）。`);
    return;
  }

  const isEditing = !!editingLogId;
  const editingBackup = isEditing ? removeWorkLog_(editingLogId) : null;
  const abort = () => { restoreWorkLog_(editingBackup); };

  try {
    if (currentWorkCat === '農薬散布' || currentWorkCat === '除草' || currentWorkCat === '除草剤' || currentWorkCat === '防除') {
      const safety = evaluatePesticideSafety_(selectedFields, getSelectedPesticideIdsFromUi_(), workDateRaw);
      if (!safety.ok) {
        abort();
        const plainMsg = safety.allMessages.map(m => m.replace(/<[^>]+>/g, '')).join(' ／ ');
        showToast('⛔ 安全基準エラー（農薬・有効成分上限または収穫前日数違反）：登録をブロックしました', plainMsg);
        return;
      }
    }

    const newLog = collectBaseWorkLog_(selectedFields, totalArea, editingBackup);
    const builder = SUBMIT_PAYLOAD_BUILDERS[currentWorkCat];
    if (builder) builder(newLog, totalArea);
    if (newLog.consumableId && newLog.consumableQty > 0) {
      newLog.materialSummary = `${newLog.materialSummary} ／ 🧤${newLog.consumableName} ${newLog.consumableQty}${newLog.consumableUnit}`;
    }

    applyLogResourceEffects_(newLog, +1);
    if (editingBackup) workLogs.splice(editingBackup.idx, 0, newLog);
    else workLogs.unshift(newLog);
    recalculateFieldStats();

    if (isEditing) cancelEditMode(true);
    UiState.workerHoursMap = {};
    if (document.getElementById('workDiaryMemoInput')) document.getElementById('workDiaryMemoInput').value = '';
    if (document.getElementById('workConsumableSelect')) document.getElementById('workConsumableSelect').value = 'NONE';
    commitStateChange_();

    const targetDesc = selectedFields.length > 0
      ? `対象: ${selectedFields.map(f => f.name).join('・')} (計${totalArea}a) ／ 日誌タイムライン・A4帳票へ即時反映されました。`
      : '圃場指定なし（全体日誌）としてタイムライン・作業日報へ保存されました。';
    showToast(
      isEditing
        ? `✏️ 作業履歴・日誌を修正しました`
        : (selectedFields.length > 0
          ? `🎉 1アクションで ${selectedFields.length} 筆のカルテ＆営農日誌を端末保存しました！`
          : `📝 営農日誌を端末保存しました！`),
      targetDesc
    );
  } catch (err) {
    abort();
    commitStateChange_();
    showToast('⚠️ 登録処理中にエラーが発生したため、元の履歴を復元しました', String(err && err.message ? err.message : err));
  }
}

// =========================================================================
// 📔 営農日誌タイムライン（検索・絞り込み・タグ挿入・ワンタップ編集）
// =========================================================================
function appendDiaryQuickTag(tagText) {
  const el = document.getElementById('workDiaryMemoInput');
  if (!el) return;
  const cur = el.value.trim();
  el.value = cur ? `${cur} ／ ${tagText}` : tagText;
  recalculatePreview();
}

function renderDiaryTimeline() {
  const listEl = document.getElementById('diaryTimelineList');
  const countBadge = document.getElementById('diaryTotalCountBadge');
  if (!listEl) return;

  const fieldMap = buildFieldMap_();
  const q = (document.getElementById('diarySearchInput')?.value || '').trim().toLowerCase();
  const catFilter = document.getElementById('diaryCatFilter')?.value || 'ALL';

  const filtered = workLogs.filter(l => {
    if (catFilter !== 'ALL' && l.cat !== catFilter) return false;
    if (!q) return true;
    const fNames = (l.fieldIds || []).map(id => fieldMap.get(id)?.name || id).join(' ');
    const hay = `${l.date} ${l.cat} ${l.worker} ${l.weather || ''} ${l.weatherDetail || ''} ${l.memo || ''} ${l.materialSummary || ''} ${l.machineName || ''} ${fNames}`.toLowerCase();
    return hay.includes(q);
  });

  if (countBadge) {
    countBadge.textContent = `全 ${workLogs.length}件（表示 ${filtered.length}件）`;
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="p-4 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--muted-foreground)] text-center">該当する営農日誌がありません。</div>`;
    return;
  }

  listEl.innerHTML = filtered.map(l => {
    const matchedFields = (l.fieldIds || []).map(id => fieldMap.get(id)).filter(Boolean);
    const fBadges = matchedFields.length > 0
      ? rawHtml(matchedFields.map(f =>
        safeHtml`<button type="button" data-action="openFieldInGoogleMaps" data-arg="${f.id}" class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 font-semibold text-[11px] hover:bg-emerald-500/25" title="Googleマップでこの圃場を表示">📍${f.name}(${f.area}a)</button>`
      ).join(' '))
      : rawHtml('<span class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-500/15 text-slate-600 dark:text-slate-300 font-semibold text-[11px]">📝 全体日誌（圃場指定なし）</span>');
    const areaBadge = Number(l.totalArea) > 0 ? ` (計${l.totalArea}a)` : '';
    const weatherStr = formatWeatherSummary_(l);
    const memoBlock = l.memo
      ? rawHtml(safeHtml`<div class="mt-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-[var(--foreground)]"><span class="font-bold text-amber-700">📔 日誌メモ:</span> ${l.memo}</div>`)
      : '';

    return safeHtml`
      <div class="p-3.5 rounded-2xl bg-[var(--background)] border border-[var(--border)] text-xs space-y-1.5">
        <div class="flex items-center justify-between flex-wrap gap-1">
          <div class="flex items-center gap-2">
            <span class="font-bold text-sm text-[var(--foreground)]">📅 ${typeof formatJapaneseDate_ === 'function' ? formatJapaneseDate_(l.date, true) : l.date}</span>
            <span class="px-2 py-0.5 rounded-lg bg-emerald-600 text-white font-bold">${l.cat}</span>
            <span class="text-[var(--muted-foreground)] font-semibold">${weatherStr}</span>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="font-bold text-emerald-600">${(Number(l.duration) || 0).toFixed(1)}h${areaBadge}</span>
            <button type="button" data-action="editWorkLog" data-arg="${l.id}" class="px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] font-semibold hover:opacity-80">✏️ 修正</button>
            <button type="button" data-action="deleteWorkLog" data-arg="${l.id}" class="px-2 py-0.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 font-semibold hover:bg-red-500/20">🗑️ 取消</button>
          </div>
        </div>
        <div class="flex flex-wrap gap-1 pt-0.5">${fBadges}</div>
        <div class="text-[var(--foreground)] font-semibold">${l.materialSummary}</div>
        <div class="text-[var(--muted-foreground)]">👤 作業者: ${l.worker} ／ 🚜 機材: ${l.machineName}</div>
        ${memoBlock}
      </div>
    `;
  }).join('');

  const listModal = document.getElementById('diaryListModal');
  if (listModal && !listModal.classList.contains('hidden')) {
    renderDiaryListModal();
  }
}

// =========================================================================
// 📝 別枠・大型 営農日誌入力フォーム ＆ 📋 日誌一覧閲覧UI（TSK-042）
// =========================================================================
function syncLargeDiaryWorkerOptions_(preferredWorker) {
  const sel = document.getElementById('largeDiaryWorkerSelect');
  if (!sel) return;
  const list = typeof getWorkers_ === 'function' ? getWorkers_() : (Array.isArray(workers) ? workers : []);
  const cur = preferredWorker !== undefined ? preferredWorker : (document.getElementById('workerNameInput')?.value || getFarmProfile_().defaultWorker || '');
  const opts = [...list];
  if (cur && !opts.includes(cur)) opts.push(cur);
  sel.innerHTML = opts.length > 0
    ? opts.map(w => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('')
    : `<option value="">未設定（作業者なし）</option>`;
  sel.value = opts.includes(cur) ? cur : (opts[0] || '');
}

function openLargeDiaryModal() {
  const dateEl = document.getElementById('largeDiaryDateInput');
  if (dateEl) {
    const mainDate = document.getElementById('workDateInput')?.value || getTodayIsoDate();
    dateEl.value = mainDate;
    dateEl.dispatchEvent(new Event('change', { bubbles: true }));
  }
  syncLargeDiaryWorkerOptions_();
  const mainW = document.getElementById('workWeatherSelect')?.value;
  if (mainW && document.getElementById('largeDiaryWeatherSelect')) {
    document.getElementById('largeDiaryWeatherSelect').value = mainW;
  }
  const mainWD = document.getElementById('workWeatherDetailInput')?.value || '';
  if (document.getElementById('largeDiaryWeatherDetailInput')) {
    document.getElementById('largeDiaryWeatherDetailInput').value = mainWD;
  }
  const copyVal = (srcId, dstId) => {
    const s = document.getElementById(srcId);
    const d = document.getElementById(dstId);
    if (s && d) d.value = s.value;
  };
  copyVal('workTempMinInput', 'largeDiaryTempMinInput');
  copyVal('workTempMaxInput', 'largeDiaryTempMaxInput');
  copyVal('workTempInput', 'largeDiaryTempInput');

  const memoEl = document.getElementById('largeDiaryMemoInput');
  const mainMemo = document.getElementById('workDiaryMemoInput')?.value || '';
  if (memoEl && !memoEl.value.trim() && mainMemo.trim()) {
    memoEl.value = mainMemo;
  }
  ModalManager.open('largeDiaryModal');
}

function closeLargeDiaryModal() {
  ModalManager.close('largeDiaryModal');
}

function setLargeDiaryToday() {
  const el = document.getElementById('largeDiaryDateInput');
  if (!el) return;
  el.value = getTodayIsoDate();
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function syncLargeDiaryAvgTemp() {
  const minRaw = document.getElementById('largeDiaryTempMinInput')?.value;
  const maxRaw = document.getElementById('largeDiaryTempMaxInput')?.value;
  const avgEl = document.getElementById('largeDiaryTempInput');
  if (avgEl && minRaw !== '' && maxRaw !== '' && minRaw !== undefined && maxRaw !== undefined) {
    const minV = Number(minRaw);
    const maxV = Number(maxRaw);
    if (Number.isFinite(minV) && Number.isFinite(maxV)) {
      avgEl.value = String(Math.round(((minV + maxV) / 2) * 10) / 10);
    }
  }
}

function appendLargeDiaryTag(tagText) {
  const el = document.getElementById('largeDiaryMemoInput');
  if (!el) return;
  const cur = el.value.trim();
  el.value = cur ? `${cur}\n${tagText}` : tagText;
  el.focus();
}

function submitLargeDiaryEntry() {
  const dateRaw = document.getElementById('largeDiaryDateInput')?.value || getTodayIsoDate();
  const workerName = document.getElementById('largeDiaryWorkerSelect')?.value || getFarmProfile_().defaultWorker || '';
  const weather = document.getElementById('largeDiaryWeatherSelect')?.value || '☀️ 晴れ';
  const weatherDetail = (document.getElementById('largeDiaryWeatherDetailInput')?.value || '').trim();
  const readNum = (id) => {
    const raw = (document.getElementById(id)?.value ?? '').trim();
    return raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null;
  };
  const tempMinC = readNum('largeDiaryTempMinInput');
  const tempMaxC = readNum('largeDiaryTempMaxInput');
  const tempC = readNum('largeDiaryTempInput');
  const memo = (document.getElementById('largeDiaryMemoInput')?.value || '').trim();

  if (!memo && !weatherDetail && tempMinC === null && tempMaxC === null && tempC === null) {
    showToast('⚠️ 入力確認', '日誌本文または天気・気温メモを入力してください。');
    return;
  }

  const newLog = {
    id: generateUniqueId_('WL'),
    date: dateKey_(dateRaw.replace(/-/g, '/')),
    cat: '日誌のみ',
    worker: workerName,
    weather,
    weatherDetail,
    tempMinC,
    tempMaxC,
    tempC,
    rainfallMm: 0,
    windDir: '静穏',
    windSpeedMs: 0,
    memo,
    fieldIds: [],
    totalArea: 0,
    duration: 0,
    machineId: '',
    machineName: 'なし（手作業）',
    machineHourlyCostYen: 0,
    materialSummary: '📝 営農日誌（自由記入・天候記録）',
    type: 'general',
    synced: false,
    updated: false
  };

  workLogs.unshift(newLog);
  if (document.getElementById('largeDiaryMemoInput')) document.getElementById('largeDiaryMemoInput').value = '';
  if (document.getElementById('largeDiaryWeatherDetailInput')) document.getElementById('largeDiaryWeatherDetailInput').value = '';
  commitStateChange_();
  closeLargeDiaryModal();
  showToast('📝 営農日誌を保存しました！', `${formatJapaneseDate_(newLog.date, true)} の日誌をタイムライン・一覧へ反映しました。`);
}

function openDiaryListModal() {
  populateDiaryListFilters_();
  renderDiaryListModal();
  ModalManager.open('diaryListModal');
}

function closeDiaryListModal() {
  ModalManager.close('diaryListModal');
}

function openLargeDiaryFromList() {
  closeDiaryListModal();
  openLargeDiaryModal();
}

function editWorkLogFromList(logId) {
  closeDiaryListModal();
  editWorkLog(logId);
}

function populateDiaryListFilters_() {
  const monthSel = document.getElementById('diaryListMonthFilter');
  if (monthSel) {
    const prevM = monthSel.value || 'ALL';
    const months = Array.from(new Set((workLogs || []).map(l => dateKey_(l.date).slice(0, 7)).filter(Boolean))).sort((a, b) => b.localeCompare(a));
    monthSel.innerHTML = `<option value="ALL">すべての月</option>` + months.map(ym => {
      const [y, m] = ym.split('/');
      return `<option value="${escapeHtml(ym)}">${escapeHtml(y)}年${Number(m)}月</option>`;
    }).join('');
    monthSel.value = [...monthSel.options].some(o => o.value === prevM) ? prevM : 'ALL';
  }
  const catSel = document.getElementById('diaryListCatFilter');
  if (catSel) {
    const prevC = catSel.value || 'ALL';
    const cats = typeof getWorkCategories_ === 'function' ? getWorkCategories_() : [];
    catSel.innerHTML = `<option value="ALL">すべての分類</option>` + cats.map(c =>
      `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon || '🛠️')} ${escapeHtml(c.label || c.id)}</option>`
    ).join('');
    catSel.value = [...catSel.options].some(o => o.value === prevC) ? prevC : 'ALL';
  }
}

function renderDiaryListModal() {
  const body = document.getElementById('diaryListModalBody');
  const badge = document.getElementById('diaryListSummaryBadge');
  if (!body) return;

  const monthFilter = document.getElementById('diaryListMonthFilter')?.value || 'ALL';
  const catFilter = document.getElementById('diaryListCatFilter')?.value || 'ALL';
  const q = (document.getElementById('diaryListSearchInput')?.value || '').trim().toLowerCase();
  const fieldMap = buildFieldMap_();

  const sorted = [...(workLogs || [])].sort((a, b) => dateKey_(b.date).localeCompare(dateKey_(a.date)));
  const filtered = sorted.filter(l => {
    if (monthFilter !== 'ALL' && !dateKey_(l.date).startsWith(monthFilter)) return false;
    if (catFilter !== 'ALL' && l.cat !== catFilter) return false;
    if (!q) return true;
    const fNames = (l.fieldIds || []).map(id => fieldMap.get(id)?.name || id).join(' ');
    const hay = `${l.date} ${l.cat} ${l.worker || ''} ${l.weather || ''} ${l.weatherDetail || ''} ${l.memo || ''} ${l.materialSummary || ''} ${l.machineName || ''} ${fNames}`.toLowerCase();
    return hay.includes(q);
  });

  const totalHours = filtered.reduce((s, l) => s + (Number(l.duration) || 0), 0);
  if (badge) {
    badge.textContent = `表示 ${filtered.length}件 / 全${(workLogs || []).length}件（計 ${totalHours.toFixed(1)}h）`;
  }

  if (filtered.length === 0) {
    body.innerHTML = `<div class="p-8 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-center text-sm text-[var(--muted-foreground)]">条件に一致する日誌がありません。</div>`;
    return;
  }

  body.innerHTML = filtered.map(l => {
    const matchedFields = (l.fieldIds || []).map(id => fieldMap.get(id)).filter(Boolean);
    const fBadges = matchedFields.length > 0
      ? rawHtml(matchedFields.map(f =>
        safeHtml`<span class="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold text-xs">📍${f.name}(${f.area}a)</span>`
      ).join(' '))
      : rawHtml('<span class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-500/15 text-slate-600 dark:text-slate-300 font-semibold text-xs">📝 全体日誌</span>');
    const weatherStr = formatWeatherSummary_(l);
    const memoHtml = l.memo
      ? rawHtml(safeHtml`<div class="mt-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm text-[var(--foreground)] whitespace-pre-wrap leading-relaxed">${l.memo}</div>`)
      : '';
    const durStr = Number(l.duration) > 0 ? `${Number(l.duration).toFixed(1)}h` : '—';

    return safeHtml`
      <article class="p-4 rounded-2xl bg-[var(--card)] border border-[var(--border)] shadow-sm space-y-2">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="flex items-center flex-wrap gap-2">
            <span class="font-extrabold text-sm text-[var(--foreground)]">📅 ${formatJapaneseDate_(l.date, true)}</span>
            <span class="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">${l.cat}</span>
            <span class="text-xs font-semibold text-[var(--muted-foreground)]">${weatherStr}</span>
          </div>
          <div class="flex items-center gap-1.5 text-xs">
            <span class="font-bold text-emerald-600 mr-1">⏱️ ${durStr}</span>
            <button type="button" data-action="editWorkLogFromList" data-arg="${l.id}" class="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-bold hover:opacity-80">✏️ 修正</button>
            <button type="button" data-action="deleteWorkLog" data-arg="${l.id}" class="px-2.5 py-1 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 font-bold hover:bg-red-500/20">🗑️ 取消</button>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <span>👤 ${l.worker || '未設定'}</span>
          <span>／</span>
          <span>🚜 ${l.machineName || 'なし'}</span>
          <span class="flex flex-wrap gap-1">${fBadges}</span>
        </div>
        <div class="text-xs font-semibold text-[var(--foreground)]">${l.materialSummary}</div>
        ${memoHtml}
      </article>
    `;
  }).join('');
}

