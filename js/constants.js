// Constants & Initial State (js/constants.js)
const STORAGE_KEY = 'rakuraku_einou_next_pwa_state_v1';
const CURRENT_SCHEMA_VERSION = 2;

const DEFAULT_WORK_CATEGORIES = [
  { id: '日誌のみ', label: '日誌のみ', icon: '📝', locked: true },
  { id: '育苗', label: '育苗', icon: '🌱', locked: true },
  { id: '耕起', label: '耕起', icon: '🚜' },
  { id: '代かき', label: '代かき', icon: '🌊' },
  { id: '田植え', label: '田植え', icon: '🌱' },
  { id: '施肥', label: '施肥', icon: '🧪', locked: true },
  { id: '農薬散布', label: '農薬散布', icon: '🛡️', locked: true },
  { id: '除草', label: '除草', icon: '🌿', locked: true },
  { id: '収穫', label: '収穫・刈取', icon: '🌾', locked: true },
  { id: '乾燥調整', label: '乾燥調整', icon: '🌬️', locked: true },
  { id: 'その他', label: 'その他', icon: '📌', locked: true }
];

const NURSERY_STAGES = [
  { id: '催芽', label: '催芽（浸種・積算120℃）', icon: '🌡️' },
  { id: '種まき', label: '種まき（播種）', icon: '🌱' },
  { id: '育苗管理', label: '育苗管理（出芽・緑化・硬化）', icon: '🏡' }
];

const FERTILIZER_SUBTYPES = [
  { id: '初期', label: '初期（基肥）', icon: '🌱' },
  { id: '追肥', label: '追肥', icon: '🌾' },
  { id: '土壌改良剤', label: '土壌改良剤', icon: '🪨' }
];

const PESTICIDE_SUBTYPES = [
  { id: 'カメムシ', label: 'カメムシ', icon: '🪲' },
  { id: '殺菌剤', label: '殺菌剤', icon: '🦠' }
];

const HERBICIDE_SUBTYPES = [
  { id: '初期', label: '初期（初期剤）', icon: '🌱' },
  { id: '中期', label: '中期（中後期剤）', icon: '🌿' }
];

const DEFAULT_MACHINE_CATEGORIES = [
  'トラクター',
  'コンバイン',
  '田植機',
  '草刈り機',
  '散布機',
  '肥料散布機',
  '米調整機（乾燥機）',
  '米調整機（色彩選別）',
  '米調整機（籾摺り機）',
  'その他'
];

const DEFAULT_MATERIAL_CATEGORIES = [
  '肥料（初期）',
  '肥料（追肥）',
  '肥料（土壌改良剤）',
  '農薬（殺虫剤・カメムシ）',
  '農薬（殺菌剤）',
  '除草剤（別枠）',
  '消耗資材（手袋・小物）'
];

const DEFAULT_WORKERS = [];

// 初期デフォルトデータ定義（空の初期状態）
const DEFAULT_STATE = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  currentFiscalYear: new Date().getFullYear(),
  fiscalArchives: {},
  fieldsData: [],
  fertilizers: {},
  pesticides: {},
  machines: {},
  workCategories: DEFAULT_WORK_CATEGORIES.map(c => ({ ...c })),
  machineCategories: [...DEFAULT_MACHINE_CATEGORIES],
  materialCategories: [...DEFAULT_MATERIAL_CATEGORIES],
  workers: [...DEFAULT_WORKERS],
  costSettings: {
    hourlyWageYen: 1500,
    ricePricePerTawaraYen: 18500,
    wasteRicePricePerKgYen: 50,
    limitedRiceMaxIngredientCount: 10
  },
  workLogs: [],
  workOrders: [],
  fuelLogs: [],
  repairLogs: [],
  seedlingOrders: [],
  nurserySupplies: {
    seedPaddy: { name: '種籾', stockKg: 0, purchasedKg: 0, totalCostYen: 0, purchaseLogs: [] },
    bedSoil: { name: '培土', stockKg: 0, purchasedKg: 0, totalCostYen: 0, purchaseLogs: [] }
  },
  consumables: [],
  deletedLogIds: [],
  farmProfile: {
    farmName: '',
    defaultWorker: '',
    defaultCrop: 'コシヒカリ (BL)',
    defaultLat: 37.9161,
    defaultLng: 139.0364
  },
  gasWebhookUrl: ''
};

const MIGRATION_SAMPLES = {
  agrinote: `ほ場ID,ほ場名,グループ名,地番・住所,面積(㎡),作付名,品種名,収穫予定日,緯度,経度
AGN-101,⑧ アグリ下新田1号,本場エリア,大字下新田 201-1,2800,水稲,コシヒカリ (BL),2026/09/22,37.9165,139.0370
AGN-102,⑨ アグリ下新田2号,本場エリア,大字下新田 201-2,3200,水稲,コシヒカリ (BL),2026/09/22,37.9168,139.0372
AGN-103,⑩ アグリ山間棚田,上山田飛び地,上山田字沢 110,1400,水稲,つきあかり,2026/09/15,37.9220,139.0490`,
  ksas: `作業日,作業項目,作業担当者,圃場名称,登録面積(ha),作業時間(h),使用機械名,使用資材名,使用量(kg),成分N(%),成分P(%),成分K(%)
2026/10/20,耕起,担当者,① 本場1号・② 本場2号,0.50,1.5,ヤンマー トラクター YT357,-,0,0,0,0
2026/10/25,施肥,担当者,④ 川向4号,0.35,1.0,ヤンマー トラクター YT357,くみあい苦土入り複合オール14,70,14,14,14`,
  emaff: JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { polygon_id: 'EMAFF-01', name: '⑪ eMAFF北沢1号', address: '大字北沢 55-1', area_m2: 2400, crop: 'コシヒカリ (BL)' },
        geometry: { type: 'Polygon', coordinates: [[[139.0380, 37.9180], [139.0388, 37.9181], [139.0386, 37.9186], [139.0379, 37.9185]]] }
      },
      {
        type: 'Feature',
        properties: { polygon_id: 'EMAFF-02', name: '⑫ eMAFF北沢2号', address: '大字北沢 56-3', area_m2: 1900, crop: 'つきあかり' },
        geometry: { type: 'Polygon', coordinates: [[[139.0390, 37.9180], [139.0397, 37.9182], [139.0395, 37.9187], [139.0389, 37.9185]]] }
      }
    ]
  }, null, 2)
};

