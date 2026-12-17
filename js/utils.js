// Common Utilities & Normalization Helpers (js/utils.js)
function roundTo_(value, decimals = 1) {
  const factor = Math.pow(10, decimals);
  return Math.round((Number(value) || 0) * factor) / factor;
}

const JP_WEEKDAYS_ = ['日', '月', '火', '水', '木', '金', '土'];

function formatJapaneseDate_(dateStr, withWeekday = true) {
  const m = String(dateStr || '').trim().match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (!m) return String(dateStr || '');
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  const wd = (withWeekday && !isNaN(dt.getTime())) ? `(${JP_WEEKDAYS_[dt.getDay()]})` : '';
  return `${y}年${mo}月${d}日${wd}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rawHtml(htmlStr) {
  return { __rawHtml: String(htmlStr ?? '') };
}

function safeHtml(strings, ...values) {
  const renderVal = (val) => {
    if (val && typeof val === 'object' && typeof val.__rawHtml === 'string') return val.__rawHtml;
    if (Array.isArray(val)) return val.map(renderVal).join('');
    return escapeHtml(val);
  };
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += renderVal(values[i]) + strings[i + 1];
  }
  return out;
}
function generateNextId(prefix, existingIds) {
  const re = new RegExp('^' + prefix + '(\\d+)$');
  let maxNum = 0;
  (existingIds || []).forEach(id => {
    const m = String(id).match(re);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  });
  return prefix + String(maxNum + 1).padStart(2, '0');
}

function generateUniqueId_(prefix = 'ID') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function parseDelimitedText(text, delimiter) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  const src = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cur.trim());
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cur.trim());
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.trim());
    rows.push(row);
  }
  return rows.filter(r => r.some(c => c !== ''));
}

function toCsvCell(value) {
  let s = String(value ?? '');
  // CSV数式インジェクション対策（純粋な負の数値リテラル以外は先頭に ' を付与して無害化）
  const isPureNumber = typeof value === 'number' || /^-?\d+(?:\.\d+)?$/.test(s);
  if (!isPureNumber && /^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * YYYY/MM/DD または YYYY-MM-DD をタイムゾーン非依存のローカル0時ミリ秒に変換する
 */
function parseLocalDateMs_(dateStr) {
  const m = String(dateStr || '').trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  }
  const d = new Date(String(dateStr || ''));
  return isNaN(d.getTime()) ? NaN : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * 圃場配列から O(1) 参照用の Map<id, field> を構築する
 */
function buildFieldMap_(list) {
  const src = Array.isArray(list) ? list : (typeof fieldsData !== 'undefined' ? fieldsData : []);
  const map = new Map();
  for (let i = 0; i < src.length; i++) {
    if (src[i] && src[i].id) map.set(src[i].id, src[i]);
  }
  return map;
}

/**
 * 作業ログ配列を 1 回の走査で Map<fieldId, log[]> にインデックス化する（O(L)）
 */
function buildLogsByFieldMap_(logs) {
  const src = Array.isArray(logs) ? logs : (typeof workLogs !== 'undefined' ? workLogs : []);
  const map = new Map();
  for (let i = 0; i < src.length; i++) {
    const l = src[i];
    if (!l || !Array.isArray(l.fieldIds)) continue;
    for (let j = 0; j < l.fieldIds.length; j++) {
      const fid = l.fieldIds[j];
      let arr = map.get(fid);
      if (!arr) { arr = []; map.set(fid, arr); }
      arr.push(l);
    }
  }
  return map;
}

/**
 * 連続呼び出しを間引くデバウンスヘルパー
 */
function debounce_(fn, waitMs = 150) {
  let timer = null;
  return function (...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn.apply(this, args);
    }, waitMs);
  };
}

function getTodayIsoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrentSeasonYear_() {
  return new Date().getFullYear();
}

function seasonDate_(mmdd, sep = '/') {
  const clean = String(mmdd || '08/08').replace(/^[-/]+/, '').replace(/[-/]/g, sep);
  return `${getCurrentSeasonYear_()}${sep}${clean}`;
}

/**
 * Googleマップの共有URLや「37.9161, 139.0364」形式の文字列から緯度・経度を抽出する
 */
function parseGoogleMapsCoords(inputStr) {
  const s = String(inputStr || '').trim();
  if (!s) return null;
  // 1. !3d37.9161!4d139.0364 形式（ピン座標）
  const bangMatch = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bangMatch) {
    return { lat: parseFloat(bangMatch[1]), lng: parseFloat(bangMatch[2]) };
  }
  // 2. @37.9161,139.0364 または q=37.9161,139.0364 または ll=37.9161,139.0364 または 生の座標ペア
  const pairMatch = s.match(/(-?\d{2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
  if (pairMatch) {
    const lat = parseFloat(pairMatch[1]);
    const lng = parseFloat(pairMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }
  return null;
}

/**
 * ポリゴン頂点配列 [[lng, lat], ...] から面積(㎡・a)および重心座標を算出する（平面直角近似・Shoelace公式）
 */
function calcPolygonAreaStats(lngLatPts) {
  if (!Array.isArray(lngLatPts) || lngLatPts.length < 3) {
    const first = Array.isArray(lngLatPts) && lngLatPts[0] ? lngLatPts[0] : [139.0364, 37.9161];
    return { areaM2: 0, areaA: 0, centerLat: Number(first[1]) || 37.9161, centerLng: Number(first[0]) || 139.0364 };
  }
  const n = lngLatPts.length;
  const centerLng = lngLatPts.reduce((s, p) => s + Number(p[0]), 0) / n;
  const centerLat = lngLatPts.reduce((s, p) => s + Number(p[1]), 0) / n;
  const cosLat = Math.cos((centerLat * Math.PI) / 180);
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * cosLat;

  let twiceArea = 0;
  for (let i = 0; i < n; i++) {
    const p1 = lngLatPts[i];
    const p2 = lngLatPts[(i + 1) % n];
    const x1 = (Number(p1[0]) - centerLng) * mPerDegLng;
    const y1 = (Number(p1[1]) - centerLat) * mPerDegLat;
    const x2 = (Number(p2[0]) - centerLng) * mPerDegLng;
    const y2 = (Number(p2[1]) - centerLat) * mPerDegLat;
    twiceArea += (x1 * y2 - x2 * y1);
  }
  const areaM2 = Math.round(Math.abs(twiceArea) / 2);
  const areaA = Math.max(1, Math.round(areaM2 / 100));
  return { areaM2, areaA, centerLat, centerLng };
}


/**
 * 食味・品質データ（食味値・タンパク・整粒歩合・アミロース等）を読みやすい文字列に整形する
 */
function formatTasteSummary_(obj) {
  if (!obj) return '';
  const parts = [];
  if (obj.tasteScore !== undefined && obj.tasteScore !== null && obj.tasteScore !== '') parts.push(`食味${obj.tasteScore}点`);
  if (obj.protein !== undefined && obj.protein !== null && obj.protein !== '') parts.push(`タンパク${obj.protein}%`);
  if (obj.wholeGrainRate !== undefined && obj.wholeGrainRate !== null && obj.wholeGrainRate !== '') parts.push(`整粒${obj.wholeGrainRate}%`);
  if (obj.amylose !== undefined && obj.amylose !== null && obj.amylose !== '') parts.push(`アミロース${obj.amylose}%`);
  if (obj.fattyAcid !== undefined && obj.fattyAcid !== null && obj.fattyAcid !== '') parts.push(`脂肪酸度${obj.fattyAcid}`);
  return parts.join(' / ');
}

/**
 * 作業ログの気象情報（天候・気温・降水量・風向・風速）を読みやすい文字列に整形する
 */
function formatWeatherSummary_(log) {
  if (!log) return '☀️ 晴れ';
  const detail = String(log.weatherDetail || '').trim();
  const base = (log.weather || '☀️ 晴れ') + (detail ? `［${detail}］` : '');
  const parts = [];
  const hasMin = log.tempMinC !== undefined && log.tempMinC !== null && String(log.tempMinC).trim() !== '';
  const hasMax = log.tempMaxC !== undefined && log.tempMaxC !== null && String(log.tempMaxC).trim() !== '';
  const hasAvg = log.tempC !== undefined && log.tempC !== null && String(log.tempC).trim() !== '';
  if (hasMin || hasMax) {
    const tBits = [];
    if (hasMin) tBits.push(`最低${log.tempMinC}℃`);
    if (hasMax) tBits.push(`最高${log.tempMaxC}℃`);
    if (hasAvg) tBits.push(`平均${log.tempC}℃`);
    parts.push(tBits.join('/'));
  } else if (hasAvg) {
    parts.push(`平均${log.tempC}℃`);
  }
  if (log.rainfallMm !== undefined && Number(log.rainfallMm) > 0) parts.push(`降水${log.rainfallMm}mm`);
  if (log.windDir || (log.windSpeedMs !== undefined && log.windSpeedMs !== '')) {
    const dir = log.windDir && log.windDir !== '静穏' ? `${log.windDir} ` : '';
    const spd = (log.windSpeedMs !== undefined && log.windSpeedMs !== '') ? `${log.windSpeedMs}m/s` : '';
    const windStr = `${dir}${spd}`.trim();
    if (windStr) parts.push(`風:${windStr}`);
  }
  return parts.length > 0 ? `${base} (${parts.join(' / ')})` : base;
}

function logAreaRatio_(log, field) {
  const total = Number(log.totalArea) || 0;
  return total > 0 ? (field.area / total) : 0;
}

/**
 * 日付文字列（例: "2026/5/1", "2026-5-1", "2026/05/01"）をゼロ埋め "YYYY/MM/DD" に正規化する（M-11対応）
 */
function dateKey_(d) {
  const raw = String(d || '').trim().replace(/-/g, '/');
  const m = raw.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (m) {
    return `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
  }
  return raw;
}

// =========================================================================
// RF-19: 疎結合イベント委任レジストリ（各機能モジュールが自己登録可能）
// =========================================================================
const ACTION_HANDLERS = {};

function registerActionHandlers(handlerMap) {
  if (!handlerMap || typeof handlerMap !== 'object') return;
  Object.assign(ACTION_HANDLERS, handlerMap);
}

/**
 * ユーザーが選択した出力先フォルダ（FileSystemDirectoryHandle）または
 * 「名前を付けて保存」ダイアログ（showSaveFilePicker）でファイルを保存する。
 * 非対応ブラウザでは通常のダウンロード（<a download>）へ自動フォールバックする。
 */
async function saveBlobWithLocationPicker_(blob, options = {}) {
  const suggestedName = String(options.suggestedName || 'export.dat');
  const mimeType = String(options.mimeType || blob.type || 'application/octet-stream');
  const extension = String(options.extension || (suggestedName.includes('.') ? '.' + suggestedName.split('.').pop() : '.dat'));
  const description = String(options.description || '出力ファイル');

  // 1. 事前指定された出力先フォルダ（DirectoryHandle）がある場合はそこへ直接保存
  const dirHandle = (typeof UiState !== 'undefined' && UiState.exportDirHandle) ? UiState.exportDirHandle : null;
  if (dirHandle && typeof dirHandle.getFileHandle === 'function') {
    try {
      let granted = true;
      if (typeof dirHandle.queryPermission === 'function') {
        const perm = await dirHandle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted' && typeof dirHandle.requestPermission === 'function') {
          granted = (await dirHandle.requestPermission({ mode: 'readwrite' })) === 'granted';
        } else {
          granted = perm === 'granted';
        }
      }
      if (granted) {
        const fileHandle = await dirHandle.getFileHandle(suggestedName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return { status: 'saved-dir', locationLabel: `${dirHandle.name}/${suggestedName}` };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return { status: 'cancelled', locationLabel: '' };
    }
  }

  // 2. ブラウザの「名前を付けて保存」ダイアログ（Chrome / Edge 等）
  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const acceptMap = {};
      acceptMap[mimeType] = [extension];
      const fileHandle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description, accept: acceptMap }]
      });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { status: 'saved-picker', locationLabel: fileHandle.name || suggestedName };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { status: 'cancelled', locationLabel: '' };
      }
    }
  }

  // 3. フォールバック：通常のブラウザダウンロード
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName;
  a.click();
  URL.revokeObjectURL(url);
  return { status: 'downloaded', locationLabel: suggestedName };
}

