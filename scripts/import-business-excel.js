import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = path.resolve(rootDir, "public/data/jiangsu-business-data.json");
const monitoringDataPath = path.resolve(rootDir, "public/data/jiangsu-monitoring-data.json");
const templatePath = path.resolve(rootDir, "public/data/business-data-template.xlsx");
const backupDir = path.resolve(rootDir, "public/data/backups");

const stationSheetName = "站点运营数据";
const facilitySheetName = "动车所存车类型";
const lineSheetName = "线路基础数据";
const monthlyCoreSheetName = "月度核心指标";
const passengerCitySheetName = "客运城市统计";
const freightCitySheetName = "货运城市统计";
const facilityStatsSheetName = "设施统计";
const cityRailStatsSheetName = "市级铁路统计";
const lineOperationSheetName = "重点线路运营";
const constructionProjectSheetName = "项目建设";
const enterpriseSheetName = "企业发展";
const safetyQualitySheetName = "安全质监";
const environmentSheetName = "环境治理";
const roleSheetName = "角色权限";
const serviceReportSheetName = "运输服务月报";

const lineColumns = {
  name: ["线路名称", "name"],
  displayName: ["显示名称", "线路显示名称", "displayName"],
  routeRange: ["线路区间", "区间", "routeRange"],
  aliases: ["别名", "匹配名称", "aliases"],
  lineType: ["线路类型", "lineType"],
  mainTrackCount: ["正线数量", "mainTrackCount"],
  designSpeed: ["设计速度", "designSpeed"],
  electrification: ["电气化", "electrification"],
  trainControl: ["列控系统", "trainControl"],
  trackType: ["轨道类型", "trackType"],
  maintenanceWindow: ["维修天窗", "maintenanceWindow"],
  mainTrackSpacing: ["正线间距", "mainTrackSpacing"]
};

const stationColumns = {
  name: ["站点名称", "车站名称", "站名", "name"],
  total: ["总开行趟数", "总趟数", "开行列车趟数", "totalTrainCount"],
  up: ["上行趟数", "上行", "upTrainCount"],
  down: ["下行趟数", "下行", "downTrainCount"]
};

const facilityColumns = {
  name: ["所场名称", "动车所名称", "存车场名称", "name"],
  model: ["车型", "存车类型", "model"],
  speed: ["设计速度km/h", "设计速度（km/h）", "设计速度", "designSpeedKmh"],
  cars: ["编组辆数", "编组/辆", "formationCars"],
  sets: ["配属/存车列数", "配属动车组/列", "存车列数", "assignedSets"]
};

const coreMetricColumns = {
  period: ["月份", "期别", "period"],
  metric: ["指标", "指标名称", "metric"],
  value: ["指标值", "数值", "value"],
  unit: ["单位", "unit"],
  yoyRate: ["同比", "同比变化率", "yoyRate"],
  cumulativeValue: ["累计值", "累计", "cumulativeValue"]
};

const cityColumns = {
  period: ["月份", "期别", "period"],
  city: ["城市", "地市", "city"],
  metricValue: ["指标值", "数值", "metricValue"],
  unit: ["单位", "unit"],
  yoyRate: ["同比", "同比变化率", "yoyRate"],
  rank: ["排名", "rank"]
};

const tableColumns = {
  facilityStats: {
    totalMileage: ["铁路营业里程", "营业里程", "totalMileage"],
    totalMileageYoy: ["营业里程同比", "totalMileageYoy"],
    highSpeedMileage: ["高铁里程", "highSpeedMileage"],
    highSpeedMileageYoy: ["高铁里程同比", "highSpeedMileageYoy"],
    highSpeedShare: ["高铁占比", "highSpeedShare"],
    electrifiedMileage: ["电气化里程", "electrifiedMileage"],
    electrificationRate: ["电气化率", "electrificationRate"],
    electrificationYoy: ["电气化率同比", "electrificationYoy"],
    nationalRank: ["全国排名", "nationalRank"]
  },
  cityRailStats: {
    city: ["城市", "city"],
    mileage: ["铁路里程", "mileage"],
    passenger: ["客运量", "passenger"],
    freight: ["货运量", "freight"],
    x: ["地图X", "x"],
    y: ["地图Y", "y"]
  },
  lineOperationStats: {
    lineName: ["线路名称", "lineName"],
    routeRange: ["线路区间", "routeRange"],
    trainPairs: ["开行对数", "trainPairs"],
    capacityUtilization: ["能力利用率", "capacityUtilization"],
    rank: ["排名", "rank"]
  },
  constructionProjects: {
    id: ["编号", "id"],
    name: ["项目名称", "name"],
    category: ["项目分类", "分类", "category"],
    status: ["状态", "status"],
    progress: ["进度", "progress"],
    investment: ["投资亿元", "investment"],
    owner: ["责任单位", "owner"],
    boundary: ["边界建议", "边界", "boundary"]
  },
  enterpriseStats: {
    id: ["编号", "id"],
    name: ["企业名称", "name"],
    city: ["城市", "city"],
    type: ["类型", "type"],
    revenue: ["营收亿元", "revenue"],
    passengerVolume: ["客运量", "passengerVolume"],
    freightVolume: ["货运量", "freightVolume"]
  },
  safetyQualityStats: {
    id: ["编号", "id"],
    name: ["事项名称", "name"],
    type: ["类型", "type"],
    riskLevel: ["风险等级", "riskLevel"],
    hiddenDangerCount: ["事故隐患数", "隐患数", "hiddenDangerCount"],
    status: ["状态", "status"],
    rectificationRate: ["整改率", "rectificationRate"]
  },
  environmentReports: {
    id: ["编号", "id"],
    name: ["事项名称", "name"],
    city: ["城市", "city"],
    type: ["类型", "type"],
    reportCount: ["上报数", "reportCount"],
    status: ["状态", "status"],
    processingRate: ["处理率", "processingRate"]
  },
  roles: {
    id: ["角色ID", "id"],
    name: ["角色名称", "name"],
    permissions: ["权限", "permissions"],
    canEdit: ["可编辑", "canEdit"],
    description: ["说明", "description"]
  },
  serviceReports: {
    id: ["编号", "id"],
    name: ["报表名称", "name"],
    type: ["类型", "type"],
    reportCount: ["上报数", "reportCount"],
    completeness: ["完整率", "completeness"],
    pendingCount: ["待核验数", "pendingCount"]
  }
};

const coreMetricKeyByName = new Map([
  ["旅客发送量", "passengerDepartures"],
  ["旅客到达量", "passengerArrivals"],
  ["日均开行列车", "dailyTrainPairs"],
  ["货物发送量", "freightVolume"],
  ["货物周转量", "freightTurnover"]
]);

function usage() {
  return `
用法：
  npm run business:template
  npm run import:business:dry -- <Excel路径>
  npm run import:business -- <Excel路径>

也可以直接运行：
  node scripts/import-business-excel.js <Excel路径> --dry-run
  node scripts/import-business-excel.js --template

Excel 工作表：
  ${monthlyCoreSheetName}: 月份 | 指标 | 指标值 | 单位 | 同比 | 累计值
  ${passengerCitySheetName}: 月份 | 城市 | 指标值 | 单位 | 同比 | 排名
  ${freightCitySheetName}: 月份 | 城市 | 指标值 | 单位 | 同比 | 排名
  ${facilityStatsSheetName}: 铁路营业里程 | 高铁里程 | 电气化里程 | 全国排名
  ${cityRailStatsSheetName}: 城市 | 铁路里程 | 客运量 | 货运量 | 地图X | 地图Y
  ${lineOperationSheetName}: 线路名称 | 线路区间 | 开行对数 | 能力利用率 | 排名
  ${constructionProjectSheetName}: 编号 | 项目名称 | 状态 | 进度 | 投资亿元 | 责任单位
  ${enterpriseSheetName}: 编号 | 企业名称 | 城市 | 类型 | 营收亿元 | 客运量 | 货运量
  ${safetyQualitySheetName}: 编号 | 事项名称 | 类型 | 风险等级 | 状态 | 整改率
  ${environmentSheetName}: 编号 | 事项名称 | 城市 | 类型 | 状态 | 处理率
  ${serviceReportSheetName}: 编号 | 报表名称 | 类型 | 上报数 | 完整率 | 待核验数
  ${roleSheetName}: 角色ID | 角色名称 | 权限 | 可编辑 | 说明
  ${lineSheetName}: 线路名称 | 显示名称 | 线路区间 | 别名 | 线路类型 | 正线数量 | 设计速度 | 电气化 | 列控系统 | 轨道类型 | 维修天窗 | 正线间距
  ${stationSheetName}: 站点名称 | 总开行趟数 | 上行趟数 | 下行趟数
  ${facilitySheetName}: 所场名称 | 车型 | 设计速度km/h | 编组辆数 | 配属/存车列数
`;
}

function normalizeName(value = "") {
  return String(value).replace(/\s+/g, "").toLowerCase();
}

function numberOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const normalized = String(value).replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function pick(row, aliases) {
  for (const key of aliases) {
    if (row[key] !== undefined && row[key] !== null && row[key] !== "") return row[key];
  }
  return "";
}

function sheetRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: "" }).filter((row) =>
    Object.values(row).some((value) => String(value).trim())
  );
}

function indexByNames(items) {
  const map = new Map();
  for (const item of items) {
    for (const candidate of [item.name, ...(item.aliases || [])]) {
      if (candidate) map.set(normalizeName(candidate), item);
    }
  }
  return map;
}

function slugify(value = "") {
  const ascii = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (ascii) return ascii;
  return Array.from(String(value).trim())
    .map((char) => char.codePointAt(0).toString(16))
    .join("-");
}

function splitAliases(value) {
  return String(value || "")
    .split(/[、,，;；/|]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function boolOrFalse(value) {
  if (typeof value === "boolean") return value;
  return ["true", "1", "是", "可", "yes"].includes(String(value).trim().toLowerCase());
}

function pickString(row, aliases) {
  return String(pick(row, aliases)).trim();
}

function applySingleStatsRow(data, rows, key, columns) {
  if (!rows.length) return { updated: 0, missing: [] };
  const row = rows[0];
  const next = {};
  for (const [field, aliases] of Object.entries(columns)) {
    const value = pick(row, aliases);
    if (field === "lineTypeShare") continue;
    next[field] = numberOrNull(value) ?? pickString(row, aliases);
  }
  data[key] = { ...(data[key] || {}), ...next };
  return { updated: 1, missing: [] };
}

function mapRows(rows, columns, numericFields = [], splitFields = []) {
  return rows.map((row, index) => {
    const next = {};
    for (const [field, aliases] of Object.entries(columns)) {
      const value = pick(row, aliases);
      if (splitFields.includes(field)) {
        next[field] = splitAliases(value);
      } else if (field === "canEdit") {
        next[field] = boolOrFalse(value);
      } else if (numericFields.includes(field)) {
        next[field] = numberOrNull(value) ?? 0;
      } else {
        next[field] = String(value || "").trim();
      }
    }
    if (!next.id && next.name) next.id = `${next.name}-${index + 1}`;
    return next;
  }).filter((row) => Object.values(row).some((value) => Array.isArray(value) ? value.length : value));
}

function applyMappedRows(data, rows, key, columns, numericFields = [], splitFields = []) {
  if (!rows.length) return { updated: 0, missing: [] };
  data[key] = mapRows(rows, columns, numericFields, splitFields);
  return { updated: data[key].length, missing: [] };
}

function ensureMonitoringPeriod(data, period) {
  if (!data.periods) data.periods = [];
  let item = data.periods.find((record) => record.period === period);
  if (!item) {
    item = { period, label: period, coreIndicators: {} };
    data.periods.push(item);
  }
  if (!item.coreIndicators) item.coreIndicators = {};
  return item;
}

function applyCoreMetricRows(data, rows) {
  let updated = 0;
  const missing = [];

  for (const row of rows) {
    const period = String(pick(row, coreMetricColumns.period)).trim();
    const metricName = String(pick(row, coreMetricColumns.metric)).trim();
    const key = coreMetricKeyByName.get(metricName) || metricName;
    if (!period || !key) {
      missing.push(metricName || "(空指标)");
      continue;
    }

    const periodRecord = ensureMonitoringPeriod(data, period);
    periodRecord.coreIndicators[key] = {
      value: numberOrNull(pick(row, coreMetricColumns.value)),
      unit: String(pick(row, coreMetricColumns.unit)).trim(),
      yoyRate: numberOrNull(pick(row, coreMetricColumns.yoyRate)),
      cumulativeValue: String(pick(row, coreMetricColumns.cumulativeValue)).trim()
    };
    updated += 1;
  }

  return { updated, missing };
}

function applyCityRows(data, rows, key) {
  const nextRows = [];
  const missing = [];

  for (const row of rows) {
    const city = String(pick(row, cityColumns.city)).trim();
    if (!city) {
      missing.push("(空城市)");
      continue;
    }
    nextRows.push({
      period: String(pick(row, cityColumns.period)).trim(),
      city,
      metricValue: numberOrNull(pick(row, cityColumns.metricValue)),
      unit: String(pick(row, cityColumns.unit)).trim(),
      yoyRate: numberOrNull(pick(row, cityColumns.yoyRate)),
      rank: numberOrNull(pick(row, cityColumns.rank)) ?? nextRows.length + 1
    });
  }

  if (rows.length) data[key] = nextRows.sort((a, b) => (a.rank || 0) - (b.rank || 0));
  return { updated: nextRows.length, missing };
}

function applyLineRows(data, rows) {
  if (!data.lines) data.lines = [];
  const lineIndex = indexByNames(data.lines);
  let updated = 0;
  let created = 0;

  for (const row of rows) {
    const name = String(pick(row, lineColumns.name)).trim();
    if (!name) continue;

    let line = lineIndex.get(normalizeName(name));
    if (!line) {
      line = {
        id: `line-${slugify(name)}`,
        name,
        aliases: [],
        mileageStops: [],
        sections: []
      };
      data.lines.push(line);
      created += 1;
    } else {
      updated += 1;
    }

    const aliases = splitAliases(pick(row, lineColumns.aliases));
    const displayName = String(pick(row, lineColumns.displayName)).trim();
    const mainTrackCount = numberOrNull(pick(row, lineColumns.mainTrackCount));

    line.name = name;
    line.displayName = displayName || line.displayName || name;
    line.routeRange = String(pick(row, lineColumns.routeRange)).trim() || line.routeRange || "";
    line.aliases = Array.from(new Set([...(line.aliases || []), ...aliases, name, displayName].filter(Boolean)));
    line.lineType = String(pick(row, lineColumns.lineType)).trim() || line.lineType || "";
    if (mainTrackCount !== null) line.mainTrackCount = mainTrackCount;
    line.designSpeed = String(pick(row, lineColumns.designSpeed)).trim() || line.designSpeed || "";
    line.electrification = String(pick(row, lineColumns.electrification)).trim() || line.electrification || "";
    line.trainControl = String(pick(row, lineColumns.trainControl)).trim() || line.trainControl || "";
    line.trackType = String(pick(row, lineColumns.trackType)).trim() || line.trackType || "";
    line.maintenanceWindow = String(pick(row, lineColumns.maintenanceWindow)).trim() || line.maintenanceWindow || "";
    line.mainTrackSpacing = String(pick(row, lineColumns.mainTrackSpacing)).trim() || line.mainTrackSpacing || "";

    for (const candidate of [line.name, line.displayName, ...(line.aliases || [])]) {
      if (candidate) lineIndex.set(normalizeName(candidate), line);
    }
  }

  return { updated, created };
}

function applyStationRows(data, rows) {
  const stationIndex = indexByNames(data.stations || []);
  const missing = [];
  let updated = 0;

  for (const row of rows) {
    const name = pick(row, stationColumns.name);
    const station = stationIndex.get(normalizeName(name));
    if (!station) {
      missing.push(name || "(空站点名称)");
      continue;
    }

    const total = numberOrNull(pick(row, stationColumns.total));
    const up = numberOrNull(pick(row, stationColumns.up));
    const down = numberOrNull(pick(row, stationColumns.down));
    station.operationStats = {
      totalTrainCount: total ?? station.operationStats?.totalTrainCount ?? 0,
      upTrainCount: up ?? station.operationStats?.upTrainCount ?? 0,
      downTrainCount: down ?? station.operationStats?.downTrainCount ?? 0
    };
    updated += 1;
  }

  return { updated, missing };
}

function applyFacilityRows(data, rows) {
  const facilityIndex = indexByNames(data.facilities || []);
  const grouped = new Map();
  const missing = [];

  for (const row of rows) {
    const name = pick(row, facilityColumns.name);
    const facility = facilityIndex.get(normalizeName(name));
    if (!facility) {
      missing.push(name || "(空所场名称)");
      continue;
    }

    const model = String(pick(row, facilityColumns.model)).trim();
    if (!model) continue;

    if (!grouped.has(facility.id)) grouped.set(facility.id, { facility, rows: [] });
    grouped.get(facility.id).rows.push({
      model,
      designSpeedKmh: numberOrNull(pick(row, facilityColumns.speed)) ?? 0,
      formationCars: numberOrNull(pick(row, facilityColumns.cars)) ?? 0,
      assignedSets: numberOrNull(pick(row, facilityColumns.sets)) ?? 0
    });
  }

  let updated = 0;
  for (const { facility, rows: stockRows } of grouped.values()) {
    facility.rollingStockRows = stockRows;
    updated += 1;
  }

  return { updated, missing };
}

async function writeTemplate() {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 月份: "2026-05", 指标: "旅客发送量", 指标值: 3013.2, 单位: "万人次", 同比: 1.2, 累计值: "13722.8万人次" },
      { 月份: "2026-05", 指标: "旅客到达量", 指标值: 2996, 单位: "万人次", 同比: 0.7, 累计值: "13686.6万人次" },
      { 月份: "2026-05", 指标: "日均开行列车", 指标值: 803.5, 单位: "对", 同比: 3.2, 累计值: "按日均口径" },
      { 月份: "2026-05", 指标: "货物发送量", 指标值: 863.1, 单位: "万吨", 同比: -0.4, 累计值: "月度口径" },
      { 月份: "2026-05", 指标: "货物周转量", 指标值: 33.6, 单位: "亿吨公里", 同比: 6.9, 累计值: "月度口径" }
    ]),
    monthlyCoreSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 月份: "2026-05", 城市: "南京", 指标值: 812.4, 单位: "万人次", 同比: 2.8, 排名: 1 },
      { 月份: "2026-05", 城市: "苏州", 指标值: 486.9, 单位: "万人次", 同比: 1.7, 排名: 2 },
      { 月份: "2026-05", 城市: "徐州", 指标值: 394.6, 单位: "万人次", 同比: 3.1, 排名: 3 }
    ]),
    passengerCitySheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 月份: "2026-05", 城市: "徐州", 指标值: 187.5, 单位: "万吨", 同比: 9.9, 排名: 1 },
      { 月份: "2026-05", 城市: "南京", 指标值: 147.8, 单位: "万吨", 同比: 5.8, 排名: 2 },
      { 月份: "2026-05", 城市: "连云港", 指标值: 132.4, 单位: "万吨", 同比: 7.1, 排名: 3 }
    ]),
    freightCitySheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 铁路营业里程: 4528, 营业里程同比: 2.1, 高铁里程: 2216, 高铁里程同比: 3.8, 高铁占比: 48.9, 电气化里程: 4182, 电气化率: 92.4, 电气化率同比: 1.5, 全国排名: 4 }
    ]),
    facilityStatsSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 城市: "南京", 铁路里程: 612, 客运量: 812.4, 货运量: 147.8, 地图X: 48, 地图Y: 48 },
      { 城市: "苏州", 铁路里程: 438, 客运量: 486.9, 货运量: 88.6, 地图X: 71, 地图Y: 69 },
      { 城市: "徐州", 铁路里程: 486, 客运量: 394.6, 货运量: 187.5, 地图X: 30, 地图Y: 12 }
    ]),
    cityRailStatsSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 线路名称: "京沪高速铁路", 线路区间: "徐州东~南京南", 开行对数: 92, 能力利用率: 83, 排名: 1 },
      { 线路名称: "沪宁城际铁路", 线路区间: "南京~上海", 开行对数: 128, 能力利用率: 91, 排名: 2 }
    ]),
    lineOperationSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 编号: "project-nantong-suzhou-jiashan", 项目名称: "通苏嘉甬铁路江苏段", 状态: "在建", 进度: 62, 投资亿元: 318, 责任单位: "省铁路集团" }
      ,{ 编号: "project-lianyungang-port-rail", 项目名称: "连云港港区铁路专用线", 项目分类: "拟建", 状态: "拟建", 进度: 18, 投资亿元: 64, 责任单位: "连云港市交通运输局", 边界建议: "衔接港区集疏运边界" }
    ]),
    constructionProjectSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 编号: "enterprise-shanghai-bureau", 企业名称: "中国铁路上海局集团有限公司", 城市: "南京", 类型: "运营管理", 营收亿元: 1286, 客运量: 13722.8, 货运量: 4210 }
    ]),
    enterpriseSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 编号: "safety-1", 事项名称: "营业线施工安全巡查", 类型: "安全检查", 风险等级: "中", 事故隐患数: 18, 状态: "整改中", 整改率: 86 }
    ]),
    safetyQualitySheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 编号: "env-1", 事项名称: "铁路沿线噪声投诉处置", 城市: "苏州", 类型: "噪声治理", 上报数: 35, 状态: "处理中", 处理率: 78 }
    ]),
    environmentSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 编号: "service-passenger-monthly", 报表名称: "客运月报", 类型: "客运", 上报数: 13, 完整率: 98, 待核验数: 2 },
      { 编号: "service-freight-monthly", 报表名称: "货运月报", 类型: "货运", 上报数: 13, 完整率: 96, 待核验数: 3 }
    ]),
    serviceReportSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 角色ID: "admin", 角色名称: "管理员", 权限: "overview、map、facilities、operation、lines、projects、service、enterprise、safety、environment、system", 可编辑: "是", 说明: "查看全部页面，可模拟填报和权限配置。" },
      { 角色ID: "viewer", 角色名称: "只读查看员", 权限: "overview、map、service", 可编辑: "否", 说明: "只看驾驶舱、地图和查询结果。" }
    ]),
    roleSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      {
        线路名称: "宁杭高速铁路",
        显示名称: "宁杭高速线",
        线路区间: "南京南~杭州东",
        别名: "宁杭高速线、宁杭高铁、宁杭客专",
        线路类型: "高速铁路",
        正线数量: 2,
        设计速度: "350 km/h",
        电气化: "25kV交流",
        列控系统: "CTCS-3",
        轨道类型: "无砟轨道",
        维修天窗: "夜间综合天窗",
        正线间距: "5.0 m"
      }
    ]),
    lineSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 站点名称: "南京南站", 总开行趟数: 840, 上行趟数: 226, 下行趟数: 614 },
      { 站点名称: "徐州东站", 总开行趟数: 620, 上行趟数: 310, 下行趟数: 310 }
    ]),
    stationSheetName
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      { 所场名称: "南京南动车运用所", 车型: "CR400BF", "设计速度km/h": 350, 编组辆数: 8, "配属/存车列数": 52 },
      { 所场名称: "南京南动车运用所", 车型: "CR400BF-A", "设计速度km/h": 350, 编组辆数: 16, "配属/存车列数": 20 }
    ]),
    facilitySheetName
  );
  XLSX.writeFile(workbook, templatePath);
  console.log(`已生成模板：${templatePath}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || !args.length) {
    console.log(usage());
    return;
  }
  if (args.includes("--template")) {
    await writeTemplate();
    return;
  }

  const excelPath = path.resolve(args.find((arg) => !arg.startsWith("--")) || "");
  const dryRun = args.includes("--dry-run");
  if (!existsSync(excelPath)) throw new Error(`Excel 文件不存在：${excelPath}`);

  const workbook = XLSX.readFile(excelPath);
  const data = JSON.parse(await readFile(dataPath, "utf8"));
  const monitoringData = existsSync(monitoringDataPath)
    ? JSON.parse(await readFile(monitoringDataPath, "utf8"))
    : { generatedAt: "", region: "江苏省", sourceType: "Excel导入", periods: [], passengerCityStats: [], freightCityStats: [], monthlyTrend: [] };

  const coreResult = applyCoreMetricRows(monitoringData, sheetRows(workbook, monthlyCoreSheetName));
  const passengerCityResult = applyCityRows(monitoringData, sheetRows(workbook, passengerCitySheetName), "passengerCityStats");
  const freightCityResult = applyCityRows(monitoringData, sheetRows(workbook, freightCitySheetName), "freightCityStats");
  const facilityStatsResult = applySingleStatsRow(monitoringData, sheetRows(workbook, facilityStatsSheetName), "facilityStats", tableColumns.facilityStats);
  const cityRailResult = applyMappedRows(monitoringData, sheetRows(workbook, cityRailStatsSheetName), "cityRailStats", tableColumns.cityRailStats, ["mileage", "passenger", "freight", "x", "y"]);
  const lineOperationResult = applyMappedRows(monitoringData, sheetRows(workbook, lineOperationSheetName), "lineOperationStats", tableColumns.lineOperationStats, ["trainPairs", "capacityUtilization", "rank"]);
  const projectResult = applyMappedRows(monitoringData, sheetRows(workbook, constructionProjectSheetName), "constructionProjects", tableColumns.constructionProjects, ["progress", "investment"]);
  const enterpriseResult = applyMappedRows(monitoringData, sheetRows(workbook, enterpriseSheetName), "enterpriseStats", tableColumns.enterpriseStats, ["revenue", "passengerVolume", "freightVolume"]);
  const safetyResult = applyMappedRows(monitoringData, sheetRows(workbook, safetyQualitySheetName), "safetyQualityStats", tableColumns.safetyQualityStats, ["hiddenDangerCount", "rectificationRate"]);
  const environmentResult = applyMappedRows(monitoringData, sheetRows(workbook, environmentSheetName), "environmentReports", tableColumns.environmentReports, ["reportCount", "processingRate"]);
  const serviceReportResult = applyMappedRows(monitoringData, sheetRows(workbook, serviceReportSheetName), "serviceReports", tableColumns.serviceReports, ["reportCount", "completeness", "pendingCount"]);
  const roleResult = applyMappedRows(monitoringData, sheetRows(workbook, roleSheetName), "roles", tableColumns.roles, [], ["permissions"]);
  const lineResult = applyLineRows(data, sheetRows(workbook, lineSheetName));
  const stationResult = applyStationRows(data, sheetRows(workbook, stationSheetName));
  const facilityResult = applyFacilityRows(data, sheetRows(workbook, facilitySheetName));
  data.generatedAt = new Date().toISOString().slice(0, 10);
  monitoringData.generatedAt = data.generatedAt;

  console.log(`月度核心指标：更新 ${coreResult.updated} 个指标，未匹配 ${coreResult.missing.length} 条`);
  if (coreResult.missing.length) console.log(`  未匹配指标：${[...new Set(coreResult.missing)].join("、")}`);
  console.log(`客运城市统计：更新 ${passengerCityResult.updated} 个城市，未匹配 ${passengerCityResult.missing.length} 条`);
  console.log(`货运城市统计：更新 ${freightCityResult.updated} 个城市，未匹配 ${freightCityResult.missing.length} 条`);
  console.log(`设施统计：更新 ${facilityStatsResult.updated} 条`);
  console.log(`市级铁路统计：更新 ${cityRailResult.updated} 个城市`);
  console.log(`重点线路运营：更新 ${lineOperationResult.updated} 条线路`);
  console.log(`项目建设：更新 ${projectResult.updated} 个项目`);
  console.log(`企业发展：更新 ${enterpriseResult.updated} 个企业`);
  console.log(`安全质监：更新 ${safetyResult.updated} 条事项`);
  console.log(`环境治理：更新 ${environmentResult.updated} 条事项`);
  console.log(`运输服务月报：更新 ${serviceReportResult.updated} 张报表`);
  console.log(`角色权限：更新 ${roleResult.updated} 个角色`);
  console.log(`线路基础数据：更新 ${lineResult.updated} 条线路，新增 ${lineResult.created} 条线路`);
  console.log(`站点运营数据：更新 ${stationResult.updated} 个站点，未匹配 ${stationResult.missing.length} 条`);
  if (stationResult.missing.length) console.log(`  未匹配站点：${[...new Set(stationResult.missing)].join("、")}`);
  console.log(`动车所存车类型：更新 ${facilityResult.updated} 个所场，未匹配 ${facilityResult.missing.length} 条`);
  if (facilityResult.missing.length) console.log(`  未匹配所场：${[...new Set(facilityResult.missing)].join("、")}`);

  if (dryRun) {
    console.log("dry-run 模式：未写入 JSON。");
    return;
  }

  await mkdir(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `jiangsu-business-data.${stamp}.json`);
  await copyFile(dataPath, backupPath);
  if (existsSync(monitoringDataPath)) {
    const monitoringBackupPath = path.join(backupDir, `jiangsu-monitoring-data.${stamp}.json`);
    await copyFile(monitoringDataPath, monitoringBackupPath);
    console.log(`已备份统计数据：${monitoringBackupPath}`);
  }
  await writeFile(dataPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await writeFile(monitoringDataPath, `${JSON.stringify(monitoringData, null, 2)}\n`, "utf8");
  console.log(`已备份原文件：${backupPath}`);
  console.log(`已更新业务数据：${dataPath}`);
  console.log(`已更新统计数据：${monitoringDataPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
