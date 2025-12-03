const fs = require("fs-extra");
const csv = require("csv-parser");
const createCsvWriter = require("csv-writer").createObjectCsvWriter;
const axios = require("axios");

async function readCSV(filePath) {
  return new Promise((resolve, reject) => {
    const results = [];
    fs.createReadStream(filePath)
      .pipe(csv())
      .on("data", row => results.push(row))
      .on("end", () => resolve(results))
      .on("error", err => reject(err));
  });
}

async function reverseGeocode(lat, lon, retries = 3, delay = 2000) {
  // const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&addressdetails=1`;
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&layer=address`;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await axios.get(url, {
        headers: { "User-Agent": "IrelandVenues/1.0 (darylfindlay@gmail.com)" }
      });
      return res.data;
    } catch (err) {
      console.warn(`Attempt ${attempt} failed for ${lat},${lon}: ${err.message}`);
      if (attempt < retries) {
        await new Promise(res => setTimeout(res, delay * attempt));
      } else {
        console.error(`All retries failed for ${lat},${lon}`);
        return null;
      }
    }
  }
}

async function enrichCSV() {
  const rows = await readCSV("./venues.csv");
  const enriched = [];

  for (const row of rows) {
    console.log(`Reverse geocoding ${row.name}...`);
    const data = await reverseGeocode(row.lat, row.lon);

    enriched.push({
      ...row,
      display_name: data?.display_name || "",
      city: data?.address?.city || data?.address?.town || data?.address?.village || "",
      road: data?.address?.road || "",
      postcode: data?.address?.postcode || "",
      county: data?.address?.county || ""
    });
    console.log(`Enriched: ${row.name} -> ${data?.display_name || "N/A"}`);
    console.log(enriched.length + " of " + rows.length + " processed.");
    
    await new Promise(res => setTimeout(res, 1100));
  }

  const csvWriter = createCsvWriter({
    path: "./venues_enriched.csv",
    header: [
      { id: "name", title: "name" },
      { id: "lat", title: "lat" },
      { id: "lon", title: "lon" },
      { id: "county", title: "county" },
      { id: "type", title: "type" },
      { id: "display_name", title: "display_name" },
      { id: "city", title: "city" },
      { id: "road", title: "road" },
      { id: "postcode", title: "postcode" },
      { id: "county", title: "county" }
    ]
  });

  await csvWriter.writeRecords(enriched);
  console.log(`Saved enriched data to venues_enriched.csv`);
}

enrichCSV();
