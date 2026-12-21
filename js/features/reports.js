// Feature: JA / Gov A4 Reports & CSV Export
function switchReportType(type) {
  ['ja', 'daily', 'yield', 'worktime', 'regression', 'portfolio', 'pareto'].forEach(t => {
    const sheet = document.getElementById('reportSheet-' + t);
    const btn = document.getElementById('repBtn-' + t);
    if (!sheet || !btn) return;
    if (t === type) {
      sheet.classList.remove('hidden');
      btn.className = 'px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white';
    } else {
      sheet.classList.add('hidden');
      btn.className = 'px-4 py-2 rounded-xl text-xs font-bold bg-[var(--secondary)] text-[var(--secondary-foreground)]';
    }
  });
  if (type === 'regression' && typeof renderNitrogenRegressionDashboard === 'function') {
    renderNitrogenRegressionDashboard();
  }
  if (type === 'portfolio' && typeof renderPortfolioDashboard === 'function') {
    renderPortfolioDashboard();
  }
  if (type === 'pareto' && typeof renderParetoDashboard === 'function') {
    renderParetoDashboard();
  }
  if (type === 'worktime' && typeof renderWorkTimeTableSheet === 'function') {
    renderWorkTimeTableSheet();
  }
}

function populateJaReportFilterOptions_() {
  const cropSel = document.getElementById('jaReportCropFilter');
  const fieldSel = document.getElementById('jaReportFieldFilter');
  if (!cropSel || !fieldSel) return;

  const curCrop = cropSel.value || 'コシヒカリ (BL)';
  const curField = fieldSel.value || 'ALL';

  const uniqueCrops = [...new Set(fieldsData.map(f => f.crop).filter(Boolean))];
  cropSel.innerHTML = [
    ...uniqueCrops.map(c => `<option value="${escapeHtml(c)}">🌾 品種：${escapeHtml(c)}</option>`),
    `<option value="ALL">すべての品種（全圃場）</option>`
  ].join('');
  if (uniqueCrops.includes(curCrop) || curCrop === 'ALL') {
    cropSel.value = curCrop;
  } else if (uniqueCrops.length > 0) {
    cropSel.value = uniqueCrops[0];
  }

  const selectedCropVal = cropSel.value;
  const cropMatchedFields = selectedCropVal === 'ALL'
    ? fieldsData
    : fieldsData.filter(f => f.crop === selectedCropVal);

  fieldSel.innerHTML = [
    `<option value="ALL">すべての対象圃場（計 ${cropMatchedFields.reduce((s, f) => s + f.area, 0)}a / ${cropMatchedFields.length}筆）</option>`,
    `<option value="GROUP_gps">📍 本場平場団地のみ</option>`,
    `<option value="GROUP_yama">⛰️ 中山間・上山田団地のみ</option>`,
    `<option value="GROUP_river">🌊 川向団地のみ</option>`,
    ...cropMatchedFields.map(f => `<option value="${escapeHtml(f.id)}">個別圃場：${escapeHtml(f.name)} (${escapeHtml(f.area)}a)</option>`)
  ].join('');

  if ([...fieldSel.options].some(o => o.value === curField)) {
    fieldSel.value = curField;
  } else {
    fieldSel.value = 'ALL';
  }
}

function getJaReportTargetFields_() {
  const cropFilter = document.getElementById('jaReportCropFilter')?.value || 'ALL';
  const fieldFilter = document.getElementById('jaReportFieldFilter')?.value || 'ALL';

  const targetFields = fieldsData.filter(f => {
    const cropOk = (cropFilter === 'ALL') || (f.crop === cropFilter);
    let fieldOk = true;
    if (fieldFilter.startsWith('GROUP_')) {
      fieldOk = (f.group === fieldFilter.replace('GROUP_', ''));
    } else if (fieldFilter !== 'ALL') {
      fieldOk = (f.id === fieldFilter);
    }
    return cropOk && fieldOk;
  });
  const targetFieldIds = targetFields.map(f => f.id);
  const targetTotalArea = targetFields.reduce((sum, f) => sum + f.area, 0);

  const cropLabelEl = document.getElementById('jaHeaderCropLabel');
  const areaLabelEl = document.getElementById('jaHeaderAreaLabel');
  if (cropLabelEl) cropLabelEl.textContent = cropFilter === 'ALL' ? '全品種' : cropFilter;
  if (areaLabelEl) {
    const namesPreview = targetFields.length <= 3
      ? targetFields.map(f => f.name).join('・')
      : `${targetFields[0].name} ほか計${targetFields.length}筆`;
    areaLabelEl.textContent = targetFields.length > 0
      ? `${namesPreview}（合計 ${targetTotalArea} a）`
      : '該当圃場なし (0 a)';
  }
  return { targetFields, targetFieldIds, targetTotalArea };
}

function renderJaFertilizerTable_(targetFields, targetFieldIds, targetTotalArea) {
  const fieldMap = buildFieldMap_();
  const fertLogs = workLogs.filter(l => l.type === 'fertilizer' && l.fieldIds.some(id => targetFieldIds.includes(id)));
  let weightedNTotalKg = 0;
  let weightedPTotalKg = 0;
  let weightedKTotalKg = 0;

  const fertRowsHtml = fertLogs.map(l => {
    const matchedFieldsInLog = l.fieldIds
      .map(id => fieldMap.get(id))
      .filter(f => f && targetFieldIds.includes(f.id));
    const matchedArea = matchedFieldsInLog.reduce((s, f) => s + f.area, 0);
    const areaRatio = matchedArea / (l.totalArea || matchedArea || 1);
    const allocatedKg = Math.round(l.totalKg * areaRatio * 10) / 10;

    weightedNTotalKg += l.n10a * (matchedArea / 10);
    weightedPTotalKg += l.p10a * (matchedArea / 10);
    weightedKTotalKg += l.k10a * (matchedArea / 10);

    const fertTypeBadge = l.fertType ? `[${l.fertType}] ` : '';
    return safeHtml`
      <tr>
        <td class="border border-slate-400 p-2">${l.date}</td>
        <td class="border border-slate-400 p-2">${matchedFieldsInLog.map(f => f.name).join('、')}</td>
        <td class="border border-slate-400 p-2 text-right">${matchedArea} a</td>
        <td class="border border-slate-400 p-2 font-semibold">${fertTypeBadge}${l.fertName}</td>
        <td class="border border-slate-400 p-2 text-center">${l.npkLabel}</td>
        <td class="border border-slate-400 p-2 text-right">${allocatedKg} kg</td>
        <td class="border border-slate-400 p-2 text-right font-bold">${l.per10aKg.toFixed(1)} kg</td>
        <td class="border border-slate-400 p-2 text-right font-bold text-emerald-700">${l.n10a.toFixed(2)} kg</td>
        <td class="border border-slate-400 p-2 text-right font-bold text-sky-700">${l.p10a.toFixed(2)} kg</td>
        <td class="border border-slate-400 p-2 text-right font-bold text-amber-700">${l.k10a.toFixed(2)} kg</td>
      </tr>
    `;
  }).join('');

  const avgCumN10a = targetTotalArea > 0 ? (weightedNTotalKg / (targetTotalArea / 10)) : 0;
  const avgCumP10a = targetTotalArea > 0 ? (weightedPTotalKg / (targetTotalArea / 10)) : 0;
  const avgCumK10a = targetTotalArea > 0 ? (weightedKTotalKg / (targetTotalArea / 10)) : 0;

  const fertSummaryRowHtml = `
    <tr class="bg-emerald-50 font-bold">
      <td colspan="7" class="border border-slate-400 p-2 text-right text-slate-800">
        【作期累計（対象 ${targetFields.length} 筆・${targetTotalArea}a の面積加重平均 10aあたり合計成分量）】
      </td>
      <td class="border border-slate-400 p-2 text-right text-emerald-800">${avgCumN10a.toFixed(2)} kg/10a</td>
      <td class="border border-slate-400 p-2 text-right text-sky-800">${avgCumP10a.toFixed(2)} kg/10a</td>
      <td class="border border-slate-400 p-2 text-right text-amber-800">${avgCumK10a.toFixed(2)} kg/10a</td>
    </tr>
  `;
  document.getElementById('jaReportFertilizerBody').innerHTML =
    (fertRowsHtml || `<tr><td colspan="10" class="border border-slate-400 p-3 text-center text-slate-500">該当する施肥履歴はありません</td></tr>`) +
    fertSummaryRowHtml;
}

function buildPestSafetySnapshotMap_() {
  const fieldMap = buildFieldMap_();
  const chronologicalPestLogs = workLogs
    .map((l, idx) => ({ l, idx }))
    .filter(x => x.l.type === 'pesticide')
    .sort((a, b) => dateKey_(a.l.date).localeCompare(dateKey_(b.l.date)) || (b.idx - a.idx))
    .map(x => x.l);

  const fieldRunningProdCnt = {};
  const fieldRunningIngCnt = {};
  fieldsData.forEach(f => {
    const basePest = (f.baseline && f.baseline.pestCount) ? { ...f.baseline.pestCount } : {};
    fieldRunningProdCnt[f.id] = basePest;
    const baseIng = {};
    Object.entries(basePest).forEach(([pid, cnt]) => {
      if (!cnt || cnt <= 0) return;
      const pObj = pesticides[pid];
      const ing = (pObj && pObj.activeIngredient) ? pObj.activeIngredient : pid;
      baseIng[ing] = (baseIng[ing] || 0) + cnt;
    });
    fieldRunningIngCnt[f.id] = baseIng;
  });

  const logSafetySnapshotMap = {};
  chronologicalPestLogs.forEach(l => {
    const pids = getLogPesticideIds(l);
    const fids = l.fieldIds || [];
    const perPidSnapshot = {};
    const logDateMs = parseLocalDateMs_(l.date);

    pids.forEach(pid => {
      const pObj = pesticides[pid];
      const ing = (pObj && pObj.activeIngredient) ? pObj.activeIngredient : pid;
      let maxProdAtLog = 0;
      let maxIngAtLog = 0;
      let phiViolated = false;

      fids.forEach(fid => {
        if (!fieldRunningProdCnt[fid]) fieldRunningProdCnt[fid] = {};
        if (!fieldRunningIngCnt[fid]) fieldRunningIngCnt[fid] = {};
        fieldRunningProdCnt[fid][pid] = (fieldRunningProdCnt[fid][pid] || 0) + 1;
        fieldRunningIngCnt[fid][ing] = (fieldRunningIngCnt[fid][ing] || 0) + 1;
        maxProdAtLog = Math.max(maxProdAtLog, fieldRunningProdCnt[fid][pid]);
        maxIngAtLog = Math.max(maxIngAtLog, fieldRunningIngCnt[fid][ing]);

        const fieldObj = fieldMap.get(fid);
        if (pObj && fieldObj && fieldObj.harvest) {
          const harvMs = parseLocalDateMs_(fieldObj.harvest);
          if (!isNaN(logDateMs) && !isNaN(harvMs)) {
            if (Math.floor((harvMs - logDateMs) / 86400000) < pObj.phiDays) phiViolated = true;
          }
        }
      });

      const overUse = pObj ? (maxProdAtLog > pObj.maxUse || maxIngAtLog > pObj.maxUse) : false;
      let status = 'ok';
      if (l.safetyOk === false || overUse || phiViolated) status = 'ng';
      else if (!pObj && l.safetyOk !== true) status = 'unverified';
      perPidSnapshot[pid] = { maxProdAtLog, maxIngAtLog, overUse, phiViolated, status };
    });
    logSafetySnapshotMap[l.id] = perPidSnapshot;
  });
  return logSafetySnapshotMap;
}

function renderJaPesticideTable_(targetFieldIds) {
  const fieldMap = buildFieldMap_();
  const pestLogs = workLogs.filter(l => l.type === 'pesticide' && l.fieldIds.some(id => targetFieldIds.includes(id)));
  const logSafetySnapshotMap = buildPestSafetySnapshotMap_();

  const renderVerdictCell_ = (status) => {
    if (status === 'ng') return rawHtml('<td class="border border-slate-400 p-2 text-center font-bold text-red-600">⚠️ 要確認（基準超過）</td>');
    if (status === 'unverified') return rawHtml('<td class="border border-slate-400 p-2 text-center font-bold text-amber-600">未判定（移行履歴）</td>');
    return rawHtml('<td class="border border-slate-400 p-2 text-center font-bold text-emerald-700">適（基準内）</td>');
  };

  const pestRows = [];
  pestLogs.forEach(l => {
    const matchedFieldsInLog = l.fieldIds
      .map(id => fieldMap.get(id))
      .filter(f => f && targetFieldIds.includes(f.id));
    const matchedArea = matchedFieldsInLog.reduce((s, f) => s + f.area, 0);
    const areaRatio = matchedArea / (l.totalArea || matchedArea || 1);
    const allocWaterL = Math.round(l.waterL * areaRatio * 10) / 10;
    const allocChemMl = Math.round((parseFloat(String(l.chemAmount || '0').replace(/,/g, '')) || 0) * areaRatio);
    const fNames = matchedFieldsInLog.map(f => f.name).join('、');
    const snapMap = logSafetySnapshotMap[l.id] || {};
    const pids = getLogPesticideIds(l);

    const pestTypeTag = l.pestSubType ? `[${l.pestSubType}] ` : ((l.cat === '除草' || l.cat === '除草剤') ? '[除草] ' : '');
    if (pids.length > 1) {
      pids.forEach((pid, idx) => {
        const pObj = pesticides[pid];
        const snap = snapMap[pid] || { maxIngAtLog: 1, status: l.safetyOk === false ? 'ng' : (pObj ? 'ok' : 'unverified') };
        const pLabel = pObj ? `${pestTypeTag}${pObj.name} (${pObj.regNo} / 成分:${pObj.activeIngredient || '-'}) [混用${idx + 1}]` : `${pestTypeTag}${pid} [混用${idx + 1}]`;
        const ingCnt = pObj ? `成分${snap.maxIngAtLog}回目 / 上限${pObj.maxUse}回` : (l.useCountLabel || '未設定');
        pestRows.push(safeHtml`
          <tr>
            <td class="border border-slate-400 p-2">${l.date}</td>
            <td class="border border-slate-400 p-2">${fNames}</td>
            <td class="border border-slate-400 p-2 text-right">${matchedArea} a</td>
            <td class="border border-slate-400 p-2 font-semibold">${pLabel}</td>
            <td class="border border-slate-400 p-2 text-center">${l.dilution}</td>
            <td class="border border-slate-400 p-2 text-right">${allocWaterL} L</td>
            <td class="border border-slate-400 p-2 text-right font-bold">${allocChemMl.toLocaleString()} mL</td>
            <td class="border border-slate-400 p-2 text-center">${ingCnt}</td>
            ${renderVerdictCell_(snap.status)}
          </tr>
        `);
      });
    } else {
      const pid = pids[0] || '';
      const pObj = pid ? pesticides[pid] : null;
      const snap = snapMap[pid] || { maxIngAtLog: 1, status: l.safetyOk === false ? 'ng' : ((pObj || l.safetyOk === true) ? 'ok' : 'unverified') };
      const pLabel = pObj && pObj.activeIngredient
        ? `${pestTypeTag}${pObj.name} (${pObj.regNo} / 成分:${pObj.activeIngredient})`
        : `${pestTypeTag}${l.pestName || l.materialSummary || '移行農薬'}`;
      const countLabel = pObj ? `${snap.maxIngAtLog}回目 / 上限${pObj.maxUse}回` : (l.useCountLabel || '未判定');
      pestRows.push(safeHtml`
        <tr>
          <td class="border border-slate-400 p-2">${l.date}</td>
          <td class="border border-slate-400 p-2">${fNames}</td>
          <td class="border border-slate-400 p-2 text-right">${matchedArea} a</td>
          <td class="border border-slate-400 p-2 font-semibold">${pLabel}</td>
          <td class="border border-slate-400 p-2 text-center">${l.dilution || '-'}</td>
          <td class="border border-slate-400 p-2 text-right">${allocWaterL} L</td>
          <td class="border border-slate-400 p-2 text-right font-bold">${allocChemMl.toLocaleString()} mL</td>
          <td class="border border-slate-400 p-2 text-center">${countLabel}</td>
          ${renderVerdictCell_(snap.status)}
        </tr>
      `);
    }
  });

  document.getElementById('jaReportPesticideBody').innerHTML =
    pestRows.join('') || `<tr><td colspan="9" class="border border-slate-400 p-3 text-center text-slate-500">該当する農薬散布・除草履歴はありません</td></tr>`;
}

function renderDailyWorkReport_() {
  const fieldMap = buildFieldMap_();
  document.getElementById('dailyReportBody').innerHTML = workLogs.map(l => {
    const fNames = (l.fieldIds || []).map(id => fieldMap.get(id)?.name || id).join('、');
    const weatherNote = l.weather ? rawHtml(safeHtml`<div class="text-[11px] text-slate-600">${formatWeatherSummary_(l)}</div>`) : '';
    const memoNote = l.memo ? rawHtml(safeHtml`<div class="text-[11px] text-amber-800 mt-0.5">📔 ${l.memo}</div>`) : '';
    return safeHtml`
      <tr>
        <td class="border border-slate-400 p-2">${l.date}${weatherNote}</td>
        <td class="border border-slate-400 p-2 font-bold">${l.cat}</td>
        <td class="border border-slate-400 p-2">${l.worker}</td>
        <td class="border border-slate-400 p-2">${fNames}</td>
        <td class="border border-slate-400 p-2 text-right">${l.totalArea} a</td>
        <td class="border border-slate-400 p-2 text-right font-bold">${(Number(l.duration) || 0).toFixed(1)} h</td>
        <td class="border border-slate-400 p-2">${l.machineName}</td>
        <td class="border border-slate-400 p-2">${l.materialSummary}${memoNote}</td>
        <td class="no-print border border-slate-400 p-1 text-center whitespace-nowrap">
          <button data-action="editWorkLog" data-arg="${l.id}" class="px-1.5 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100" title="修正">✏️</button>
          <button data-action="deleteWorkLog" data-arg="${l.id}" class="px-1.5 py-0.5 rounded border border-red-300 bg-red-50 hover:bg-red-100" title="取消">🗑️</button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderProfitabilityReport_() {
  const yieldBody = document.getElementById('yieldReportBody');
  if (!yieldBody) return;

  const logsByField = buildLogsByFieldMap_();
  let sumArea = 0, sumHours = 0, sumHarvKg = 0, sumWasteKg = 0;
  let sumMatCost = 0, sumLabMachCost = 0, sumRevenue = 0, sumGrossProfit = 0;

  const rowsHtml = fieldsData.map(f => {
    const p = calcFieldProfitability(f, logsByField.get(f.id) || []);
    const gradeStr = f.grade || (p.harvKg > 0 ? '1等(見込)' : '収穫前');
    const matCost = p.fertCostYen + p.pestCostYen + (p.seedlingCostYen || 0);
    const labMachCost = p.laborCostYen + p.machineCostYen + (p.fuelCostYen || 0) + (p.repairCostYen || 0);

    sumArea += f.area;
    sumHours += p.cumHours;
    sumHarvKg += p.harvKg;
    sumWasteKg += p.wasteRiceKg || 0;
    sumMatCost += matCost;
    sumLabMachCost += labMachCost;
    sumRevenue += p.grossRevenueYen;
    sumGrossProfit += p.grossProfitYen;

    const wasteCellNote = p.wasteRiceKg > 0
      ? rawHtml(`<div class="text-[10px] text-slate-500">屑米: ${p.wasteRiceKg.toLocaleString()}kg (${p.wasteRatePct.toFixed(1)}%)</div>`)
      : '';
    const riceCatBadge = f.riceCategory === 'limited'
      ? rawHtml(' <span class="px-1 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">⭐限定米</span>')
      : '';
    const seedNote = (p.seedlingCostYen || 0) > 0 ? ` / 苗:${p.seedlingCostYen.toLocaleString()}` : '';
    const fuelRepSum = (p.fuelCostYen || 0) + (p.repairCostYen || 0);
    const fuelRepNote = fuelRepSum > 0 ? ` / 燃修:${fuelRepSum.toLocaleString()}` : '';
    const profitCls = p.grossProfitYen >= 0 ? 'text-emerald-700' : 'text-red-600';
    return safeHtml`
      <tr>
        <td class="border border-slate-400 p-2 font-bold">${f.name}${riceCatBadge} <div class="font-normal text-slate-600 text-[11px]">${f.lot}</div></td>
        <td class="border border-slate-400 p-2">${f.crop} <div class="font-bold text-slate-700">${f.area} a</div></td>
        <td class="border border-slate-400 p-2 text-right font-semibold">${p.cumHours.toFixed(1)} h</td>
        <td class="border border-slate-400 p-2 text-right">
          <span class="font-bold text-emerald-700">N:${f.nPer10a.toFixed(1)}</span>
          <div class="text-[11px] text-slate-600">P:${f.pPer10a.toFixed(1)} / K:${f.kPer10a.toFixed(1)}</div>
        </td>
        <td class="border border-slate-400 p-2 text-right">
          <span class="font-bold text-amber-700">${p.yieldTawara10a.toFixed(1)} 俵/10a</span>
          <div class="text-[11px] text-slate-600">${p.harvKg.toLocaleString()} kg (${gradeStr})</div>
          ${wasteCellNote}
        </td>
        <td class="border border-slate-400 p-2 text-right">
          <div class="font-semibold">${matCost.toLocaleString()} 円</div>
          <div class="text-[11px] text-slate-600">肥:${p.fertCostYen.toLocaleString()} / 薬:${p.pestCostYen.toLocaleString()}${seedNote}</div>
        </td>
        <td class="border border-slate-400 p-2 text-right">
          <div class="font-semibold">${labMachCost.toLocaleString()} 円</div>
          <div class="text-[11px] text-slate-600">労:${p.laborCostYen.toLocaleString()} / 機:${p.machineCostYen.toLocaleString()}${fuelRepNote}</div>
        </td>
        <td class="border border-slate-400 p-2 text-right font-bold text-slate-900">
          ${p.grossRevenueYen.toLocaleString()} 円
        </td>
        <td class="border border-slate-400 p-2 text-right">
          <div class="font-bold ${profitCls}">${p.grossProfitYen >= 0 ? '+' : ''}${p.grossProfitYen.toLocaleString()} 円</div>
          <div class="text-[11px] font-bold ${profitCls}">(10a: ${p.profitPer10aYen >= 0 ? '+' : ''}${p.profitPer10aYen.toLocaleString()}円)</div>
        </td>
        <td class="border border-slate-400 p-2 text-center font-bold" style="color:${p.rankColor}">
          ${p.profitRank}
        </td>
      </tr>
    `;
  }).join('');

  const avgProfit10a = sumArea > 0 ? Math.round(sumGrossProfit / (sumArea / 10)) : 0;
  const avgYield10a = sumArea > 0 ? ((sumHarvKg / 60) / (sumArea / 10)).toFixed(1) : '0.0';
  const summaryRow = `
    <tr class="bg-emerald-50 font-bold text-slate-900">
      <td class="border border-slate-400 p-2">【全 ${fieldsData.length} 筆 経営合計・平均】</td>
      <td class="border border-slate-400 p-2 text-right">計 ${sumArea} a</td>
      <td class="border border-slate-400 p-2 text-right">${sumHours.toFixed(1)} h</td>
      <td class="border border-slate-400 p-2 text-right">-</td>
      <td class="border border-slate-400 p-2 text-right text-amber-800">平均 ${avgYield10a} 俵/10a<div class="text-[11px]">計 ${sumHarvKg.toLocaleString()} kg${sumWasteKg > 0 ? ` / 屑${sumWasteKg.toLocaleString()}kg` : ''}</div></td>
      <td class="border border-slate-400 p-2 text-right">${sumMatCost.toLocaleString()} 円</td>
      <td class="border border-slate-400 p-2 text-right">${sumLabMachCost.toLocaleString()} 円</td>
      <td class="border border-slate-400 p-2 text-right">${sumRevenue.toLocaleString()} 円</td>
      <td class="border border-slate-400 p-2 text-right text-emerald-800">
        ${sumGrossProfit >= 0 ? '+' : ''}${sumGrossProfit.toLocaleString()} 円
        <div class="text-[11px]">(10a平均: ${avgProfit10a >= 0 ? '+' : ''}${avgProfit10a.toLocaleString()}円)</div>
      </td>
      <td class="border border-slate-400 p-2 text-center text-emerald-800">総括</td>
    </tr>
  `;
  yieldBody.innerHTML = rowsHtml + summaryRow;
}

function renderReportsTab() {
  populateJaReportFilterOptions_();
  const { targetFields, targetFieldIds, targetTotalArea } = getJaReportTargetFields_();
  renderJaFertilizerTable_(targetFields, targetFieldIds, targetTotalArea);
  renderJaPesticideTable_(targetFieldIds);
  renderDailyWorkReport_();
  renderProfitabilityReport_();
  if (typeof renderNitrogenRegressionDashboard === 'function') {
    renderNitrogenRegressionDashboard();
  }
  if (typeof renderPortfolioDashboard === 'function') {
    renderPortfolioDashboard();
  }
  if (typeof renderParetoDashboard === 'function') {
    renderParetoDashboard();
  }
  if (typeof renderWorkTimeTableSheet === 'function') {
    renderWorkTimeTableSheet();
  }
  if (typeof renderEntrustedSummarySection_ === 'function') {
    renderEntrustedSummarySection_();
  }
}

function updateCostSettingsFromUi() {
  const riceInput = document.getElementById('simRicePriceInput');
  const wasteInput = document.getElementById('simWastePriceInput');
  const wageInput = document.getElementById('simHourlyWageInput');
  if (typeof costSettings !== 'object' || !costSettings) {
    costSettings = { hourlyWageYen: 1500, ricePricePerTawaraYen: 18500, wasteRicePricePerKgYen: 50 };
  }
  if (riceInput) costSettings.ricePricePerTawaraYen = Math.max(1000, Number(riceInput.value) || 18500);
  if (wasteInput) costSettings.wasteRicePricePerKgYen = Math.max(0, Number(wasteInput.value) || 0);
  if (wageInput) costSettings.hourlyWageYen = Math.max(500, Number(wageInput.value) || 1500);
  saveStateToStorage();
  renderReportsTab();
  showToast(
    '💴 経営分析パラメータを更新しました',
    `想定米価: ${costSettings.ricePricePerTawaraYen.toLocaleString()}円/俵 ／ 時給単価: ${costSettings.hourlyWageYen.toLocaleString()}円/h で全圃場の10a粗利を再計算しました。`
  );
}

function calcLogMaterialCostYen_(l) {
  if (!l || typeof l !== 'object') return { unitPrice: 0, totalCost: 0 };
  if (l.type === 'fertilizer') {
    const unit = Number(l.unitPriceYen) || Number(fertilizers[l.materialId]?.priceYen) || 0;
    const qty = Number(l.inputQty) || 0;
    return { unitPrice: unit, totalCost: Math.round(unit * qty) };
  }
  if (l.type === 'pesticide') {
    const unit = Number(l.unitPriceYen) || Number(pesticides[l.materialId]?.priceYen) || 0;
    const qty = Number(l.inputQty) || Number(l.stockDeducted) || 0;
    const total = Number(l.totalCostYen) || Math.round(unit * qty);
    return { unitPrice: unit, totalCost: Math.round(total) };
  }
  return { unitPrice: 0, totalCost: 0 };
}

function buildDetailedExportCsvText_() {
  const fieldMap = buildFieldMap_();
  const logsByField = buildLogsByFieldMap_();
  const header = [
    '作業日', '天候', '気温(℃)', '作業分類', '作業者', '対象圃場', '栽培区分',
    '合計面積(a)', '作業時間(h)', '使用機械', '使用資材摘要',
    '資材単価(円)', '資材金額(円)', '消耗資材', '消耗資材数', '消耗資材金額(円)',
    '受託/委託区分', '相手先', '受託/委託金額(円)', '日誌メモ'
  ];
  const rows = (workLogs || []).map(l => {
    const fObjs = (l.fieldIds || []).map(id => fieldMap.get(id)).filter(Boolean);
    const fNames = (l.fieldIds || []).map(id => fieldMap.get(id)?.name || id).join('・');
    const cats = Array.from(new Set(fObjs.map(f => (f.riceCategory === 'limited' ? '限定米' : '一般米')))).join('/');
    const matCost = calcLogMaterialCostYen_(l);
    const consUnit = Number(l.consumableUnitPriceYen) || Number((consumables || []).find(c => c.id === l.consumableId)?.unitPriceYen) || 0;
    const consQty = Number(l.consumableQty) || 0;
    const consCost = Number(l.consumableCostYen) || Math.round(consUnit * consQty);
    const cType = l.contractType || (l.type === 'nursery' && l.nurseryOwnership !== 'own' ? l.nurseryOwnership : 'none');
    const cTypeLabel = cType === 'entrusted' ? '受託' : (cType === 'outsource' ? '委託' : '自前');
    const cPartner = l.contractPartner || (l.type === 'nursery' ? (l.nurseryPartner || '') : '');
    const cAmt = Number(l.contractAmountYen) || (l.type === 'nursery' ? Number(l.nurseryAmountYen) || 0 : 0);
    return [
      l.date, l.weather || '☀️ 晴れ', l.tempC ?? '', l.cat, l.worker, fNames, cats || '一般米',
      l.totalArea, l.duration, l.machineName, l.materialSummary,
      matCost.unitPrice, matCost.totalCost, l.consumableName || '', consQty || '', consCost || 0,
      cTypeLabel, cPartner, cAmt, l.memo || ''
    ].map(toCsvCell).join(',');
  });

  // 圃場別 経営原価・収支サマリー（燃料費・修理費・苗委託費を含む）
  const extraLines = [];
  if (Array.isArray(fieldsData) && fieldsData.length > 0) {
    extraLines.push('');
    extraLines.push(['【圃場別 経営原価・収支サマリー】', '所有区分', '栽培区分', '面積(a)', '肥料費(円)', '農薬費(円)', '苗委託費(円)', '労務費(円)', '機械費(円)', '燃料費(円)', '修理費(円)', '総原価(円)', '粗利益(円)'].map(toCsvCell).join(','));
    fieldsData.forEach(f => {
      const p = calcFieldProfitability(f, logsByField.get(f.id) || []);
      extraLines.push([
        f.name,
        f.ownership === 'entrusted' ? '受託' : '保有',
        f.riceCategory === 'limited' ? '限定米' : '一般米',
        f.area,
        p.fertCostYen,
        p.pestCostYen,
        p.seedlingCostYen || 0,
        p.laborCostYen,
        p.machineCostYen,
        p.fuelCostYen || 0,
        p.repairCostYen || 0,
        p.totalCostYen,
        p.grossProfitYen
      ].map(toCsvCell).join(','));
    });
  }

  // TSK-052: 資材・消耗品マスタ単価＆在庫金額一覧
  extraLines.push('');
  extraLines.push(['【資材・消耗品マスタ単価＆在庫金額一覧】', '種別', '資材名', '分類', '現在庫', '単位', '単価(円)', '在庫評価額(円)'].map(toCsvCell).join(','));
  Object.values(fertilizers || {}).forEach(f => {
    const unit = Number(f.priceYen) || 0;
    const stock = Number(f.stock) || 0;
    extraLines.push(['肥料', f.fertCategory || '初期', f.name, `N${f.n}-P${f.p}-K${f.k}`, stock, '袋', unit, Math.round(unit * stock)].map(toCsvCell).join(','));
  });
  Object.values(pesticides || {}).forEach(p => {
    const unit = Number(p.priceYen) || 0;
    const stock = Number(p.stock) || 0;
    extraLines.push(['農薬', p.pestUsageCategory || '殺虫剤', p.name, p.riceCategory === 'limited' ? '限定米' : '一般米', stock, p.formulation === 'granule' ? '袋' : '本', unit, Math.round(unit * stock)].map(toCsvCell).join(','));
  });
  (consumables || []).forEach(c => {
    const unit = Number(c.unitPriceYen) || 0;
    const stock = Number(c.stock) || 0;
    extraLines.push(['消耗資材', c.category || '消耗資材', c.name, c.purchaseDate || '', stock, c.unit || '個', unit, Math.round(unit * stock)].map(toCsvCell).join(','));
  });

  // TSK-051: 受託・委託 金額集計セクション
  const entSummary = aggregateEntrustedSummary_(workLogs, fieldsData);
  if (entSummary.rows.length > 0) {
    extraLines.push('');
    extraLines.push(['【受託・委託 金額集計】', '区分', '相手先', '件数', '延べ面積(a)', '合計金額(円)'].map(toCsvCell).join(','));
    entSummary.rows.forEach(r => {
      extraLines.push(['契約集計', r.type === 'entrusted' ? '受託' : '委託', r.partner, r.count, r.areaA, r.amountYen].map(toCsvCell).join(','));
    });
    extraLines.push(['合計', '受託収入計', '', entSummary.entrustedCount, entSummary.entrustedAreaA, entSummary.entrustedTotalYen].map(toCsvCell).join(','));
    extraLines.push(['合計', '委託費計', '', entSummary.outsourceCount, entSummary.outsourceAreaA, entSummary.outsourceTotalYen].map(toCsvCell).join(','));
  }

  return '\uFEFF' + [header.join(','), ...rows, ...extraLines].join('\n');
}

async function exportCsvData() {
  const csvContent = buildDetailedExportCsvText_();
  const dateTag = typeof getTodayIsoDate === 'function' ? getTodayIsoDate() : 'export';
  const suggestedName = `rakuraku_einou_detail_${dateTag}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const res = await saveBlobWithLocationPicker_(blob, {
    suggestedName,
    mimeType: 'text/csv',
    extension: '.csv',
    description: 'らくらく営農日誌 詳細CSV出力データ（資材金額・受託集計含む）'
  });
  if (res.status === 'cancelled') {
    showToast('キャンセルしました', 'CSVファイルの出力は中止されました。');
    return;
  }
  const destMsg = res.status === 'saved-dir'
    ? `指定フォルダ「${res.locationLabel}」へ保存しました。`
    : (res.status === 'saved-picker'
      ? `選択した出力先「${res.locationLabel}」へ保存しました。`
      : '作業履歴・資材単価/金額・消耗資材・受託集計・圃場別原価をExcel等へそのまま取り込めます。');
  showToast('📥 詳細CSVファイルを出力しました', destMsg);
}

// =========================================================================
// ⏱️ TSK-045: 作業時間集計表（作業別・作業者別・日付別）
// =========================================================================
function aggregateWorkTimeSummary_(logs, monthFilter = 'ALL') {
  const src = (Array.isArray(logs) ? logs : []).filter(l => {
    if (!l) return false;
    if (monthFilter && monthFilter !== 'ALL') {
      return dateKey_(l.date).startsWith(monthFilter);
    }
    return true;
  });

  let totalHours = 0;
  const byCatMap = new Map();
  const byWorkerMap = new Map();
  const byDateMap = new Map();

  src.forEach(l => {
    const baseH = Math.max(0, Number(l.duration) || 0);
    const cat = l.cat || 'その他';
    const dKey = dateKey_(l.date) || '日付不明';

    // 作業者別個別時間（workerHours）がある場合は各個人へ実労働時間を按分加算
    let workerEntries = [];
    if (l.workerHours && typeof l.workerHours === 'object' && Object.keys(l.workerHours).length > 0) {
      workerEntries = Object.entries(l.workerHours).map(([wName, wH]) => [
        (wName || '').trim() || '未設定',
        Math.max(0, Number(wH) || 0)
      ]);
    } else if (Array.isArray(l.workers) && l.workers.length > 1) {
      workerEntries = l.workers.map(wName => [(String(wName || '').trim() || '未設定'), baseH]);
    } else {
      const singleW = (l.worker || '').trim() || '未設定';
      workerEntries = [[singleW, baseH]];
    }

    const logTotalH = workerEntries.reduce((s, [, hVal]) => s + hVal, 0);
    totalHours += logTotalH;

    const cRec = byCatMap.get(cat) || { cat, count: 0, hours: 0 };
    cRec.count += 1;
    cRec.hours += logTotalH;
    byCatMap.set(cat, cRec);

    const dRec = byDateMap.get(dKey) || { date: dKey, count: 0, hours: 0, cats: new Set(), workers: new Set() };
    dRec.count += 1;
    dRec.hours += logTotalH;
    dRec.cats.add(cat);

    workerEntries.forEach(([wName, wH]) => {
      const wRec = byWorkerMap.get(wName) || { worker: wName, count: 0, hours: 0, cats: new Set() };
      wRec.count += 1;
      wRec.hours += wH;
      wRec.cats.add(cat);
      byWorkerMap.set(wName, wRec);
      dRec.workers.add(wName);
    });
    byDateMap.set(dKey, dRec);
  });

  const round1 = (v) => Math.round(v * 10) / 10;
  const byCat = [...byCatMap.values()]
    .map(r => ({
      ...r,
      hours: round1(r.hours),
      pct: totalHours > 0 ? Math.round((r.hours / totalHours) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.hours - a.hours || b.count - a.count);

  const byWorker = [...byWorkerMap.values()]
    .map(r => ({
      worker: r.worker,
      count: r.count,
      hours: round1(r.hours),
      pct: totalHours > 0 ? Math.round((r.hours / totalHours) * 1000) / 10 : 0,
      cats: [...r.cats]
    }))
    .sort((a, b) => b.hours - a.hours || b.count - a.count);

  const byDate = [...byDateMap.values()]
    .map(r => ({
      date: r.date,
      count: r.count,
      hours: round1(r.hours),
      cats: [...r.cats],
      workers: [...r.workers]
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const activeDays = byDate.filter(d => d.hours > 0).length;
  return {
    totalLogs: src.length,
    totalHours: round1(totalHours),
    activeDays,
    avgHoursPerDay: activeDays > 0 ? round1(totalHours / activeDays) : 0,
    byCat,
    byWorker,
    byDate
  };
}

function renderWorkTimeTableSheet() {
  const container = document.getElementById('worktimeReportBody');
  if (!container) return;

  const monthSel = document.getElementById('worktimeMonthFilter');
  let selectedMonth = 'ALL';
  if (monthSel) {
    const prev = monthSel.value || 'ALL';
    const months = Array.from(new Set((workLogs || []).map(l => dateKey_(l.date).slice(0, 7)).filter(Boolean))).sort((a, b) => b.localeCompare(a));
    monthSel.innerHTML = `<option value="ALL">年間すべて（全期間）</option>` + months.map(ym => {
      const [y, m] = ym.split('/');
      return `<option value="${escapeHtml(ym)}">${escapeHtml(y)}年${Number(m)}月</option>`;
    }).join('');
    monthSel.value = [...monthSel.options].some(o => o.value === prev) ? prev : 'ALL';
    selectedMonth = monthSel.value;
  }

  const stats = aggregateWorkTimeSummary_(workLogs, selectedMonth);

  if (stats.totalLogs === 0) {
    container.innerHTML = `<div class="p-6 rounded-xl bg-slate-50 border border-slate-300 text-center text-xs text-slate-600">該当期間の作業記録がまだありません。タブ1から作業または日誌を登録すると自動で集計されます。</div>`;
    return;
  }

  const catRows = stats.byCat.map(r => safeHtml`
    <tr>
      <td class="border border-slate-300 p-2 font-bold">${r.cat}</td>
      <td class="border border-slate-300 p-2 text-right">${r.count}件</td>
      <td class="border border-slate-300 p-2 text-right font-bold text-emerald-700">${r.hours.toFixed(1)} h</td>
      <td class="border border-slate-300 p-2 text-right">${r.pct.toFixed(1)}%</td>
      <td class="border border-slate-300 p-2">
        <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
          <div class="h-full bg-emerald-600 rounded-full" style="width:${Math.min(100, r.pct)}%;"></div>
        </div>
      </td>
    </tr>
  `).join('');

  const workerRows = stats.byWorker.map(r => safeHtml`
    <tr>
      <td class="border border-slate-300 p-2 font-bold">👤 ${r.worker}</td>
      <td class="border border-slate-300 p-2 text-right">${r.count}件</td>
      <td class="border border-slate-300 p-2 text-right font-bold text-sky-700">${r.hours.toFixed(1)} h</td>
      <td class="border border-slate-300 p-2 text-right">${r.pct.toFixed(1)}%</td>
      <td class="border border-slate-300 p-2 text-slate-600">${r.cats.join('・')}</td>
    </tr>
  `).join('');

  const dateRows = stats.byDate.map(r => safeHtml`
    <tr>
      <td class="border border-slate-300 p-2 font-bold whitespace-nowrap">${typeof formatJapaneseDate_ === 'function' ? formatJapaneseDate_(r.date, true) : r.date}</td>
      <td class="border border-slate-300 p-2 text-right">${r.count}件</td>
      <td class="border border-slate-300 p-2">${r.cats.join('・')}</td>
      <td class="border border-slate-300 p-2">${r.workers.join('・')}</td>
      <td class="border border-slate-300 p-2 text-right font-bold text-emerald-700">${r.hours.toFixed(1)} h</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5 text-center">
      <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
        <div class="text-[11px] font-bold text-emerald-700">総作業時間</div>
        <div class="text-xl font-extrabold text-emerald-800">${stats.totalHours.toFixed(1)} <span class="text-xs font-normal">h</span></div>
      </div>
      <div class="p-3 rounded-xl bg-sky-50 border border-sky-200">
        <div class="text-[11px] font-bold text-sky-700">作業記録件数</div>
        <div class="text-xl font-extrabold text-sky-800">${stats.totalLogs} <span class="text-xs font-normal">件</span></div>
      </div>
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200">
        <div class="text-[11px] font-bold text-amber-700">実稼働日数</div>
        <div class="text-xl font-extrabold text-amber-800">${stats.activeDays} <span class="text-xs font-normal">日</span></div>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
        <div class="text-[11px] font-bold text-slate-600">1日平均作業時間</div>
        <div class="text-xl font-extrabold text-slate-800">${stats.avgHoursPerDay.toFixed(1)} <span class="text-xs font-normal">h/日</span></div>
      </div>
    </div>

    <div class="space-y-5 text-xs">
      <div>
        <h3 class="text-sm font-bold text-slate-900 mb-2">① 作業内容別 作業時間集計</h3>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse border border-slate-300">
            <thead>
              <tr class="bg-slate-100 text-slate-800">
                <th class="border border-slate-300 p-2 text-left">作業内容</th>
                <th class="border border-slate-300 p-2 text-right">件数</th>
                <th class="border border-slate-300 p-2 text-right">合計時間</th>
                <th class="border border-slate-300 p-2 text-right">構成比</th>
                <th class="border border-slate-300 p-2 text-left w-36">割合</th>
              </tr>
            </thead>
            <tbody>${catRows}</tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 class="text-sm font-bold text-slate-900 mb-2">② 作業者別 作業時間集計</h3>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse border border-slate-300">
            <thead>
              <tr class="bg-slate-100 text-slate-800">
                <th class="border border-slate-300 p-2 text-left">作業者</th>
                <th class="border border-slate-300 p-2 text-right">件数</th>
                <th class="border border-slate-300 p-2 text-right">合計時間</th>
                <th class="border border-slate-300 p-2 text-right">構成比</th>
                <th class="border border-slate-300 p-2 text-left">担当作業</th>
              </tr>
            </thead>
            <tbody>${workerRows}</tbody>
          </table>
        </div>
      </div>

      <div>
        <h3 class="text-sm font-bold text-slate-900 mb-2">③ 日付別 作業時間一覧</h3>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse border border-slate-300">
            <thead>
              <tr class="bg-slate-100 text-slate-800">
                <th class="border border-slate-300 p-2 text-left">作業日</th>
                <th class="border border-slate-300 p-2 text-right">件数</th>
                <th class="border border-slate-300 p-2 text-left">実施作業</th>
                <th class="border border-slate-300 p-2 text-left">作業者</th>
                <th class="border border-slate-300 p-2 text-right">合計時間</th>
              </tr>
            </thead>
            <tbody>${dateRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// =========================================================================
// 🤝 TSK-051: 受託圃場 作業・面積・受託金額 集計
// =========================================================================
function aggregateEntrustedSummary_(logs, fields) {
  const fMap = new Map((fields || []).map(f => [f.id, f]));
  const groupMap = new Map();
  let entrustedCount = 0;
  let entrustedAreaA = 0;
  let entrustedTotalYen = 0;
  let outsourceCount = 0;
  let outsourceAreaA = 0;
  let outsourceTotalYen = 0;

  (logs || []).forEach(l => {
    if (!l) return;
    const fObjs = (l.fieldIds || []).map(id => fMap.get(id)).filter(Boolean);
    const hasEntrustedField = fObjs.some(f => f.ownership === 'entrusted');
    let type = l.contractType || 'none';
    if (type === 'none' && l.type === 'nursery' && (l.nurseryOwnership === 'entrusted' || l.nurseryOwnership === 'outsource')) {
      type = l.nurseryOwnership;
    }
    if (type === 'none' && hasEntrustedField) {
      type = 'entrusted';
    }
    if (type !== 'entrusted' && type !== 'outsource') return;

    const partnerRaw = l.contractPartner
      || (l.type === 'nursery' ? l.nurseryPartner : '')
      || fObjs.filter(f => f.ownership === 'entrusted').map(f => f.ownerName).filter(Boolean).join('・')
      || '相手先未入力';
    const areaA = Math.max(0, Number(l.totalArea) || 0);
    const amountYen = Math.max(0, Math.round(Number(l.contractAmountYen) || (l.type === 'nursery' ? Number(l.nurseryAmountYen) || 0 : 0)));

    if (type === 'entrusted') {
      entrustedCount += 1;
      entrustedAreaA += areaA;
      entrustedTotalYen += amountYen;
    } else {
      outsourceCount += 1;
      outsourceAreaA += areaA;
      outsourceTotalYen += amountYen;
    }

    const key = `${type}__${partnerRaw}`;
    const rec = groupMap.get(key) || { type, partner: partnerRaw, count: 0, areaA: 0, amountYen: 0, cats: new Set() };
    rec.count += 1;
    rec.areaA += areaA;
    rec.amountYen += amountYen;
    if (l.cat) rec.cats.add(l.cat);
    groupMap.set(key, rec);
  });

  const rows = [...groupMap.values()]
    .map(r => ({ ...r, cats: [...r.cats] }))
    .sort((a, b) => (a.type === b.type ? b.amountYen - a.amountYen : (a.type === 'entrusted' ? -1 : 1)));

  return {
    entrustedCount,
    entrustedAreaA: Math.round(entrustedAreaA * 10) / 10,
    entrustedTotalYen,
    outsourceCount,
    outsourceAreaA: Math.round(outsourceAreaA * 10) / 10,
    outsourceTotalYen,
    netContractYen: entrustedTotalYen - outsourceTotalYen,
    rows
  };
}

function renderEntrustedSummarySection_() {
  const host = document.getElementById('entrustedSummarySection');
  if (!host) return;
  const sum = aggregateEntrustedSummary_(workLogs, fieldsData);
  const entrustedFields = (fieldsData || []).filter(f => f.ownership === 'entrusted');
  const totalEntrustedFieldArea = entrustedFields.reduce((s, f) => s + (Number(f.area) || 0), 0);

  const rowsHtml = sum.rows.length > 0
    ? sum.rows.map(r => safeHtml`
        <tr>
          <td class="border border-slate-400 p-2 font-bold">${r.type === 'entrusted' ? '🤝 受託（請負）' : '📤 委託（外注）'}</td>
          <td class="border border-slate-400 p-2 font-semibold">${r.partner}</td>
          <td class="border border-slate-400 p-2">${r.cats.join('・') || '-'}</td>
          <td class="border border-slate-400 p-2 text-right">${r.count}件</td>
          <td class="border border-slate-400 p-2 text-right">${r.areaA}a</td>
          <td class="border border-slate-400 p-2 text-right font-bold ${r.type === 'entrusted' ? 'text-indigo-700' : 'text-amber-700'}">${r.type === 'entrusted' ? '+' : '-'}¥${r.amountYen.toLocaleString()}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="6" class="border border-slate-400 p-3 text-center text-slate-500">受託・委託の作業記録はまだありません（作業入力の「🤝 受託／委託 区分・金額」または受託圃場での記録が自動集計されます）。</td></tr>';

  host.innerHTML = safeHtml`
    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
      <div>
        <h3 class="text-base font-bold text-slate-900">🤝 受託圃場・委託作業 面積＆金額集計（TSK-051）</h3>
        <p class="text-xs text-slate-600">登録済み受託圃場: ${entrustedFields.length}筆 (${totalEntrustedFieldArea}a) ／ 作業記録から受託収入・委託費を自動集計</p>
      </div>
      <div class="flex flex-wrap gap-2 text-xs font-bold">
        <span class="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800">受託収入計: +¥${sum.entrustedTotalYen.toLocaleString()} (${sum.entrustedCount}件)</span>
        <span class="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">委託費計: -¥${sum.outsourceTotalYen.toLocaleString()} (${sum.outsourceCount}件)</span>
        <span class="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">受託収支差額: ¥${sum.netContractYen.toLocaleString()}</span>
      </div>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full border-collapse border border-slate-400 text-xs text-slate-900">
        <thead>
          <tr class="bg-slate-100">
            <th class="border border-slate-400 p-2 text-left">区分</th>
            <th class="border border-slate-400 p-2 text-left">相手先（委託者／依頼先）</th>
            <th class="border border-slate-400 p-2 text-left">実施作業</th>
            <th class="border border-slate-400 p-2 text-right">件数</th>
            <th class="border border-slate-400 p-2 text-right">延べ面積</th>
            <th class="border border-slate-400 p-2 text-right">金額合計</th>
          </tr>
        </thead>
        <tbody>${rawHtml(rowsHtml)}</tbody>
      </table>
    </div>
  `;
}

// =========================================================================
// 📊 TSK-052: 前年アーカイブ vs 当年 比較データExcel出力
// =========================================================================
function summarizeYearSnapshotForCompare_(snap) {
  const logs = Array.isArray(snap.workLogs) ? snap.workLogs : [];
  const fLogs = Array.isArray(snap.fuelLogs) ? snap.fuelLogs : [];
  const rLogs = Array.isArray(snap.repairLogs) ? snap.repairLogs : [];
  const fields = Array.isArray(snap.fieldsData) ? snap.fieldsData : [];

  const totalLogs = logs.length;
  const totalHours = Math.round(logs.reduce((s, l) => s + (Number(l.totalWorkerHours) || Number(l.duration) || 0), 0) * 10) / 10;
  const totalAreaA = Math.round(logs.reduce((s, l) => s + (Number(l.totalArea) || 0), 0) * 10) / 10;
  const fertCostYen = Math.round(logs.filter(l => l.type === 'fertilizer').reduce((s, l) => s + calcLogMaterialCostYen_(l).totalCost, 0));
  const pestCostYen = Math.round(logs.filter(l => l.type === 'pesticide').reduce((s, l) => s + calcLogMaterialCostYen_(l).totalCost, 0));
  const fuelCostYen = Math.round(fLogs.reduce((s, l) => s + (Number(l.costYen) || 0), 0));
  const repairCostYen = Math.round(rLogs.reduce((s, l) => s + (Number(l.costYen) || 0), 0));
  const harvestKg = Math.round(logs.filter(l => l.type === 'harvest').reduce((s, l) => s + (Number(l.yieldKg) || (Number(l.inputQty) || 0) * 30), 0));
  const ent = aggregateEntrustedSummary_(logs, fields);

  const byCat = {};
  logs.forEach(l => {
    const k = l.cat || 'その他';
    byCat[k] = Math.round(((byCat[k] || 0) + (Number(l.totalWorkerHours) || Number(l.duration) || 0)) * 10) / 10;
  });

  return {
    totalLogs,
    totalHours,
    totalAreaA,
    fertCostYen,
    pestCostYen,
    fuelCostYen,
    repairCostYen,
    harvestKg,
    entrustedTotalYen: ent.entrustedTotalYen,
    outsourceTotalYen: ent.outsourceTotalYen,
    byCat
  };
}

function buildYearComparisonSummary_(curYear, prevYear) {
  const cy = Number(curYear) || Number(currentFiscalYear) || new Date().getFullYear();
  const py = Number(prevYear) || (cy - 1);
  const curSnap = { workLogs, fuelLogs, repairLogs, fieldsData };
  const prevArchive = (fiscalArchives && fiscalArchives[String(py)]) ? fiscalArchives[String(py)] : null;
  const prevSnap = prevArchive || { workLogs: [], fuelLogs: [], repairLogs: [], fieldsData: [] };

  const cur = summarizeYearSnapshotForCompare_(curSnap);
  const prev = summarizeYearSnapshotForCompare_(prevSnap);

  const metricDefs = [
    { key: 'totalLogs', label: '作業記録件数', unit: '件' },
    { key: 'totalHours', label: '総作業時間', unit: 'h' },
    { key: 'totalAreaA', label: '延べ作業面積', unit: 'a' },
    { key: 'harvestKg', label: '総収穫量', unit: 'kg' },
    { key: 'fertCostYen', label: '肥料費合計', unit: '円' },
    { key: 'pestCostYen', label: '農薬費合計', unit: '円' },
    { key: 'fuelCostYen', label: '燃料費合計', unit: '円' },
    { key: 'repairCostYen', label: '点検修理費合計', unit: '円' },
    { key: 'entrustedTotalYen', label: '受託収入合計', unit: '円' },
    { key: 'outsourceTotalYen', label: '委託費合計', unit: '円' }
  ];

  const metrics = metricDefs.map(def => {
    const cVal = Number(cur[def.key]) || 0;
    const pVal = Number(prev[def.key]) || 0;
    const diff = Math.round((cVal - pVal) * 10) / 10;
    const pct = pVal > 0 ? Math.round(((cVal - pVal) / pVal) * 1000) / 10 : null;
    return { ...def, curVal: cVal, prevVal: pVal, diff, pct };
  });

  const allCats = Array.from(new Set([...Object.keys(cur.byCat), ...Object.keys(prev.byCat)]));
  const catComparisons = allCats.map(cat => {
    const cH = Number(cur.byCat[cat]) || 0;
    const pH = Number(prev.byCat[cat]) || 0;
    return { cat, curHours: cH, prevHours: pH, diffHours: Math.round((cH - pH) * 10) / 10 };
  }).sort((a, b) => b.curHours - a.curHours || b.prevHours - a.prevHours);

  return {
    curYear: cy,
    prevYear: py,
    hasPrevArchive: Boolean(prevArchive),
    metrics,
    catComparisons
  };
}

function buildYearComparisonExcelHtml_(comp) {
  const esc = (v) => escapeHtml(String(v ?? ''));
  const fmtDiff = (v, unit) => `${v > 0 ? '+' : ''}${Number(v).toLocaleString()}${unit}`;
  const summaryRows = comp.metrics.map(m => `
    <tr>
      <td>${esc(m.label)}</td>
      <td style="text-align:right">${Number(m.prevVal).toLocaleString()}${esc(m.unit)}</td>
      <td style="text-align:right;font-weight:bold">${Number(m.curVal).toLocaleString()}${esc(m.unit)}</td>
      <td style="text-align:right">${esc(fmtDiff(m.diff, m.unit))}</td>
      <td style="text-align:right">${m.pct !== null ? `${m.pct > 0 ? '+' : ''}${m.pct}%` : '-'}</td>
    </tr>
  `).join('');

  const catRows = comp.catComparisons.map(c => `
    <tr>
      <td>${esc(c.cat)}</td>
      <td style="text-align:right">${c.prevHours.toFixed(1)}h</td>
      <td style="text-align:right;font-weight:bold">${c.curHours.toFixed(1)}h</td>
      <td style="text-align:right">${c.diffHours > 0 ? '+' : ''}${c.diffHours.toFixed(1)}h</td>
    </tr>
  `).join('');

  return `\uFEFF<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  body { font-family: "Yu Gothic", "Meiryo", sans-serif; font-size: 11pt; }
  h2 { margin: 12px 0 6px; color: #065f46; }
  table { border-collapse: collapse; margin-bottom: 18px; width: 100%; }
  th, td { border: 1px solid #64748b; padding: 6px 8px; }
  th { background: #e2e8f0; font-weight: bold; }
</style>
</head>
<body>
  <h2>📊 営農データ 前年比較レポート（${comp.prevYear}年 vs ${comp.curYear}年）</h2>
  <p>前年アーカイブ状況: ${comp.hasPrevArchive ? `${comp.prevYear}年アーカイブデータと自動比較` : `${comp.prevYear}年のアーカイブは未保存のため0件として出力`}</p>
  <h3>1. 年間経営・作業サマリー比較</h3>
  <table>
    <thead><tr><th>指標</th><th>${comp.prevYear}年（前年）</th><th>${comp.curYear}年（当年）</th><th>前年差</th><th>増減率</th></tr></thead>
    <tbody>${summaryRows}</tbody>
  </table>
  <h3>2. 作業分類別 労働時間比較</h3>
  <table>
    <thead><tr><th>作業分類</th><th>${comp.prevYear}年（前年）</th><th>${comp.curYear}年（当年）</th><th>前年差</th></tr></thead>
    <tbody>${catRows || '<tr><td colspan="4">作業履歴データなし</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}

async function exportYearComparisonExcel() {
  const curY = Number(currentFiscalYear) || new Date().getFullYear();
  const prevY = curY - 1;
  const comp = buildYearComparisonSummary_(curY, prevY);
  const html = buildYearComparisonExcelHtml_(comp);
  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const suggestedName = `rakuraku_einou_compare_${prevY}_vs_${curY}.xls`;
  const res = await saveBlobWithLocationPicker_(blob, {
    suggestedName,
    mimeType: 'application/vnd.ms-excel',
    extension: '.xls',
    description: 'らくらく営農日誌 前年比較Excelレポート'
  });
  if (res.status === 'cancelled') {
    showToast('キャンセルしました', '前年比較Excelの出力は中止されました。');
    return;
  }
  showToast(
    `📊 前年比較Excel（${prevY}年 vs ${curY}年）を出力しました`,
    comp.hasPrevArchive
      ? '前年アーカイブと当年の作業時間・資材費・受託金額を比較表として出力しました。'
      : `※${prevY}年アーカイブは未登録のため前年0件で出力しました（設定タブの年繰越で過去年アーカイブが保存されます）。`
  );
}

registerActionHandlers({
  renderWorkTimeTableSheet: () => renderWorkTimeTableSheet()
});

