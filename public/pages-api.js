/* GitHub Pages demo adapter. The Node server remains the source of the full API. */
(() => {
  const isGitHubPages = location.hostname.endsWith('github.io') && location.pathname.startsWith('/b2b/');
  if (!isGitHubPages) return;

  const nativeFetch = window.fetch.bind(window);
  const fxRate = 83.7995;
  let seedPromise;
  const state = {
    policies: { partner_market_visibility: '1B', partner_moderation: '2A', org_role_model: '3A', fx_calculation: '4A', monetization_model: '5B' },
    tier: 'pro',
    verified: true,
    traps: JSON.parse(localStorage.getItem('coffeeit_pages_traps') || 'null') || [
      { id: 'trp-1', sku: 'MZ7L33T8HBLT-00A07', target_price_usd: 2350, min_qty: 10, channel: 'Telegram + Web', triggered: true, hit_note: 'Партнёр-Демо — $2,345.00 (18 шт.)' },
      { id: 'trp-2', sku: 'P28352-B21', target_price_usd: 1950, min_qty: 4, channel: 'Telegram', triggered: false, hit_note: 'Демо-мониторинг' }
    ]
  };
  const org = {
    name: 'ООО «ИТ-Коф Интеграция»', inn: '772583832100', kpp: '772501001', ogrn: '1157746912044',
    address: 'г. Москва, ул. Автозаводская, д. 23А, корп. 2', vat_rate: 20,
    contact: 'Отдел корпоративных поставок · it-cof@yandex.ru · +7 (495) 120-56-56', plan: 'Architect Pro',
    members: [
      { id: 'u1', name: 'Алексей Смирнов', email: 'it-cof@yandex.ru', role: 'owner', title: 'Руководитель B2B' },
      { id: 'u2', name: 'Мария Волкова', email: 'zakupki@it-cof.ru', role: 'buyer', title: 'Менеджер по закупкам' },
      { id: 'u3', name: 'Дмитрий Орлов', email: 'sklad@it-cof.ru', role: 'partner', title: 'Менеджер прайсов' }
    ]
  };
  const billing = {
    trialDays: 3, demoNote: 'Демо-доступ Pro на 3 дня — без карты, после первой загрузки прайса',
    plans: [
      { id: 'monthly', name: 'Pro · Месяц', price: 16000, priceLabel: '16 000 ₽', interval: 'мес', intervalFull: 'в месяц', hint: 'Отмена в 1 клик', popular: false },
      { id: 'yearly', name: 'Pro · Год', price: 60000, priceLabel: '60 000 ₽', interval: 'год', intervalFull: 'в год', hint: 'Эквивалент 5 000 ₽/мес', badge: 'Выгоднее', popular: true }
    ], current: { planId: 'yearly', status: 'active', expiresAt: '2027-12-09', autoRenew: true },
    features: ['Упущенный спрос', 'Авто-прайсы по ссылке', 'Приоритет выдачи', 'Безлимит Smart Catch', 'Поддержка менеджера']
  };

  const readSeed = () => seedPromise ||= nativeFetch(new URL('seed_data.json', document.baseURI)).then(r => {
    if (!r.ok) throw new Error('Не удалось загрузить демо-каталог');
    return r.json();
  });
  const normalized = async () => {
    const seed = await readSeed();
    const distByName = Object.fromEntries(seed.distributors.map(d => [d.name, d]));
    return seed.offers.map(o => {
      const d = distByName[o.distributor] || { name: o.distributor, warehouse: 'Москва', fx_markup_pct: 1.5, verified: true };
      const rate = fxRate * (1 + (d.fx_markup_pct || 0) / 100);
      const usd = o.currency === 'USD' ? Number(o.price) : Number(o.price) / rate;
      const rub = o.currency === 'USD' ? Number(o.price) * rate : Number(o.price);
      const stock_tier = o.stock_qty >= 100 ? 'high' : o.stock_qty >= 10 ? 'medium' : o.stock_qty > 0 ? 'low' : o.transit_qty ? 'transit' : 'out';
      const stock_label = o.stock_qty >= 100 ? `Много · ${o.stock_qty} шт.` : o.stock_qty >= 10 ? `Средне · ${o.stock_qty} шт.` : o.stock_qty > 0 ? `Мало · ${o.stock_qty} шт.` : o.transit_qty ? `Транзит · ${o.transit_qty} шт.` : 'Под заказ';
      return { ...o, distributor_name: d.name || o.distributor, warehouse: d.warehouse || 'Москва', verified_supplier: d.verified !== false,
        fx_mode: `Курс пост. (+${d.fx_markup_pct || 0}%)`, fx_rate_used: Math.round(rate * 100) / 100,
        price_rub: Math.round(rub * 100) / 100, price_usd: Math.round(usd * 100) / 100, stock_tier, stock_label,
        history_usd: [usd * 1.04, usd * 1.02, usd * 1.01, usd].map(v => Math.round(v * 100) / 100) };
    });
  };
  const catalog = async (url) => {
    const params = new URL(url).searchParams;
    const q = (params.get('q') || '').trim().toLowerCase();
    let offers = await normalized();
    if (q) offers = offers.filter(o => `${o.sku} ${o.name} ${o.vendor} ${o.category}`.toLowerCase().includes(q) || o.sku.toLowerCase().replace(/[-\s]/g, '').includes(q.replace(/[-\s]/g, '')));
    if (params.has('vendor')) offers = offers.filter(o => o.vendor === params.get('vendor'));
    if (params.has('distributor')) offers = offers.filter(o => o.distributor === params.get('distributor'));
    if (params.has('category')) offers = offers.filter(o => o.category === params.get('category'));
    if (params.get('stock_only') === '1') offers = offers.filter(o => o.stock_qty > 0);
    offers.sort((a, b) => a.price_rub - b.price_rub);
    const groups = new Map();
    for (const offer of offers) {
      let g = groups.get(offer.sku);
      if (!g) {
        g = { sku: offer.sku, name: offer.name, vendor: offer.vendor, category: offer.category, min_price_rub: offer.price_rub,
          max_price_rub: offer.price_rub, min_price_usd: offer.price_usd, best_distributor: offer.distributor_name,
          best_distributor_slug: offer.distributor, best_offer_id: offer.id, total_stock: 0, total_transit: 0,
          offers_count: 0, history_usd: offer.history_usd, offers: [] };
        groups.set(offer.sku, g);
      }
      g.total_stock += Number(offer.stock_qty || 0); g.total_transit += Number(offer.transit_qty || 0); g.offers_count++;
      if (offer.price_rub < g.min_price_rub) Object.assign(g, { min_price_rub: offer.price_rub, min_price_usd: offer.price_usd, best_distributor: offer.distributor_name, best_distributor_slug: offer.distributor, best_offer_id: offer.id });
      g.max_price_rub = Math.max(g.max_price_rub, offer.price_rub); g.offers.push(offer);
    }
    const seed = await readSeed();
    return { took_ms: 1, fx_policy: state.policies.fx_calculation, categories: [...new Set(seed.offers.map(o => o.category))], total_offers: offers.length, grouped_skus: [...groups.values()], flat_offers: offers };
  };
  const bootstrap = async role => {
    const seed = await readSeed();
    const offers = await normalized();
    const distributors = seed.distributors.map(d => ({ ...d, custom_usd_rate: Math.round(fxRate * (1 + (d.fx_markup_pct || 0) / 100) * 100) / 100 }));
    const payload = {
      boot_ms: 1, policies: state.policies, partner_tier: state.tier, partner_verified: state.verified, organization: org, role,
      fx: { cbr_usd_rub: fxRate, cbr_prev_usd_rub: 83.2502, cbr_change_pct: 0.66, cny_rub: 11.64, updated_at: '2026-12-09T10:30:00+03:00' },
      delect: { enabled: false, mode: 'static-demo', lastSyncAt: null, lastError: null, liveOffersCount: 0 },
      pulse: { total_offers: 774594 + offers.length - seed.offers.length, demo_live_offers: offers.length, unique_skus: new Set(offers.map(o => o.sku)).size,
        distributors_count: distributors.length, vendors_count: 2566, in_stock_offers: offers.filter(o => o.stock_qty > 0).length,
        transit_offers: offers.filter(o => o.transit_qty > 0).length, last_snapshot: 'Демо-каталог · статическая версия GitHub Pages' },
      distributors, projects: [
        { id: 'prj-1', title: 'ЦОД «ТехноПром» — Серверный узел 2U (4 ноды)', client: 'АО «ТехноПром Холдинг»', inn: '7704819201', stage: 'КП отправлено', deadline: '15.12.2026', margin_pct: 12, updated_at: 'Сегодня, 10:15' },
        { id: 'prj-2', title: 'Модернизация СХД под 1С:ERP (Ритейл)', client: 'ООО «СеверТорг Логистика»', inn: '7810445912', stage: 'Подбор аналогов', deadline: '18.12.2026', margin_pct: 15, updated_at: 'Вчера, 17:40' }
      ], traps_count: state.traps.length, traps_triggered: state.traps.filter(t => t.triggered).length, moderation_queue_count: 1, billing
    };
    if (role === 'partner') payload.partner = { slug: 'Partner-Demo', company_title: 'ООО «ИТ-Коф Поставка»', tier: state.tier, verified: state.verified, offers_count: offers.filter(o => o.distributor === 'Partner-Demo').length, moderation_count: 1, imports: [], auto_feeds: [], billing };
    if (role === 'developer') payload.developer = { tokens: [], webhooks: [], logs: [], mcp_endpoint: '/mcp' };
    return payload;
  };
  const partnerOffers = async () => {
    const all = await normalized();
    return { partner_slug: 'Partner-Demo', visibility_policy: state.policies.partner_market_visibility, moderation_policy: state.policies.partner_moderation,
      monetization_policy: state.policies.monetization_model, partner_tier: state.tier, demand_locked: false,
      offers: all.filter(o => o.distributor === 'Partner-Demo').map(o => ({ ...o, market_benchmark: { status: 'best', text: 'Демо-цена на витрине' } })),
      moderation_queue: [], imports: [], auto_feeds: [], missed_demand: (await readSeed()).missed_demand || [], full_market_catalog: null };
  };
  const json = value => Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }));

  window.fetch = async (input, options = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (!(url.pathname.startsWith('/api/') || url.pathname === '/mcp')) return nativeFetch(input, options);
    const method = (options.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    let body = {};
    try { body = JSON.parse(options.body || '{}'); } catch (_) {}
    if (url.pathname === '/api/v1/bootstrap') return json(await bootstrap(url.searchParams.get('role') || 'buyer'));
    if (url.pathname === '/api/v1/catalog/search') return json(await catalog(url.href));
    if (url.pathname === '/api/v1/traps' && method === 'GET') return json({ items: state.traps });
    if (url.pathname === '/api/v1/traps' && method === 'POST') {
      state.traps.unshift({ id: `trp-${Date.now()}`, sku: body.sku || '', target_price_usd: Number(body.target_price_usd || 0), min_qty: Number(body.min_qty || 1), channel: 'Telegram + Web', triggered: false, hit_note: 'Демо: мониторинг не выполняется на GitHub Pages' });
      localStorage.setItem('coffeeit_pages_traps', JSON.stringify(state.traps)); return json({ ok: true, item: state.traps[0] });
    }
    if (url.pathname === '/api/v1/partner/offers') return json(await partnerOffers());
    if (url.pathname === '/api/v1/billing/plans') return json(billing);
    if (url.pathname === '/api/v1/billing/checkout') return json({ ok: true, message: 'Демо-режим: платёж не выполнялся', billing, partner_tier: state.tier });
    if (url.pathname === '/api/v1/billing/cancel') return json({ ok: true, billing, partner_tier: state.tier });
    if (url.pathname === '/api/v1/spec/smart-catch') return json({ count: 0, items: [] });
    if (url.pathname === '/api/v1/ai/assist') return json({ explanation: 'В статической демо-версии AI-подбор отключён. Используйте поиск по каталогу.', picks: [] });
    if (url.pathname === '/api/v1/partner/import-paste') return json({ accepted_count: 0, held_count: 0, skipped_count: 0, errors: [], items: [] });
    if (url.pathname === '/mcp') return json({ error: 'MCP недоступен в статической версии GitHub Pages' });
    return json({ ok: true, demo: true });
  };
})();
