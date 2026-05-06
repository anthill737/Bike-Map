import https from 'https';
const south = 41.83, west = -87.68, north = 41.93, east = -87.58;
const bbox = `${south},${west},${north},${east}`;
const query = `[out:json][timeout:25];(node["amenity"="toilets"](${bbox});node["amenity"="drinking_water"](${bbox}););out center;`;
const body = 'data=' + encodeURIComponent(query);
const opts = {
  hostname: 'overpass-api.de', path: '/api/interpreter', method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
    'Content-Length': Buffer.byteLength(body),
    'Accept': '*/*',
    'User-Agent': 'Mozilla/5.0 BikeMap/1.0',
  },
};
const req = https.request(opts, (res) => {
  let raw = '';
  res.on('data', c => raw += c);
  res.on('end', () => {
    try {
      const data = JSON.parse(raw);
      console.log('HTTP status:', res.statusCode);
      console.log('elements count:', data.elements?.length ?? 'N/A');
      if (data.elements?.length > 0) console.log('first:', JSON.stringify(data.elements[0]).slice(0,200));
    } catch(e) { console.log('HTTP status:', res.statusCode, '| parse error:', raw.slice(0,300)); }
  });
});
req.on('error', e => console.error('request error:', e.message));
req.end(body);
