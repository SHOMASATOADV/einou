// Feature: External App (AgriNote / KSAS / eMAFF GeoJSON / Generic JSON) Migration Engine (RF-21C)
// =========================================================================
// 他社営農アプリ・Excel・eMAFF筆ポリゴン・JSON スマートデータ移行エンジン
// =========================================================================
function loadMigrationSample(sampleKey) {
  document.getElementById('migrationRawInput').value = MIGRATION_SAMPLES[sampleKey] || '';
  parseAndPreviewMigrationText();
}

function handleMigrationFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById('migrationRawInput').value = e.target.result;
    parseAndPreviewMigrationText();
  };
  reader.readAsText(file, 'UTF-8');
}

// 全角数字→半角・カンマ除去の数値パーサー
function parseNumericLoose_(val) {
  if (val === null || val === undefined || val === '') return NaN;
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  const normalized = String(val)
    .replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0))
    .replace(/[．。]/g, '.')
    .replace(/[,，\s]/g, '');
  const m = normalized.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}

// 面積値と単位ヒントからアール(a)へ正確に換算（勝手に20aへ置換しない）
function parseAreaToAre_(rawVal, unitHint) {
  if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
    return { area: null, note: '' };
  }
  const str = String(rawVal).trim();
  const num = parseNumericLoose_(str);
  if (!Number.isFinite(num) || num <= 0) return { area: null, note: '' };

  const lowerStr = str.toLowerCase();
  const lowerHint = String(unitHint || '').toLowerCase();

  let unit = '';
  if (lowerStr.includes('ha') || str.includes('ヘクタール')) unit = 'ha';
  else if (lowerStr.includes('㎡') || lowerStr.includes('m2') || lowerStr.includes('m²') || str.includes('平米')) unit = 'm2';
  else if (str.includes('反') || str.includes('畝')) unit = str.includes('反') ? 'tan' : 'se';
  else if (str.includes('坪')) unit = 'tsubo';
  else if (/(?:^|[^h])a(?:$|[^a-z])/i.test(lowerStr) || str.includes('アール')) unit = 'a';
  else if (lowerHint.includes('ha') || lowerHint.includes('ヘクタール')) unit = 'ha';
  else if (lowerHint.includes('㎡') || lowerHint.includes('m2') || lowerHint.includes('m²') || lowerHint.includes('平米')) unit = 'm2';
  else if (lowerHint.includes('反')) unit = 'tan';
  else if (lowerHint.includes('坪')) unit = 'tsubo';
  else if (lowerHint.includes('(a)') || lowerHint.includes('_a') || lowerHint.includes('アール') || lowerHint === 'a') unit = 'a';

  let areaA = num;
  let note = '';
  if (unit === 'ha') {
    areaA = Math.round(num * 100 * 10) / 10;
    note = `${num}ha → ${areaA}a`;
  } else if (unit === 'm2') {
    areaA = Math.round((num / 100) * 10) / 10;
    note = `${num.toLocaleString()}㎡ → ${areaA}a`;
  } else if (unit === 'tan') {
    areaA = Math.round(num * 10 * 10) / 10;
    note = `${num}反 → ${areaA}a`;
  } else if (unit === 'se') {
    areaA = Math.round(num * 10) / 10;
    note = `${num}畝 → ${areaA}a`;
  } else if (unit === 'tsubo') {
    areaA = Math.round(((num * 3.30579) / 100) * 10) / 10;
    note = `${num}坪 → ${areaA}a`;
  } else if (unit === 'a') {
    areaA = Math.round(num * 10) / 10;
    note = `${areaA}a`;
  } else {
    // 単位明記なしの場合の推定：500以上は㎡、2未満かつ小数付きで0.05〜1.99等はhaではなく小圃場aの可能性もあるため、500以上のみ㎡換算
    if (num >= 500) {
      areaA = Math.round((num / 100) * 10) / 10;
      note = `${num.toLocaleString()}㎡(推定) → ${areaA}a`;
    } else {
      areaA = Math.round(num * 10) / 10;
      note = `${areaA}a`;
    }
  }
  return { area: Math.max(0.1, areaA), note };
}

// オブジェクトから大文字小文字を無視して候補キーの値を取得
function pickProp_(obj, candidateKeys) {
  if (!obj || typeof obj !== 'object') return undefined;
  const entries = Object.entries(obj);
  for (const key of candidateKeys) {
    if (obj[key] !== undefined && obj[key] !== null && String(obj[key]).trim() !== '') {
      return { key, value: obj[key] };
    }
    const lower = key.toLowerCase();
    const found = entries.find(([k, v]) => k.toLowerCase() === lower && v !== undefined && v !== null && String(v).trim() !== '');
    if (found) return { key: found[0], value: found[1] };
  }
  return undefined;
}

// GeoJSON geometry から外周リング [[lng, lat], ...] と重心座標を抽出（Polygon / MultiPolygon / Point 対応）
function extractGeoJsonGeometry_(geometry) {
  if (!geometry || !geometry.coordinates) return { pts: [], lat: null, lng: null };
  const type = geometry.type;
  let ring = [];
  if (type === 'Polygon' && Array.isArray(geometry.coordinates[0])) {
    ring = geometry.coordinates[0];
  } else if (type === 'MultiPolygon' && Array.isArray(geometry.coordinates[0]) && Array.isArray(geometry.coordinates[0][0])) {
    // 最大面積（頂点数が最も多い）リングを採用
    let best = geometry.coordinates[0][0];
    geometry.coordinates.forEach(poly => {
      if (Array.isArray(poly) && Array.isArray(poly[0]) && poly[0].length > best.length) {
        best = poly[0];
      }
    });
    ring = best;
  } else if (type === 'Point' && Array.isArray(geometry.coordinates) && geometry.coordinates.length >= 2) {
    const lng = Number(geometry.coordinates[0]);
    const lat = Number(geometry.coordinates[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { pts: [], lat, lng };
  }

  const validPts = (ring || [])
    .filter(pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
    .map(pt => [Number(pt[0]), Number(pt[1])]);

  if (validPts.length === 0) return { pts: [], lat: null, lng: null };
  const avgLng = validPts.reduce((s, pt) => s + pt[0], 0) / validPts.length;
  const avgLat = validPts.reduce((s, pt) => s + pt[1], 0) / validPts.length;
  return { pts: validPts, lat: avgLat, lng: avgLng };
}

// 汎用オブジェクト（GeoJSON properties または JSON配列アイテム）から圃場レコードを構築
function mapObjectToMigrationField_(p, idx, geomInfo) {
  const nameHit = pickProp_(p, [
    'name', 'field_name', 'fieldName', '圃場名', 'ほ場名', '名称', '名前', '通称',
    'title', 'label', 'fude_name', '地番', 'address', 'lot', 'polygon_id', 'fude_id', 'polygon_uuid', 'id'
  ]);
  const lotHit = pickProp_(p, [
    'lot', 'address', 'address_lot', '地番', '住所', '所在地', 'oaza', '大字', 'local_government_cd'
  ]);
  const cropHit = pickProp_(p, [
    'crop', 'crop_name', 'cropName', '品種', '品種名', '作付', '作付品目', '品目'
  ]);
  const harvHit = pickProp_(p, [
    'harvest', 'planned_harvest_date', 'harvestDate', '収穫予定日', '収穫日'
  ]);
  const groupHit = pickProp_(p, [
    'group', 'area_group', '団地', 'グループ', 'グループ名', '地区'
  ]);
  const riceCatHit = pickProp_(p, ['riceCategory', '栽培区分', '区分']);

  // 面積の抽出：明示的な単位付きキーを優先し、無ければポリゴン座標から測地線面積を自動計算
  let areaResult = { area: null, note: '' };
  const areaKeyCandidates = [
    ['area_a', 'a'], ['areaA', 'a'], ['面積(a)', 'a'], ['面積（a）', 'a'], ['アール', 'a'],
    ['area_m2', 'm2'], ['areaM2', 'm2'], ['面積(㎡)', 'm2'], ['面積（㎡）', 'm2'], ['面積(m2)', 'm2'], ['menseki', 'm2'], ['polygon_area', 'm2'],
    ['area_ha', 'ha'], ['areaHa', 'ha'], ['面積(ha)', 'ha'], ['面積（ha）', 'ha'],
    ['area', ''], ['面積', '']
  ];
  for (const [k, hint] of areaKeyCandidates) {
    const hit = pickProp_(p, [k]);
    if (hit) {
      const parsed = parseAreaToAre_(hit.value, hint || hit.key);
      if (parsed.area !== null) {
        areaResult = parsed;
        break;
      }
    }
  }

  const pts = geomInfo?.pts || (Array.isArray(p.polygonCoords) ? p.polygonCoords : []);
  if (areaResult.area === null && pts.length >= 3 && typeof calcPolygonAreaStats === 'function') {
    const stats = calcPolygonAreaStats(pts);
    if (stats && stats.areaM2 > 0) {
      const areaA = Math.max(0.1, Math.round((stats.areaM2 / 100) * 10) / 10);
      areaResult = { area: areaA, note: `形状自動測量 ${stats.areaM2.toLocaleString()}㎡ → ${areaA}a` };
    }
  }

  const latHit = pickProp_(p, ['lat', 'center_lat', 'latitude', '緯度']);
  const lngHit = pickProp_(p, ['lng', 'lon', 'center_lng', 'longitude', '経度']);
  const lat = geomInfo?.lat ?? (latHit ? parseNumericLoose_(latHit.value) : NaN);
  const lng = geomInfo?.lng ?? (lngHit ? parseNumericLoose_(lngHit.value) : NaN);
  const profile = typeof getFarmProfile_ === 'function' ? getFarmProfile_() : { defaultLat: 37.9161, defaultLng: 139.0364 };

  const finalArea = areaResult.area !== null ? areaResult.area : 10;
  const ptsNote = pts.length >= 3 ? ` (${pts.length}頂点)` : '';
  const rawAreaNote = areaResult.note
    ? `${areaResult.note}${ptsNote}`
    : `面積未記載 → 仮${finalArea}a${ptsNote}`;

  const rawGroup = String(groupHit?.value || '').trim();
  const group = rawGroup === 'gps' || rawGroup === 'river' || rawGroup === 'yama'
    ? rawGroup
    : (rawGroup.includes('川') ? 'river' : (rawGroup.includes('本場') || rawGroup.includes('平場') ? 'gps' : 'yama'));

  return {
    name: nameHit ? String(nameHit.value).trim() : `取込圃場${idx + 1}`,
    lot: lotHit ? String(lotHit.value).trim() : (pts.length >= 3 ? 'ポリゴン取込' : '-'),
    group,
    riceCategory: String(riceCatHit?.value || '').includes('限定') || riceCatHit?.value === 'limited' ? 'limited' : 'general',
    area: finalArea,
    rawAreaNote,
    crop: cropHit ? String(cropHit.value).trim() : 'コシヒカリ (BL)',
    harvest: harvHit ? dateKey_(String(harvHit.value)) : seasonDate_('09/22'),
    lat: Number.isFinite(lat) ? lat : profile.defaultLat,
    lng: Number.isFinite(lng) ? lng : profile.defaultLng,
    polygonCoords: pts.length >= 3 ? pts : null
  };
}

function parseAndPreviewMigrationText() {
  const raw = document.getElementById('migrationRawInput').value.trim();
  const badge = document.getElementById('migrationDetectedBadge');
  const summary = document.getElementById('migrationMappingSummary');
  const tHead = document.getElementById('migrationPreviewHead');
  const tBody = document.getElementById('migrationPreviewBody');

  pendingMigrationItems = [];
  if (!raw) {
    badge.textContent = '待機中';
    summary.textContent = '上のサンプルボタンを押すか、CSV/GeoJSON/JSONファイルを選択してください。';
    tHead.innerHTML = '<tr><th class="p-2">変換プレビュー</th></tr>';
    tBody.innerHTML = '';
    return;
  }

  // 1. JSON / GeoJSON 判定（JSONで始まる場合は絶対にCSVパーサーへ落とさない）
  if (raw.startsWith('{') || raw.startsWith('[')) {
    let parsedJson = null;
    try {
      parsedJson = JSON.parse(raw);
    } catch (e) {
      badge.textContent = '⚠️ JSON形式エラー';
      summary.textContent = `JSONの構文エラーのため読み込めませんでした（${e.message}）。ファイルが途中で切れていないか確認してください。`;
      tHead.innerHTML = '<tr><th class="p-2">エラー詳細</th></tr>';
      tBody.innerHTML = `<tr><td class="p-2 text-red-600 font-bold">有効なJSON / GeoJSON形式で貼り付けるか、ファイルを選択してください。</td></tr>`;
      return;
    }

    // 1-A. 本アプリのバックアップJSON ({ fieldsData: [...], workLogs: [...] })
    if (parsedJson && !Array.isArray(parsedJson) && (Array.isArray(parsedJson.fieldsData) || Array.isArray(parsedJson.workLogs))) {
      pendingMigrationMode = 'backup';
      pendingMigrationItems = [parsedJson];
      const fList = Array.isArray(parsedJson.fieldsData) ? parsedJson.fieldsData : [];
      const lList = Array.isArray(parsedJson.workLogs) ? parsedJson.workLogs : [];
      badge.textContent = '💾 らくらく営農日誌 バックアップJSON 検出';
      summary.textContent = `圃場 ${fList.length}筆・作業日誌 ${lList.length}件を含むバックアップJSONを検出しました。実行すると圃場名・面積・履歴をそのまま復元します。`;
      tHead.innerHTML = `<tr><th class="p-2">圃場名（元の名称を保持）</th><th class="p-2">地番</th><th class="p-2">面積</th><th class="p-2">作付品種</th><th class="p-2">GPS座標</th></tr>`;
      tBody.innerHTML = fList.length > 0
        ? fList.map(f => safeHtml`
            <tr>
              <td class="p-2 font-bold">${f.name || f.id || '-'}</td>
              <td class="p-2">${f.lot || '-'}</td>
              <td class="p-2 text-emerald-600 font-bold">${f.area}a</td>
              <td class="p-2">${f.crop || '-'}</td>
              <td class="p-2 font-mono">${Number(f.lat || 0).toFixed(4)}, ${Number(f.lng || 0).toFixed(4)}</td>
            </tr>
          `).join('')
        : `<tr><td colspan="5" class="p-2 text-[var(--muted-foreground)]">作業日誌 ${lList.length}件・マスタデータを含みます。</td></tr>`;
      return;
    }

    // 1-B. GeoJSON (FeatureCollection または単一 Feature)
    const geoFeatures = (parsedJson && parsedJson.type === 'FeatureCollection' && Array.isArray(parsedJson.features))
      ? parsedJson.features
      : (parsedJson && Array.isArray(parsedJson.features))
        ? parsedJson.features
        : (parsedJson && parsedJson.type === 'Feature')
          ? [parsedJson]
          : null;

    if (geoFeatures) {
      pendingMigrationMode = 'fields';
      badge.textContent = `🗺️ GeoJSON / 筆ポリゴン 検出（${geoFeatures.length}筆）`;
      summary.textContent = 'GeoJSONのプロパティ（圃場名・地番・面積）およびポリゴン座標（Polygon/MultiPolygon対応・面積未記載時は形状から自動測量）を抽出しました。';

      pendingMigrationItems = geoFeatures.map((feat, idx) => {
        const p = (feat && feat.properties) ? { ...feat.properties } : {};
        if (feat && feat.id !== undefined && p.id === undefined) p.id = feat.id;
        const geomInfo = extractGeoJsonGeometry_(feat ? feat.geometry : null);
        return mapObjectToMigrationField_(p, idx, geomInfo);
      });

      tHead.innerHTML = `<tr><th class="p-2">変換後の圃場名</th><th class="p-2">地番</th><th class="p-2">面積・ポリゴン頂点</th><th class="p-2">作付品種</th><th class="p-2">重心GPS座標</th></tr>`;
      tBody.innerHTML = pendingMigrationItems.map(item => safeHtml`
        <tr>
          <td class="p-2 font-bold">${item.name}</td>
          <td class="p-2">${item.lot}</td>
          <td class="p-2 text-emerald-600 font-bold">${item.rawAreaNote}</td>
          <td class="p-2">${item.crop}</td>
          <td class="p-2 font-mono">${Number(item.lat).toFixed(4)}, ${Number(item.lng).toFixed(4)}</td>
        </tr>
      `).join('');
      return;
    }

    // 1-C. 汎用JSON配列 または { fields: [...] } / { data: [...] } / { items: [...] }
    const arr = Array.isArray(parsedJson)
      ? parsedJson
      : (Array.isArray(parsedJson?.fields) ? parsedJson.fields
        : (Array.isArray(parsedJson?.data) ? parsedJson.data
          : (Array.isArray(parsedJson?.items) ? parsedJson.items : null)));

    if (arr && arr.length > 0 && typeof arr[0] === 'object') {
      pendingMigrationMode = 'fields';
      badge.textContent = `📦 JSON圃場リスト 検出（${arr.length}筆）`;
      summary.textContent = 'JSONデータから圃場名・地番・面積・品種・GPS座標をそのまま抽出しました。';
      pendingMigrationItems = arr.map((obj, idx) => {
        const geomInfo = obj && obj.geometry ? extractGeoJsonGeometry_(obj.geometry) : null;
        return mapObjectToMigrationField_(obj, idx, geomInfo);
      });

      tHead.innerHTML = `<tr><th class="p-2">変換後の圃場名</th><th class="p-2">地番</th><th class="p-2">面積</th><th class="p-2">作付品種</th><th class="p-2">GPS座標</th></tr>`;
      tBody.innerHTML = pendingMigrationItems.map(item => safeHtml`
        <tr>
          <td class="p-2 font-bold">${item.name}</td>
          <td class="p-2">${item.lot}</td>
          <td class="p-2 text-emerald-600 font-bold">${item.rawAreaNote}</td>
          <td class="p-2">${item.crop}</td>
          <td class="p-2 font-mono">${Number(item.lat).toFixed(4)}, ${Number(item.lng).toFixed(4)}</td>
        </tr>
      `).join('');
      return;
    }

    badge.textContent = '⚠️ 未対応のJSON構造';
    summary.textContent = 'GeoJSON（features配列）、バックアップJSON（fieldsData）、または圃場オブジェクト配列形式のJSONを指定してください。';
    tHead.innerHTML = '<tr><th class="p-2">検出結果</th></tr>';
    tBody.innerHTML = '<tr><td class="p-2 text-amber-600 font-bold">取り込み可能な圃場・履歴配列が見つかりませんでした。</td></tr>';
    return;
  }

  // 2. CSV または TSV (Excelコピペ) のパース
  const firstLine = raw.split(/\r?\n/)[0] || '';
  const delimiter = firstLine.includes('\t') ? '\t' : ',';
  const parsedRows = parseDelimitedText(raw, delimiter);
  if (parsedRows.length < 2) return;
  const headers = parsedRows[0].map(h => h.trim());
  const findIdx = (kwList) => headers.findIndex(h => {
    const hl = h.toLowerCase();
    return kwList.some(k => hl.includes(k.toLowerCase()));
  });

  const dateIdx = findIdx(['作業日', '実施日', '散布日', '施用日', '日付']);
  const catIdx = findIdx(['作業項目', '作業分類', '作業内容', '作業名']);

  if (dateIdx !== -1 && catIdx !== -1) {
    pendingMigrationMode = 'logs';
    badge.textContent = '📘 他社アプリ 作業日誌・施肥履歴CSV 検出';
    const workerIdx = findIdx(['担当者', '作業者', '氏名']);
    const fieldIdx = findIdx(['圃場', 'ほ場', '田んぼ']);
    const haIdx = findIdx(['(ha)', '（ha）', 'ha', 'ヘクタール']);
    const aIdx = findIdx(['(a)', '（a）', '面積', 'アール']);
    const durIdx = findIdx(['時間', '稼働']);
    const matIdx = findIdx(['資材', '肥料', '農薬']);
    const qtyIdx = findIdx(['使用量', '数量', '袋数']);
    const nIdx = findIdx(['成分N', 'チッソ']);
    const pIdx = findIdx(['成分P', 'リン酸']);
    const kIdx = findIdx(['成分K', 'カリ']);

    summary.textContent = `作業日・作業項目・面積（${haIdx !== -1 ? 'ha→a自動換算' : 'a'}）・使用資材・NPK成分を自動マッピングしました。`;

    pendingMigrationItems = parsedRows.slice(1).map((cols, rowIdx) => {
      const areaParsed = haIdx !== -1
        ? parseAreaToAre_(cols[haIdx], 'ha')
        : (aIdx !== -1 ? parseAreaToAre_(cols[aIdx], headers[aIdx]) : { area: 30 });
      const areaA = areaParsed.area !== null ? areaParsed.area : 30;
      const catRaw = cols[catIdx] || '耕起';
      const cat = catRaw.includes('肥') ? '施肥' : (catRaw.includes('除草') ? '除草剤' : (catRaw.includes('防除') || catRaw.includes('農薬') || catRaw.includes('散布') ? '農薬散布' : catRaw));
      const matName = matIdx !== -1 && cols[matIdx] !== '-' ? cols[matIdx] : '';
      const totalKg = qtyIdx !== -1 ? (parseNumericLoose_(cols[qtyIdx]) || 0) : 0;
      const nPct = nIdx !== -1 ? (parseNumericLoose_(cols[nIdx]) || 0) : 0;
      const pPct = pIdx !== -1 ? (parseNumericLoose_(cols[pIdx]) || 0) : 0;
      const kPct = kIdx !== -1 ? (parseNumericLoose_(cols[kIdx]) || 0) : 0;
      const per10aKg = areaA > 0 ? totalKg / (areaA / 10) : 0;

      const rawFieldNames = fieldIdx !== -1 && cols[fieldIdx] ? cols[fieldIdx].split(/[・,、]/) : ['取込圃場1'];
      const matchedIds = [];
      const unmatchedFieldNames = [];
      rawFieldNames.forEach(fn => {
        const trimmed = fn.trim();
        if (!trimmed) return;
        const found = fieldsData.find(f => f.name === trimmed || f.name.includes(trimmed) || trimmed.includes(f.name) || f.id === trimmed);
        if (found) {
          if (!matchedIds.includes(found.id)) matchedIds.push(found.id);
        } else {
          unmatchedFieldNames.push(trimmed);
        }
      });

      return {
        id: `IMP-WL-${Date.now()}-${rowIdx + 1}-${Math.random().toString(36).slice(2, 5)}`,
        date: dateKey_(cols[dateIdx] || ''),
        cat: cat,
        worker: workerIdx !== -1 && cols[workerIdx] ? cols[workerIdx] : '佐藤 健一',
        fieldIds: matchedIds,
        unmatchedFieldNames: unmatchedFieldNames,
        fieldNamesLabel: cols[fieldIdx] || '取込圃場1',
        totalArea: areaA,
        duration: durIdx !== -1 ? (parseNumericLoose_(cols[durIdx]) || 1.0) : 1.0,
        machineName: 'トラクター (移行)',
        type: cat === '施肥' && totalKg > 0 ? 'fertilizer' : 'general',
        fertName: matName || '移行肥料',
        npkLabel: `${nPct}-${pPct}-${kPct}`,
        totalKg: totalKg,
        per10aKg: per10aKg,
        n10a: per10aKg * (nPct / 100),
        p10a: per10aKg * (pPct / 100),
        k10a: per10aKg * (kPct / 100),
        materialSummary: matName ? `${matName} (${totalKg}kg) [他社アプリ移行]` : `${catRaw} [他社アプリ移行]`,
        synced: false
      };
    });

    tHead.innerHTML = `<tr><th class="p-2">作業日</th><th class="p-2">分類</th><th class="p-2">対象圃場（マッチング結果）</th><th class="p-2">換算面積</th><th class="p-2">時間</th><th class="p-2">資材・NPK自動計算</th></tr>`;
    tBody.innerHTML = pendingMigrationItems.map(item => {
      const unmatchedBadge = (item.unmatchedFieldNames && item.unmatchedFieldNames.length > 0)
        ? safeHtml`<span class="ml-1 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">🆕 未登録圃場「${item.unmatchedFieldNames.join('・')}」を自動追加して紐付け</span>`
        : safeHtml`<span class="ml-1 inline-block px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">✓ 既存圃場(${item.fieldIds.join(',')})に一致</span>`;
      return safeHtml`
      <tr>
        <td class="p-2">${item.date}</td>
        <td class="p-2 font-bold text-emerald-600">${item.cat}</td>
        <td class="p-2">${item.fieldNamesLabel} ${rawHtml(unmatchedBadge)}</td>
        <td class="p-2 font-bold">${item.totalArea} a</td>
        <td class="p-2">${item.duration} h</td>
        <td class="p-2">${item.materialSummary}</td>
      </tr>
    `;
    }).join('');
  } else {
    pendingMigrationMode = 'fields';
    badge.textContent = '📗 他社アプリ ほ場台帳CSV 検出';
    const nameIdx = findIdx(['ほ場名', '圃場名', '通称', '名称', '名前', '田んぼ', 'field_name', 'name']);
    const lotIdx = findIdx(['地番', '住所', '所在地', 'address', 'lot']);
    const m2Idx = findIdx(['㎡', 'm2', 'm²', '平米']);
    const haIdx = findIdx(['(ha)', '（ha）', 'ha', 'ヘクタール']);
    const aIdx = findIdx(['面積', 'アール', 'area']);
    const cropIdx = findIdx(['品種', '作付', 'crop']);
    const harvIdx = findIdx(['収穫', 'harvest']);
    const latIdx = findIdx(['緯度', 'lat']);
    const lngIdx = findIdx(['経度', 'lng', 'lon']);

    summary.textContent = `ほ場名・地番・面積（${m2Idx !== -1 ? '㎡→a自動換算' : (haIdx !== -1 ? 'ha→a自動換算' : '自動単位判定')}）・品種・GPS座標を自動マッピングしました。`;

    pendingMigrationItems = parsedRows.slice(1).map((cols, idx) => {
      let areaParsed = { area: null, note: '' };
      if (m2Idx !== -1 && cols[m2Idx]) {
        areaParsed = parseAreaToAre_(cols[m2Idx], 'm2');
      } else if (haIdx !== -1 && cols[haIdx]) {
        areaParsed = parseAreaToAre_(cols[haIdx], 'ha');
      } else if (aIdx !== -1 && cols[aIdx]) {
        areaParsed = parseAreaToAre_(cols[aIdx], headers[aIdx]);
      }
      const areaA = areaParsed.area !== null ? areaParsed.area : 10;
      const note = areaParsed.note || `面積未記載 → 仮${areaA}a`;

      const rawLat = latIdx !== -1 ? parseNumericLoose_(cols[latIdx]) : NaN;
      const rawLng = lngIdx !== -1 ? parseNumericLoose_(cols[lngIdx]) : NaN;

      return {
        name: (cols[nameIdx !== -1 ? nameIdx : 0] || '').trim() || `移行圃場${idx + 1}`,
        lot: lotIdx !== -1 && cols[lotIdx] ? cols[lotIdx].trim() : '-',
        area: areaA,
        rawAreaNote: note,
        crop: cropIdx !== -1 && cols[cropIdx] ? cols[cropIdx].trim() : 'コシヒカリ (BL)',
        harvest: harvIdx !== -1 && cols[harvIdx] ? dateKey_(cols[harvIdx]) : seasonDate_('09/22'),
        lat: Number.isFinite(rawLat) ? rawLat : 37.9165,
        lng: Number.isFinite(rawLng) ? rawLng : 139.0370
      };
    });

    tHead.innerHTML = `<tr><th class="p-2">変換後の圃場名</th><th class="p-2">地番</th><th class="p-2">面積自動換算</th><th class="p-2">品種</th><th class="p-2">収穫予定日</th></tr>`;
    tBody.innerHTML = pendingMigrationItems.map(item => safeHtml`
      <tr>
        <td class="p-2 font-bold">${item.name}</td>
        <td class="p-2">${item.lot}</td>
        <td class="p-2 font-bold text-emerald-600">${item.rawAreaNote}</td>
        <td class="p-2">${item.crop}</td>
        <td class="p-2">${item.harvest}</td>
      </tr>
    `).join('');
  }
}

function executeMigrationImport() {
  if (!pendingMigrationItems || pendingMigrationItems.length === 0) {
    showToast('⚠️ データ未選択', '先にサンプルボタンを押すか、CSV/GeoJSON/JSONファイルを選択してください。');
    return;
  }

  if (pendingMigrationMode === 'backup') {
    const backupPayload = pendingMigrationItems[0];
    applyParsedState_(backupPayload);
    ensureFieldBaselines();
    recalculateFieldStats();
    commitStateChange_({ forceAll: true });
    showToast(
      '📤 バックアップJSONから全データを復元しました！',
      `圃場 ${fieldsData.length}筆 ／ 作業日誌 ${workLogs.length}件を元の名称・面積のまま復元しました。`
    );
  } else if (pendingMigrationMode === 'fields') {
    pendingMigrationItems.forEach((item) => {
      const newId = generateNextId('F', fieldsData.map(f => f.id));
      fieldsData.push({
        id: newId,
        name: item.name,
        lot: item.lot,
        group: item.group || 'yama',
        riceCategory: item.riceCategory || 'general',
        area: item.area,
        crop: item.crop,
        headingDate: seasonDate_('08/08'),
        targetTempC: String(item.crop || '').includes('つきあかり') ? 950 : 1000,
        dailyMeanTempC: 24.0,
        harvest: item.harvest || seasonDate_('09/22'),
        stage: '未着手',
        lat: item.lat || 37.9165,
        lng: item.lng || 139.0370,
        polygonCoords: item.polygonCoords || null,
        doneCats: [],
        nPer10a: 0,
        pPer10a: 0,
        kPer10a: 0,
        pestCount: {},
        alerts: [],
        baseline: makeEmptyBaseline()
      });
    });
    commitStateChange_();
    showToast(
      `🎉 ${pendingMigrationItems.length} 筆の圃場を一括インポートしました！`,
      '圃場名・面積（㎡/ha/形状自動測量 → a）・ポリゴン座標をそのまま反映しました。'
    );
  } else {
    let autoCreatedFields = 0;
    pendingMigrationItems.forEach(logItem => {
      const finalFieldIds = [...(logItem.fieldIds || [])];
      const unmatched = logItem.unmatchedFieldNames || [];
      if (unmatched.length > 0) {
        const perFieldArea = Math.max(0.5, Math.round(((Number(logItem.totalArea) || 20) / Math.max(1, finalFieldIds.length + unmatched.length)) * 10) / 10);
        unmatched.forEach(rawName => {
          let existing = fieldsData.find(f => f.name === rawName || f.name.includes(rawName) || rawName.includes(f.name));
          if (!existing) {
            const newId = generateNextId('F', fieldsData.map(f => f.id));
            existing = {
              id: newId,
              name: rawName,
              lot: '作業履歴CSVから自動登録',
              group: 'yama',
              area: perFieldArea,
              crop: 'コシヒカリ (BL)',
              headingDate: seasonDate_('08/08'),
              targetTempC: 1000,
              dailyMeanTempC: 24.0,
              harvest: seasonDate_('09/22'),
              stage: '未着手',
              lat: 37.9165 + (fieldsData.length * 0.0004),
              lng: 139.0370 + (fieldsData.length * 0.0004),
              doneCats: [],
              nPer10a: 0,
              pPer10a: 0,
              kPer10a: 0,
              pestCount: {},
              alerts: [],
              baseline: makeEmptyBaseline()
            };
            fieldsData.push(existing);
            autoCreatedFields++;
          }
          if (!finalFieldIds.includes(existing.id)) finalFieldIds.push(existing.id);
        });
      }
      if (finalFieldIds.length === 0 && fieldsData[0]) {
        finalFieldIds.push(fieldsData[0].id);
      }
      const cleanLog = { ...logItem, fieldIds: finalFieldIds };
      delete cleanLog.unmatchedFieldNames;
      workLogs.unshift(cleanLog);
    });
    recalculateFieldStats();
    commitStateChange_();
    showToast(
      `🎉 他社アプリから ${pendingMigrationItems.length} 件の作業・施肥履歴を一括インポートしました！`,
      autoCreatedFields > 0
        ? `未登録だった圃場 ${autoCreatedFields} 筆も自動追加して紐付けました。`
        : '各圃場の進捗・累計NPKおよびJA提出用A4帳票へ即時反映されました（取消・修正も可能）。'
    );
  }

  document.getElementById('migrationRawInput').value = '';
  pendingMigrationItems = [];
  parseAndPreviewMigrationText();
}
