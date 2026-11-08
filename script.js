"use strict";
const TYPES = {
  "Flood / Waterlogging": "🌊",
  "Medical Emergency": "🚑",
  "Road Collapse / Blockage": "🚧",
  "Fire / Power Hazard": "🔥",
  "Structural Damage": "🏚️"
};
const KEY = "geosos_hazards_v2";
const MIN = 60000;
const RANK = { Critical: 0, High: 1, Medium: 2 };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const t0 = Date.now();
const DEFAULTS = [
  { id: 101, type: "Flood / Waterlogging", severity: "Critical", lat: 26.8467, lng: 80.9462, desc: "Severe waterlogging near main arterial underpass. Vehicles stranded.", ts: t0 - 10 * MIN, confirms: 4 },
  { id: 102, type: "Road Collapse / Blockage", severity: "High", lat: 31.2536, lng: 75.7037, desc: "Highway lane blocked by construction debris and surface caving.", ts: t0 - 25 * MIN, confirms: 2 },
  { id: 103, type: "Fire / Power Hazard", severity: "Medium", lat: 28.6139, lng: 77.209, desc: "Live transformer sparking near Sector 4 junction. Area cordoned off.", ts: t0 - 60 * MIN, confirms: 1 }
];

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem("geosos_hazards"));
    if (Array.isArray(raw)) return raw.map((h) => ({ confirms: 0, ...h, ts: h.ts || Date.now() }));
  } catch (_) {}
  return DEFAULTS;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(hazards)); } catch (_) { toast("Storage is full or blocked. Changes won't persist."); }
}

let hazards = load();
let me = null, tempMarker = null, meLayer = null;
const markers = {};
const confirmed = new Set(JSON.parse(localStorage.getItem("geosos_confirmed") || "[]"));
const view = { sev: "all", q: "", sort: "newest" };

/* ---------- helpers ---------- */
function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - ts) / MIN));
  if (m < 1) return "Just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  return h < 24 ? h + " hr ago" : Math.round(h / 24) + " d ago";
}
function km(a, b) {
  const r = (x) => (x * Math.PI) / 180, R = 6371;
  const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function dist(h) { return me ? km(me, h) : Infinity; }
function fmtDist(h) { if (!me) return ""; const d = dist(h); return d < 1 ? Math.round(d * 1000) + " m away" : d.toFixed(1) + " km away"; }

let toastTimer;
function toast(msg, action) {
  const el = $("toast");
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement("button");
    b.textContent = action.label;
    b.onclick = () => { action.run(); el.classList.remove("show"); };
    el.appendChild(b);
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), action ? 6000 : 3500);
}

/* ---------- map ---------- */
const map = L.map("map").setView([28.6139, 77.209], 5);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 }).addTo(map);
const layer = L.layerGroup().addTo(map);

function pin(h) {
  return L.divIcon({
    className: "",
    html: `<div class="custom-pin pin-${h.severity.toLowerCase()}">${TYPES[h.type] || "⚠️"}</div>`,
    iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14]
  });
}
function popup(h) {
  return `<strong class="pop-title">${esc(h.type)} · ${esc(h.severity)}</strong>
    <p class="pop-desc">${esc(h.desc)}</p>
    <small>${h.lat.toFixed(4)}, ${h.lng.toFixed(4)} · ${ago(h.ts)}${me ? " · " + fmtDist(h) : ""}</small><br>
    <a class="pop-link" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}">Get directions</a>`;
}

/* ---------- render ---------- */
const sorters = {
  newest: (a, b) => b.ts - a.ts,
  severity: (a, b) => RANK[a.severity] - RANK[b.severity] || b.ts - a.ts,
  nearest: (a, b) => dist(a) - dist(b)
};

function render() {
  const feed = $("hazardFeed");
  const q = view.q.toLowerCase();
  const list = hazards
    .filter((h) => (view.sev === "all" || h.severity === view.sev) && (!q || (h.type + " " + h.desc).toLowerCase().includes(q)))
    .sort(sorters[view.sort]);

  layer.clearLayers();
  Object.keys(markers).forEach((k) => delete markers[k]);
  feed.innerHTML = list.length ? "" : `<p class="empty">${hazards.length ? "No incidents match these filters." : "No active incidents. Use the Report tab if you see one."}</p>`;

  list.forEach((h) => {
    markers[h.id] = L.marker([h.lat, h.lng], { icon: pin(h), title: h.type }).bindPopup(() => popup(h)).addTo(layer);
    if (h.severity === "Critical") L.circle([h.lat, h.lng], { radius: 500, color: "#ff3b3b", weight: 1, fillOpacity: 0.12, interactive: false }).addTo(layer);

    const done = confirmed.has(h.id);
    const card = document.createElement("div");
    card.className = `feed-card sev-${h.severity.toLowerCase()}`;
    card.dataset.id = h.id;
    card.tabIndex = 0;
    card.innerHTML = `
      <div class="card-top"><h3>${TYPES[h.type] || "⚠️"} ${esc(h.type)}</h3>
        <button class="mini" data-act="resolve">Resolve</button></div>
      <p class="card-desc">${esc(h.desc)}</p>
      <div class="card-meta"><span>${esc(h.severity)} · ${ago(h.ts)}${me ? " · " + fmtDist(h) : ""}</span>
        <button class="mini ${done ? "on" : ""}" data-act="confirm" ${done ? "disabled" : ""}>${done ? "Confirmed" : "Confirm"} · ${h.confirms}</button></div>`;
    feed.appendChild(card);
  });

  $("totalCount").textContent = hazards.length;
  $("criticalCount").textContent = hazards.filter((h) => h.severity === "Critical").length;
}

function focusHazard(id) {
  const h = hazards.find((x) => x.id === id);
  if (!h) return;
  setTab("map");
  map.flyTo([h.lat, h.lng], 14);
  setTimeout(() => markers[id] && markers[id].openPopup(), 600);
}

$("hazardFeed").addEventListener("click", (e) => {
  const card = e.target.closest(".feed-card");
  if (!card) return;
  const id = Number(card.dataset.id), act = e.target.dataset.act;
  if (act === "resolve") return resolve(id);
  if (act === "confirm") return confirmHazard(id);
  focusHazard(id);
});
$("hazardFeed").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.classList.contains("feed-card")) focusHazard(Number(e.target.dataset.id));
});

function resolve(id) {
  const idx = hazards.findIndex((h) => h.id === id);
  if (idx < 0) return;
  const [removed] = hazards.splice(idx, 1);
  save(); render();
  toast("Incident marked resolved.", { label: "Undo", run: () => { hazards.splice(idx, 0, removed); save(); render(); } });
}
function confirmHazard(id) {
  const h = hazards.find((x) => x.id === id);
  if (!h || confirmed.has(id)) return;
  h.confirms++; confirmed.add(id);
  localStorage.setItem("geosos_confirmed", JSON.stringify([...confirmed]));
  save(); render();
  toast("Thanks. Your confirmation helps others trust this report.");
}

/* ---------- location ---------- */
function setCoords(lat, lng) {
  $("latInput").value = lat.toFixed(5);
  $("lngInput").value = lng.toFixed(5);
}
function mark(lat, lng, color) {
  if (tempMarker) map.removeLayer(tempMarker);
  tempMarker = L.circleMarker([lat, lng], { radius: 8, color: "#fff", fillColor: color, fillOpacity: 0.9 }).addTo(map);
}
map.on("click", (e) => { setCoords(e.latlng.lat, e.latlng.lng); mark(e.latlng.lat, e.latlng.lng, "#ff6600"); });

function locate(fly = true) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { $("gpsStatus").textContent = "GPS: unsupported"; return reject(); }
    $("gpsStatus").textContent = "GPS: locking…";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        me = { lat: coords.latitude, lng: coords.longitude };
        setCoords(me.lat, me.lng);
        $("gpsStatus").textContent = `GPS: locked ±${Math.round(coords.accuracy)} m`;
        if (meLayer) map.removeLayer(meLayer);
        meLayer = L.layerGroup([
          L.circle([me.lat, me.lng], { radius: coords.accuracy, color: "#4da3ff", weight: 1, fillOpacity: 0.1, interactive: false }),
          L.circleMarker([me.lat, me.lng], { radius: 7, color: "#fff", fillColor: "#4da3ff", fillOpacity: 1 }).bindPopup("You are here")
        ]).addTo(map);
        if (tempMarker) { map.removeLayer(tempMarker); tempMarker = null; }
        if (fly) map.flyTo([me.lat, me.lng], 15);
        render();
        resolve(me);
      },
      (err) => {
        $("gpsStatus").textContent = err.code === 1 ? "GPS: permission denied" : "GPS: unavailable";
        toast(err.code === 1 ? "Location is blocked. Allow it in your browser, or tap the map to set a point." : "Couldn't get a GPS fix. Tap the map to set a point.");
        reject(err);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  });
}
$("locateBtn").addEventListener("click", () => locate().catch(() => {}));

$("sosBtn").addEventListener("click", async () => {
  $("severityLevel").value = "Critical";
  try { await locate(); } catch (_) {}
  setTab("report");
  $("descInput").focus();
  toast("Critical alert ready. Describe the situation, then broadcast. If life is at risk, call 112 now.");
});

$("shareBtn").addEventListener("click", async () => {
  try { if (!me) await locate(false); } catch (_) { return; }
  const text = `I need help. My location: https://maps.google.com/?q=${me.lat},${me.lng}`;
  if (navigator.share) { navigator.share({ title: "GeoSOS", text }).catch(() => {}); }
  else if (navigator.clipboard) { navigator.clipboard.writeText(text).then(() => toast("Location link copied. Paste it in a message.")); }
  else window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener");
});

/* ---------- form ---------- */
$("hazardType").innerHTML = Object.keys(TYPES).map((t) => `<option value="${esc(t)}">${TYPES[t]} ${esc(t)}</option>`).join("");

$("hazardForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const lat = parseFloat($("latInput").value), lng = parseFloat($("lngInput").value);
  const desc = $("descInput").value.trim();
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return toast("Set a valid location first: tap the map or lock GPS.");
  if (desc.length < 5) return toast("Add a few words about what is happening.");
  const h = { id: Date.now(), type: $("hazardType").value, severity: $("severityLevel").value, lat, lng, desc, ts: Date.now(), confirms: 0 };
  hazards.unshift(h);
  confirmed.add(h.id);
  if (tempMarker) { map.removeLayer(tempMarker); tempMarker = null; }
  save(); render();
  $("descInput").value = "";
  setTab("map");
  map.flyTo([lat, lng], 14);
  setTimeout(() => markers[h.id] && markers[h.id].openPopup(), 600);
  toast("Pin broadcast.");
});

/* ---------- filters ---------- */
$("searchInput").addEventListener("input", (e) => { view.q = e.target.value.trim(); render(); });
$("sevFilter").addEventListener("change", (e) => { view.sev = e.target.value; render(); });
$("sortSelect").addEventListener("change", async (e) => {
  view.sort = e.target.value;
  if (view.sort === "nearest" && !me) { try { await locate(false); } catch (_) { view.sort = "newest"; e.target.value = "newest"; } }
  render();
});

/* ---------- export ---------- */
const csv = (v) => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
$("exportBtn").addEventListener("click", () => {
  const rows = [["ID", "Type", "Severity", "Latitude", "Longitude", "Description", "Reported at (ISO)", "Confirmations"].map(csv).join(",")]
    .concat(hazards.map((h) => [h.id, h.type, h.severity, h.lat, h.lng, h.desc, new Date(h.ts).toISOString(), h.confirms].map(csv).join(",")));
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `geosos_report_${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

/* ---------- mobile tabs, network, install, sync ---------- */
function setTab(name) {
  document.body.dataset.view = name;
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  if (name === "map") setTimeout(() => map.invalidateSize(), 50);
}
document.querySelectorAll(".tabbar button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));

function net() {
  const el = $("netStatus");
  el.textContent = navigator.onLine ? "Online" : "Offline";
  el.classList.toggle("off", !navigator.onLine);
}
addEventListener("online", net); addEventListener("offline", net); net();

addEventListener("storage", (e) => { if (e.key === KEY) { hazards = load(); render(); } });
setInterval(render, 60000);

let deferred = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
addEventListener("appinstalled", () => { $("installBtn").hidden = true; });
$("installBtn").addEventListener("click", async () => {
  if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; }
  else toast("Use your browser menu: Install app, or Add to Home Screen.");
});
if (matchMedia("(display-mode: standalone)").matches) $("installBtn").hidden = true;

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

render();
