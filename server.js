const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const SEED_PATH = path.join(__dirname, 'seed_data.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));

// ===== DELECT LIVE API INTEGRATION =====
// Credentials must be configured in the host's secret manager, never committed to source.
const DELECT_BASE = (process.env.DELECT_BASE_URL || 'https://delect.ru').replace(/\/+$/, '');
const DELECT_CREDS = {
  username: process.env.DELECT_USERNAME || '',
  password: process.env.DELECT_PASSWORD || ''
};
const delectCredentialsConfigured = Boolean(DELECT_CREDS.username && DELECT_CREDS.password);
const delectDisabledByEnv = ['0', 'false', 'no'].includes(String(process.env.DELECT_ENABLED || '').toLowerCase());
let delectState = {
  enabled: delectCredentialsConfigured && !delectDisabledByEnv,
  token: '',
  tokenExp: 0,
  lastLoginAt: null,
  lastSyncAt: null,
  lastSyncCount: 0,
  lastError: delectCredentialsConfigured ? null : 'missing_credentials',
  liveOffersCount: 0,
  mode: delectCredentialsConfigured && !delectDisabledByEnv ? 'live-proxy' : 'demo'
};
let delectLiveCache = new Map(); // key -> {expiresAt, data}
let delectDistributorsCache = null;

async function delectLogin() {
  if (!delectCredentialsConfigured) {
    delectState.lastError = 'missing_credentials';
    return false;
  }
  try {
    const body = new URLSearchParams({ username: DELECT_CREDS.username, password: DELECT_CREDS.password }).toString();
    const r = await fetch(DELECT_BASE + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json', 'User-Agent': 'DELECT-NEXT/2.5' },
      body
    });
    if (!r.ok) throw new Error('login ' + r.status);
    const j = await r.json();
    if (j.access_token) {
      delectState.token = j.access_token;
      try {
        const payload = JSON.parse(Buffer.from(j.access_token.split('.')[1], 'base64').toString());
        delectState.tokenExp = payload.exp || Math.floor(Date.now()/1000)+3600*12;
      } catch(e) { delectState.tokenExp = Math.floor(Date.now()/1000)+3600*12; }
      delectState.lastLoginAt = new Date().toISOString();
      delectState.lastError = null;
      console.log('[Delect] login refreshed, exp', delectState.tokenExp);
      return true;
    }
    throw new Error('no token');
  } catch(e) {
    delectState.lastError = e.message;
    console.error('[Delect] login failed', e.message);
    return false;
  }
}
async function ensureDelectSession() {
  if (!delectState.enabled || !delectCredentialsConfigured) return false;
  const expiresSoon = !delectState.tokenExp || (delectState.tokenExp * 1000 - Date.now()) < 600000;
  if (!delectState.token || expiresSoon) await delectLogin();
  return Boolean(delectState.token);
}
function convertDelectItem(it) {
  // Delect: id, sku, name, v (vendor), d (distributor), q, qn, p, p_ccy, t, td
  // Our offer: id, sku, name, vendor, category, distributor, price, currency, stock_qty, stock_raw, transit_qty, transit_date, updated_mins_ago
  const currency = (it.p_ccy || 'USD').toUpperCase();
  const stockQty = Number(it.q || 0);
  const transitQty = Number(it.t || 0);
  const rawStock = String(it.qn || (stockQty>0 ? stockQty : (it.q===0 && (it.qn==='++'||it.qn==='+' ) ? it.qn : '')) || '');
  return {
    id: 900000 + Number(it.id),
    sku: String(it.sku || '').toUpperCase(),
    name: it.name || it.sku,
    vendor: it.v || 'OEM',
    category: it.sub ? 'Совместимые' : 'Каталог Delect.ru (live)',
    distributor: String(it.d || 'Delect'),
    distributor_slug: String(it.d || 'delect').toLowerCase().replace(/[^a-z0-9]/g,'-'),
    price: Number(it.p || 0),
    currency: currency.includes('RUB') ? 'RUB' : 'USD',
    vat_included: true,
    stock_qty: stockQty,
    stock_raw: rawStock || String(stockQty),
    transit_qty: transitQty,
    transit_date: (()=>{ try{ return it.td ? new Date(Number(it.td)).toISOString().slice(0,10) : ''; } catch(e){ return ''; } })(),
    updated_mins_ago: 3,
    status: 'published',
    history_usd: [Number(it.p||0)],
    delect_live: true,
    delect_id: it.id
  };
}
async function fetchDelectSearch(q, limit=20) {
  if (!delectState.enabled) return null;
  const cacheKey = 'search:' + (q||'') + ':' + limit;
  const now = Date.now();
  const cached = delectLiveCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.data;
  if (!await ensureDelectSession()) return null;
  try {
    const url = DELECT_BASE + '/api/nomenclature/search?q=' + encodeURIComponent(q||'') + '&limit=' + limit;
    const r = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'DELECT-NEXT/2.5',
        'Cookie': 'b2b_auth_token=' + delectState.token,
        'Authorization': 'Bearer ' + delectState.token
      }
    });
    if (r.status === 401) {
      await delectLogin();
      if (!delectState.token) throw new Error('reauthentication failed');
      const r2 = await fetch(url, {
        headers: { 'Accept': 'application/json', 'Cookie': 'b2b_auth_token=' + delectState.token, 'Authorization': 'Bearer ' + delectState.token }
      });
      if (!r2.ok) throw new Error('retry ' + r2.status);
      const j2 = await r2.json();
      const items = (j2.items||[]).map(convertDelectItem);
      delectLiveCache.set(cacheKey, { data: items, expiresAt: now + 3*60*1000 });
      delectState.lastSyncAt = new Date().toISOString();
      delectState.liveOffersCount = items.length;
      return items;
    }
    if (!r.ok) throw new Error('delect ' + r.status);
    const j = await r.json();
    const items = (j.items||[]).map(convertDelectItem);
    delectLiveCache.set(cacheKey, { data: items, expiresAt: now + 3*60*1000 });
    delectState.lastSyncAt = new Date().toISOString();
    delectState.liveOffersCount = items.length;
    delectState.lastError = null;
    return items;
  } catch(e) {
    delectState.lastError = e.message;
    console.error('[Delect] fetchSearch failed', q, e.message);
    return null;
  }
}
async function fetchDelectDashboard() {
  if (!await ensureDelectSession()) return null;
  try {
    const r = await fetch(DELECT_BASE + '/api/dashboard/home?top=10', {
      headers: { 'Accept':'application/json', 'Cookie':'b2b_auth_token='+delectState.token, 'Authorization':'Bearer '+delectState.token }
    });
    if(!r.ok) throw new Error('dashboard '+r.status);
    return await r.json();
  } catch(e){ return null; }
}


// Live configurable state supporting ALL 5 architectural decision variants!
const state = {
  // Configurable Business Policy Lab (All variants supported dynamically!)
  policies: {
    partner_market_visibility: '1B', // '1A' = blind, '1B' = anonymized benchmark, '1C' = full hybrid catalog access
    partner_moderation: '2A',        // '2A' = first verified + anomaly hold (>50%), '2B' = instant w/ unverified badge, '2C' = manual queue for all
    org_role_model: '3A',            // '3A' = unified org w/ employee RBAC, '3B' = isolated standalone portals
    fx_calculation: '4A',            // '4A' = supplier custom FX rate (CBR + markup%), '4B' = strict CBR rate for all
    monetization_model: '5B'         // '5A' = free partners / buyer+API pays, '5B' = two-sided Partner Pro + Buyer/API
  },
  partnerTier: 'pro', // 'free' | 'pro' (relevant when monetization_model === '5B')
  partnerVerifiedFirstUpload: true, // toggleable in lab to test 2A / 2B
  billing: {
    trialDays: 3,
    demoNote: 'Демо-доступ Pro на 3 дня — без карты, после первой загрузки прайса',
    plans: [
      { id: 'monthly', name: 'Pro · Месяц', price: 16000, priceLabel: '16 000 ₽', interval: 'мес', intervalFull: 'в месяц', hint: 'Списание каждый месяц · отмена в 1 клик', popular: false },
      { id: 'yearly', name: 'Pro · Год', price: 60000, priceLabel: '60 000 ₽', interval: 'год', intervalFull: 'в год', hint: 'Эквивалент 5 000 ₽/мес · экономия 132 000 ₽', badge: 'Выгоднее на 132 000 ₽', popular: true }
    ],
    current: { planId: 'yearly', status: 'active', expiresAt: '2027-12-09', autoRenew: true }, // mock active
    features: ['Упущенный спрос (аналитика 7 дней)','Авто-прайсы по ссылке каждые 15 мин','Приоритет выдачи в каталоге','Безлимит Smart Catch','Поддержка чата и менеджера']
  },
  fx: {
    cbr_usd_rub: 83.7995,
    cbr_prev_usd_rub: 83.2502,
    cbr_change_pct: 0.66,
    cny_rub: 11.64,
    updated_at: '2026-12-09T10:30:00+03:00'
  },
  organization: {
    name: 'ООО «ИТ-Коф Интеграция»',
    inn: '772583832100',
    kpp: '772501001',
    ogrn: '1157746912044',
    address: 'г. Москва, ул. Автозаводская, д. 23А, корп. 2',
    vat_rate: 20,
    contact: 'Отдел корпоративных поставок · it-cof@yandex.ru · +7 (495) 120-56-56',
    plan: 'Architect Pro',
    members: [
      { id: 'u1', name: 'Алексей Смирнов', email: 'it-cof@yandex.ru', role: 'owner', title: 'Руководитель B2B (Ключник)' },
      { id: 'u2', name: 'Мария Волкова', email: 'zakupki@it-cof.ru', role: 'buyer', title: 'Ведущий менеджер по закупкам' },
      { id: 'u3', name: 'Дмитрий Орлов', email: 'sklad@it-cof.ru', role: 'partner', title: 'Менеджер прайсов и опта' },
      { id: 'u4', name: 'Игорь Ковалёв', email: 'dev-1c@it-cof.ru', role: 'developer', title: 'Инженер интеграций 1С / API' }
    ]
  },
  distributors: seed.distributors.map(d => ({
    ...d,
    custom_usd_rate: Math.round(83.7995 * (1 + (d.fx_markup_pct || 0) / 100) * 100) / 100
  })),
  offers: seed.offers.map(o => ({
    ...o,
    status: 'published', // 'published' | 'pending_moderation' | 'anomaly_hold'
    history_usd: [
      Math.round(o.price * 1.04 * 100) / 100,
      Math.round(o.price * 1.02 * 100) / 100,
      Math.round(o.price * 1.01 * 100) / 100,
      Number(o.price)
    ]
  })),
  moderationQueue: [
    {
      q_id: 'mod-901',
      sku: 'MZILG960HCHQ-00A07',
      name: 'Серверный накопитель Samsung PM1653 960GB SAS 12Gb/s 2.5"',
      vendor: 'Samsung',
      distributor: 'Partner-Demo',
      old_price: 420,
      price: 145,
      currency: 'USD',
      stock_qty: 12,
      transit_qty: 0,
      reason: 'Аномалия цены (-65.5% к прошлому прайсу): защита от опечатки',
      created_at: '09:42 МСК'
    }
  ],
  nextOfferId: 2500,
  missedDemand: seed.missed_demand,
  partnerSlug: 'Partner-Demo',
  partnerAutoFeeds: [
    {
      id: 'feed-01',
      url: 'https://b2b.it-cof.ru/export/pricelist_enterprise.xlsx',
      interval_min: 15,
      last_sync: '4 мин назад',
      status: 'active',
      items_synced: 128
    }
  ],
  partnerImports: [
    {
      id: 'imp-101',
      created_at: '09.12.2026, 09:55',
      source: 'Excel буфер (Smart Paste)',
      total_rows: 5,
      accepted_rows: 5,
      held_rows: 0,
      skipped_rows: 0,
      status: 'published'
    }
  ],
  projects: [
    {
      id: 'prj-1',
      title: 'ЦОД «ТехноПром» — Серверный узел 2U (4 ноды)',
      client: 'АО «ТехноПром Холдинг»',
      inn: '7704819201',
      stage: 'КП отправлено',
      deadline: '15.12.2026',
      margin_pct: 12,
      updated_at: 'Сегодня, 10:15'
    },
    {
      id: 'prj-2',
      title: 'Модернизация СХД под 1С:ERP (Ритейл)',
      client: 'ООО «СеверТорг Логистика»',
      inn: '7810445912',
      stage: 'Подбор аналогов',
      deadline: '18.12.2026',
      margin_pct: 15,
      updated_at: 'Вчера, 17:40'
    }
  ],
  traps: [
    {
      id: 'trp-1',
      sku: 'MZ7L33T8HBLT-00A07',
      target_price_usd: 2350,
      min_qty: 10,
      channel: 'Telegram + Web',
      triggered: true,
      hit_note: 'Сработал: ООО «ИТ-Коф Поставка» — $2,345.00 (18 шт.)'
    },
    {
      id: 'trp-2',
      sku: 'P28352-B21',
      target_price_usd: 1950,
      min_qty: 4,
      channel: 'Telegram',
      triggered: false,
      hit_note: 'Мониторинг 24 дистрибьюторов каждые 5 мин'
    }
  ],
  apiTokens: [
    {
      id: 'tok_live_01',
      label: '1С:ERP Продакшн Сервер',
      token: 'dlk_live_9f8a7c2b4e11d05a8831c4f9a20b',
      mode: 'live',
      bound_ip: '185.71.64.12',
      scopes: ['read:export', 'read:search', 'mcp:tools'],
      rpm_limit: 60,
      rph_limit: 600,
      requests_today: 142,
      created_at: '2026-12-01'
    },
    {
      id: 'tok_test_02',
      label: 'Тестовый контур (Sample 100 строк)',
      token: 'dlk_test_3c11e90a44d28b1f009a12e7c311',
      mode: 'sample',
      bound_ip: 'Любой IP (Sandbox)',
      scopes: ['read:export', 'read:search'],
      rpm_limit: 20,
      rph_limit: 200,
      requests_today: 19,
      created_at: '2026-12-09'
    }
  ],
  webhooks: [
    {
      id: 'wh-01',
      event: 'trap.triggered',
      target_url: 'https://erp.it-cof.ru/api/webhooks/delect-trap',
      status: 'active',
      last_code: 200
    },
    {
      id: 'wh-02',
      event: 'pricelist.updated',
      target_url: 'https://erp.it-cof.ru/api/webhooks/price-sync',
      status: 'active',
      last_code: 200
    }
  ],
  apiLogs: [
    { ts: '10:14:02', method: 'GET', path: '/api/v1/lite/export/Treolan', status: 200, ms: 38, token: 'dlk_live_9f8a…', note: 'NDJSON stream (ETag выдан)' },
    { ts: '10:15:02', method: 'GET', path: '/api/v1/lite/export/Treolan', status: 304, ms: 4, token: 'dlk_live_9f8a…', note: 'Not Modified (If-None-Match совпал)' },
    { ts: '10:16:18', method: 'POST', path: '/mcp (spec_lookup)', status: 200, ms: 54, token: 'dlk_live_9f8a…', note: 'Claude MCP: проверено 6 артикулов' }
  ]
};

function getDistributorMap() {
  const m = {};
  for (const d of state.distributors) m[d.slug] = d;
  return m;
}

function normalizeOffer(o) {
  const dMap = getDistributorMap();
  const dist = dMap[o.distributor] || {
    fx_markup_pct: 1.5,
    custom_usd_rate: 85.05,
    name: o.distributor,
    warehouse: 'Москва',
    updated_mins_ago: 15,
    verified: true
  };

  // Policy 4A vs 4B: Supplier rate vs Strict CBR rate!
  const useStrictCbr = state.policies.fx_calculation === '4B';
  const effectiveRate = useStrictCbr
    ? state.fx.cbr_usd_rub
    : (dist.custom_usd_rate || state.fx.cbr_usd_rub * (1 + (dist.fx_markup_pct || 0) / 100));

  let priceRub, priceUsd;
  if (o.currency === 'USD') {
    priceUsd = Number(o.price);
    priceRub = Math.round(priceUsd * effectiveRate * 100) / 100;
  } else {
    priceRub = Number(o.price);
    priceUsd = Math.round((priceRub / effectiveRate) * 100) / 100;
  }

  let stockTier = 'out';
  let stockLabel = 'Под заказ';
  if (o.stock_qty >= 100) {
    stockTier = 'high';
    stockLabel = `Много · ${o.stock_qty} шт.`;
  } else if (o.stock_qty >= 10) {
    stockTier = 'medium';
    stockLabel = `Средне · ${o.stock_qty} шт.`;
  } else if (o.stock_qty >= 1) {
    stockTier = 'low';
    stockLabel = `Мало · ${o.stock_qty} шт.`;
  } else if (o.transit_qty > 0) {
    stockTier = 'transit';
    stockLabel = `Транзит · ${o.transit_qty} шт.`;
  }

  // Policy 2B: unverified badge if partner hasn't passed verification
  const isPartner = o.distributor === state.partnerSlug;
  const verifiedBadge = isPartner
    ? (state.policies.partner_moderation === '2B' && !state.partnerVerifiedFirstUpload ? false : dist.verified)
    : dist.verified;

  return {
    ...o,
    distributor_name: dist.name,
    warehouse: dist.warehouse || 'Москва',
    verified_supplier: verifiedBadge,
    fx_mode: useStrictCbr ? 'ЦБ РФ' : `Курс пост. (+${dist.fx_markup_pct || 0}%)`,
    fx_rate_used: Math.round(effectiveRate * 100) / 100,
    price_rub: priceRub,
    price_usd: priceUsd,
    stock_tier: stockTier,
    stock_label: stockLabel
  };
}

function getPublishedOffers() {
  return state.offers.filter(o => o.status === 'published');
}

function computeDistributorEtag(slug) {
  const subset = getPublishedOffers().filter(o =>
    slug.toLowerCase() === 'all' ? true : o.distributor.toLowerCase() === slug.toLowerCase()
  );
  const payloadStr = JSON.stringify({ fx_policy: state.policies.fx_calculation, subset });
  const hash = crypto.createHash('sha1').update(payloadStr).digest('hex').slice(0, 12);
  return `"dlk-${slug.toLowerCase()}-${hash}"`;
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { resolve({ _raw: raw }); }
    });
    req.on('error', reject);
  });
}

function logApiCall(method, urlPath, status, ms, tokenStr, note) {
  const ts = new Date().toTimeString().slice(0, 8);
  state.apiLogs.unshift({
    ts,
    method,
    path: urlPath,
    status,
    ms,
    token: tokenStr ? tokenStr.slice(0, 13) + '…' : 'web-session',
    note
  });
  if (state.apiLogs.length > 50) state.apiLogs.pop();
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Delect-API-Key, If-None-Match, X-Role');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  try {
    // 1. Unified single-request Bootstrap
    if (pathname === '/api/v1/bootstrap' && req.method === 'GET') {
      const role = parsedUrl.searchParams.get('role') || 'buyer';
      const published = getPublishedOffers().map(normalizeOffer);
      const uniqueSkus = new Set(published.map(o => o.sku)).size;

      // Try to enrich pulse with live Delect totals if available
      let livePulse = null;
      if (delectState.enabled) {
        // we fetch dashboard in background (non-blocking) but also try sync if never fetched
        if (!delectState.lastSyncAt) {
          fetchDelectDashboard().then(d=>{
            if(d && d.totals) {
              delectState.livePulse = d.totals;
            }
          }).catch(()=>{});
        }
        if (delectState.livePulse) livePulse = delectState.livePulse;
      }
      const pulseTotals = livePulse || { positions: 774594, distributors: state.distributors.length };
      const payload = {
        boot_ms: Math.max(1, Date.now() - t0),
        policies: state.policies,
        partner_tier: state.partnerTier,
        partner_verified: state.partnerVerifiedFirstUpload,
        organization: state.organization,
        role,
        fx: state.fx,
        delect: {
          enabled: delectState.enabled,
          mode: delectState.mode,
          lastSyncAt: delectState.lastSyncAt,
          lastError: delectState.lastError,
          liveOffersCount: delectState.liveOffersCount,
          tokenExp: delectState.tokenExp || null
        },
        pulse: {
          total_offers: livePulse ? livePulse.positions : (774594 + (published.length - seed.offers.length)),
          demo_live_offers: published.length,
          unique_skus: uniqueSkus,
          distributors_count: livePulse ? livePulse.distributors : state.distributors.length,
          vendors_count: livePulse ? (livePulse.vendors || 2566) : 2566,
          in_stock_offers: published.filter(o => o.stock_qty > 0).length,
          transit_offers: published.filter(o => o.transit_qty > 0).length,
          last_snapshot: delectState.enabled ? (delectState.lastSyncAt ? (()=>{ try{ return 'Live via Delect API · ' + new Date(delectState.lastSyncAt).toLocaleTimeString('ru-RU'); } catch(e){ return 'Live via Delect API · подключено'; } })() : 'Live via Delect API · подключено') : 'Снимок актуален · Live кэш'
        },
        distributors: state.distributors,
        projects: state.projects,
        traps_count: state.traps.length,
        traps_triggered: state.traps.filter(t => t.triggered).length,
        moderation_queue_count: state.moderationQueue.length
      };

      if (role === 'developer') {
        payload.developer = {
          tokens: state.apiTokens,
          webhooks: state.webhooks,
          logs: state.apiLogs,
          mcp_endpoint: '/mcp'
        };
      }
      if (role === 'partner') {
        const myOffers = state.offers.filter(o => o.distributor === state.partnerSlug);
        payload.partner = {
          slug: state.partnerSlug,
          company_title: 'ООО «ИТ-Коф Поставка»',
          tier: state.partnerTier,
          verified: state.partnerVerifiedFirstUpload,
          offers_count: myOffers.length,
          moderation_count: state.moderationQueue.length,
          imports: state.partnerImports,
          auto_feeds: state.partnerAutoFeeds,
          billing: state.billing
        };
        payload.billing = state.billing;
      }
      // always include billing for header/badge
      payload.billing = state.billing;
      return sendJson(res, 200, payload);
    }

    // 2. Policy Lab API — Switch ANY of the 5 architectural variants live!
    if (pathname === '/api/v1/policies' && req.method === 'POST') {
      const body = await parseBody(req);
      if (body.policies && typeof body.policies === 'object') {
        Object.assign(state.policies, body.policies);
      }
      if (body.partner_tier) state.partnerTier = body.partner_tier;
      if (typeof body.partner_verified === 'boolean') {
        state.partnerVerifiedFirstUpload = body.partner_verified;
      }
      return sendJson(res, 200, {
        ok: true,
        policies: state.policies,
        partner_tier: state.partnerTier,
        partner_verified: state.partnerVerifiedFirstUpload
      });
    }

    // 2b. Billing — финальная подписка 60k/год и 16k/мес
    if (pathname === '/api/v1/billing/plans' && req.method === 'GET') {
      return sendJson(res, 200, state.billing);
    }
    if (pathname === '/api/v1/billing/checkout' && req.method === 'POST') {
      const body = await parseBody(req);
      const planId = body.planId === 'monthly' ? 'monthly' : 'yearly';
      state.partnerTier = 'pro';
      const isYearly = planId === 'yearly';
      const now = new Date();
      const expires = new Date(now);
      if (isYearly) expires.setFullYear(expires.getFullYear()+1); else expires.setMonth(expires.getMonth()+1);
      state.billing.current = { planId, status: 'active', expiresAt: expires.toISOString().slice(0,10), autoRenew: true };
      return sendJson(res, 200, { ok: true, billing: state.billing, partner_tier: state.partnerTier, message: `Подписка Pro · ${isYearly?'Год':'Месяц'} активирована` });
    }
    if (pathname === '/api/v1/billing/cancel' && req.method === 'POST') {
      state.partnerTier = 'free';
      state.billing.current = { planId: null, status: 'canceled', expiresAt: null, autoRenew: false };
      return sendJson(res, 200, { ok: true, billing: state.billing, partner_tier: 'free' });
    }

    // 3. Organization & Team RBAC API
    if (pathname === '/api/v1/org' && req.method === 'POST') {
      const body = await parseBody(req);
      if (body.name) state.organization.name = body.name;
      if (body.inn) state.organization.inn = body.inn;
      if (body.kpp) state.organization.kpp = body.kpp;
      if (body.vat_rate !== undefined) state.organization.vat_rate = Number(body.vat_rate);
      if (body.contact) state.organization.contact = body.contact;
      if (body.new_member && body.new_member.email) {
        state.organization.members.push({
          id: 'u' + Date.now(),
          name: body.new_member.name || 'Сотрудник',
          email: body.new_member.email,
          role: body.new_member.role || 'buyer',
          title: body.new_member.title || 'Специалист'
        });
      }
      return sendJson(res, 200, { ok: true, organization: state.organization });
    }

    // 4. Catalog Search & SKU Grouping (LIVE via Delect API when enabled)
    if (pathname === '/api/v1/catalog/search' && req.method === 'GET') {
      const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
      const vendor = (parsedUrl.searchParams.get('vendor') || '').trim();
      const distributor = (parsedUrl.searchParams.get('distributor') || '').trim();
      const category = (parsedUrl.searchParams.get('category') || '').trim();
      const stockOnly = parsedUrl.searchParams.get('stock_only') === '1';
      const useLive = delectState.enabled && (q.length >= 2 || q === '');

      let liveOffers = [];
      if (useLive) {
        const live = await fetchDelectSearch(q || 'SSD', 30);
        if (live && live.length) {
          liveOffers = live;
          // ensure distributors from live exist in state for display
          for (const o of liveOffers) {
            if (!state.distributors.find(d => d.name === o.distributor)) {
              state.distributors.push({
                slug: o.distributor_slug,
                name: o.distributor,
                fx_markup_pct: 1.5,
                verified: false,
                b2b_url: '',
                warehouse: 'Delect (live)',
                updated_mins_ago: 3,
                custom_usd_rate: state.fx.cbr_usd_rub * 1.015
              });
            }
          }
        }
      }

      let list = [...getPublishedOffers(), ...liveOffers].map(normalizeOffer);
      if (q) {
        const cleanQ = q.replace(/[-\s]/g, '');
        list = list.filter(o => {
          const hay = `${o.sku} ${o.name} ${o.vendor} ${o.category}`.toLowerCase();
          const cleanSku = o.sku.toLowerCase().replace(/[-\s]/g, '');
          return hay.includes(q) || cleanSku.includes(cleanQ);
        });
      }
      if (vendor) list = list.filter(o => o.vendor === vendor);
      if (distributor) list = list.filter(o => o.distributor === distributor);
      if (category) list = list.filter(o => o.category === category);
      if (stockOnly) list = list.filter(o => o.stock_qty > 0);

      list.sort((a, b) => a.price_rub - b.price_rub);

      const groupsMap = new Map();
      for (const item of list) {
        if (!groupsMap.has(item.sku)) {
          groupsMap.set(item.sku, {
            sku: item.sku,
            name: item.name,
            vendor: item.vendor,
            category: item.category,
            min_price_rub: item.price_rub,
            max_price_rub: item.price_rub,
            min_price_usd: item.price_usd,
            best_distributor: item.distributor_name,
            best_distributor_slug: item.distributor,
            best_offer_id: item.id,
            total_stock: 0,
            total_transit: 0,
            offers_count: 0,
            history_usd: item.history_usd || [item.price_usd],
            offers: []
          });
        }
        const g = groupsMap.get(item.sku);
        g.total_stock += item.stock_qty;
        g.total_transit += item.transit_qty;
        g.offers_count += 1;
        if (item.price_rub < g.min_price_rub) {
          g.min_price_rub = item.price_rub;
          g.min_price_usd = item.price_usd;
          g.best_distributor = item.distributor_name;
          g.best_distributor_slug = item.distributor;
          g.best_offer_id = item.id;
        }
        if (item.price_rub > g.max_price_rub) g.max_price_rub = item.price_rub;
        g.offers.push(item);
      }

      return sendJson(res, 200, {
        took_ms: Math.max(1, Date.now() - t0),
        fx_policy: state.policies.fx_calculation,
        categories: Array.from(new Set(getPublishedOffers().map(x => x.category))),
        total_offers: list.length,
        grouped_skus: Array.from(groupsMap.values()),
        flat_offers: list
      });
    }

    // 5. Smart Catch & AI Assistant ("Делектус")
    if (pathname === '/api/v1/spec/smart-catch' && req.method === 'POST') {
      const body = await parseBody(req);
      const text = String(body.text || '').trim();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const allOffers = getPublishedOffers().map(normalizeOffer);

      const resolved = lines.map(line => {
        const parts = line.split(/[\t;|,]+|\s{2,}/).map(s => s.trim()).filter(Boolean);
        let token = parts[0] || line;
        let qty = 1;
        if (parts.length >= 2 && /^\d+$/.test(parts[parts.length - 1])) {
          qty = Math.max(1, parseInt(parts[parts.length - 1], 10));
        } else {
          const m = line.match(/^(\S+)\s+(\d+)\s*(?:шт\.?|pcs)?$/i);
          if (m) { token = m[1]; qty = Math.max(1, parseInt(m[2], 10)); }
        }
        const cleanTok = token.toLowerCase().replace(/[-\s]/g, '');
        const matches = allOffers.filter(o => {
          const cSku = o.sku.toLowerCase().replace(/[-\s]/g, '');
          return cSku.includes(cleanTok) || o.name.toLowerCase().includes(token.toLowerCase());
        }).sort((a, b) => a.price_rub - b.price_rub);

        return {
          raw_line: line,
          qty,
          found: matches.length > 0,
          sku: matches[0] ? matches[0].sku : token.toUpperCase(),
          name: matches[0] ? matches[0].name : 'Нет на складах (рекомендуется поставить Капкан)',
          selected_offer: matches[0] || null
        };
      });
      return sendJson(res, 200, { count: resolved.length, items: resolved });
    }

    if (pathname === '/api/v1/ai/assist' && req.method === 'POST') {
      const body = await parseBody(req);
      const prompt = String(body.prompt || '').toLowerCase();
      const all = getPublishedOffers().map(normalizeOffer);

      let picks = [];
      let explanation = '';
      if (prompt.includes('1с') || prompt.includes('сервер') || prompt.includes('xeon')) {
        explanation = 'Подобрана сбалансированная конфигурация сервера 2U под 1С / виртуализацию по живым остаткам складов (с учётом минимальной цены в РФ):';
        const wanted = [
          { sku: 'CSE-825TQC-R802LPB', qty: 1 },
          { sku: 'SRKX0', qty: 2 },
          { sku: 'M321R8GA0BB0-CQK', qty: 4 },
          { sku: 'MZ7L33T8HBLT-00A07', qty: 4 },
          { sku: 'AOC-S3008L-L8E', qty: 1 }
        ];
        picks = wanted.map(w => {
          const best = all.filter(o => o.sku === w.sku && o.stock_qty >= w.qty).sort((a, b) => a.price_rub - b.price_rub)[0]
            || all.filter(o => o.sku === w.sku).sort((a, b) => a.price_rub - b.price_rub)[0];
          return best ? { ...best, rec_qty: w.qty } : null;
        }).filter(Boolean);
      } else if (prompt.includes('ssd') || prompt.includes('диск') || prompt.includes('p28352')) {
        explanation = 'Прямые предложения и подтверждённые серверные аналоги Enterprise SSD 1.92–3.84 ТБ (1 DWPD, защита PLP) со склада:';
        picks = all.filter(o => o.category.includes('SSD')).sort((a, b) => a.price_rub - b.price_rub).slice(0, 4).map(x => ({ ...x, rec_qty: 4 }));
      } else {
        explanation = 'Топ позиций с лучшим соотношением цены и складского запаса по вашему запросу:';
        picks = all.slice(0, 4).map(x => ({ ...x, rec_qty: 2 }));
      }

      return sendJson(res, 200, { explanation, picks });
    }

    // 6. Traps API
    if (pathname === '/api/v1/traps' && req.method === 'GET') {
      return sendJson(res, 200, { items: state.traps });
    }
    if (pathname === '/api/v1/traps' && req.method === 'POST') {
      const body = await parseBody(req);
      const sku = String(body.sku || '').trim().toUpperCase();
      if (!sku) return sendJson(res, 400, { error: 'Укажите артикул' });
      const targetUsd = Number(body.target_price_usd || 0);
      const minQty = Math.max(1, Number(body.min_qty || 1));
      const matching = getPublishedOffers().map(normalizeOffer).filter(o =>
        o.sku.toUpperCase() === sku && o.stock_qty >= minQty && (targetUsd <= 0 || o.price_usd <= targetUsd)
      );
      const newTrap = {
        id: 'trp-' + Date.now(),
        sku,
        target_price_usd: targetUsd || 999999,
        min_qty: minQty,
        channel: body.channel || 'Telegram + Web',
        triggered: matching.length > 0,
        hit_note: matching.length > 0
          ? `Сразу найдено: ${matching[0].distributor_name} — $${matching[0].price_usd} (${matching[0].stock_qty} шт.)`
          : 'Активен · мониторинг новых прайсов каждые 5 мин'
      };
      state.traps.unshift(newTrap);
      return sendJson(res, 201, { trap: newTrap });
    }

    // 7. Partner Portal APIs (Implements Policy 1A/1B/1C, Policy 2A/2B/2C, Policy 5A/5B!)
    if (pathname === '/api/v1/partner/offers' && req.method === 'GET') {
      const allNorm = getPublishedOffers().map(normalizeOffer);
      const mineRaw = state.offers.filter(o => o.distributor === state.partnerSlug).map(normalizeOffer);
      const visMode = state.policies.partner_market_visibility; // '1A' | '1B' | '1C'

      const enriched = mineRaw.map(item => {
        if (visMode === '1A') {
          return { ...item, market_benchmark: { status: 'blind', text: 'Скрыто политикой 1А (Полная изоляция)' } };
        }
        const peers = allNorm.filter(p => p.sku === item.sku && p.distributor !== state.partnerSlug);
        if (peers.length === 0) {
          return { ...item, market_benchmark: { status: 'unique', text: 'Эксклюзив на витрине' } };
        }
        const bestPeer = peers.sort((a, b) => a.price_rub - b.price_rub)[0];
        const diffPct = Math.round(((item.price_rub - bestPeer.price_rub) / bestPeer.price_rub) * 1000) / 10;
        if (visMode === '1B') {
          return {
            ...item,
            market_benchmark: diffPct <= 0
              ? { status: 'best', text: `Лучшая цена (${Math.abs(diffPct)}% выгоднее рынка)` }
              : { status: 'higher', text: `+${diffPct}% к лучшей цене витрины` }
          };
        }
        // 1C: Full hybrid — reveals best competitor name & price
        return {
          ...item,
          market_benchmark: diffPct <= 0
            ? { status: 'best', text: `Лидер (ближайший: ${bestPeer.distributor_name} за $${bestPeer.price_usd})` }
            : { status: 'higher', text: `+${diffPct}% (лидер: ${bestPeer.distributor_name} за $${bestPeer.price_usd})` }
        };
      });

      const demandLocked = state.policies.monetization_model === '5B' && state.partnerTier === 'free';

      return sendJson(res, 200, {
        partner_slug: state.partnerSlug,
        visibility_policy: visMode,
        moderation_policy: state.policies.partner_moderation,
        monetization_policy: state.policies.monetization_model,
        partner_tier: state.partnerTier,
        demand_locked: demandLocked,
        offers: enriched,
        moderation_queue: state.moderationQueue,
        imports: state.partnerImports,
        auto_feeds: state.partnerAutoFeeds,
        missed_demand: state.missedDemand,
        full_market_catalog: visMode === '1C' ? allNorm : null
      });
    }

    if (pathname === '/api/v1/partner/import-paste' && req.method === 'POST') {
      const body = await parseBody(req);
      const rawText = String(body.text || '').trim();
      const previewOnly = Boolean(body.preview_only);
      const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const modPolicy = state.policies.partner_moderation; // '2A' | '2B' | '2C'

      const parsedRows = [];
      const errors = [];
      const seenSkus = new Set();

      lines.forEach((line, idx) => {
        if (idx === 0 && /артикул|sku|part|наименование/i.test(line)) return;
        const cols = line.includes('\t') ? line.split('\t').map(s => s.trim()) : line.split(/[;|]+/).map(s => s.trim());
        if (cols.length < 3) {
          errors.push({ line: idx + 1, reason: 'Недостаточно колонок (минимум: Артикул | Наименование | Цена)' });
          return;
        }
        const [skuRaw, nameRaw, vendorOrPrice, col4, col5, col6, col7] = cols;
        const sku = (skuRaw || '').toUpperCase();
        let vendor = 'OEM', price = 0, currency = 'USD', stockQty = 10, transitQty = 0;

        if (cols.length >= 5) {
          vendor = vendorOrPrice || 'OEM';
          price = parseFloat(String(col4 || '0').replace(/\s/g, '').replace(',', '.'));
          currency = (col5 || 'USD').toUpperCase().includes('RUB') || (col5 || '').includes('₽') ? 'RUB' : 'USD';
          stockQty = parseInt(col6 || '10', 10); if (isNaN(stockQty)) stockQty = 10;
          transitQty = parseInt(col7 || '0', 10) || 0;
        } else {
          price = parseFloat(String(vendorOrPrice || '0').replace(/\s/g, '').replace(',', '.'));
          currency = price > 10000 ? 'RUB' : 'USD';
          stockQty = parseInt(col4 || '10', 10); if (isNaN(stockQty)) stockQty = 10;
        }

        if (!sku) return errors.push({ line: idx + 1, reason: 'Пустой артикул' });
        if (!price || isNaN(price) || price <= 0) return errors.push({ line: idx + 1, reason: `Отклонено: нулевая цена (${sku})` });
        if (seenSkus.has(sku)) return errors.push({ line: idx + 1, reason: `Дубликат артикула ${sku} в пакете` });
        seenSkus.add(sku);

        let targetStatus = 'published';
        let modNote = 'Автопубликация';
        const existing = state.offers.find(o => o.distributor === state.partnerSlug && o.sku.toUpperCase() === sku);

        if (modPolicy === '2C') {
          targetStatus = 'pending_moderation';
          modNote = 'В очередь модератора (Политика 2В)';
        } else if (modPolicy === '2A') {
          if (!state.partnerVerifiedFirstUpload) {
            targetStatus = 'pending_moderation';
            modNote = '1-я загрузка нового ЮЛ: проверка модератором (2А)';
          } else if (existing && (price / existing.price < 0.5 || price / existing.price > 1.7)) {
            targetStatus = 'anomaly_hold';
            modNote = `Задержано фильтром аномалий >50% (было ${existing.price} → ${price})`;
          }
        } else if (modPolicy === '2B') {
          targetStatus = 'published';
          modNote = state.partnerVerifiedFirstUpload ? 'Мгновенно (Проверенный склад)' : 'Мгновенно с меткой «Непроверенный склад» (2Б)';
        }

        parsedRows.push({
          sku,
          name: nameRaw || `Оборудование ${sku}`,
          vendor,
          category: 'Партнёрский прайс',
          price,
          currency,
          stock_qty: stockQty,
          stock_raw: String(stockQty),
          transit_qty: transitQty,
          old_price: existing ? existing.price : null,
          target_status: targetStatus,
          mod_note: modNote
        });
      });

      let heldCount = 0;
      let pubCount = 0;
      if (!previewOnly && parsedRows.length > 0) {
        for (const r of parsedRows) {
          if (r.target_status !== 'published') {
            heldCount++;
            state.moderationQueue.unshift({
              q_id: 'mod-' + Date.now() + '-' + Math.floor(Math.random() * 100),
              sku: r.sku,
              name: r.name,
              vendor: r.vendor,
              distributor: state.partnerSlug,
              old_price: r.old_price,
              price: r.price,
              currency: r.currency,
              stock_qty: r.stock_qty,
              transit_qty: r.transit_qty,
              reason: r.mod_note,
              created_at: 'Только что'
            });
            continue;
          }
          pubCount++;
          const existingIdx = state.offers.findIndex(o => o.distributor === state.partnerSlug && o.sku.toUpperCase() === r.sku);
          if (existingIdx >= 0) {
            state.offers[existingIdx] = {
              ...state.offers[existingIdx],
              name: r.name,
              vendor: r.vendor,
              price: r.price,
              currency: r.currency,
              stock_qty: r.stock_qty,
              stock_raw: r.stock_raw,
              transit_qty: r.transit_qty,
              status: 'published',
              updated_mins_ago: 0
            };
          } else {
            state.offers.unshift({
              id: state.nextOfferId++,
              sku: r.sku,
              name: r.name,
              vendor: r.vendor,
              category: r.category,
              distributor: state.partnerSlug,
              price: r.price,
              currency: r.currency,
              vat_included: true,
              stock_qty: r.stock_qty,
              stock_raw: r.stock_raw,
              transit_qty: r.transit_qty,
              transit_date: r.transit_qty > 0 ? '2026-12-24' : '',
              status: 'published',
              history_usd: [r.price],
              updated_mins_ago: 0
            });
          }
        }
        state.partnerImports.unshift({
          id: 'imp-' + Date.now().toString().slice(-4),
          created_at: 'Только что',
          source: `Smart Paste (${modPolicy})`,
          total_rows: lines.length,
          accepted_rows: pubCount,
          held_rows: heldCount,
          skipped_rows: errors.length,
          status: pubCount > 0 ? 'published' : 'moderation'
        });
      }

      return sendJson(res, 200, {
        preview_only: previewOnly,
        accepted_count: parsedRows.filter(x => x.target_status === 'published').length,
        held_count: parsedRows.filter(x => x.target_status !== 'published').length,
        skipped_count: errors.length,
        rows: parsedRows,
        errors
      });
    }

    if (pathname === '/api/v1/partner/moderation-act' && req.method === 'POST') {
      const body = await parseBody(req);
      const idx = state.moderationQueue.findIndex(m => m.q_id === body.q_id);
      if (idx === -1) return sendJson(res, 404, { error: 'Запись не найдена' });
      const item = state.moderationQueue.splice(idx, 1)[0];

      if (body.action === 'approve') {
        const exIdx = state.offers.findIndex(o => o.distributor === item.distributor && o.sku.toUpperCase() === item.sku.toUpperCase());
        if (exIdx >= 0) {
          state.offers[exIdx].price = item.price;
          state.offers[exIdx].stock_qty = item.stock_qty;
          state.offers[exIdx].status = 'published';
          state.offers[exIdx].updated_mins_ago = 0;
        } else {
          state.offers.unshift({
            id: state.nextOfferId++,
            sku: item.sku,
            name: item.name,
            vendor: item.vendor,
            category: 'Партнёрский прайс',
            distributor: item.distributor,
            price: item.price,
            currency: item.currency,
            vat_included: true,
            stock_qty: item.stock_qty,
            stock_raw: String(item.stock_qty),
            transit_qty: item.transit_qty,
            transit_date: '',
            status: 'published',
            history_usd: [item.price],
            updated_mins_ago: 0
          });
        }
      }
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/v1/partner/offer-update' && req.method === 'POST') {
      const body = await parseBody(req);
      const id = Number(body.id);
      const idx = state.offers.findIndex(o => o.id === id && o.distributor === state.partnerSlug);
      if (idx === -1) return sendJson(res, 404, { error: 'Позиция не найдена' });
      if (body.price !== undefined && Number(body.price) > 0) state.offers[idx].price = Number(body.price);
      if (body.stock_qty !== undefined && Number(body.stock_qty) >= 0) {
        state.offers[idx].stock_qty = Number(body.stock_qty);
        state.offers[idx].stock_raw = String(body.stock_qty);
      }
      if (body.transit_qty !== undefined && Number(body.transit_qty) >= 0) {
        state.offers[idx].transit_qty = Number(body.transit_qty);
      }
      state.offers[idx].updated_mins_ago = 0;
      return sendJson(res, 200, { ok: true, offer: normalizeOffer(state.offers[idx]) });
    }

    // 8. Developer Portal & Live NDJSON / ETag / MCP
    if (pathname === '/api/v1/dev/tokens' && req.method === 'POST') {
      const body = await parseBody(req);
      const mode = body.mode === 'sample' ? 'sample' : 'live';
      const newTok = {
        id: 'tok_' + Date.now(),
        label: body.label || (mode === 'live' ? 'Новый контур 1С / ERP' : 'Sandbox тест'),
        token: (mode === 'live' ? 'dlk_live_' : 'dlk_test_') + crypto.randomBytes(14).toString('hex'),
        mode,
        bound_ip: mode === 'live' ? 'Привяжется при 1-м запросе' : 'Любой IP',
        scopes: ['read:export', 'read:search', 'mcp:tools'],
        rpm_limit: mode === 'live' ? 60 : 20,
        rph_limit: mode === 'live' ? 600 : 200,
        requests_today: 0,
        created_at: '2026-12-09'
      };
      state.apiTokens.unshift(newTok);
      return sendJson(res, 201, { token: newTok });
    }

    if (pathname.startsWith('/api/v1/lite/export/') && req.method === 'GET') {
      const slug = decodeURIComponent(pathname.replace('/api/v1/lite/export/', '').trim());
      const authHeader = req.headers['authorization'] || '';
      const apiKey = req.headers['x-delect-api-key'] || authHeader.replace(/^Bearer\s+/i, '').trim();
      const tokObj = state.apiTokens.find(t => t.token === apiKey);

      if (!tokObj) {
        logApiCall('GET', pathname, 401, Date.now() - t0, apiKey, '401 Unauthorized: неверный токен');
        return sendJson(res, 401, { error: 'invalid_api_key', message: 'Передайте действующий Bearer токен' });
      }

      const etag = computeDistributorEtag(slug);
      const ifNoneMatch = req.headers['if-none-match'];
      tokObj.requests_today += 1;

      if (ifNoneMatch && ifNoneMatch === etag) {
        logApiCall('GET', pathname, 304, Date.now() - t0, apiKey, `304 Not Modified (ETag ${etag})`);
        res.writeHead(304, {
          'ETag': etag,
          'X-RateLimit-Limit': String(tokObj.rpm_limit),
          'X-RateLimit-Remaining': String(Math.max(0, tokObj.rpm_limit - 1))
        });
        return res.end();
      }

      let items = getPublishedOffers()
        .filter(o => slug.toLowerCase() === 'all' ? true : o.distributor.toLowerCase() === slug.toLowerCase())
        .map(normalizeOffer)
        .filter(o => o.price_rub > 0 && (o.stock_qty > 0 || o.transit_qty > 0));

      const isSample = tokObj.mode === 'sample';
      if (isSample) items = items.slice(0, 100);

      const ndjsonLines = items.map(o => JSON.stringify({
        offer_id: o.id,
        updated_at: new Date(Date.now() - o.updated_mins_ago * 60000).toISOString(),
        name: o.name,
        part_number: o.sku,
        vendor: o.vendor,
        distributor: o.distributor,
        price_rub: o.price_rub,
        price_usd: o.price_usd,
        price_currency: o.currency,
        fx_policy: state.policies.fx_calculation,
        stock: o.stock_qty,
        transit: o.transit_qty > 0 ? `${o.transit_qty} (${o.transit_date || 'в пути'})` : 0
      }));

      const eofMarker = {
        _eof: true,
        count: ndjsonLines.length,
        distributor: slug,
        etag,
        generated_at: new Date().toISOString()
      };
      if (isSample) eofMarker.sample = true;
      ndjsonLines.push(JSON.stringify(eofMarker));

      logApiCall('GET', pathname, 200, Date.now() - t0, apiKey, `NDJSON: ${items.length} строк (${etag})`);
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'ETag': etag,
        'X-Delect-Sample': isSample ? 'true' : 'false',
        'X-RateLimit-Remaining': String(Math.max(0, tokObj.rpm_limit - 1))
      });
      return res.end(ndjsonLines.join('\n') + '\n');
    }

    if (pathname === '/mcp' && req.method === 'POST') {
      const body = await parseBody(req);
      const toolName = body.tool || 'catalog_find';
      const args = body.arguments || {};
      const q = String(args.query || 'MZ7L33T8HBLT').toLowerCase();
      const matches = getPublishedOffers().map(normalizeOffer)
        .filter(o => o.sku.toLowerCase().includes(q) || o.name.toLowerCase().includes(q))
        .sort((a, b) => a.price_rub - b.price_rub).slice(0, 5);

      logApiCall('POST', `/mcp (${toolName})`, 200, Date.now() - t0, 'mcp-client', `Отдано ${matches.length} позиций`);
      return sendJson(res, 200, {
        jsonrpc: '2.0',
        id: body.id || 1,
        result: {
          tool: toolName,
          fx_policy: state.policies.fx_calculation,
          fx_usd_rub: state.fx.cbr_usd_rub,
          matches: matches.map(m => ({
            sku: m.sku,
            name: m.name,
            distributor: m.distributor_name,
            price_usd: m.price_usd,
            price_rub: m.price_rub,
            stock_qty: m.stock_qty
          }))
        }
      });
    }

    // ===== Delect Live API bridge endpoints =====
    if (pathname === '/api/v1/delect/status' && req.method === 'GET') {
      return sendJson(res, 200, {
        enabled: delectState.enabled,
        mode: delectState.mode,
        credentialsConfigured: delectCredentialsConfigured,
        tokenExp: delectState.tokenExp || null,
        tokenExpHuman: delectState.tokenExp ? new Date(delectState.tokenExp*1000).toISOString() : null,
        lastSyncAt: delectState.lastSyncAt,
        lastError: delectState.lastError,
        liveOffersCount: delectState.liveOffersCount,
        cacheSize: delectLiveCache.size,
        livePulse: delectState.livePulse || null
      });
    }
    if (pathname === '/api/v1/delect/toggle' && req.method === 'POST') {
      const body = await parseBody(req);
      if (body.enabled === true && !delectCredentialsConfigured) {
        return sendJson(res, 400, { ok: false, enabled: false, error: 'missing_credentials' });
      }
      if (typeof body.enabled === 'boolean') delectState.enabled = body.enabled;
      delectState.mode = delectState.enabled ? 'live-proxy' : 'demo';
      return sendJson(res, 200, { ok: true, enabled: delectState.enabled, mode: delectState.mode });
    }
    if (pathname === '/api/v1/delect/sync' && req.method === 'POST') {
      const body = await parseBody(req);
      const q = String(body.q || 'Xeon').trim();
      const live = await fetchDelectSearch(q, Number(body.limit||20));
      return sendJson(res, 200, { ok: true, q, count: live ? live.length : 0, items: (live||[]).slice(0,5) });
    }
    if (pathname === '/api/v1/delect/live-search' && req.method === 'GET') {
      const q = (parsedUrl.searchParams.get('q')||'').trim();
      const live = await fetchDelectSearch(q||'SSD', Number(parsedUrl.searchParams.get('limit')||10));
      return sendJson(res, 200, { q, count: live?live.length:0, items: live||[], cached: false });
    }

    // Static files
    let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: 'internal_error', message: err.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CoffeeIT B2B server running on http://0.0.0.0:${PORT}`);
  console.log(`[Delect] ${delectState.enabled ? 'live proxy enabled' : 'demo mode; credentials not configured or integration disabled'}`);
  // Refresh an authenticated session periodically, and warm a few common search queries.
  setInterval(async ()=>{
    if (delectState.enabled && (!delectState.tokenExp || delectState.tokenExp - Math.floor(Date.now()/1000) < 3600)) {
      await delectLogin();
    }
  }, 60*60*1000);
  if (delectState.enabled) {
    setTimeout(async ()=>{
      for (const q of ['SSD','DDR5','Xeon','RTX','2U']) await fetchDelectSearch(q, 10);
      console.log('[Delect] warm cache done, size', delectLiveCache.size);
    }, 5000);
  }
});
