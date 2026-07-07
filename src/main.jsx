import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Activity,
  BarChart3,
  Building2,
  ChevronLeft,
  ClipboardCheck,
  Database,
  Factory,
  Gauge,
  HardHat,
  Layers,
  LayoutDashboard,
  MapPin,
  PackageCheck,
  RailSymbol,
  Recycle,
  ShieldCheck,
  Search,
  Settings,
  TrainFront,
  TrendingUp,
  Users,
  X
} from "lucide-react";
import "./styles.css";

const JIANGSU_CENTER = [32.85, 119.45];
const JIANGSU_BOUNDS = [
  [30.72, 116.35],
  [35.2, 122.3]
];

const lineColorByType = {
  高速铁路: "#d9363e",
  城际铁路: "#0077b6",
  普速铁路: "#2f855a",
  default: "#465a69"
};

const railBaseColorByType = {
  highSpeed: "#d9363e",
  intercity: "#e28a18",
  conventional: "#34825b",
  connector: "#627a92"
};

const cityRailwayTypes = new Set(["subway", "tram", "light_rail", "monorail"]);
const priorityStationNames = new Set(["南京", "南京南", "徐州", "徐州东", "苏州", "苏州北", "无锡", "常州", "镇江", "扬州", "南通", "盐城", "连云港", "淮安东", "宿迁", "泰州"]);

const selectedStationMarkerIcon = L.divIcon({
  className: "business-station-marker selected-business-marker",
  html: '<span class="business-station-hit"><span class="business-station-pin"></span></span>',
  iconSize: [54, 60],
  iconAnchor: [27, 51],
  tooltipAnchor: [0, -29]
});

const selectedFacilityMarkerIcon = L.divIcon({
  className: "facility-marker selected-business-marker",
  html: '<span class="facility-marker-pin"></span>',
  iconSize: [28, 35],
  iconAnchor: [14, 31],
  tooltipAnchor: [0, -28]
});

const osmLineNames = [
  ["京沪铁路", ["京沪铁路", "京沪线", "Beijing-Shanghai Railway"]],
  ["京沪高速铁路", ["京沪高速铁路", "京沪高铁", "Beijing-Shanghai High-Speed Railway"]],
  ["沪宁城际铁路", ["沪宁城际铁路", "沪宁城际", "沪宁城际线", "Shanghai-Nanjing Intercity Railway"]],
  ["沪宁沿江高铁", ["沪宁沿江高铁", "沪宁沿江高速线", "沪宁沿江高速铁路", "南沿江城际铁路"]],
  ["陇海铁路", ["陇海铁路", "陇海线", "Longhai Railway"]]
];

function normalizeName(value = "") {
  return value.replace(/\s+/g, "").toLowerCase();
}

function nameCandidates(item) {
  return [item?.name, item?.displayName, ...(item?.aliases || [])].filter(Boolean);
}

function namesMatch(left = "", right = "") {
  const a = normalizeName(left);
  const b = normalizeName(right);
  return Boolean(a && b && (a === b || a.includes(b) || b.includes(a)));
}

function nameMatchScore(candidate = "", target = "") {
  const normalizedCandidate = normalizeName(candidate);
  const normalizedTarget = normalizeName(target);
  if (!normalizedCandidate || !normalizedTarget) return 0;
  if (normalizedCandidate === normalizedTarget) return 5;
  if (normalizedCandidate === `${normalizedTarget}站`) return 4;
  if (normalizedTarget === `${normalizedCandidate}站`) return 4;
  if (normalizedCandidate.startsWith(normalizedTarget) || normalizedTarget.startsWith(normalizedCandidate)) return 3;
  if (normalizedCandidate.includes(normalizedTarget) || normalizedTarget.includes(normalizedCandidate)) return 1;
  return 0;
}

function findBestMatch(items = [], targetName = "", getCandidates = nameCandidates) {
  return items.reduce(
    (best, item) => {
      const score = Math.max(...getCandidates(item).map((candidate) => nameMatchScore(candidate, targetName)), 0);
      return score > best.score ? { item, score } : best;
    },
    { item: null, score: 0 }
  ).item;
}

function findBusinessLine(osmName, businessLines) {
  const normalized = normalizeName(osmName);
  for (const [businessName, aliases] of osmLineNames) {
    if (aliases.some((alias) => normalized.includes(normalizeName(alias)))) {
      return businessLines.find((line) => line.name === businessName);
    }
  }
  return businessLines.find((line) => [line.name, ...(line.aliases || [])].some((alias) => normalized.includes(normalizeName(alias))));
}

function findBusinessStation(osmName, stations) {
  const normalized = normalizeName(osmName);
  return stations.find((station) => [station.name, ...(station.aliases || [])].some((alias) => normalized.includes(normalizeName(alias))));
}

function findBusinessByName(items = [], targetName = "") {
  return findBestMatch(items, targetName);
}

function enrichFeature(feature, businessData) {
  const kind = feature.properties.kind === "facility" ? "facility" : feature.geometry.type === "Point" ? "station" : "line";
  const business =
    kind === "facility"
      ? feature.business
      : kind === "station"
      ? findBusinessStation(feature.properties.name, businessData.stations)
      : findBusinessLine(feature.properties.name, businessData.lines);
  return { ...feature, properties: { ...feature.properties, kind }, business };
}

function facilityToFeature(facility) {
  return {
    type: "Feature",
    id: `business-facility-${facility.id}`,
    properties: {
      kind: "facility",
      name: facility.name,
      facilityType: facility.type,
      source: "业务样例数据"
    },
    business: facility,
    geometry: {
      type: "Point",
      coordinates: facility.coord
    }
  };
}

function stationToFeature(station) {
  return {
    type: "Feature",
    id: `business-station-${station.id}`,
    properties: {
      kind: "station",
      name: station.name,
      source: "业务样例数据"
    },
    business: station,
    geometry: {
      type: "Point",
      coordinates: station.coord
    }
  };
}

function featureToSelection(feature) {
  const kind = feature.properties.kind || (feature.geometry.type === "Point" ? "station" : "line");
  return {
    id: feature.id,
    kind,
    name: feature.business?.name || feature.properties.name,
    properties: feature.properties,
    business: feature.business
  };
}

function businessToSelection(kind, business, fallbackName) {
  return {
    id: business?.id || `business-${kind}-${normalizeName(fallbackName)}`,
    kind,
    name: business?.name || fallbackName,
    properties: { name: fallbackName, kind },
    business: business || null,
    virtual: true
  };
}

function featureCenterLatLng(feature) {
  if (!feature?.geometry) return null;
  if (feature.geometry.type === "Point") return toLatLng(feature.geometry.coordinates);
  try {
    return L.geoJSON(feature).getBounds().getCenter();
  } catch {
    return null;
  }
}

function toLatLng(coord) {
  return L.latLng(coord[1], coord[0]);
}

function distanceToSegmentMeters(point, start, end) {
  const crs = L.CRS.EPSG3857;
  const p = crs.project(point);
  const a = crs.project(start);
  const b = crs.project(end);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return p.distanceTo(a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return p.distanceTo(L.point(a.x + t * dx, a.y + t * dy));
}

function findNearestSection(latlng, sections = []) {
  if (!latlng || !sections.length) return null;

  return sections.reduce((nearest, section) => {
    if (!section.fromCoord || !section.toCoord) return nearest;
    const distance = distanceToSegmentMeters(latlng, toLatLng(section.fromCoord), toLatLng(section.toCoord));
    if (!nearest || distance < nearest.distance) return { ...section, distance };
    return nearest;
  }, null);
}

function isRailBaseFeature(feature) {
  const railway = feature.properties?.railway || "";
  if (cityRailwayTypes.has(railway)) return false;
  if (feature.geometry?.type === "Point") return railway === "station" || railway === "halt";
  return railway === "rail";
}

function railBaseType(feature) {
  const properties = feature.properties || {};
  const name = properties.name || "";
  const speed = Number.parseInt(properties.maxspeed, 10) || 0;
  if (speed >= 250 || /高铁|高速|客专|高速线/.test(name)) return "highSpeed";
  if (speed >= 200 || /城际|沪宁|宁启|宁杭|连镇|盐通|徐盐|沪苏通/.test(name)) return "intercity";
  if (properties.usage === "main") return "conventional";
  return "connector";
}

function railBaseStyle(feature) {
  const type = railBaseType(feature);
  const isConnector = type === "connector";
  return {
    color: railBaseColorByType[type],
    weight: type === "highSpeed" ? 2.2 : type === "intercity" ? 1.9 : isConnector ? 1.1 : 1.6,
    opacity: isConnector ? 0.26 : 0.38,
    lineCap: "round",
    lineJoin: "round",
    interactive: false
  };
}

function businessLineStyle(feature, selection, zoom = 8) {
  const business = feature.business;
  const selected = selection?.id === feature.id;
  const isBusinessLine = feature.properties.interactivePriority === "business";
  const isOsmHitLine = !business && !isBusinessLine;
  const highDetailZoom = zoom >= 16;
  const color = business ? lineColorByType[business.lineType] || lineColorByType.default : lineColorByType.default;

  return {
    color,
    weight: selected ? (highDetailZoom ? 3 : 4.5) : isBusinessLine ? (highDetailZoom ? 2.4 : 3.6) : business ? (highDetailZoom ? 1.6 : 2.2) : isOsmHitLine ? 8 : 1.5,
    opacity: isOsmHitLine ? 0 : selected ? (highDetailZoom ? 0.62 : 0.78) : selection && feature.geometry.type !== "Point" ? 0.12 : isBusinessLine ? (highDetailZoom ? 0.34 : 0.62) : business ? 0.28 : 0.45,
    lineCap: "round",
    lineJoin: "round"
  };
}

function businessFeatureKind(feature) {
  return feature.properties.kind || (feature.geometry.type === "Point" ? "station" : "line");
}

function formatPopupContent(selection, section) {
  const stats = selection?.business?.operationStats;

  if (selection?.kind === "station") {
    if (!stats) {
      return `
        <div class="operation-popup station-operation-popup">
          <strong>${selection?.name || "站点"}</strong>
          <span>运营信息待接入</span>
        </div>
      `;
    }

    return `
      <div class="operation-popup station-operation-popup">
        <span>总趟数：${stats.totalTrainCount}趟</span>
        <span>上行：${stats.upTrainCount}趟</span>
        <span>下行：${stats.downTrainCount}趟</span>
      </div>
    `;
  }

  if (!selection?.business || !section) {
    if (stats) {
      return `
        <div class="operation-popup">
          <strong>${selection?.name || "线路"}</strong>
          <span>区段开行对数：${stats.sectionTrainPairs}对</span>
          <span>能力利用率：${stats.capacityUtilization}%</span>
          <span>剩余能力：${stats.remainingCapacity}%</span>
        </div>
      `;
    }

    return `
      <div class="operation-popup">
        <strong>${selection?.name || "线路"}</strong>
        <span>运营信息待接入</span>
      </div>
    `;
  }

  return `
      <div class="operation-popup">
        <strong>${section.from}-${section.to}：${section.trainPairs}对</strong>
        <span>区段利用率：${section.capacityUtilization}%</span>
        <span>剩余能力：${section.remainingCapacity}%</span>
      </div>
  `;
}

function loadJson(path) {
  return fetch(path).then((response) => {
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  });
}

function FieldGrid({ title, icon, rows }) {
  return (
    <section className="field-section">
      <h3>
        {icon}
        {title}
      </h3>
      <div className="field-grid">
        {rows.map(([label, value]) => {
          const hasValue = value !== undefined && value !== null && value !== "";
          return (
            <div className="field-row" key={label}>
              <span>{label}</span>
              <div className="field-value">{hasValue ? value : "待接入"}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function LinkedLines({ lines = [], resolveLine, onNavigate, compact = false }) {
  if (!lines.length) return <span className="pending-text">待接入</span>;

  return (
    <div className={compact ? "link-chip-list compact" : "link-chip-list"}>
      {lines.map((lineName) => {
        const line = resolveLine(lineName);
        const color = lineColorByType[line?.lineType] || lineColorByType.default;
        return (
          <button
            className="link-chip line-link-chip"
            key={lineName}
            type="button"
            style={{ "--link-color": color }}
            onClick={() => onNavigate("line", lineName)}
          >
            {lineName}
          </button>
        );
      })}
    </div>
  );
}

function LineTags({ lines = [], resolveLine, onNavigate }) {
  if (!lines.length) return null;

  return (
    <section className="station-lines-section">
      <h3>衔接线路</h3>
      <div className="station-line-tags">
        <LinkedLines lines={lines} resolveLine={resolveLine} onNavigate={onNavigate} compact />
      </div>
    </section>
  );
}

function StationLineTags({ tags = [], fallbackLines = [], resolveLine, onNavigate }) {
  const items = tags.length ? tags : fallbackLines.map((name) => ({ name }));
  if (!items.length) return null;

  return (
    <section className="station-lines-section">
      <h3>衔接线路</h3>
      <div className="station-line-tags">
        {items.map((item, index) => {
          const line = resolveLine(item.name);
          const color = item.tone ? undefined : lineColorByType[line?.lineType] || lineColorByType.default;
          return (
            <button
              className={`station-line-tag tone-${item.tone || index % 3}`}
              key={item.name}
              type="button"
              style={color ? { "--station-tag-color": color } : undefined}
              onClick={() => onNavigate("line", item.name)}
            >
              {item.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function CapacityBar({ value = 0 }) {
  const tone = value >= 85 ? "busy" : value >= 70 ? "medium" : "free";
  return (
    <div className="capacity-bar" aria-label={`能力利用率 ${value}%`}>
      <div className={`capacity-fill ${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      <span>{value}%</span>
    </div>
  );
}

function LineOverview({ data, selection }) {
  const rows = [
    ["线路类型", data?.lineType],
    ["正线数量", data?.mainTrackCount ? `${data.mainTrackCount === 2 ? "双线" : `${data.mainTrackCount}线`}` : ""],
    ["设计速度", data?.designSpeed || selection.properties.maxspeed],
    ["电气化", data?.electrification || selection.properties.electrified],
    ["列控系统", data?.trainControl],
    ["轨道类型", data?.trackType],
    ["维修天窗", data?.maintenanceWindow],
    ["正线间距", data?.mainTrackSpacing]
  ];

  return (
    <section className="line-overview">
      <h3>概况</h3>
      <div className="line-overview-grid">
        {rows.map(([label, value]) => (
          <div className="line-overview-cell" key={label}>
            <span>{label}：</span>
            <strong>{value || "待接入"}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function getLineStops(data) {
  if (data?.mileageStops?.length) return data.mileageStops;
  if (data?.stops?.length) {
    return data.stops.map((stop) => ({
      name: stop.stationName,
      mileage: stop.mileageKm,
      coord: stop.coord
    }));
  }
  return [];
}

function MileageTimeline({ stops = [], onNavigate }) {
  if (!stops.length) {
    return (
      <section className="mileage-section">
        <h3>站点及计价里程</h3>
        <p className="timeline-empty">站点里程待接入</p>
      </section>
    );
  }

  return (
    <section className="mileage-section">
      <h3>站点及计价里程</h3>
      <div className="mileage-timeline">
        <div className="timeline-rail" />
        {stops.map((stop, index) => (
          <div className="timeline-stop" key={`${stop.name}-${stop.mileage}`}>
            <span className={`timeline-dot ${index === 0 || index === stops.length - 1 ? "major" : ""}`} />
            <span className="timeline-mileage">{stop.mileage}</span>
            <button className="timeline-station-link" type="button" onClick={() => onNavigate("station", stop.name)}>
              {stop.name}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function LineDetailPanel({ selection, onClose, onNavigate }) {
  const data = selection.business;
  const stops = getLineStops(data);

  return (
    <aside className="detail-panel line-detail-panel">
      <button className="line-close-button" type="button" aria-label="关闭详情" onClick={onClose}>
        <X size={18} strokeWidth={2.4} />
      </button>
      <div className="line-title-block">
        <h2>{data?.displayName || selection.name}</h2>
        <p>{data?.routeRange ? `(${data.routeRange})` : "(区间待接入)"}</p>
      </div>
      <LineOverview data={data} selection={selection} />
      <MileageTimeline stops={stops} onNavigate={onNavigate} />
    </aside>
  );
}

function FacilityDetailPanel({ selection, onClose }) {
  const data = selection.business;
  const location = [data?.province, data?.city, data?.district].filter(Boolean).join(" ");
  const rows = data?.rollingStockRows || [];

  return (
    <aside className="detail-panel facility-detail-panel">
      <button className="facility-close-button" type="button" aria-label="关闭详情" onClick={onClose}>
        <X size={18} strokeWidth={2.4} />
      </button>
      <div className="facility-title-block">
        <h2>{selection.name}</h2>
        <p>{location || "所在地待接入"}</p>
      </div>

      <section className="facility-section">
        <h3>概况</h3>
        <div className="facility-overview-grid">
          <div>
            <span>存车线数量：</span>
            <strong>{data?.storageTrackCount ?? "待接入"}条</strong>
          </div>
          <div>
            <span>存车数量：</span>
            <strong>{data?.storedTrainCount ?? "待接入"}列</strong>
          </div>
        </div>
      </section>

      <section className="facility-section">
        <h3>配属车型</h3>
        <div className="facility-table-wrap">
          <table className="facility-stock-table">
            <thead>
              <tr>
                <th>车型</th>
                <th>设计速度（km/h）</th>
                <th>编组/辆</th>
                <th>配属动车组/列</th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((row) => (
                  <tr key={row.model}>
                    <td>{row.model}</td>
                    <td>{row.designSpeedKmh}</td>
                    <td>{row.formationCars}</td>
                    <td>{row.assignedSets}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="4">车型数据待接入</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </aside>
  );
}

function DetailPanel({ selection, onClose, onNavigate, resolveLine }) {
  if (!selection) {
    return null;
  }

  const data = selection.business;
  const isFacility = selection.kind === "facility";
  const isStation = selection.kind === "station";

  if (isFacility) {
    return <FacilityDetailPanel selection={selection} onClose={onClose} />;
  }

  if (!isStation) {
    return <LineDetailPanel selection={selection} onClose={onClose} onNavigate={onNavigate} />;
  }

  return (
    <aside className="detail-panel station-detail-panel">
      <button className="icon-button close-button" type="button" aria-label="关闭详情" onClick={onClose}>
        <X size={18} />
      </button>
      <div className="station-title-block">
        <h2>{selection.name}</h2>
        <p>{data?.bureau || "运营路局待接入"}</p>
      </div>
      <StationLineTags
        tags={data?.connectedLineTags || []}
        fallbackLines={data?.connectedLines || []}
        resolveLine={resolveLine}
        onNavigate={onNavigate}
      />

      <section className="station-scale-section">
        <h3>站场规模</h3>
        <div className="station-scale-summary">
          <strong>规模：{data?.yardScale || "待接入"}</strong>
          <strong>到发线长度：{data?.arrivalDepartureTrackLength || "待接入"}</strong>
        </div>
        {data?.yards?.length ? (
          <div className="yard-card-list">
            {data.yards.map((yard) => (
              <article className="yard-card" key={yard.name}>
                <h4>{yard.name} [{yard.platformRange}]</h4>
                <p>{yard.lines}</p>
                <p>{yard.scale}</p>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </aside>
  );
}

function Toolbar({ filters, setFilters, search, setSearch, stats }) {
  return (
    <header className="app-toolbar">
      <div className="brand">
        <RailSymbol size={24} />
        <div>
          <strong>江苏铁路数字孪生地图</strong>
        </div>
      </div>
      <div className="toolbar-controls">
        <label className="search-box">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索线路、车站、动车所/存车场" />
        </label>
        <label className="toggle-pill">
          <input
            type="checkbox"
            checked={filters.lines}
            onChange={(event) => setFilters((current) => ({ ...current, lines: event.target.checked }))}
          />
          线路
        </label>
        <label className="toggle-pill">
          <input
            type="checkbox"
            checked={filters.stations}
            onChange={(event) => setFilters((current) => ({ ...current, stations: event.target.checked }))}
          />
          站点
        </label>
        <label className="toggle-pill">
          <input
            type="checkbox"
            checked={filters.facilities}
            onChange={(event) => setFilters((current) => ({ ...current, facilities: event.target.checked }))}
          />
          所场
        </label>
      </div>
    </header>
  );
}

function Legend() {
  return (
    <div className="legend">
      <h3>
        <Layers size={16} />
        图例
      </h3>
      <span>
        <i style={{ background: lineColorByType["高速铁路"] }} />
        高速铁路
      </span>
      <span>
        <i style={{ background: railBaseColorByType.intercity }} />
        城际 / 快速铁路
      </span>
      <span>
        <i style={{ background: railBaseColorByType.conventional }} />
        普速铁路
      </span>
      <span>
        <i style={{ background: railBaseColorByType.connector }} />
        联络 / 专用线
      </span>
      <span>
        <b />
        车站 / 乘降所
      </span>
      <span>
        <em />
        存车场 / 动车所
      </span>
    </div>
  );
}

function SearchResults({ search, results, selection, onSelect }) {
  if (!search.trim() || selection) return null;

  return (
    <div className="search-results">
      <h3>搜索结果</h3>
      {results.length ? (
        results.slice(0, 8).map((feature) => (
          <button key={feature.id} type="button" onClick={() => onSelect(featureToSelection(feature), featureCenterLatLng(feature))}>
            {feature.properties.kind === "facility" ? <TrainFront size={15} /> : feature.geometry.type === "Point" ? <MapPin size={15} /> : <RailSymbol size={15} />}
            <span>{feature.business?.name || feature.properties.name}</span>
            <small>{feature.properties.kind === "facility" ? "存检信息" : feature.business ? "已接业务指标" : "OSM 底图"}</small>
          </button>
        ))
      ) : (
        <p>没有匹配的线路、车站或动车所</p>
      )}
    </div>
  );
}

function MapView({ adminBoundary, railBaseFeatures, businessFeatures, selection, setSelection }) {
  const mapRef = useRef(null);
  const railwayTileLayerRef = useRef(null);
  const adminBoundaryLayerRef = useRef(null);
  const railBaseLayerRef = useRef(null);
  const businessLayerRef = useRef(null);
  const popupRef = useRef(null);

  useEffect(() => {
    if (mapRef.current) return;
    const map = L.map("rail-map", {
      center: JIANGSU_CENTER,
      zoom: 8,
      minZoom: 6,
      maxZoom: 19,
      zoomControl: false,
      preferCanvas: true,
      renderer: L.canvas({ padding: 0.4 })
    });
    map.fitBounds(JIANGSU_BOUNDS);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    map.attributionControl.setPrefix("Leaflet");
    map.attributionControl.addAttribution("业务数据样例");

    railwayTileLayerRef.current = L.tileLayer("https://tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png", {
      attribution:
        '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>, Style: <a href="https://creativecommons.org/licenses/by-sa/2.0/">CC-BY-SA 2.0</a> <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a>',
      minZoom: 2,
      maxZoom: 19,
      tileSize: 256,
      opacity: 0.92,
      crossOrigin: false
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      railwayTileLayerRef.current = null;
      adminBoundaryLayerRef.current = null;
      railBaseLayerRef.current = null;
      businessLayerRef.current = null;
      popupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !adminBoundary) return;
    if (adminBoundaryLayerRef.current) {
      adminBoundaryLayerRef.current.remove();
      adminBoundaryLayerRef.current = null;
    }

    adminBoundaryLayerRef.current = L.geoJSON(adminBoundary, {
      interactive: false,
      style: {
        color: "#202020",
        weight: 1.6,
        opacity: 0.9,
        fillColor: "#ffffff",
        fillOpacity: 0.03,
        lineCap: "round",
        lineJoin: "round"
      }
    }).addTo(mapRef.current);
  }, [adminBoundary]);

  useEffect(() => {
    if (!mapRef.current) return;
    if (railBaseLayerRef.current) {
      railBaseLayerRef.current.remove();
      railBaseLayerRef.current = null;
    }

    const baseLineFeatures = railBaseFeatures.filter((feature) => feature.geometry.type !== "Point");

    railBaseLayerRef.current = L.geoJSON(
      { type: "FeatureCollection", features: baseLineFeatures },
      {
        style: railBaseStyle,
        interactive: false
      }
    ).addTo(mapRef.current);
    if (adminBoundaryLayerRef.current?.bringToFront) adminBoundaryLayerRef.current.bringToFront();

    if (adminBoundaryLayerRef.current?.bringToFront) adminBoundaryLayerRef.current.bringToFront();
    if (businessLayerRef.current?.bringToFront) businessLayerRef.current.bringToFront();
  }, [railBaseFeatures]);

  useEffect(() => {
    if (!mapRef.current) return;
    if (businessLayerRef.current) {
      businessLayerRef.current.remove();
      businessLayerRef.current = null;
    }

    businessLayerRef.current = L.geoJSON(
      { type: "FeatureCollection", features: businessFeatures },
      {
        pointToLayer(feature, latlng) {
          const selected = selection?.id === feature.id;
          if (feature.properties.kind === "facility") {
            if (selected) return L.marker(latlng, { icon: selectedFacilityMarkerIcon });
            return L.circleMarker(latlng, {
              radius: 4,
              color: "#ffffff",
              weight: 1.1,
              fillColor: "#355a91",
              fillOpacity: 0.9
            });
          }
          if (feature.business && feature.properties.kind === "station") {
            if (selected) return L.marker(latlng, { icon: selectedStationMarkerIcon });
            return L.circleMarker(latlng, {
              radius: 4,
              color: "#ffffff",
              weight: 1.1,
              fillColor: "#43aeca",
              fillOpacity: 0.9
            });
          }
          const hasBusiness = Boolean(feature.business);
          const important = priorityStationNames.has(feature.properties.name);
          return L.circleMarker(latlng, {
            radius: hasBusiness ? 4 : 3,
            color: "#ffffff",
            weight: 1,
            fillColor: hasBusiness || important ? "#111827" : "#667085",
            fillOpacity: hasBusiness || important ? 0.92 : 0.78
          });
        },
        style(feature) {
          return businessLineStyle(feature, selection, mapRef.current?.getZoom());
        },
        onEachFeature(feature, layer) {
          const name = feature.business?.name || feature.properties.name;
          const isSelectedPoint = selection?.id === feature.id && feature.geometry.type === "Point";
          const tooltipOptions = isSelectedPoint
            ? { permanent: true, direction: "top", offset: [0, -35], className: "business-object-label" }
            : { sticky: true };
          layer.bindTooltip(name, tooltipOptions);
          layer.on("click", (event) => setSelection(featureToSelection(feature), event.latlng));
          if (feature.properties.interactivePriority === "business" && layer.bringToFront) {
            layer.on("add", () => layer.bringToFront());
          }
          if (feature.properties.kind === "station" && feature.business && layer.setZIndexOffset) {
            layer.setZIndexOffset(1200);
          }
          if (feature.properties.kind === "facility" && layer.setZIndexOffset) {
            layer.setZIndexOffset(700);
          }
        }
      }
    ).addTo(mapRef.current);
    if (adminBoundaryLayerRef.current?.bringToFront) adminBoundaryLayerRef.current.bringToFront();
    if (businessLayerRef.current?.bringToFront) businessLayerRef.current.bringToFront();

    const refreshBusinessLineStyles = () => {
      businessLayerRef.current?.eachLayer((layer) => {
        if (layer.feature?.geometry?.type === "Point" || !layer.setStyle) return;
        layer.setStyle(businessLineStyle(layer.feature, selection, mapRef.current?.getZoom()));
      });
    };

    mapRef.current.on("zoomend", refreshBusinessLineStyles);
    return () => {
      mapRef.current?.off("zoomend", refreshBusinessLineStyles);
    };
  }, [businessFeatures, selection, setSelection]);

  useEffect(() => {
    if (!mapRef.current) return;

    if (popupRef.current) {
      popupRef.current.remove();
      popupRef.current = null;
    }

    if (!selection) return;
    if (selection.kind === "facility") {
      if (businessLayerRef.current) {
        businessLayerRef.current.eachLayer((layer) => {
          if (layer.feature?.id !== selection.id) return;
          if (layer.getLatLng) mapRef.current.setView(layer.getLatLng(), Math.max(mapRef.current.getZoom(), 17));
        });
      }
      return;
    }

    const popupPoint = selection.clickLatLng || selection.popupLatLng || selection.latlng;
    const section = selection.kind === "line" ? findNearestSection(popupPoint, selection.business?.sections) : null;
    if (popupPoint) {
      popupRef.current = L.popup({
        className: "operation-popup-shell",
        closeButton: false,
        autoPan: false,
        offset: [0, -8]
      })
        .setLatLng(popupPoint)
        .setContent(formatPopupContent(selection, section))
        .openOn(mapRef.current);
    }

    if (!businessLayerRef.current) return;
    businessLayerRef.current.eachLayer((layer) => {
      if (layer.feature?.id !== selection.id) return;
      if (layer.getBounds) mapRef.current.fitBounds(layer.getBounds(), { maxZoom: 11, padding: [60, 60] });
      if (layer.getLatLng) mapRef.current.setView(layer.getLatLng(), Math.max(mapRef.current.getZoom(), 17));
    });
  }, [selection]);

  return <div id="rail-map" className="map-surface" />;
}

function LoadingState({ message }) {
  return (
    <div className="loading-state">
      <RailSymbol size={32} />
      <p>{message}</p>
    </div>
  );
}

const navItems = [
  { id: "overview", label: "全省概览", icon: LayoutDashboard, permission: "overview" },
  { id: "map", label: "铁路一张图", icon: RailSymbol, permission: "map" },
  { id: "facilities", label: "铁路设施", icon: Building2, permission: "facilities" },
  { id: "operation", label: "列车运行分析", icon: Activity, permission: "operation" },
  { id: "lines", label: "重点线路运营", icon: TrendingUp, permission: "lines" },
  { id: "projects", label: "项目建设", icon: HardHat, permission: "projects" },
  { id: "service", label: "客货运输服务", icon: TrainFront, permission: "service" },
  { id: "enterprise", label: "企业发展", icon: Factory, permission: "enterprise" },
  { id: "safety", label: "安全质监", icon: ShieldCheck, permission: "safety" },
  { id: "environment", label: "环境治理", icon: Recycle, permission: "environment" },
  { id: "system", label: "系统管理", icon: Settings, permission: "system" }
];

const fallbackRoles = [
  { id: "admin", name: "管理员", permissions: navItems.map((item) => item.permission), canEdit: true, description: "查看全部页面，可模拟填报和权限配置。" },
  { id: "statistician", name: "统计填报员", permissions: ["overview", "map", "facilities", "operation", "lines", "projects", "service", "enterprise"], canEdit: true, description: "可见统计和填报相关入口，隐藏安全环保和系统配置。" },
  { id: "viewer", name: "只读查看员", permissions: ["overview", "map", "service"], canEdit: false, description: "只看驾驶舱、地图和查询结果。" }
];

function latestPeriod(records = []) {
  return [...records].sort((a, b) => String(b.period).localeCompare(String(a.period)))[0] || null;
}

function formatMetric(value, unit = "") {
  if (value === undefined || value === null || value === "") return "待接入";
  return `${value}${unit}`;
}

function yoyClass(value) {
  if (value === undefined || value === null || value === "") return "neutral";
  return Number(value) >= 0 ? "up" : "down";
}

function yoyText(value) {
  if (value === undefined || value === null || value === "") return "同比待接入";
  const number = Number(value);
  return `同比${number >= 0 ? "+" : ""}${number}%`;
}

function sumMetric(rows = [], key = "metricValue") {
  return rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
}

function chartMax(rows = [], key = "value") {
  return Math.max(...rows.map((row) => Number(row[key]) || 0), 1);
}

function getRoles(monitoring) {
  return monitoring?.roles?.length ? monitoring.roles : fallbackRoles;
}

function getRole(monitoring, roleId) {
  return getRoles(monitoring).find((role) => role.id === roleId) || getRoles(monitoring)[0];
}

function canAccess(role, item) {
  return role?.permissions?.includes(item.permission);
}

function AppFrame({ activeView, setActiveView, selectedPeriod, role, roles, setRoleId, children }) {
  const visibleNavItems = navItems.filter((item) => canAccess(role, item));

  return (
    <main className="platform-shell">
      <aside className="platform-sidebar">
        <div className="platform-brand">
          <RailSymbol size={28} />
          <div>
            <strong>江苏铁路</strong>
            <span>行业统计监管平台</span>
          </div>
        </div>
        <nav className="platform-nav" aria-label="平台导航">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <button className={activeView === item.id ? "active" : ""} key={item.id} type="button" onClick={() => setActiveView(item.id)}>
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="platform-side-note role-side-note">
          <span>演示角色</span>
          <select value={role.id} onChange={(event) => setRoleId(event.target.value)} aria-label="演示角色">
            {roles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <strong>{selectedPeriod || "待接入"}</strong>
        </div>
      </aside>
      <section className="platform-main">
        <header className="platform-topbar">
          <div>
            <h1>江苏省铁路行业统计与运行监测平台</h1>
            <p>全省设施、运行、项目、企业、安全、环保与权限综合监管</p>
          </div>
          <div className="topbar-status">
            <span>{role.name}</span>
            <strong>{selectedPeriod || "数据待接入"}</strong>
          </div>
        </header>
        {children}
      </section>
    </main>
  );
}

function MetricCard({ label, value, unit, yoy, cumulative, icon: Icon = Gauge }) {
  return (
    <article className="metric-card">
      <div className="metric-card-head"><span>{label}</span><Icon size={18} /></div>
      <strong>{formatMetric(value, unit)}</strong>
      <div className="metric-meta">
        <em className={yoyClass(yoy)}>{yoyText(yoy)}</em>
        <span>{cumulative ? `累计 ${cumulative}` : "累计待接入"}</span>
      </div>
    </article>
  );
}

function SimpleBarChart({ rows = [], valueLabel = "指标值", unit = "" }) {
  const max = chartMax(rows, "value");
  if (!rows.length) return <div className="empty-panel">{valueLabel}待接入</div>;

  return (
    <div className="bar-chart" aria-label={valueLabel}>
      {rows.map((row) => {
        const value = Number(row.value) || 0;
        return (
          <div className="bar-item" key={row.label}>
            <span>{row.label}</span>
            <div className="bar-track"><i style={{ width: `${Math.max(4, (value / max) * 100)}%` }} /></div>
            <strong>{value}{unit}</strong>
          </div>
        );
      })}
    </div>
  );
}

function MiniPie({ rows = [] }) {
  const total = rows.reduce((sum, row) => sum + (Number(row.value) || 0), 0) || 1;
  let offset = 0;
  const colors = ["#2f855a", "#43aeca", "#e0a21b", "#c0362c", "#6163b5"];
  const gradient = rows.map((row, index) => {
    const start = offset;
    offset += ((Number(row.value) || 0) / total) * 100;
    return `${colors[index % colors.length]} ${start}% ${offset}%`;
  }).join(", ");
  return (
    <div className="pie-summary">
      <div className="mini-pie" style={{ background: `conic-gradient(${gradient})` }} />
      <div className="pie-legend">
        {rows.map((row, index) => <span key={row.label}><i style={{ background: colors[index % colors.length] }} />{row.label} {row.value}%</span>)}
      </div>
    </div>
  );
}

function CityRankTable({ rows = [], onLocateCity }) {
  if (!rows.length) return <div className="empty-panel">城市统计待接入</div>;

  return (
    <div className="table-wrap">
      <table className="rank-table">
        <thead><tr><th>排名</th><th>城市</th><th>指标值</th><th>同比</th><th>地图</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.city}-${row.rank}`}>
              <td>{row.rank}</td>
              <td>{row.city}</td>
              <td>{formatMetric(row.metricValue, row.unit || "")}</td>
              <td className={yoyClass(row.yoyRate)}>{yoyText(row.yoyRate).replace("同比", "")}</td>
              <td><button className="table-action" type="button" onClick={() => onLocateCity(row.city)}>定位</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const provinceRailSketches = [
  "M30 12 C37 20 43 29 48 39 C53 48 61 57 72 69",
  "M57 12 C58 23 58 33 61 43 C64 52 68 59 73 69",
  "M38 25 C45 28 52 31 67 28",
  "M48 48 C55 50 63 52 73 50",
  "M48 48 C53 53 58 58 71 69"
];

const provinceBoundaryLines = [
  "M34 19 C40 22 44 27 47 33",
  "M48 33 C55 32 62 31 68 29",
  "M43 41 C50 43 55 43 62 42",
  "M48 49 C55 51 62 54 70 56",
  "M53 57 C58 62 63 66 70 70",
  "M42 25 C41 32 42 39 45 47",
  "M57 18 C57 28 58 37 61 46"
];

const cityLabelOffsets = {
  南京: { dx: -12, dy: 10, anchor: "end" },
  苏州: { dx: 8, dy: 10, anchor: "start" },
  无锡: { dx: 10, dy: -3, anchor: "start" },
  常州: { dx: -10, dy: 9, anchor: "end" },
  镇江: { dx: -10, dy: -3, anchor: "end" },
  扬州: { dx: -9, dy: -7, anchor: "end" },
  泰州: { dx: 8, dy: 2, anchor: "start" },
  南通: { dx: 10, dy: 7, anchor: "start" },
  盐城: { dx: 8, dy: -4, anchor: "start" },
  淮安: { dx: -9, dy: 5, anchor: "end" },
  宿迁: { dx: -8, dy: 6, anchor: "end" },
  徐州: { dx: -8, dy: -5, anchor: "end" },
  连云港: { dx: 8, dy: -5, anchor: "start" }
};

function collectGeoPoints(geometry, points = []) {
  if (!geometry?.coordinates) return points;
  const visit = (node) => {
    if (!Array.isArray(node)) return;
    if (typeof node[0] === "number" && typeof node[1] === "number") {
      points.push(node);
      return;
    }
    node.forEach(visit);
  };
  visit(geometry.coordinates);
  return points;
}

function ringToSvgPath(ring, bounds) {
  const [minLon, minLat, maxLon, maxLat] = bounds;
  const width = maxLon - minLon || 1;
  const height = maxLat - minLat || 1;
  return ring.map(([lon, lat], index) => {
    const x = 6 + ((lon - minLon) / width) * 88;
    const y = 94 - ((lat - minLat) / height) * 88;
    return `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(" ") + " Z";
}

function geometryToSvgPaths(geometry, bounds) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return geometry.coordinates.map((ring) => ringToSvgPath(ring, bounds));
  if (geometry.type === "MultiPolygon") return geometry.coordinates.flatMap((polygon) => polygon.map((ring) => ringToSvgPath(ring, bounds)));
  return [];
}

function getBoundaryBounds(features = []) {
  const points = features.flatMap((feature) => collectGeoPoints(feature.geometry, []));
  if (!points.length) return null;
  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

function boundaryCentroid(feature, bounds) {
  const points = collectGeoPoints(feature?.geometry, []);
  if (!points.length || !bounds) return null;
  const [minLon, minLat, maxLon, maxLat] = bounds;
  const lon = points.reduce((sum, [value]) => sum + value, 0) / points.length;
  const lat = points.reduce((sum, [, value]) => sum + value, 0) / points.length;
  return {
    x: 6 + ((lon - minLon) / ((maxLon - minLon) || 1)) * 88,
    y: 94 - ((lat - minLat) / ((maxLat - minLat) || 1)) * 88
  };
}

function ProvinceMapPanel({ cityRows = [], adminBoundary, onLocateCity }) {
  const maxPassenger = chartMax(cityRows, "passenger");
  const maxFreight = chartMax(cityRows, "freight");
  const cityFeatures = useMemo(() => adminBoundary?.features || [], [adminBoundary]);
  const boundaryBounds = useMemo(() => getBoundaryBounds(cityFeatures), [cityFeatures]);
  const cityPositionMap = useMemo(() => {
    const featurePositions = new Map(cityFeatures.map((feature) => {
      const name = (feature.properties?.name || "").replace(/市$/, "");
      return [name, boundaryCentroid(feature, boundaryBounds)];
    }));
    return new Map(cityRows.map((city) => {
      const centroid = featurePositions.get(city.city);
      return [city.city, centroid || { x: city.x, y: city.y }];
    }));
  }, [boundaryBounds, cityFeatures, cityRows]);
  const provinceCityPaths = useMemo(() => {
    if (!boundaryBounds) return [];
    return cityFeatures.flatMap((feature) => geometryToSvgPaths(feature.geometry, boundaryBounds).map((path, index) => ({
      id: `${feature.properties?.name || "city"}-${index}`,
      name: feature.properties?.name || "设区市",
      path
    })));
  }, [boundaryBounds, cityFeatures]);
  return (
    <section className="province-map-panel">
      <div className="province-map-head">
        <div><h3>江苏省 13 市铁路运输态势</h3><p>真实市级边界 + 客货运热力 + 双柱对比</p></div>
        <span>样例数据</span>
      </div>
      <div className="province-map-board">
        <svg className="jiangsu-province-map" viewBox="0 0 100 100" role="img" aria-label="江苏省十三个设区市铁路统计专题图" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="provinceFill" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0%" stopColor="#16d7ff" stopOpacity="0.42" />
              <stop offset="52%" stopColor="#1267d8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#1fc878" stopOpacity="0.2" />
            </linearGradient>
            <filter id="provinceGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <g className="province-map-stage" transform="translate(3 1) scale(0.95 0.97)">
            <path className="province-halo" d="M22 8 C34 3 50 4 63 10 C76 17 84 30 87 45 C91 62 82 78 68 88 C56 96 38 95 27 84 C14 72 12 54 16 38 C19 25 12 14 22 8 Z" />
            {provinceCityPaths.map((cityPath) => <path className="province-city-area" d={cityPath.path} key={cityPath.id} />)}
            <path className="yangtze-river" d="M19 60 C32 55 42 55 52 59 C65 64 75 63 87 58" />
            {provinceRailSketches.map((line) => <path className="province-rail-line" d={line} key={line} />)}
            {cityRows.map((city) => {
              const position = cityPositionMap.get(city.city) || city;
              const label = cityLabelOffsets[city.city] || { dx: 0, dy: 7, anchor: "middle" };
              const passengerHeight = Math.max(4, (city.passenger / maxPassenger) * 15);
              const freightHeight = Math.max(4, (city.freight / maxFreight) * 15);
              return (
                <g className="province-city-node" key={`city-${city.city}`} transform={`translate(${position.x} ${position.y})`} role="button" tabIndex="0" onClick={() => onLocateCity(city.city)}>
                  <circle className="city-heat" r={Math.max(3.8, Math.min(8.2, (Number(city.passenger) || 0) / maxPassenger * 8.2))} />
                  <circle className="city-core" r="1.15" />
                  <rect className="city-bar passenger" x="2.7" y={-passengerHeight} width="1.5" height={passengerHeight} rx="0.6" />
                  <rect className="city-bar freight" x="5" y={-freightHeight} width="1.5" height={freightHeight} rx="0.6" />
                  <line className="city-label-line" x1="0" y1="0" x2={label.dx * 0.72} y2={label.dy * 0.72} />
                  <text className="city-map-label" x={label.dx} y={label.dy} textAnchor={label.anchor || "middle"}>{city.city}</text>
                </g>
              );
            })}
          </g>
        </svg>
        <div className="province-map-caption">
          <strong>13市覆盖 100%</strong>
          <span>点击城市联动铁路一张图</span>
        </div>
      </div>
      <div className="map-legend-inline"><span><i className="passenger" />客运</span><span><i className="freight" />货运</span></div>
    </section>
  );
}

function HighlightStrip({ rows = [] }) {
  if (!rows.length) return null;
  return (
    <div className="highlight-strip">
      {rows.map((row) => (
        <button key={row.label} type="button">
          <span>{row.label}</span>
          <strong>{row.value}</strong>
          <em>{row.note}</em>
        </button>
      ))}
    </div>
  );
}

function ProjectStatusPanel({ rows = [] }) {
  const groups = ["规划", "拟建", "在建", "投运"].map((status) => ({
    status,
    rows: rows.filter((row) => row.category === status || row.status === status)
  }));
  return (
    <section className="analysis-panel project-status-panel">
      <h3>项目建设分类</h3>
      <div className="project-status-grid">
        {groups.map((group) => (
          <div key={group.status}>
            <strong>{group.status}</strong>
            <span>{group.rows.length}项</span>
          </div>
        ))}
      </div>
      <div className="project-progress-list">
        {rows.slice(0, 4).map((row) => (
          <span key={row.id || row.name}>
            <b>{row.name}</b>
            <i><em style={{ width: `${Math.max(4, row.progress || 0)}%` }} /></i>
            <small>{row.progress ?? "待接入"}%</small>
          </span>
        ))}
      </div>
    </section>
  );
}

function StatusSummaryPanel({ title, rows = [], valueKey, labelKey = "name", unit = "%" }) {
  return (
    <section className="analysis-panel status-summary-panel">
      <h3>{title}</h3>
      <div className="status-summary-list">
        {rows.slice(0, 4).map((row) => (
          <span key={row.id || row[labelKey]}>
            <b>{row[labelKey]}</b>
            <small>{row.status}</small>
            <em>{row[valueKey]}{unit}</em>
          </span>
        ))}
      </div>
    </section>
  );
}

function OverviewPage({ monitoring, businessData, adminBoundary, onOpenMap }) {
  const current = latestPeriod(monitoring?.periods || []);
  const indicators = current?.coreIndicators || {};
  const facility = monitoring?.facilityStats || {};
  const cityRailStats = monitoring?.cityRailStats || [];
  const passengerCities = monitoring?.passengerCityStats || [];
  const freightCities = monitoring?.freightCityStats || [];

  return (
    <section className="page-scroll dashboard-page">
      <div className="page-title-row">
        <div><h2>全省概览</h2><p>突出江苏省铁路行业统计特征，汇总设施规模、运输态势、排名对比和重点板块。</p></div>
        <button className="primary-command" type="button" onClick={() => onOpenMap()}><MapPin size={17} />打开铁路一张图</button>
      </div>
      <div className="overview-layout">
        <div className="overview-left-rail">
          <MetricCard label="铁路营业里程" value={facility.totalMileage} unit="公里" yoy={facility.totalMileageYoy} cumulative={`全国第${facility.nationalRank || "待接入"}`} icon={RailSymbol} />
          <MetricCard label="高铁里程" value={facility.highSpeedMileage} unit="公里" yoy={facility.highSpeedMileageYoy} cumulative={`占比${facility.highSpeedShare || "待接入"}%`} icon={TrendingUp} />
          <MetricCard label="电气化率" value={facility.electrificationRate} unit="%" yoy={facility.electrificationYoy} cumulative={`${facility.electrifiedMileage || "待接入"}公里`} icon={Gauge} />
          <HighlightStrip rows={(monitoring?.provinceHighlights || []).slice(0, 2)} />
        </div>
        <ProvinceMapPanel cityRows={cityRailStats} adminBoundary={adminBoundary} onLocateCity={onOpenMap} />
        <div className="overview-side-stack">
          <MetricCard label="旅客发送量" value={indicators.passengerDepartures?.value} unit="万人次" yoy={indicators.passengerDepartures?.yoyRate} cumulative={indicators.passengerDepartures?.cumulativeValue} icon={Activity} />
          <MetricCard label="货物发送量" value={indicators.freightVolume?.value} unit="万吨" yoy={indicators.freightVolume?.yoyRate} cumulative={indicators.freightVolume?.cumulativeValue} icon={PackageCheck} />
          <section className="analysis-panel"><h3>全省运输对比</h3><SimpleBarChart rows={monitoring?.transportComparison || []} unit="" valueLabel="运输对比" /></section>
          <section className="analysis-panel"><h3>全国排名与结构</h3><MiniPie rows={facility.lineTypeShare || []} /><div className="rank-callout">综合铁路规模 <strong>全国第{facility.nationalRank || "待接入"}</strong></div></section>
        </div>
      </div>

      <div className="dashboard-grid overview-followup-grid">
        <ProjectStatusPanel rows={monitoring?.constructionProjects || []} />
        <StatusSummaryPanel title="安全质监闭环" rows={monitoring?.safetyQualityStats || []} valueKey="rectificationRate" />
        <StatusSummaryPanel title="环境治理进度" rows={monitoring?.environmentReports || []} valueKey="processingRate" />
        <section className="analysis-panel"><h3>客运城市 TOP</h3><CityRankTable rows={passengerCities.slice(0, 5)} onLocateCity={onOpenMap} /></section>
        <section className="analysis-panel"><h3>货运城市 TOP</h3><CityRankTable rows={freightCities.slice(0, 5)} onLocateCity={onOpenMap} /></section>
      </div>
    </section>
  );
}

function FacilitiesPage({ monitoring, onOpenMap }) {
  const facility = monitoring?.facilityStats || {};
  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>铁路设施</h2><p>统计全省铁路营业里程、高铁里程、电气化里程、线路类型和市级分布。</p></div></div>
      <div className="metric-grid compact"><MetricCard label="营业里程" value={facility.totalMileage} unit="公里" yoy={facility.totalMileageYoy} cumulative={`全国第${facility.nationalRank || "待接入"}`} icon={RailSymbol} /><MetricCard label="高铁里程" value={facility.highSpeedMileage} unit="公里" yoy={facility.highSpeedMileageYoy} cumulative={`占比${facility.highSpeedShare || "待接入"}%`} icon={TrendingUp} /><MetricCard label="电气化里程" value={facility.electrifiedMileage} unit="公里" yoy={facility.electrificationYoy} cumulative={`${facility.electrificationRate || "待接入"}%`} icon={Gauge} /></div>
      <div className="dashboard-grid two-col"><section className="analysis-panel"><h3>线路类型占比</h3><MiniPie rows={facility.lineTypeShare || []} /></section><section className="analysis-panel"><h3>市级铁路里程</h3><SimpleBarChart rows={(monitoring?.cityRailStats || []).map((row) => ({ label: row.city, value: row.mileage }))} unit="km" valueLabel="市级铁路里程" /></section></div>
    </section>
  );
}

function OperationPage({ monitoring }) {
  const current = latestPeriod(monitoring?.periods || []);
  const indicators = current?.coreIndicators || {};
  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>列车运行分析</h2><p>跟踪日均开行、客货列车、能力利用率和月度趋势。</p></div></div>
      <div className="metric-grid compact"><MetricCard label="日均开行列车" value={indicators.dailyTrainPairs?.value} unit="对" yoy={indicators.dailyTrainPairs?.yoyRate} cumulative={indicators.dailyTrainPairs?.cumulativeValue} icon={TrainFront} /><MetricCard label="客运发送" value={indicators.passengerDepartures?.value} unit="万人次" yoy={indicators.passengerDepartures?.yoyRate} cumulative={indicators.passengerDepartures?.cumulativeValue} icon={Activity} /><MetricCard label="货运发送" value={indicators.freightVolume?.value} unit="万吨" yoy={indicators.freightVolume?.yoyRate} cumulative={indicators.freightVolume?.cumulativeValue} icon={PackageCheck} /></div>
      <div className="dashboard-grid two-col"><section className="analysis-panel"><h3>月度趋势</h3><SimpleBarChart rows={monitoring?.monthlyTrend || []} valueLabel="月度趋势" /></section><section className="analysis-panel"><h3>能力利用率 TOP</h3><SimpleBarChart rows={(monitoring?.lineOperationStats || []).map((row) => ({ label: row.lineName, value: row.capacityUtilization }))} unit="%" valueLabel="能力利用率" /></section></div>
    </section>
  );
}

function LinesPage({ monitoring, onOpenMap }) {
  const rows = monitoring?.lineOperationStats || [];
  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>重点线路运营</h2><p>聚焦京沪高铁、沪宁城际、沪宁沿江等重点线路运营指标和地图联动。</p></div></div>
      <div className="card-grid">{rows.map((line) => <article className="business-card" key={line.lineName}><h3>{line.lineName}</h3><p>{line.routeRange}</p><div className="business-card-metrics"><span>开行 {line.trainPairs}对</span><span>利用率 {line.capacityUtilization}%</span><span>排名 {line.rank}</span></div><button className="table-action" type="button" onClick={() => onOpenMap(line.lineName)}>地图定位</button></article>)}</div>
    </section>
  );
}

function ProjectsPage({ monitoring, onOpenMap }) {
  const rows = monitoring?.constructionProjects || [];
  return (
    <section className="page-scroll">
      <div className="page-title-row"><div><h2>项目建设</h2><p>按规划、拟建、在建、投运分类展示铁路项目建设进度、投资和责任单位。</p></div></div>
      <ProjectStatusPanel rows={rows} />
      <RecordTableSection rows={rows} columns={["项目", "类别", "状态", "进度", "边界建议", "责任单位"]} pick={(row) => [row.name, row.category || row.status, row.status, `${row.progress}%`, row.boundary || "待接入", row.owner]} onLocate={(row) => onOpenMap(row.name)} />
    </section>
  );
}

function EnterprisePage({ monitoring, onOpenMap }) {
  return <RecordTablePage title="企业发展" desc="铁路企业名录、年度经营指标和重点经营情况。" rows={monitoring?.enterpriseStats || []} columns={["企业", "类型", "营收", "客运", "货运"]} pick={(row) => [row.name, row.type, `${row.revenue}亿元`, `${row.passengerVolume}万人次`, `${row.freightVolume}万吨`]} onLocate={(row) => onOpenMap(row.city || row.name)} />;
}

function SafetyPage({ monitoring }) {
  const rows = monitoring?.safetyQualityStats || [];
  return (
    <section className="page-scroll">
      <div className="page-title-row"><div><h2>安全质监</h2><p>明确事故、隐患、质量监督、整改闭环等指标体系。</p></div></div>
      <div className="metric-grid compact"><MetricCard label="隐患总数" value={sumMetric(rows, "hiddenDangerCount")} unit="项" cumulative="13市上报" icon={ShieldCheck} /><MetricCard label="整改闭环率" value={Math.round(rows.reduce((sum, row) => sum + (row.rectificationRate || 0), 0) / Math.max(rows.length, 1))} unit="%" cumulative="样例均值" icon={ClipboardCheck} /><MetricCard label="高风险事项" value={rows.filter((row) => row.riskLevel === "高").length} unit="项" cumulative="跟踪督办" icon={Gauge} /></div>
      <RecordTableSection rows={rows} columns={["事项", "类型", "风险", "事故/隐患", "状态", "整改率"]} pick={(row) => [row.name, row.type, row.riskLevel, row.hiddenDangerCount ?? "待接入", row.status, `${row.rectificationRate}%`]} />
    </section>
  );
}

function EnvironmentPage({ monitoring }) {
  const rows = monitoring?.environmentReports || [];
  return (
    <section className="page-scroll">
      <div className="page-title-row"><div><h2>环境治理</h2><p>展示 13 市环保信息上报总数、处置进度、整改销号和治理类型。</p></div></div>
      <div className="metric-grid compact"><MetricCard label="上报总数" value={sumMetric(rows, "reportCount")} unit="件" cumulative="13市汇总" icon={Recycle} /><MetricCard label="平均处理率" value={Math.round(rows.reduce((sum, row) => sum + (row.processingRate || 0), 0) / Math.max(rows.length, 1))} unit="%" cumulative="样例均值" icon={ClipboardCheck} /><MetricCard label="已销号事项" value={rows.filter((row) => row.status === "已销号").length} unit="项" cumulative="闭环管理" icon={ShieldCheck} /></div>
      <RecordTableSection rows={rows} columns={["事项", "城市", "类型", "上报数", "状态", "处理率"]} pick={(row) => [row.name, row.city, row.type, row.reportCount ?? "待接入", row.status, `${row.processingRate}%`]} />
    </section>
  );
}

function RecordTablePage({ title, desc, rows = [], columns = [], pick, onLocate }) {
  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>{title}</h2><p>{desc}</p></div></div>
      <RecordTableSection title={`${title}台账`} rows={rows} columns={columns} pick={pick} onLocate={onLocate} />
    </section>
  );
}

function RecordTableSection({ title = "明细台账", rows = [], columns = [], pick, onLocate }) {
  return (
    <section className="analysis-panel"><h3>{title}</h3><div className="table-wrap"><table className="rank-table"><thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}{onLocate ? <th>地图</th> : null}</tr></thead><tbody>{rows.map((row) => <tr key={row.id || row.name}>{pick(row).map((value, index) => <td key={`${row.id || row.name}-${index}`}>{value ?? "待接入"}</td>)}{onLocate ? <td><button className="table-action" type="button" onClick={() => onLocate(row)}>定位</button></td> : null}</tr>)}</tbody></table></div></section>
  );
}

function ServicePage({ businessData, monitoring, onOpenMap }) {
  const busyLines = [...(businessData?.lines || [])].filter((line) => line.operationStats?.capacityUtilization || line.capacityUtilization).sort((a, b) => (b.operationStats?.capacityUtilization || b.capacityUtilization || 0) - (a.operationStats?.capacityUtilization || a.capacityUtilization || 0));
  const stationRows = businessData?.stations || [];
  const serviceReports = monitoring?.serviceReports || [];

  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>客货运输服务</h2><p>以月报更新为核心，监测客运、货运报表上报、汇集、查询和导出。</p></div><div className="command-group"><button type="button">模拟上报</button><button type="button">导出月报</button></div></div>
      <div className="metric-grid compact"><MetricCard label="本月上报报表" value={sumMetric(serviceReports, "reportCount")} unit="张" cumulative="客货运合计" icon={ClipboardCheck} /><MetricCard label="数据完整率" value={Math.round(serviceReports.reduce((sum, row) => sum + (row.completeness || 0), 0) / Math.max(serviceReports.length, 1))} unit="%" cumulative="月报质检" icon={Gauge} /><MetricCard label="待核验事项" value={sumMetric(serviceReports, "pendingCount")} unit="项" cumulative="差异校核" icon={Search} /></div>
      <div className="dashboard-grid two-col"><section className="analysis-panel"><h3>线路能力利用率</h3><div className="service-list">{busyLines.slice(0, 6).map((line) => <button key={line.id} type="button" onClick={() => onOpenMap(line.displayName || line.name)}><span>{line.displayName || line.name}</span><CapacityBar value={line.operationStats?.capacityUtilization || line.capacityUtilization || 0} /></button>)}</div></section><section className="analysis-panel"><h3>月报上报监测</h3><div className="table-wrap"><table className="rank-table"><thead><tr><th>报表</th><th>类型</th><th>上报数</th><th>完整率</th><th>待核验</th></tr></thead><tbody>{serviceReports.map((row) => <tr key={row.id || row.name}><td>{row.name}</td><td>{row.type}</td><td>{row.reportCount}</td><td>{row.completeness}%</td><td>{row.pendingCount}</td></tr>)}</tbody></table></div></section><section className="analysis-panel"><h3>重点站开行</h3><div className="table-wrap"><table className="rank-table"><thead><tr><th>站点</th><th>总趟数</th><th>上行</th><th>下行</th></tr></thead><tbody>{stationRows.map((station) => <tr key={station.id}><td>{station.name}</td><td>{station.operationStats?.totalTrainCount ?? "待接入"}</td><td>{station.operationStats?.upTrainCount ?? "待接入"}</td><td>{station.operationStats?.downTrainCount ?? "待接入"}</td></tr>)}</tbody></table></div></section></div>
    </section>
  );
}

function SystemPage({ monitoring, role, roles, setRoleId }) {
  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>系统管理</h2><p>前端演示登录和权限差异，不接入真实后端鉴权。</p></div></div>
      <div className="dashboard-grid two-col"><section className="analysis-panel"><h3>角色切换</h3><div className="role-card-list">{roles.map((item) => <button className={role.id === item.id ? "active" : ""} key={item.id} type="button" onClick={() => setRoleId(item.id)}><Users size={18} /><span>{item.name}</span><small>{item.description}</small></button>)}</div></section><section className="analysis-panel"><h3>权限清单</h3><div className="permission-grid">{navItems.map((item) => <span className={role.permissions.includes(item.permission) ? "enabled" : "disabled"} key={item.id}>{item.label}</span>)}</div><div className="permission-note"><ClipboardCheck size={18} />当前角色{role.canEdit ? "可模拟数据录入" : "仅可查看查询"}</div></section></div>
    </section>
  );
}

function DataPage({ monitoring, businessData }) {
  const current = latestPeriod(monitoring?.periods || []);
  return (
    <section className="page-scroll"><div className="page-title-row"><div><h2>数据管理</h2><p>当前一期采用本地 JSON 与 Excel 导入，适合离线演示和手动月报更新。</p></div></div>
      <div className="dashboard-grid two-col"><section className="analysis-panel"><h3>数据文件</h3><div className="data-file-list"><span><strong>统计监管</strong> public/data/jiangsu-monitoring-data.json</span><span><strong>地图业务</strong> public/data/jiangsu-business-data.json</span><span><strong>Excel模板</strong> public/data/business-data-template.xlsx</span></div></section><section className="analysis-panel"><h3>当前接入概况</h3><div className="object-summary data-summary"><button type="button">期别 <strong>{current?.period || "待接入"}</strong></button><button type="button">监管板块 <strong>8</strong></button><button type="button">业务对象 <strong>{(businessData?.lines?.length || 0) + (businessData?.stations?.length || 0) + (businessData?.facilities?.length || 0)}</strong></button></div></section></div>
      <section className="analysis-panel full-note"><h3>更新方式</h3><p>生成模板：npm run business:template；导入预览：npm run import:business:dry -- public\data\business-data-template.xlsx；正式导入：npm run import:business -- public\data\business-data-template.xlsx。</p></section>
    </section>
  );
}

function RailMapPage({ railData, businessData, adminBoundary, initialSearch = "" }) {
  const [filters, setFilters] = useState({ lines: true, stations: true, facilities: true });
  const [search, setSearch] = useState(initialSearch);
  const [selection, setSelection] = useState(null);

  useEffect(() => { if (initialSearch) { setSearch(initialSearch); setSelection(null); } }, [initialSearch]);

  const handleSelection = (nextSelection, popupLatLng = null) => { setSearch(""); setSelection(popupLatLng ? { ...nextSelection, popupLatLng } : nextSelection); };
  const stats = useMemo(() => { const features = railData?.features || []; return { lines: features.filter((feature) => feature.geometry.type !== "Point").length, stations: features.filter((feature) => feature.geometry.type === "Point").length, business: (businessData?.lines?.length || 0) + (businessData?.stations?.length || 0) + (businessData?.facilities?.length || 0) }; }, [railData, businessData]);
  const enrichedFeatures = useMemo(() => { if (!railData || !businessData) return []; const railwayFeatures = railData.features.filter(isRailBaseFeature).map((feature) => enrichFeature(feature, businessData)); const businessStationFeatures = (businessData.stations || []).filter((station) => station.coord).map((station) => enrichFeature(stationToFeature(station), businessData)); const facilityFeatures = (businessData.facilities || []).map((facility) => enrichFeature(facilityToFeature(facility), businessData)); return [...railwayFeatures, ...businessStationFeatures, ...facilityFeatures]; }, [railData, businessData]);
  const railBaseFeatures = useMemo(() => (railData ? railData.features.filter(isRailBaseFeature) : []), [railData]);
  const businessFeatures = useMemo(() => { const query = normalizeName(search); return enrichedFeatures.filter((feature) => { const kind = businessFeatureKind(feature); const isStation = kind === "station"; const isFacility = kind === "facility"; if (isFacility && !filters.facilities) return false; if (isStation && !filters.stations) return false; if (kind === "line" && !filters.lines) return false; if (!query) return true; const haystack = normalizeName(`${feature.properties.name} ${feature.properties.facilityType || ""} ${feature.business?.name || ""} ${feature.business?.city || ""} ${feature.business?.district || ""}`); return haystack.includes(query); }); }, [enrichedFeatures, filters, search]);
  const searchResults = useMemo(() => { if (!search.trim()) return []; return [...businessFeatures].sort((a, b) => Number(Boolean(b.business)) - Number(Boolean(a.business))); }, [search, businessFeatures]);
  const resolveLine = (name) => findBusinessByName(businessData?.lines || [], name);
  const resolveLinkedSelection = (kind, name) => { const isStation = kind === "station"; const features = enrichedFeatures.filter((feature) => (feature.geometry.type === "Point") === isStation); const featureMatch = findBestMatch(features, name, (feature) => [feature.properties.name, ...nameCandidates(feature.business)]); if (featureMatch) return featureToSelection(featureMatch); const business = isStation ? findBusinessByName(businessData?.stations || [], name) : findBusinessByName(businessData?.lines || [], name); return businessToSelection(kind, business, name); };
  const handleLinkedNavigate = (kind, name) => { setFilters((current) => ({ ...current, lines: kind === "line" ? true : current.lines, stations: kind === "station" ? true : current.stations, facilities: kind === "facility" ? true : current.facilities })); setSearch(""); handleSelection(resolveLinkedSelection(kind, name)); };

  return (
    <section className="rail-map-page"><Toolbar filters={filters} setFilters={setFilters} search={search} setSearch={setSearch} stats={stats} /><section className="workspace"><MapView adminBoundary={adminBoundary} railBaseFeatures={railBaseFeatures} businessFeatures={businessFeatures} selection={selection} setSelection={handleSelection} /><SearchResults search={search} results={searchResults} selection={selection} onSelect={handleSelection} /><button className="collapse-hint" type="button" aria-label="返回江苏全图" onClick={() => setSelection(null)}><ChevronLeft size={18} /></button><Legend /><DetailPanel selection={selection} onClose={() => setSelection(null)} onNavigate={handleLinkedNavigate} resolveLine={resolveLine} /></section></section>
  );
}

function App() {
  const [railData, setRailData] = useState(null);
  const [businessData, setBusinessData] = useState(null);
  const [monitoringData, setMonitoringData] = useState(null);
  const [adminBoundary, setAdminBoundary] = useState(null);
  const [error, setError] = useState("");
  const [activeView, setActiveView] = useState("overview");
  const [mapSearch, setMapSearch] = useState("");
  const [roleId, setRoleId] = useState("admin");

  useEffect(() => {
    Promise.all([
      loadJson("/data/jiangsu-railways.geojson"),
      loadJson("/data/jiangsu-business-data.json"),
      loadJson("/data/jiangsu-admin-boundary.geojson"),
      loadJson("/data/jiangsu-monitoring-data.json").catch(() => ({ periods: [], passengerCityStats: [], freightCityStats: [], monthlyTrend: [] }))
    ]).then(([railways, business, boundary, monitoring]) => { setRailData(railways); setBusinessData(business); setAdminBoundary(boundary); setMonitoringData(monitoring); }).catch((loadError) => setError(loadError.message));
  }, []);

  const selectedPeriod = latestPeriod(monitoringData?.periods || [])?.period;
  const roles = getRoles(monitoringData);
  const role = getRole(monitoringData, roleId);
  const openMap = (query = "") => { setMapSearch(typeof query === "string" ? query : ""); setActiveView("map"); };

  useEffect(() => {
    const item = navItems.find((navItem) => navItem.id === activeView);
    if (item && role && !canAccess(role, item)) {
      setActiveView("overview");
    }
  }, [activeView, role]);

  if (error) return <main className="platform-shell"><LoadingState message={`数据加载失败：${error}。请检查 public/data 下的 JSON 数据文件。`} /></main>;
  if (!railData || !businessData || !adminBoundary || !monitoringData) return <main className="platform-shell"><LoadingState message="正在加载江苏铁路统计与地图数据" /></main>;

  const pages = {
    overview: <OverviewPage monitoring={monitoringData} businessData={businessData} adminBoundary={adminBoundary} onOpenMap={openMap} />,
    map: <RailMapPage railData={railData} businessData={businessData} adminBoundary={adminBoundary} initialSearch={mapSearch} />,
    facilities: <FacilitiesPage monitoring={monitoringData} onOpenMap={openMap} />,
    operation: <OperationPage monitoring={monitoringData} />,
    lines: <LinesPage monitoring={monitoringData} onOpenMap={openMap} />,
    projects: <ProjectsPage monitoring={monitoringData} onOpenMap={openMap} />,
    service: <ServicePage businessData={businessData} monitoring={monitoringData} onOpenMap={openMap} />,
    enterprise: <EnterprisePage monitoring={monitoringData} onOpenMap={openMap} />,
    safety: <SafetyPage monitoring={monitoringData} />,
    environment: <EnvironmentPage monitoring={monitoringData} />,
    system: <SystemPage monitoring={monitoringData} role={role} roles={roles} setRoleId={setRoleId} />,
    data: <DataPage monitoring={monitoringData} businessData={businessData} />
  };

  return <AppFrame activeView={activeView} setActiveView={setActiveView} selectedPeriod={selectedPeriod} role={role} roles={roles} setRoleId={setRoleId}>{pages[activeView] || pages.overview}</AppFrame>;
}

createRoot(document.getElementById("root")).render(<App />);
