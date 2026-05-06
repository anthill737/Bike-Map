// Test alternative Overpass endpoints
import https from 'https';
const south = 41.83, west = -87.68, north = 41.93, east = -87.58;
const bbox = `${south},${west},${north},${east}`;
const query = `[out:json][timeout:25];(node["amenity"="toilets"](${bbox}););out center;`;
const body = 'data=' + encodeURIComponent(query);

async function testEndpoint(hostname, path) {
  return new Promise((resolve) => {
    const opts = {
      hostname, path, method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        'Accept': 'application/json, */*',
      },
    };
    const req = https.request(opts, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        try {
          const data = JSON.parse(raw);
          resolve({ host: hostname, status: res.statusCode, count: data.elements?.length ?? 0 });
        } catch(e) {
          resolve({ host: hostname, status: res.statusCode, error: raw.slice(0, 100) });
        }
      });
    });
    req.on('error', e => resolve({ host: hostname, error: e.message }));
    req.end(body);
  });
}

const results = await Promise.all([
  testEndpoint('overpass-api.de', '/api/interpreter'),
  testEndpoint('overpass.kumi.systems', '/api/interpreter'),
  testEndpoint('overpass.openstreetmap.fr', '/api/interpreter'),
]);
results.forEach(r => console.log(JSON.stringify(r)));
