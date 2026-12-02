// Pure Geo / Google Maps / Polygon Helpers (js/domain/gisHelpers.js)
function getDistanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}


function openFieldInGoogleMaps(fieldId) {
  const f = fieldsData.find(item => item.id === fieldId) || fieldsData[0];
  if (!f) return;
  const lat = Number(f.lat) || 37.9161;
  const lng = Number(f.lng) || 139.0364;
  const url = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  window.open(url, '_blank', 'noopener');
}

function openSelectedFieldsInGoogleMaps() {
  const sel = fieldsData.filter(f => selectedFieldIds.includes(f.id));
  if (sel.length === 0) return;
  if (sel.length === 1) {
    openFieldInGoogleMaps(sel[0].id);
    return;
  }
  const coordsPath = sel.map(f => `${Number(f.lat) || 37.9161},${Number(f.lng) || 139.0364}`).join('/');
  const url = `https://www.google.com/maps/dir/${coordsPath}`;
  window.open(url, '_blank', 'noopener');
}

function getFieldPolygonLatLngs_(f) {
  if (Array.isArray(f.polygonCoords) && f.polygonCoords.length >= 3) {
    return f.polygonCoords.map(pt => [Number(pt[1]), Number(pt[0])]);
  }
  const lat = Number(f.lat) || 37.9161;
  const lng = Number(f.lng) || 139.0364;
  const sideM = Math.sqrt(Math.max(5, Number(f.area) || 20) * 100);
  const dLat = (sideM / 2) / 111320;
  const dLng = (sideM / 2) / (111320 * Math.cos((lat * Math.PI) / 180));
  return [
    [lat - dLat * 0.85, lng - dLng * 1.15],
    [lat - dLat * 0.85, lng + dLng * 1.15],
    [lat + dLat * 0.85, lng + dLng * 1.15],
    [lat + dLat * 0.85, lng - dLng * 1.15]
  ];
}

