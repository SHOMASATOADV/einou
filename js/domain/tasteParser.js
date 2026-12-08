// Pure Taste OCR Text Parser & Normalizer (js/domain/tasteParser.js)
function normalizeOcrDigits_(str) {
  return String(str || '')
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[．。]/g, '.')
    .replace(/％/g, '%')
    .replace(/：/g, ':')
    // Tesseract等の日本語OCRで頻出する和字間の余分な半角スペースを詰める（例: "食 味 値" -> "食味値"）
    .replace(/([\u3040-\u30ff\u3400-\u9fff])[ \t]+(?=[\u3040-\u30ff\u3400-\u9fff])/g, '$1');
}

function clampNumberOrNull_(val, min, max, decimals = 1) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

function normalizeGradeValue_(raw) {
  const s = normalizeOcrDigits_(raw).trim();
  if (!s) return null;
  if (/(規格外|等外)/.test(s)) return '規格外';
  if (/(1等|一等|１等)/.test(s)) return '1等';
  if (/(2等|二等|２等)/.test(s)) return '2等';
  if (/(3等|三等|３等)/.test(s)) return '3等';
  return null;
}

/**
 * 食味計画面・検査伝票のテキストから仕様定義の各項目を抽出する
 */
function parseTasteOcrText(rawText) {
  const text = normalizeOcrDigits_(rawText);
  const extractNum = (patterns) => {
    for (const re of patterns) {
      const m = text.match(re);
      if (m && m[1] !== undefined) {
        const n = Number(m[1]);
        if (Number.isFinite(n)) return n;
      }
    }
    return null;
  };

  const tasteScore = clampNumberOrNull_(
    extractNum([/(?:食味値|食味|味度|総合評価|SCORE)[^\d]{0,10}(\d{2,3}(?:\.\d+)?)/i]),
    40, 100, 1
  );
  const moisture = clampNumberOrNull_(
    extractNum([/(?:水分率?|MOIST(?:URE)?)[^\d]{0,10}(\d{1,2}\.\d+)/i]),
    10.0, 25.0, 1
  );
  const protein = clampNumberOrNull_(
    extractNum([/(?:タンパク質?|粗蛋白|蛋白質|PROTEIN)[^\d]{0,10}(\d{1,2}\.\d+)/i]),
    3.5, 13.0, 1
  );
  const amylose = clampNumberOrNull_(
    extractNum([/(?:アミロース|AMYLOSE)[^\d]{0,10}(\d{1,2}\.\d+)/i]),
    5.0, 30.0, 1
  );
  const wholeGrainRate = clampNumberOrNull_(
    extractNum([/(?:整粒歩合|整粒率|整粒)[^\d]{0,10}(\d{2,3}(?:\.\d+)?)/i]),
    30.0, 100.0, 1
  );
  const fattyAcid = clampNumberOrNull_(
    extractNum([/(?:脂肪酸度|脂肪酸)[^\d]{0,10}(\d{1,2}(?:\.\d+)?)/i]),
    3.0, 50.0, 1
  );
  const harvestBags = clampNumberOrNull_(
    extractNum([/(?:荷受袋数|袋数|検査数量)[^\d]{0,10}(\d{1,4})\s*袋?/i]),
    1, 9999, 0
  );

  let grade = null;
  const gradeMatch = text.match(/(?:等級|検査等級|品位)[^\S\r\n:：]*[:：]?\s*([123一二三]等|規格外|等外)/i)
    || text.match(/([123一二三]等米?|規格外)/);
  if (gradeMatch) grade = normalizeGradeValue_(gradeMatch[1]);

  const lotMatch = text.match(/(?:伝票(?:番号|No\.?)|ロット(?:No\.?|番号)?|LOT)[^\S\r\n:：]*[:：]?\s*([A-Z0-9-]{4,24})/i);
  const varietyMatch = text.match(/(?:品種)[^\S\r\n:：]*[:：]?\s*([^\s\r\n/／]{2,14})/);

  return {
    tasteScore,
    moisture,
    protein,
    amylose,
    wholeGrainRate,
    fattyAcid,
    grade,
    harvestBags,
    lotNo: lotMatch ? lotMatch[1] : '',
    variety: varietyMatch ? varietyMatch[1] : '',
    rawText: String(rawText || '').trim(),
    confidenceNotes: 'ローカル正規表現パーサーで抽出しました。必要に応じて数値を微調整してください。'
  };
}

// =========================================================================
// 画像リサイズ・圧縮 & Gemini Vision API 呼び出し
