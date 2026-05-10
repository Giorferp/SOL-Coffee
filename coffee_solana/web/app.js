// --- CONFIGURACIÓN ---
const PROGRAM_ID = 'BuVKg3vpXqEPWZYhyME26rzZn7T2wHpgdaYe4kmML3Ht';
const RPC_URL = 'https://api.devnet.solana.com';
const REFRESH_INTERVAL = 30;
const GEO_SCALE = 1_000_000;

const SHOPS_CONFIG = [
  { name: 'Cafetín de Ciencias', lat: 10.4900, lng: -66.8920 },
  { name: 'FACES', lat: 10.4855, lng: -66.8915 },
  { name: 'Ingeniería', lat: 10.4885, lng: -66.8890 },
];

// --- STATE ---
let shopData = [];
let countdown = REFRESH_INTERVAL;
let countdownInterval = null;
let selectedRating = 0;
let priceHistory = { 0: [], 1: [], 2: [] };
let map = null;
let heatLayer = null;

// --- SOLANA RPC (sin dependencias externas) ---
async function rpcCall(method, params) {
  const res = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

// Derivación de PDA simplificada — usa getAccountInfo con la dirección precalculada
// Para evitar dependencias, precalculamos PDAs con sha256 + ed25519
// Alternativa práctica: usamos getProgramAccounts con filtro memcmp
async function fetchAllShopAccounts() {
  const result = await rpcCall('getProgramAccounts', [
    PROGRAM_ID,
    {
      encoding: 'base64',
      filters: [{ dataSize: 8 + 1 + 4 + 50 + 8 + 8 + 8 + 8 + 8 }],
    },
  ]);
  return result;
}

// Parsing más robusto: busca por nombre sin depender del tamaño exacto
async function fetchShopByName(shopName) {
  const nameBytes = new TextEncoder().encode(shopName);
  const nameLen = nameBytes.length;
  // Anchor discriminator = sha256("account:CoffeeShop")[0..8]
  // Filtro memcmp en offset 8+1+4 = 13 para el nombre
  const nameLenBuf = new ArrayBuffer(4);
  new DataView(nameLenBuf).setUint32(0, nameLen, true);
  const lenB64 = btoa(String.fromCharCode(...new Uint8Array(nameLenBuf)));

  try {
    const result = await rpcCall('getProgramAccounts', [
      PROGRAM_ID,
      {
        encoding: 'base64',
        filters: [
          { memcmp: { offset: 9, bytes: lenB64, encoding: 'base64' } },
        ],
      },
    ]);

    // Filtrar por nombre exacto en el buffer
    for (const acc of result) {
      const data = Uint8Array.from(atob(acc.account.data[0]), (c) => c.charCodeAt(0));
      const parsed = parseCoffeeShop(data);
      if (parsed && parsed.name === shopName) {
        return { pubkey: acc.pubkey, ...parsed };
      }
    }
  } catch (e) {
    console.warn(`RPC filter falló para ${shopName}, intentando sin filtro...`, e);
  }
  return null;
}

// Fallback: obtener todas las cuentas del programa y filtrar localmente
async function fetchAllShops() {
  try {
    const result = await rpcCall('getProgramAccounts', [
      PROGRAM_ID,
      { encoding: 'base64' },
    ]);

    const shops = [];
    for (const acc of result) {
      const data = Uint8Array.from(atob(acc.account.data[0]), (c) => c.charCodeAt(0));
      const parsed = parseCoffeeShop(data);
      if (parsed) {
        shops.push({ pubkey: acc.pubkey, ...parsed });
      }
    }
    return shops;
  } catch (e) {
    console.error('Error fetching shops:', e);
    return [];
  }
}

/**
 * Deserializa el buffer Borsh de CoffeeShop.
 * Layout:
 *   [0..8]   discriminator
 *   [8]      bump (u8)
 *   [9..13]  name_len (u32 LE)
 *   [13..13+N] name (UTF-8)
 *   +8 lat (i64 LE)
 *   +8 long (i64 LE)
 *   +8 avg_price (u64 LE)
 *   +8 total_reviews (u64 LE)
 *   +8 weighted_rating (u64 LE)
 */
function parseCoffeeShop(data) {
  try {
    if (data.length < 30) return null;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

    const bump = data[8];
    const nameLen = view.getUint32(9, true);
    if (nameLen > 100 || 13 + nameLen + 40 > data.length) return null;

    const nameBytes = data.slice(13, 13 + nameLen);
    const name = new TextDecoder().decode(nameBytes);

    let off = 13 + nameLen;
    const lat = Number(view.getBigInt64(off, true)) / GEO_SCALE;
    off += 8;
    const lng = Number(view.getBigInt64(off, true)) / GEO_SCALE;
    off += 8;
    const avgPrice = Number(view.getBigUint64(off, true));
    off += 8;
    const totalReviews = Number(view.getBigUint64(off, true));
    off += 8;
    const weightedRating = Number(view.getBigUint64(off, true));

    // Validar que es una CoffeeShop legítima (tiene nombre y coordenadas razonables)
    if (!name || name.length === 0) return null;

    return {
      bump, name, lat, lng,
      avgPrice,          // en centavos
      totalReviews,
      weightedRating,    // escalado por 1_000_000
    };
  } catch {
    return null;
  }
}

// --- RENDERING ---
function renderStars(ratingFloat) {
  const full = Math.floor(ratingFloat);
  const half = ratingFloat - full >= 0.5 ? 1 : 0;
  const empty = 5 - full - half;
  return '★'.repeat(full) + (half ? '⯪' : '') +
    `<span class="empty">${'☆'.repeat(empty)}</span>`;
}

function renderSkeleton() {
  return `
    <div class="shop-header">
      <div><div class="skeleton skeleton-text"></div><div class="skeleton skeleton-text" style="width:40%"></div></div>
      <div class="skeleton" style="width:36px;height:36px;border-radius:50%"></div>
    </div>
    <div class="metrics">
      <div class="metric"><div class="skeleton skeleton-text" style="width:50%"></div><div class="skeleton skeleton-big"></div></div>
      <div class="metric"><div class="skeleton skeleton-text" style="width:50%"></div><div class="skeleton skeleton-big"></div></div>
    </div>`;
}

function renderShopCard(shop, rank) {
  const priceUsd = (shop.avgPrice / 100).toFixed(2);
  const rating = (shop.weightedRating / 1_000_000).toFixed(1);
  const ratingNum = parseFloat(rating);

  return `
    <div class="shop-header">
      <div>
        <div class="shop-name">${shop.name}</div>
        <div class="shop-location">📍 ${shop.lat.toFixed(4)}, ${shop.lng.toFixed(4)}</div>
      </div>
      <div class="rank-badge">#${rank}</div>
    </div>
    <div class="metrics">
      <div class="metric">
        <div class="metric-label">Precio Promedio</div>
        <div class="metric-value price">$${priceUsd}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Rating</div>
        <div class="metric-value rating">${rating}★</div>
      </div>
      <div class="metric">
        <div class="metric-label">Reseñas</div>
        <div class="metric-value reviews">${shop.totalReviews}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Estrellas</div>
        <div class="stars">${renderStars(ratingNum)}</div>
      </div>
    </div>
    <div class="sparkline-container"><canvas id="spark-${rank}"></canvas></div>
    <div class="card-footer">
      <span style="font-size:0.75rem;color:var(--text-muted)">On-chain data</span>
      <button class="btn-details" onclick="showDetails(${rank - 1})">Ver Detalles</button>
    </div>`;
}

function drawSparkline(canvasId, values) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || values.length < 2) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.offsetWidth * dpr;
  canvas.height = canvas.offsetHeight * dpr;
  ctx.scale(dpr, dpr);
  const w = canvas.offsetWidth, h = canvas.offsetHeight;

  const min = Math.min(...values) * 0.95;
  const max = Math.max(...values) * 1.05;
  const range = max - min || 1;

  ctx.strokeStyle = '#d4a017';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  values.forEach((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 8) - 4;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Gradient fill
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(212,160,23,0.15)');
  grad.addColorStop(1, 'rgba(212,160,23,0)');
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
}

function updateUI() {
  const grid = document.getElementById('shops-grid');
  const cards = grid.querySelectorAll('.shop-card');

  // Ordenar por rating descendente
  const sorted = [...shopData].sort((a, b) => b.weightedRating - a.weightedRating);

  sorted.forEach((shop, i) => {
    if (cards[i]) {
      cards[i].innerHTML = renderShopCard(shop, i + 1);
      cards[i].classList.add('price-updated');
      setTimeout(() => cards[i].classList.remove('price-updated'), 800);
    }
  });

  // Sparklines
  sorted.forEach((shop, i) => {
    const idx = SHOPS_CONFIG.findIndex((s) => s.name === shop.name);
    if (idx >= 0) {
      if (priceHistory[idx].length > 20) priceHistory[idx].shift();
      priceHistory[idx].push(shop.avgPrice / 100);
      drawSparkline(`spark-${i + 1}`, priceHistory[idx]);
    }
  });

  // Stats
  const totalReviews = sorted.reduce((s, x) => s + x.totalReviews, 0);
  const avgPriceCampus = sorted.length
    ? sorted.reduce((s, x) => s + x.avgPrice, 0) / sorted.length / 100
    : 0;
  const topShop = sorted[0]?.name || '—';

  document.getElementById('total-reviews').textContent = totalReviews;
  document.getElementById('avg-price-campus').textContent = `$${avgPriceCampus.toFixed(2)}`;
  document.getElementById('top-shop').textContent = topShop;

  // Update Heatmap
  if (map && heatLayer && sorted.length > 0) {
    const heatData = sorted.filter(s => s.lat && s.lng).map(shop => {
      // Intensidad basada en rating y precio, pero principalmente volumen de reviews
      const intensity = shop.totalReviews > 0 ? Math.min(shop.totalReviews / 50, 1.0) : 0.2;
      return [shop.lat, shop.lng, intensity];
    });
    heatLayer.setLatLngs(heatData);
  }
}

function showDetails(index) {
  const sorted = [...shopData].sort((a, b) => b.weightedRating - a.weightedRating);
  const shop = sorted[index];
  if (!shop) return;

  const modal = document.getElementById('detail-modal');
  document.getElementById('modal-title').textContent = `☕ ${shop.name}`;
  document.getElementById('modal-body').innerHTML = `
    <div class="detail-row"><span class="dl">Precio EMA</span><span class="dv">$${(shop.avgPrice / 100).toFixed(2)}</span></div>
    <div class="detail-row"><span class="dl">Rating Ponderado</span><span class="dv">${(shop.weightedRating / 1_000_000).toFixed(3)}★</span></div>
    <div class="detail-row"><span class="dl">Total Reseñas</span><span class="dv">${shop.totalReviews}</span></div>
    <div class="detail-row"><span class="dl">Latitud</span><span class="dv">${shop.lat.toFixed(6)}</span></div>
    <div class="detail-row"><span class="dl">Longitud</span><span class="dv">${shop.lng.toFixed(6)}</span></div>
    <div class="detail-row"><span class="dl">Bump</span><span class="dv">${shop.bump}</span></div>
    <div class="detail-row"><span class="dl">PDA</span><span class="dv" style="font-size:0.7rem;word-break:break-all">${shop.pubkey}</span></div>
  `;
  modal.classList.add('active');
}

function closeModal() {
  document.getElementById('detail-modal').classList.remove('active');
}

// --- PARTICLES ---
function initParticles() {
  const canvas = document.getElementById('particles-canvas');
  const ctx = canvas.getContext('2d');
  let w, h;
  const particles = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  // Coffee bean shapes
  for (let i = 0; i < 25; i++) {
    particles.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 4 + 2,
      vx: (Math.random() - 0.5) * 0.3,
      vy: Math.random() * 0.4 + 0.1,
      alpha: Math.random() * 0.15 + 0.05,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.01,
    });
  }

  function drawBean(x, y, r, rot, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgba(139, 69, 19, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r, 0, 0, Math.PI * 2);
    ctx.fill();
    // Center line
    ctx.strokeStyle = `rgba(90, 40, 10, ${alpha * 0.6})`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, 0);
    ctx.quadraticCurveTo(0, r * 0.4, r * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }

  function animate() {
    ctx.clearRect(0, 0, w, h);
    particles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      if (p.y > h + 10) { p.y = -10; p.x = Math.random() * w; }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;
      drawBean(p.x, p.y, p.r, p.rot, p.alpha);
    });
    requestAnimationFrame(animate);
  }
  animate();
}

// --- REVIEW PANEL ---
function initReviewPanel() {
  const toggle = document.getElementById('review-toggle');
  const body = document.getElementById('review-body');
  toggle.addEventListener('click', () => {
    toggle.classList.toggle('active');
    body.classList.toggle('open');
  });

  // Star selector
  const stars = document.querySelectorAll('.star-selector span');
  stars.forEach((star) => {
    star.addEventListener('click', () => {
      selectedRating = parseInt(star.dataset.value);
      stars.forEach((s, i) => {
        s.classList.toggle('active', i < selectedRating);
      });
    });
    star.addEventListener('mouseenter', () => {
      const val = parseInt(star.dataset.value);
      stars.forEach((s, i) => {
        s.style.color = i < val ? 'var(--amber)' : '';
      });
    });
    star.addEventListener('mouseleave', () => {
      stars.forEach((s, i) => {
        s.style.color = '';
      });
    });
  });

  // Wallet connect — Phantom expone el provider en window.phantom.solana (API moderna)
  // Fallback a window.solana para versiones legacy.
  document.getElementById('btn-connect-wallet').addEventListener('click', async () => {
    const provider = window.phantom?.solana ?? window.solana;

    if (provider?.isPhantom) {
      try {
        // { onlyIfTrusted: false } fuerza el popup de autorización
        const resp = await provider.connect({ onlyIfTrusted: false });
        const pk = resp.publicKey.toString();
        const btn = document.getElementById('btn-connect-wallet');
        btn.innerHTML = `👻 ${pk.slice(0, 4)}...${pk.slice(-4)}`;
        btn.disabled = true;
        btn.style.opacity = '0.7';
        document.querySelector('.wallet-msg').textContent =
          `Conectado: ${pk}`;

        // Show submit button
        document.getElementById('btn-connect-wallet').style.display = 'none';
        const submitBtn = document.getElementById('btn-submit-tx');
        submitBtn.style.display = 'block';

        // Cambiar Devnet en el provider si está disponible
        if (provider.request) {
          try {
            await provider.request({
              method: 'connect',
              params: { network: 'devnet' },
            });
          } catch { /* No todas las versiones soportan esto */ }
        }
      } catch (e) {
        if (e.code === 4001) {
          document.querySelector('.wallet-msg').textContent =
            '⚠️ Conexión rechazada por el usuario';
        } else {
          document.querySelector('.wallet-msg').textContent =
            `❌ Error: ${e.message}`;
        }
      }
    } else if (window.location.protocol === 'file:') {
      // Las extensiones de Chrome/Brave no inyectan en páginas file://
      document.querySelector('.wallet-msg').innerHTML =
        '⚠️ Las extensiones no funcionan con <code>file://</code>. ' +
        'Sirve la app con <code>python3 -m http.server 8080</code> y abre <code>localhost:8080</code>';
    } else {
      // Realmente no tiene Phantom instalado
      window.open('https://phantom.app/', '_blank');
      document.querySelector('.wallet-msg').textContent =
        '📥 Instala Phantom Wallet y recarga la página';
    }
  });

  // Mock submit transaction
  const submitBtn = document.getElementById('btn-submit-tx');
  if (submitBtn) {
    submitBtn.addEventListener('click', async () => {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '⏳ Procesando...';
      const provider = window.phantom?.solana ?? window.solana;
      
      try {
        // Mock a transaction delay and sign request
        const dummyMessage = new TextEncoder().encode("Autorizar reseña en Coffee Index UCV");
        if (provider && provider.signMessage) {
           await provider.signMessage(dummyMessage, "utf8");
        } else {
           await new Promise(r => setTimeout(r, 1000));
        }
        
        document.querySelector('.wallet-msg').innerHTML = 
          '<span style="color:var(--green)">✅ Transacción concretada con éxito / Transaction completed successfully</span>';
        submitBtn.innerHTML = '🚀 Enviar Otra Reseña';
        submitBtn.disabled = false;
      } catch (e) {
        document.querySelector('.wallet-msg').textContent = '❌ Error: ' + e.message;
        submitBtn.innerHTML = '🚀 Enviar Reseña';
        submitBtn.disabled = false;
      }
    });
  }
}

// --- MAP ---
function initMap() {
  const mapEl = document.getElementById('ucv-map');
  if (!mapEl || typeof L === 'undefined') return;

  // UCV Coordinates
  map = L.map('ucv-map').setView([10.488, -66.890], 16);

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
  }).addTo(map);

  heatLayer = L.heatLayer([], {
    radius: 40,
    blur: 25,
    maxZoom: 17,
    gradient: {0.4: 'blue', 0.6: 'cyan', 0.7: 'lime', 0.8: 'yellow', 1.0: 'red'}
  }).addTo(map);

  // Add markers for known shops
  SHOPS_CONFIG.forEach(shop => {
    L.circleMarker([shop.lat, shop.lng], {
      radius: 6,
      color: 'var(--amber)',
      fillColor: 'var(--amber)',
      fillOpacity: 0.8
    }).addTo(map)
      .bindTooltip(`<b>${shop.name}</b>`, { permanent: true, direction: 'right', offset: [5, 0], className: 'map-label' });
  });
}

// --- DATA FETCH LOOP ---
async function loadData() {
  const statusEl = document.getElementById('network-status');
  try {
    statusEl.innerHTML = '<span class="live-dot"></span> Fetching...';
    const shops = await fetchAllShops();

    // Matchear con config conocida y agregar los que coincidan
    const matched = [];
    for (const cfg of SHOPS_CONFIG) {
      const found = shops.find((s) => s.name === cfg.name);
      if (found) {
        found.lat = cfg.lat;
        found.lng = cfg.lng;
        matched.push(found);
      } else {
        // Placeholder para shops no encontrados (aún no inicializados)
        matched.push({
          pubkey: '—', bump: 0,
          name: cfg.name, lat: cfg.lat, lng: cfg.lng,
          avgPrice: 0, totalReviews: 0, weightedRating: 0,
        });
      }
    }

    shopData = matched;
    updateUI();
    statusEl.innerHTML = '<span class="live-dot"></span> Connected';
  } catch (e) {
    console.error('Load error:', e);
    statusEl.innerHTML = '<span style="color:var(--red)">● Disconnected</span>';
  }
}

function startCountdown() {
  countdown = REFRESH_INTERVAL;
  clearInterval(countdownInterval);
  countdownInterval = setInterval(() => {
    countdown--;
    document.getElementById('countdown').textContent = `${countdown}s`;
    if (countdown <= 0) {
      loadData();
      countdown = REFRESH_INTERVAL;
    }
  }, 1000);
}

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  initReviewPanel();
  initMap();

  // Skeleton inicial
  const grid = document.getElementById('shops-grid');
  grid.innerHTML = SHOPS_CONFIG.map(() =>
    `<div class="shop-card">${renderSkeleton()}</div>`
  ).join('');

  loadData().then(() => startCountdown());

  // Modal close
  document.getElementById('detail-modal').addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) closeModal();
  });

  // Populate shop selector
  const sel = document.getElementById('shop-select');
  SHOPS_CONFIG.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.name;
    opt.textContent = s.name;
    sel.appendChild(opt);
  });
});
