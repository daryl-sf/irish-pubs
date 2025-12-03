const axios = require("axios");
const fs = require("fs-extra");

function geojsonToOverpassPoly(geometry) {
  if (geometry.type === "Polygon") {
    return geometry.coordinates[0]
      .map(([lon, lat]) => `${lat} ${lon}`)
      .join(" ");
  }

  if (geometry.type === "MultiPolygon") {
    const polygon = geometry.coordinates[0];
    return polygon[0]
      .map(([lon, lat]) => `${lat} ${lon}`)
      .join(" ");
  }

  throw new Error("Unsupported geometry type");
}

function buildOverpassQuery(poly) {
  return `
[out:json][timeout:120];
(
  node["amenity"="pub"](poly:"${poly}");
  node["amenity"="bar"](poly:"${poly}");
  node["amenity"="restaurant"](poly:"${poly}");
  way["amenity"="pub"](poly:"${poly}");
  way["amenity"="bar"](poly:"${poly}");
  way["amenity"="restaurant"](poly:"${poly}");
  relation["amenity"="pub"](poly:"${poly}");
  relation["amenity"="bar"](poly:"${poly}");
  relation["amenity"="restaurant"](poly:"${poly}");
);
out body;
`;
}

async function queryCounty(countyFeature, retries = 4, delay = 2000) {
  const poly = geojsonToOverpassPoly(countyFeature.geometry);
  const query = buildOverpassQuery(poly);

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await axios.post(
        "https://overpass-api.de/api/interpreter",
        query,
        { headers: { "Content-Type": "text/plain" } }
      );
      return response.data.elements.map(el => ({
        name: el.tags?.name,
        lat: el.lat,
        lon: el.lon,
        type: el.tags?.amenity,
        county: countyFeature.properties.name
      })).filter(v => v.name && v.lat && v.lon);
    } catch (err) {
      console.warn(
        `Attempt ${attempt} failed for ${countyFeature.properties.name}: ${err.message}`
      );

      if (attempt < retries) {
        const wait = delay * attempt;
        console.log(`Retrying in ${wait}ms...`);
        await new Promise(res => setTimeout(res, wait));
      } else {
        console.error(`All ${retries} attempts failed for ${countyFeature.properties.name}`);
        return [];
      }
    }
  }
}

function toCSV(venues) {
  const header = "name,lat,lon,county,type";
  const rows = venues.map(v =>
    `"${v.name.replace(/"/g, '""')}",${v.lat},${v.lon},"${v.county}","${v.type}"`
  );
  return [header, ...rows].join("\n");
}

function prettyPrintStats(stats) {
  console.log("Venue counts by county:");
  for (const [county, count] of Object.entries(stats)) {
    console.log(`${county}: ${count}`);
  }
}

async function run() {
  const counties = await fs.readJson("./ie.json");
  let allVenues = [];
  const stats = {};

  for (const county of counties.features) {
    console.log(`Querying ${county.properties.name}`);
    const venues = await queryCounty(county);
    stats[county.properties.name] = venues.length;
    console.log(`Found ${venues.length} venues in ${county.properties.name}\n\n`);
    allVenues = allVenues.concat(venues);
  }

  prettyPrintStats(stats);

  await fs.writeJson("./venues.json", allVenues, { spaces: 2 });
  console.log(`Saved ${allVenues.length} venues`);

  const csvData = toCSV(allVenues);
  await fs.writeFile("./venues.csv", csvData);
  console.log(`Saved ${allVenues.length} venues to venues.csv`);
}

run().catch(err => console.error(err));
