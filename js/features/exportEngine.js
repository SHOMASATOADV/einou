// Feature: Detailed CSV & Year-over-Year Excel Export Engine (TSK-052) (extracted from reports.js)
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
  const fmtDiff = (v, unit) => `${v > 0 ? '+' : ''}${Number(v).toLocaleString()}${unit}`;
  const summaryRows = comp.metrics.map(m => safeHtml`
    <tr>
      <td>${m.label}</td>
      <td style="text-align:right">${Number(m.prevVal).toLocaleString()}${m.unit}</td>
      <td style="text-align:right;font-weight:bold">${Number(m.curVal).toLocaleString()}${m.unit}</td>
      <td style="text-align:right">${fmtDiff(m.diff, m.unit)}</td>
      <td style="text-align:right">${m.pct !== null ? `${m.pct > 0 ? '+' : ''}${m.pct}%` : '-'}</td>
    </tr>
  `).join('');

  const catRows = comp.catComparisons.map(c => safeHtml`
    <tr>
      <td>${c.cat}</td>
      <td style="text-align:right">${c.prevHours.toFixed(1)}h</td>
      <td style="text-align:right;font-weight:bold">${c.curHours.toFixed(1)}h</td>
      <td style="text-align:right">${c.diffHours > 0 ? '+' : ''}${c.diffHours.toFixed(1)}h</td>
    </tr>
  `).join('');

  return '\uFEFF' + safeHtml`<!DOCTYPE html>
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
    <tbody>${rawHtml(summaryRows)}</tbody>
  </table>
  <h3>2. 作業分類別 労働時間比較</h3>
  <table>
    <thead><tr><th>作業分類</th><th>${comp.prevYear}年（前年）</th><th>${comp.curYear}年（当年）</th><th>前年差</th></tr></thead>
    <tbody>${rawHtml(catRows || '<tr><td colspan="4">作業履歴データなし</td></tr>')}</tbody>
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
