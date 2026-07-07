import { mkdir, writeFile } from "node:fs/promises";

const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.osm.ch/api/interpreter"
];
const QUERY = `
[out:json][timeout:180];
relation["boundary"="administrative"]["admin_level"="4"]["name"="江苏省"];
map_to_area->.searchArea;
(
  way["railway"="rail"](area.searchArea);
  node["railway"="station"](area.searchArea);
  node["railway"="halt"](area.searchArea);
);
out tags geom;
`;

const target = new URL("../public/data/jiangsu-railways.geojson", import.meta.url);

function lineFeature(element) {
  if (["yard", "siding", "crossover", "spur"].includes(element.tags?.service)) return null;
  if (["subway", "light_rail", "tram", "monorail"].includes(element.tags?.usage)) return null;
  if (element.tags?.monorail || element.tags?.subway || element.tags?.tram) return null;

  const coords = (element.geometry || [])
    .filter((point) => Number.isFinite(point.lon) && Number.isFinite(point.lat))
    .map((point) => [point.lon, point.lat]);

  if (coords.length < 2) return null;

  return {
    type: "Feature",
    id: `osm-way-${element.id}`,
    properties: {
      osmId: element.id,
      kind: "railway",
      name: element.tags?.name || element.tags?.["name:zh"] || "未命名线路",
      railway: element.tags?.railway || "",
      usage: element.tags?.usage || "",
      service: element.tags?.service || "",
      operator: element.tags?.operator || "",
      gauge: element.tags?.gauge || "",
      electrified: element.tags?.electrified || "",
      maxspeed: element.tags?.maxspeed || "",
      source: "OpenStreetMap"
    },
    geometry: {
      type: "LineString",
      coordinates: coords
    }
  };
}

function stationFeature(element) {
  const operator = element.tags?.operator || element.tags?.network || "";
  if (["subway", "light_rail", "tram", "monorail"].includes(element.tags?.station)) return null;
  if (element.tags?.subway || element.tags?.tram || element.tags?.light_rail || /地铁|轨道交通|Metro/i.test(operator)) {
    return null;
  }

  const lon = element.lon ?? element.center?.lon;
  const lat = element.lat ?? element.center?.lat;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;

  return {
    type: "Feature",
    id: `osm-${element.type}-${element.id}`,
    properties: {
      osmId: element.id,
      kind: "station",
      name: element.tags?.name || element.tags?.["name:zh"] || "未命名站点",
      railway: element.tags?.railway || "",
      train: element.tags?.train || "",
      usage: element.tags?.usage || "",
      publicTransport: element.tags?.public_transport || "",
      operator,
      source: "OpenStreetMap"
    },
    geometry: {
      type: "Point",
      coordinates: [lon, lat]
    }
  };
}

async function main() {
  console.log("Fetching Jiangsu railway data from OpenStreetMap Overpass API...");
  let response;
  let lastError = "";
  for (const url of OVERPASS_URLS) {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
        "accept": "application/json",
        "user-agent": "jiangsu-rail-digital-twin-prototype/0.1 (local development)"
      },
      body: new URLSearchParams({ data: QUERY })
    });
    if (response.ok) break;
    lastError = `${url}: ${response.status} ${response.statusText}\n${(await response.text()).slice(0, 1200)}`;
  }

  if (!response.ok) {
    throw new Error(`Overpass request failed:\n${lastError}`);
  }

  const data = await response.json();
  const features = data.elements
    .map((element) => {
      if (element.type === "way" && element.tags?.railway === "rail") return lineFeature(element);
      if (["node", "way"].includes(element.type) && ["station", "halt"].includes(element.tags?.railway)) {
        return stationFeature(element);
      }
      return null;
    })
    .filter(Boolean);

  const collection = {
    type: "FeatureCollection",
    name: "OpenStreetMap 江苏铁路线路与车站",
    generatedAt: new Date().toISOString(),
    license: "OpenStreetMap contributors, ODbL",
    features
  };

  await mkdir(new URL("../public/data/", import.meta.url), { recursive: true });
  await writeFile(target, `${JSON.stringify(collection, null, 2)}\n`, "utf8");

  const lineCount = features.filter((feature) => feature.geometry.type !== "Point").length;
  const stationCount = features.filter((feature) => feature.geometry.type === "Point").length;
  console.log(`Wrote ${lineCount} line features and ${stationCount} station features to ${target.pathname}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
