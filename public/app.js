// CoffeeIT B2B v3.2 — Final (без режима разработчика, демо 3 дня)
const FINAL_MODE = true; // финальный весь функционал без dev — демо 3 дня
const appState = {
  role: 'buyer',
  activeTab: 'catalog',
  boot: null,
  // Theme & Density
  theme: localStorage.getItem('delect_theme_v3') || 'light',
  compact: localStorage.getItem('delect_density') === 'compact',
  // Buyer
  searchQuery: '',
  selectedVendor: '',
  selectedDistributor: '',
  selectedCategory: '',
  stockOnly: false,
  groupBySku: true,
  catalogSort: 'price-asc',
  expandedSkus: new Set(['MZ7L33T8HBLT-00A07']),
  catalogData: { grouped_skus: [], flat_offers: [], total_offers: 0, took_ms: 0, categories: [] },
  specItems: [
    { sku: 'CSE-825TQC-R802LPB', qty: 1, selectedOfferId: 1013 },
    { sku: 'SRKX0', qty: 2, selectedOfferId: 1014 },
    { sku: 'M321R8GA0BB0-CQK', qty: 8, selectedOfferId: 1019 },
    { sku: 'MZ7L33T8HBLT-00A07', qty: 4, selectedOfferId: 1007 }
  ],
  marginPct: 12,
  clientName: 'АО «ТехноПром Холдинг»',
  traps: [],
  // Partner
  partnerData: { offers: [], imports: [], missed_demand: [], moderation_queue: [], auto_feeds: [], demand_locked: false },
  partnerPastePreview: null,
  // Developer
  lastEtag: '',
  playgroundOutput: 'Нажмите «Выполнить запрос», чтобы проверить реальный NDJSON-поток и экономию трафика через 304 Not Modified.',
  aiResults: null,
  // SKU Drawer
  skuDrawerData: null
};

// Apply saved theme
document.documentElement.setAttribute('data-theme', appState.theme === 'light' ? 'light' : 'dark');
document.body.setAttribute('data-theme', appState.theme === 'light' ? 'light' : 'dark');
if (appState.compact) document.body.classList.add('compact-density');

function fmtRub(n){ return Number(n||0).toLocaleString('ru-RU',{minimumFractionDigits:0,maximumFractionDigits:0})+' ₽'; }
function fmtUsd(n){ return '$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function escHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function showToast(msg){
  const el=document.getElementById('toast');
  el.textContent=msg;
  el.classList.add('show');
  clearTimeout(window._toastTimer);
  window._toastTimer=setTimeout(()=>el.classList.remove('show'),3400);
}
function copyText(txt,label='Скопировано'){
  navigator.clipboard?.writeText(txt);
  showToast(`${label}: ${txt}`);
}
function toggleTheme(){
  appState.theme = appState.theme==='dark'?'light':'dark';
  localStorage.setItem('delect_theme',appState.theme);
  localStorage.setItem('delect_theme_v3',appState.theme);
  document.documentElement.setAttribute('data-theme',appState.theme==='light'?'light':'dark');
  document.body.setAttribute('data-theme',appState.theme==='light'?'light':'dark');
  document.getElementById('theme-btn').textContent = appState.theme==='light'?'🌙':'☀️';
}
function toggleDensity(){
  appState.compact=!appState.compact;
  localStorage.setItem('delect_density', appState.compact?'compact':'comfortable');
  document.body.classList.toggle('compact-density', appState.compact);
  showToast(appState.compact?'Компактная плотность строк':'Комфортная плотность строк');
}
document.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('theme-btn').textContent = appState.theme==='light'?'🌙':'☀️';
  if(appState.compact) document.body.classList.add('compact-density');
});

// Boot
async function loadBootstrap(){
  const t0=performance.now();
  const r=await fetch(`/api/v1/bootstrap?role=${encodeURIComponent(appState.role)}`);
  const data=await r.json();
  appState.boot=data;
  const clientMs=Math.round(performance.now()-t0);
  const domNodes=document.querySelectorAll('*').length;
  const pill=document.getElementById('boot-perf-pill');
  if(pill) pill.textContent=`1 запрос · ${clientMs} мс · ${domNodes} DOM`;
  applyFinalMode();
  const fxVal=document.getElementById('fx-val');
  if(fxVal){
    fxVal.textContent=data.fx.cbr_usd_rub.toFixed(2).replace('.',',')+' ₽';
    document.getElementById('fx-delta').textContent=`${data.fx.cbr_change_pct>0?'+':''}${data.fx.cbr_change_pct}%`;
  }
  renderPolicyStrip();
}
function renderPolicyStrip(){
  const bar=document.getElementById('policy-tags-bar');
  if(!bar || !appState.boot) return;
  const p=appState.boot.policies;
  const tier=appState.boot.partner_tier;
  const ver=appState.boot.partner_verified?'✔ Вериф.':'⚠ Непроверен';
  const labels={
    partner_market_visibility: { '1A':'1А Слепота', '1B':'1Б Обезличенный бенчмарк ✓', '1C':'1В Гибрид (видно конкурентов)' },
    partner_moderation: { '2A':'2А Вериф. + аномалии ✓', '2B':'2Б Мгновенно', '2C':'2В Ручная очередь' },
    org_role_model: { '3A':'3А Единая орг. + RBAC ✓', '3B':'3Б Изолированные кабинеты' },
    fx_calculation: { '4A':'4А Курс поставщика ✓', '4B':'4Б Строго ЦБ' },
    monetization_model: { '5A':'5А Партнёры бесплатно', '5B':'5Б Партнёр Pro + Paywall ✓' }
  };
  bar.innerHTML=`
    <span class="policy-tag" onclick="openPolicyLab()" title="Нажмите чтобы переключить версии"><b>${labels.partner_market_visibility[p.partner_market_visibility]}</b></span>
    <span class="policy-tag" onclick="openPolicyLab()"><b>${labels.partner_moderation[p.partner_moderation]}</b></span>
    <span class="policy-tag" onclick="openPolicyLab()"><b>${labels.org_role_model[p.org_role_model]}</b></span>
    <span class="policy-tag" onclick="openPolicyLab()"><b>${labels.fx_calculation[p.fx_calculation]}</b></span>
    <span class="policy-tag" onclick="openPolicyLab()"><b>${labels.monetization_model[p.monetization_model]}</b> · ${tier.toUpperCase()} · ${ver}</span>
  `;
}
function applyFinalMode(){
  const hide = FINAL_MODE && !new URLSearchParams(location.search).has('dev');
  const btn=document.getElementById('dev-role-btn');
  if(btn) btn.style.display = hide ? 'none' : '';
  // также скрываем кнопку конструктора версий в финале
  const lab=document.querySelector('.lab-trigger-btn');
  if(lab && FINAL_MODE) lab.style.display='none';
  // финальный баннер — демо 3 дня
  if(FINAL_MODE && hide && !document.getElementById('final-demo-banner')){
    const strip=document.querySelector('.policy-strip');
    if(strip){
      const banner=document.createElement('div');
      banner.id='final-demo-banner';
      banner.style.cssText='background:linear-gradient(90deg,#eef6ff 0%,#f0eefb 100%);border-bottom:1px solid #d6e2f5;color:#1e3a5f;font-size:12.5px;padding:7px 16px;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;';
      banner.innerHTML='<span style="background:var(--blue);color:#fff;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;">ФИНАЛ — без режима разработчика</span><span>Весь бизнес-функционал открыт · <strong>Демо Pro на 3 дня бесплатно</strong> после первой загрузки прайса · затем 60 000 ₽/год или 16 000 ₽/мес</span><a href="#" onclick="setTab(\'partner-billing\');switchRole(\'partner\');return false;" style="font-weight:700;text-decoration:underline;">Посмотреть тарифы →</a>';
      strip.after(banner);
    }
  }
}
async function switchRole(role){
  if(FINAL_MODE && role==='developer' && !new URLSearchParams(location.search).has('dev')){
    showToast('Режим разработчика скрыт в финале · добавьте ?dev=1 к URL для доступа'); return;
  }
  appState.role=role;
  document.querySelectorAll('.role-btn').forEach(b=>b.classList.toggle('active', b.dataset.role===role));
  if(role==='buyer') appState.activeTab='catalog';
  if(role==='partner') appState.activeTab='partner-upload';
  if(role==='developer') appState.activeTab='dev-keys';
  await loadBootstrap();
  renderSidebar();
  await renderActiveTab();
}
function setTab(tab){ appState.activeTab=tab; renderSidebar(); renderActiveTab(); }

function renderSidebar(){
  const sb=document.getElementById('sidebar');
  if(appState.role==='buyer'){
    const specCount=appState.specItems.reduce((s,x)=>s+x.qty,0);
    const trapsCount=appState.boot?.traps_count||2;
    sb.innerHTML=`
      <div class="side-section-label">Рабочий стол Закупщика</div>
      <button class="nav-btn ${appState.activeTab==='catalog'?'active':''}" onclick="setTab('catalog')"><span>🔍 Поиск и Каталог</span><span class="badge-count">${appState.catalogData.total_offers||30}</span></button>
      <button class="nav-btn ${appState.activeTab==='spec'?'active':''}" onclick="setTab('spec')"><span>📋 Спецификация и КП</span><span class="badge-count green">${appState.specItems.length} SKU (${specCount})</span></button>
      <button class="nav-btn ${appState.activeTab==='traps'?'active':''}" onclick="setTab('traps')"><span>🪤 Капканы дефицита</span><span class="badge-count amber">${trapsCount}</span></button>
      <button class="nav-btn ${appState.activeTab==='projects'?'active':''}" onclick="setTab('projects')"><span>📁 Проекты и сделки</span><span class="badge-count">${(appState.boot?.projects||[]).length}</span></button>
      <button class="nav-btn" onclick="openSmartCatch()"><span>⚡ Вставить ТЗ / Excel → Спецификацию</span></button>
      <div class="role-notice-box"><strong>Контур Закупщика (чистый)</strong>Нормализованные остатки, группировка дублей SKU, двойные цены с НДС, автосборка корзины и печать КП. Технические настройки API скрыты — они в кабинете Разработчика.</div>
    `;
  } else if(appState.role==='partner'){
    const myCount=appState.boot?.partner?.offers_count||5;
    const modCount=appState.boot?.moderation_queue_count||0;
    sb.innerHTML=`
      <div class="side-section-label">Кабинет Партнёра (Поставщика)</div>
      <button class="nav-btn ${appState.activeTab==='partner-upload'?'active':''}" onclick="setTab('partner-upload')"><span>📤 Вставить / Загрузить прайс</span></button>
      <button class="nav-btn ${appState.activeTab==='partner-items'?'active':''}" onclick="setTab('partner-items')"><span>📦 Мои артикулы и цены</span><span class="badge-count green">${myCount}</span></button>
      ${modCount>0?`<button class="nav-btn ${appState.activeTab==='partner-moderation'?'active':''}" onclick="setTab('partner-moderation')"><span>⏳ Очередь модерации</span><span class="badge-count amber">${modCount}</span></button>`:''}
      <button class="nav-btn ${appState.activeTab==='partner-demand'?'active':''}" onclick="setTab('partner-demand')"><span>📈 Упущенный спрос</span><span class="badge-count amber">4</span></button>
      <button class="nav-btn ${appState.activeTab==='partner-feeds'?'active':''}" onclick="setTab('partner-feeds')"><span>🔄 Авто-прайсы по ссылке</span></button>
      <button class="nav-btn ${appState.activeTab==='partner-billing'?'active':''}" onclick="setTab('partner-billing')"><span>💳 Подписка Pro</span><span class="badge-count" style="background:var(--blue-soft);color:var(--blue);">60 000 ₽ / год</span></button>
      <div class="role-notice-box"><strong>Строгая изоляция Партнёра</strong>Видите только свой склад и загрузку прайсов (+ обезличенный бенчмарк к рынку в версии 1Б). Чужие поставщики, сделки и API-ключи скрыты.</div>
    `;
  } else {
    const tokCount=appState.boot?.developer?.tokens?.length||2;
    sb.innerHTML=`
      <div class="side-section-label">Консоль Разработчика / Интегратора</div>
      <button class="nav-btn ${appState.activeTab==='dev-keys'?'active':''}" onclick="setTab('dev-keys')"><span>🔑 API-ключи и NDJSON</span><span class="badge-count">${tokCount}</span></button>
      <button class="nav-btn ${appState.activeTab==='dev-playground'?'active':''}" onclick="setTab('dev-playground')"><span>🧪 Live API Playground</span></button>
      <button class="nav-btn ${appState.activeTab==='dev-mcp'?'active':''}" onclick="setTab('dev-mcp')"><span>🤖 MCP Шлюз</span></button>
      <button class="nav-btn ${appState.activeTab==='dev-webhooks'?'active':''}" onclick="setTab('dev-webhooks')"><span>🔗 Webhooks и Логи</span></button>
      <div class="role-notice-box"><strong>Инженерный контур</strong>Доступен только роли <code>developer</code>: токены <code>dlk_live_*</code>, IP-привязка, <code>ETag / 304</code>, MCP для Claude/Cursor/1С и журнал запросов.</div>
    `;
  }
}

async function renderActiveTab(){
  const main=document.getElementById('main-area');
  if(appState.role==='buyer'){
    if(appState.activeTab==='catalog') await renderBuyerCatalog(main);
    else if(appState.activeTab==='spec') await renderBuyerSpec(main);
    else if(appState.activeTab==='traps') await renderBuyerTraps(main);
    else if(appState.activeTab==='projects') renderBuyerProjects(main);
  } else if(appState.role==='partner'){
    await fetchPartnerData();
    renderSidebar();
    if(appState.activeTab==='partner-upload') renderPartnerUpload(main);
    else if(appState.activeTab==='partner-items') renderPartnerItems(main);
    else if(appState.activeTab==='partner-moderation') renderPartnerModeration(main);
    else if(appState.activeTab==='partner-demand') renderPartnerDemand(main);
    else if(appState.activeTab==='partner-feeds') renderPartnerFeeds(main);
    else if(appState.activeTab==='partner-billing') await renderPartnerBilling(main);
  } else if(appState.role==='developer'){
    await loadBootstrap();
    if(appState.activeTab==='dev-keys') renderDevKeys(main);
    else if(appState.activeTab==='dev-playground') renderDevPlayground(main);
    else if(appState.activeTab==='dev-mcp') renderDevMcp(main);
    else if(appState.activeTab==='dev-webhooks') renderDevWebhooks(main);
  }
  const pill=document.getElementById('boot-perf-pill');
  if(pill && appState.boot){
    const domNodes=document.querySelectorAll('*').length;
    pill.textContent=`1 запрос · ${appState.boot.boot_ms} мс · ${domNodes} DOM`;
  }
}

// ============ BUYER ============
async function fetchCatalog(){
  const params=new URLSearchParams();
  if(appState.searchQuery) params.set('q', appState.searchQuery);
  if(appState.selectedVendor) params.set('vendor', appState.selectedVendor);
  if(appState.selectedDistributor) params.set('distributor', appState.selectedDistributor);
  if(appState.selectedCategory) params.set('category', appState.selectedCategory);
  if(appState.stockOnly) params.set('stock_only','1');
  const r=await fetch(`/api/v1/catalog/search?${params.toString()}`);
  appState.catalogData=await r.json();
}

function sortCatalogResults(){
  const direction=appState.catalogSort==='price-desc'?-1:1;
  const priceOf=item=>Number(item.price_rub??item.min_price_rub??0);
  const byPrice=(a,b)=>direction*(priceOf(a)-priceOf(b)) || String(a.name||'').localeCompare(String(b.name||''),'ru');
  const byStock=(a,b)=>Number(b.total_stock??b.stock_qty??0)-Number(a.total_stock??a.stock_qty??0) || priceOf(a)-priceOf(b);
  const comparator=appState.catalogSort==='stock-desc'?byStock:byPrice;
  appState.catalogData.flat_offers.sort(comparator);
  appState.catalogData.grouped_skus.forEach(group=>group.offers.sort(comparator));
  appState.catalogData.grouped_skus.sort(comparator);
}

async function renderBuyerCatalog(main){
  await fetchCatalog();
  sortCatalogResults();
  const p=appState.boot.pulse;
  const dList=appState.boot.distributors||[];
  const vendors=Array.from(new Set(appState.catalogData.flat_offers.map(o=>o.vendor))).sort();
  const cats=appState.catalogData.categories||[];

  let tableHtml='';
  if(appState.groupBySku){
    const rows=appState.catalogData.grouped_skus.map(g=>{
      const isExp=appState.expandedSkus.has(g.sku);
      const spreadPct=g.min_price_rub>0?Math.round(((g.max_price_rub-g.min_price_rub)/g.min_price_rub)*100):0;
      const masterRow=`
        <tr>
          <td><div style="font-weight:600;"><button class="link-inline" onclick="openSkuDrawer('${g.sku}')" title="Открыть карточку SKU">${escHtml(g.name)}</button></div><button class="cat-link" style="font-size:11.5px;color:var(--text-muted);font-weight:400;" onclick="appState.selectedCategory='${escHtml(g.category).replace(/'/g,"\\'")}';renderBuyerCatalog(document.getElementById('main-area'));" title="Фильтр по категории">${escHtml(g.category)}</button> · Разброс цен: ${spreadPct}% · Свежесть: только что</td>
          <td><button class="sku-code" onclick="copyText('${g.sku}','Артикул скопирован'); openSkuDrawer('${g.sku}');" title="Копировать и открыть карточку">${g.sku}</button></td>
          <td><button class="vendor-link" onclick="appState.selectedVendor='${escHtml(g.vendor).replace(/'/g,"\\'")}';renderBuyerCatalog(document.getElementById('main-area'));" title="Фильтр по вендору ${escHtml(g.vendor)}">${g.vendor}</button></td>
          <td><span class="stock-pill ${g.total_stock>=50?'high':g.total_stock>0?'medium':'transit'}">Σ ${g.total_stock} шт.</span>${g.total_transit>0?`<span class="fresh-tag">+ ${g.total_transit} в транзите</span>`:''}</td>
          <td><div class="price-dual"><span class="price-rub">от ${fmtRub(g.min_price_rub)}</span><span class="price-usd">от ${fmtUsd(g.min_price_usd)} · с НДС</span></div></td>
          <td><button class="dist-link" onclick="appState.selectedDistributor='${g.best_distributor_slug||g.best_distributor}';renderBuyerCatalog(document.getElementById('main-area'));" title="Фильтр по поставщику ${escHtml(g.best_distributor)}"><strong>${escHtml(g.best_distributor)}</strong></button><span class="fresh-tag">Поставщиков: ${g.offers_count}</span></td>
          <td style="text-align:right;white-space:nowrap;">
            <button class="btn btn-sm" onclick="toggleSkuExpand('${g.sku}')">${isExp?'▲ Скрыть ('+g.offers_count+')':'▼ Все цены ('+g.offers_count+')'}</button>
            <button class="btn btn-sm" onclick="openSkuDrawer('${g.sku}')">Инфо</button>
            <button class="btn btn-sm btn-primary" onclick="addToSpec('${g.sku}',${g.best_offer_id})">+ В спеку</button>
          </td>
        </tr>`;
      if(!isExp) return masterRow;
      const subRows=g.offers.map(o=>`
        <tr class="sub-offer-row">
          <td style="padding-left:22px;"><button class="link-inline" style="color:var(--text-muted);font-weight:400;" onclick="openSkuDrawer('${o.sku}')">↳ ${escHtml(o.name)}</button></td>
          <td><button class="sku-code" style="font-size:11px;padding:1px 6px;" onclick="copyText('${o.sku}','Артикул скопирован'); openSkuDrawer('${o.sku}');" title="Копировать">${o.sku}</button></td>
          <td><button class="vendor-link" onclick="appState.selectedVendor='${escHtml(o.vendor).replace(/'/g,"\\'")}';renderBuyerCatalog(document.getElementById('main-area'));">${o.vendor}</button></td>
          <td><span class="stock-pill ${o.stock_tier}" title="Исходно в прайсе: «${escHtml(o.stock_raw)}» · ${o.fx_mode} ${o.fx_rate_used}">${o.stock_label}</span><span class="fresh-tag">Прайс: «${escHtml(o.stock_raw)}»${o.transit_qty>0?` · Транзит ${o.transit_qty}`:''}</span></td>
          <td><div class="price-dual"><span class="price-rub">${fmtRub(o.price_rub)}</span><span class="price-usd">${fmtUsd(o.price_usd)} · ${o.fx_mode}</span></div></td>
          <td><button class="dist-link" onclick="appState.selectedDistributor='${o.distributor}';renderBuyerCatalog(document.getElementById('main-area'));" title="Фильтр по ${escHtml(o.distributor_name)}"><span style="color:${o.distributor==='Partner-Demo'?'var(--green)':'var(--text)'};font-weight:600;">${escHtml(o.distributor_name)}</span></button>
            <span class="fresh-tag">${escHtml(o.warehouse)} · ${o.updated_mins_ago} мин назад ${o.verified_supplier?'· ✔':''}</span></td>
          <td style="text-align:right;white-space:nowrap;"><button class="btn btn-sm" onclick="quickTrap('${o.sku}',${o.price_usd})" title="Капкан -3% от текущей">🪤</button><button class="btn btn-sm btn-primary" onclick="addToSpec('${o.sku}',${o.id})">Выбрать</button></td>
        </tr>`).join('');
      return masterRow+subRows;
    }).join('');
    tableHtml=`<div class="table-wrap"><table><thead><tr><th>Наименование</th><th>Артикул</th><th>Вендор</th><th>Суммарный остаток</th><th style="text-align:right;">Лучшая цена</th><th>Лидер цены</th><th style="text-align:right;">Действия</th></tr></thead><tbody>${rows||'<tr><td colspan="7" style="text-align:center;padding:22px;">Ничего не найдено — сбросьте фильтры или поставьте Капкан.</td></tr>'}</tbody></table></div>`;
  } else {
    const rows=appState.catalogData.flat_offers.map(o=>`
      <tr><td><button class="link-inline" onclick="openSkuDrawer('${o.sku}')">${escHtml(o.name)}</button></td><td><button class="sku-code" onclick="copyText('${o.sku}'); openSkuDrawer('${o.sku}');">${o.sku}</button></td><td><button class="vendor-link" onclick="appState.selectedVendor='${escHtml(o.vendor).replace(/'/g,"\\'")}';renderBuyerCatalog(document.getElementById('main-area'));">${o.vendor}</button></td>
      <td><span class="stock-pill ${o.stock_tier}" title="${escHtml(o.stock_raw)} · ${o.fx_mode}">${o.stock_label}</span><span class="fresh-tag">исх.: «${escHtml(o.stock_raw)}»</span></td>
      <td><div class="price-dual"><span class="price-rub">${fmtRub(o.price_rub)}</span><span class="price-usd">${fmtUsd(o.price_usd)}</span></div></td>
      <td><button class="dist-link" onclick="appState.selectedDistributor='${o.distributor}';renderBuyerCatalog(document.getElementById('main-area'));"><strong>${escHtml(o.distributor_name)}</strong></button><span class="fresh-tag">${escHtml(o.warehouse)} · ${o.updated_mins_ago} мин</span></td>
      <td style="text-align:right;white-space:nowrap;"><button class="btn btn-sm" onclick="quickTrap('${o.sku}',${o.price_usd})">🪤</button><button class="btn btn-sm btn-primary" onclick="addToSpec('${o.sku}',${o.id})">+ В спеку</button></td></tr>`).join('');
    tableHtml=`<div class="table-wrap"><table><thead><tr><th>Наименование</th><th>Артикул</th><th>Вендор</th><th>Остаток</th><th style="text-align:right;">Цена</th><th>Поставщик</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  const fxBadge = appState.catalogData.fx_policy==='4B'
    ? '<span style="background:var(--blue-soft);color:var(--blue);padding:2px 7px;border-radius:999px;font-size:11px;">Строго курс ЦБ 83,80</span>'
    : '<span style="background:var(--green-soft);color:var(--green);padding:2px 7px;border-radius:999px;font-size:11px;">Курс каждого поставщика (+наценка)</span>';

  main.innerHTML=`
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Охват агрегатора</div><div class="kpi-value">${p.total_offers.toLocaleString('ru-RU')}</div><div class="kpi-sub fresh">● ${p.last_snapshot} ${fxBadge}</div></div>
      <div class="kpi-card"><div class="kpi-label">Поставщиков в витрине</div><div class="kpi-value">${p.distributors_count} дистрибьюторов</div><div class="kpi-sub">${p.in_stock_offers} позиций в наличии · ${p.transit_offers} в транзите</div></div>
      <div class="kpi-card"><div class="kpi-label">Уникальных моделей (демо)</div><div class="kpi-value">${appState.catalogData.grouped_skus.length} SKU (${appState.catalogData.total_offers})</div><div class="kpi-sub">Поиск за ${appState.catalogData.took_ms} мс</div></div>
      <div class="kpi-card"><div class="kpi-label">Рабочая спецификация</div><div class="kpi-value">${appState.specItems.length} поз.</div><div class="kpi-sub"><a href="#" onclick="setTab('spec');return false;" style="color:var(--blue);">Перейти к оптимизации →</a></div></div>
    </div>
    <div class="panel-card">
      <div class="panel-header"><div><div class="panel-title">Поиск по прайсам ИТ-дистрибьюторов</div><div class="panel-subtitle">Группировка дублей · нормализованные остатки · двойная цена ₽/$ · выбор склада в 1 клик</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn" onclick="openSmartCatch()">📋 Smart Catch (Excel / ТЗ)</button><button class="btn btn-gold" onclick="setTab('spec')">Спецификация (${appState.specItems.length})</button></div>
      </div>
      <div class="search-bar-row">
        <input class="input search-main-input" id="catalog-search-input" placeholder="Поиск: MZ7L33T8HBLT, SRKX0, DDR5, Supermicro, P28352, ConnectX-6..." value="${escHtml(appState.searchQuery)}" onkeydown="if(event.key==='Enter'){appState.searchQuery=this.value;renderBuyerCatalog(document.getElementById('main-area'));}" />
        <button class="btn btn-primary" onclick="appState.searchQuery=document.getElementById('catalog-search-input').value;renderBuyerCatalog(document.getElementById('main-area'));">Найти</button>
        ${appState.searchQuery?`<button class="btn" onclick="appState.searchQuery='';renderBuyerCatalog(document.getElementById('main-area'));">Сбросить</button>`:''}
      </div>
      <div class="cat-chips">${cats.map(c=>`<button class="cat-chip ${appState.selectedCategory===c?'active':''}" onclick="appState.selectedCategory=appState.selectedCategory===c?'':c;renderBuyerCatalog(document.getElementById('main-area'));">${escHtml(c)}</button>`).join('')}<button class="cat-chip ${!appState.selectedCategory?'active':''}" onclick="appState.selectedCategory='';renderBuyerCatalog(document.getElementById('main-area'));">Все категории</button></div>
      <div class="filter-row">
        <div class="filter-left">
          <select class="select" aria-label="Сортировка каталога" title="Сортировка результатов" onchange="appState.catalogSort=this.value;renderBuyerCatalog(document.getElementById('main-area'));"><option value="price-asc" ${appState.catalogSort==='price-asc'?'selected':''}>Сначала дешевле</option><option value="price-desc" ${appState.catalogSort==='price-desc'?'selected':''}>Сначала дороже</option><option value="stock-desc" ${appState.catalogSort==='stock-desc'?'selected':''}>Больше в наличии</option></select>
          <select class="select" aria-label="Фильтр по вендору" onchange="appState.selectedVendor=this.value;renderBuyerCatalog(document.getElementById('main-area'));"><option value="">Все вендоры</option>${Array.from(new Set(appState.catalogData.flat_offers.map(o=>o.vendor))).sort().map(v=>`<option value="${v}" ${appState.selectedVendor===v?'selected':''}>${v}</option>`).join('')}</select>
          <select class="select" onchange="appState.selectedDistributor=this.value;renderBuyerCatalog(document.getElementById('main-area'));"><option value="">Все поставщики (${dList.length})</option>${dList.map(d=>`<option value="${d.slug}" ${appState.selectedDistributor===d.slug?'selected':''}>${escHtml(d.name)}</option>`).join('')}</select>
          <label class="toggle-chip"><input type="checkbox" ${appState.stockOnly?'checked':''} onchange="appState.stockOnly=this.checked;renderBuyerCatalog(document.getElementById('main-area'));" /> Только в наличии</label>
        </div>
        <div class="filter-right"><label class="toggle-chip" style="border-color:var(--gold);"><input type="checkbox" ${appState.groupBySku?'checked':''} onchange="appState.groupBySku=this.checked;renderBuyerCatalog(document.getElementById('main-area'));" /><strong>Сгруппировать дубли по SKU</strong></label></div>
      </div>
      ${tableHtml}
    </div>`;
}
function toggleSkuExpand(sku){ if(appState.expandedSkus.has(sku)) appState.expandedSkus.delete(sku); else appState.expandedSkus.add(sku); renderBuyerCatalog(document.getElementById('main-area')); }
function addToSpec(sku,offerId){
  const ex=appState.specItems.find(x=>x.sku===sku);
  if(ex){ ex.qty+=1; ex.selectedOfferId=offerId; } else appState.specItems.push({sku,qty:1,selectedOfferId:offerId});
  renderSidebar(); showToast(`Добавлено в спецификацию: ${sku}`);
}
async function renderBuyerSpec(main){
  const r=await fetch('/api/v1/catalog/search'); const allOffers=(await r.json()).flat_offers;
  let totalRub=0,totalUsd=0; const used=new Set();
  const rows=appState.specItems.map((item,idx)=>{
    const skuOffers=allOffers.filter(o=>o.sku===item.sku).sort((a,b)=>a.price_rub-b.price_rub);
    const chosen=skuOffers.find(o=>o.id===item.selectedOfferId)||skuOffers[0];
    if(!chosen) return `<tr><td>${idx+1}</td><td><strong>${item.sku}</strong> — нет предложений</td><td><input type="number" class="input" style="width:70px;" value="${item.qty}" min="1" onchange="updateSpecQty(${idx},this.value)" /></td><td colspan="4"><button class="btn btn-sm" onclick="removeSpecItem(${idx})">✕</button></td></tr>`;
    const lineRub=chosen.price_rub*item.qty, lineUsd=chosen.price_usd*item.qty;
    const unitClient=Math.round(chosen.price_rub*(1+appState.marginPct/100)), lineClient=unitClient*item.qty;
    totalRub+=lineRub; totalUsd+=lineUsd; used.add(chosen.distributor_name);
    const warn=chosen.stock_qty<item.qty?`<div style="color:var(--amber);font-size:11.5px;margin-top:3px;">⚠ На складе ${chosen.stock_qty} шт. (нужно ${item.qty})</div>`:'';
    return `<tr><td>${idx+1}</td><td><div style="font-weight:600;">${escHtml(chosen.name)}</div><span class="sku-code">${item.sku}</span></td>
      <td><input type="number" class="input" style="width:74px;" value="${item.qty}" min="1" onchange="updateSpecQty(${idx},this.value)" /></td>
      <td><select class="select" style="max-width:280px;" onchange="changeSpecOffer(${idx},this.value)">${skuOffers.map(o=>`<option value="${o.id}" ${o.id===chosen.id?'selected':''}>${escHtml(o.distributor_name)} — ${fmtRub(o.price_rub)} (${o.stock_qty} шт.) ${o.verified_supplier?'✔':''}</option>`).join('')}</select>${warn}</td>
      <td style="text-align:right;"><div class="price-dual"><span class="price-rub">${fmtRub(lineRub)}</span><span class="price-usd">${fmtUsd(lineUsd)}</span></div></td>
      <td style="text-align:right;"><div class="price-dual"><span class="price-rub" style="color:var(--green);">${fmtRub(lineClient)}</span><span class="price-usd">${fmtRub(unitClient)} / шт.</span></div></td>
      <td style="text-align:right;"><button class="btn btn-sm" onclick="removeSpecItem(${idx})">✕</button></td></tr>`;
  }).join('');
  const totalClient=Math.round(totalRub*(1+appState.marginPct/100)), profit=totalClient-Math.round(totalRub);
  main.innerHTML=`
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Себестоимость закупки</div><div class="kpi-value">${fmtRub(totalRub)}</div><div class="kpi-sub">${fmtUsd(totalUsd)} с НДС</div></div>
      <div class="kpi-card"><div class="kpi-label">Сумма КП клиенту (+${appState.marginPct}%)</div><div class="kpi-value" style="color:var(--gold);">${fmtRub(totalClient)}</div><div class="kpi-sub">НДС 20%: ${fmtRub(Math.round(totalClient*20/120))}</div></div>
      <div class="kpi-card"><div class="kpi-label">Валовая маржа</div><div class="kpi-value" style="color:var(--green);">+${fmtRub(profit)}</div><div class="kpi-sub">${appState.marginPct}% наценки</div></div>
      <div class="kpi-card"><div class="kpi-label">Поставщиков в закупке</div><div class="kpi-value">${used.size} контрагента</div><div class="kpi-sub">${Array.from(used).join(', ')||'—'}</div></div>
    </div>
    <div class="panel-card">
      <div class="panel-header"><div><div class="panel-title">Спецификация и Центр сделок (КП)</div><div class="panel-subtitle">Оптимизация в 1 клик с проверкой остатка: минимум цены или минимум поставщиков (консолидация)</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn" onclick="optimizeSpec('cheapest')">⚡ Минимум по цене</button><button class="btn" onclick="optimizeSpec('consolidate')">📦 Консолидация</button><button class="btn btn-gold" onclick="exportClientProposalCsv()">📥 Скачать КП для клиента</button><button class="btn" onclick="openKpPrintPreview()">🖨 Печать КП</button></div>
      </div>
      <div class="filter-row"><div class="filter-left"><label style="font-size:12.5px;color:var(--text-muted);">Заказчик:</label><input class="input" value="${escHtml(appState.clientName)}" onchange="appState.clientName=this.value" style="width:220px;" />
        <label style="font-size:12.5px;color:var(--text-muted);margin-left:8px;">Наценка %:</label><input type="number" class="input" value="${appState.marginPct}" min="0" max="200" style="width:80px;" onchange="appState.marginPct=Number(this.value||0);renderBuyerSpec(document.getElementById('main-area'));" /></div>
        <div class="filter-right"><button class="btn btn-sm" onclick="openSmartCatch()">+ Добавить список артикулов</button></div></div>
      <div class="table-wrap"><table><thead><tr><th>#</th><th>Позиция</th><th>Кол-во</th><th>Поставщик (вход)</th><th style="text-align:right;">Закупка</th><th style="text-align:right;">КП клиенту</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="7" style="text-align:center;padding:22px;">Спецификация пуста. Добавьте из Каталога или через Smart Catch.</td></tr>'}</tbody></table></div>
    </div>`;
}
function updateSpecQty(idx,val){ appState.specItems[idx].qty=Math.max(1,parseInt(val||'1',10)); renderSidebar(); renderBuyerSpec(document.getElementById('main-area')); }
function changeSpecOffer(idx,oid){ appState.specItems[idx].selectedOfferId=Number(oid); renderBuyerSpec(document.getElementById('main-area')); }
function removeSpecItem(idx){ appState.specItems.splice(idx,1); renderSidebar(); renderBuyerSpec(document.getElementById('main-area')); }
async function optimizeSpec(mode){
  const all=(await (await fetch('/api/v1/catalog/search')).json()).flat_offers;
  if(mode==='cheapest'){
    for(const item of appState.specItems){
      const cand=all.filter(o=>o.sku===item.sku && o.stock_qty>=item.qty).sort((a,b)=>a.price_rub-b.price_rub);
      const fallback=all.filter(o=>o.sku===item.sku).sort((a,b)=>a.price_rub-b.price_rub);
      const best=cand[0]||fallback[0]; if(best) item.selectedOfferId=best.id;
    } showToast('⚡ Собрано по минимальной цене с учётом остатка');
  } else {
    const cov={}; for(const item of appState.specItems){ for(const o of all.filter(x=>x.sku===item.sku && x.stock_qty>=item.qty)) cov[o.distributor]=(cov[o.distributor]||0)+1; }
    for(const item of appState.specItems){
      const cand=all.filter(o=>o.sku===item.sku && o.stock_qty>=item.qty).sort((a,b)=>(cov[b.distributor]||0)-(cov[a.distributor]||0)||a.price_rub-b.price_rub);
      if(cand[0]) item.selectedOfferId=cand[0].id;
    } showToast('📦 Консолидация: закупка сведена к минимуму поставщиков');
  }
  renderBuyerSpec(document.getElementById('main-area'));
}
async function exportClientProposalCsv(){
  const all=(await (await fetch('/api/v1/catalog/search')).json()).flat_offers;
  const orgName=document.getElementById('org-name-input')?.value||appState.boot.organization.name;
  const orgInn=document.getElementById('org-inn-input')?.value||appState.boot.organization.inn;
  const lines=[`Коммерческое предложение от;${orgName} (ИНН ${orgInn})`,`Заказчик;${appState.clientName}`,`Дата;09.12.2026`,``,`№;Артикул;Наименование;Вендор;Кол-во;Цена ед. с НДС;Сумма с НДС`];
  let total=0;
  appState.specItems.forEach((item,i)=>{
    const o=all.find(x=>x.id===item.selectedOfferId)||all.find(x=>x.sku===item.sku); if(!o) return;
    const unit=Math.round(o.price_rub*(1+appState.marginPct/100)), sum=unit*item.qty; total+=sum;
    lines.push(`${i+1};${o.sku};"${o.name.replace(/"/g,'""')}";${o.vendor};${item.qty};${unit};${sum}`);
  });
  lines.push(`;;;;;ИТОГО с НДС 20%;${total}`);
  const blob=new Blob(['\uFEFF'+lines.join('\n')],{type:'text/csv;charset=utf-8;'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`KP_${appState.clientName.replace(/\s+/g,'_')}_2026-12-09.csv`; a.click();
  showToast('КП для клиента скачано (данные поставщиков и входные цены скрыты)');
}
function openKpPrintPreview(){
  const body=document.getElementById('kp-print-body');
  const orgName=document.getElementById('org-name-input')?.value||appState.boot.organization.name;
  const orgInn=document.getElementById('org-inn-input')?.value||appState.boot.organization.inn;
  fetch('/api/v1/catalog/search').then(r=>r.json()).then(data=>{
    const all=data.flat_offers;
    const rows=appState.specItems.map((item,i)=>{
      const o=all.find(x=>x.id===item.selectedOfferId)||all.find(x=>x.sku===item.sku); if(!o) return '';
      const unit=Math.round(o.price_rub*(1+appState.marginPct/100)); return `<tr><td>${i+1}</td><td>${escHtml(o.sku)}</td><td>${escHtml(o.name)}</td><td style="text-align:center;">${item.qty}</td><td style="text-align:right;">${fmtRub(unit)}</td><td style="text-align:right;">${fmtRub(unit*item.qty)}</td></tr>`;
    }).join('');
    const total=Math.round(appState.specItems.reduce((s,it)=>{ const o=all.find(x=>x.id===it.selectedOfferId)||all.find(x=>x.sku===it.sku); return s+(o? Math.round(o.price_rub*(1+appState.marginPct/100))*it.qty:0); },0));
    body.innerHTML=`
      <div style="display:flex;justify-content:space-between;align-items:start;gap:16px;margin-bottom:16px;border-bottom:2px solid #1e293b;padding-bottom:12px;">
        <div><div style="font-weight:800;letter-spacing:0.14em;color:#0f172a;">CoffeeIT</div><div style="font-size:12px;color:#64748b;">B2B Платформа ИТ-дистрибуции</div></div>
        <div style="text-align:right;font-size:12px;color:#334155;">${escHtml(orgName)}<br/>ИНН ${escHtml(orgInn)} · НДС 20% · 09.12.2026</div>
      </div>
      <h2 style="font-size:18px;margin:0 0 4px;">Коммерческое предложение</h2><div style="font-size:13px;color:#475569;margin-bottom:14px;">Заказчик: <strong>${escHtml(appState.clientName)}</strong> · Проект: ЦОД ТехноПром (пример)</div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;"><thead><tr style="background:#f1f5f9;"><th style="padding:8px;border:1px solid #cbd5e1;">#</th><th style="padding:8px;border:1px solid #cbd5e1;">Артикул</th><th style="padding:8px;border:1px solid #cbd5e1;">Наименование</th><th style="padding:8px;border:1px solid #cbd5e1;">Кол-во</th><th style="padding:8px;border:1px solid #cbd5e1;text-align:right;">Цена ед.</th><th style="padding:8px;border:1px solid #cbd5e1;text-align:right;">Сумма</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="font-weight:700;background:#f8fafc;"><td colspan="5" style="padding:8px;border:1px solid #cbd5e1;text-align:right;">ИТОГО с НДС 20%:</td><td style="padding:8px;border:1px solid #cbd5e1;text-align:right;">${fmtRub(total)}</td></tr></tfoot></table>
      <div style="margin-top:14px;font-size:11.5px;color:#64748b;">Срок действия КП — 3 рабочих дня. Условия поставки и гарантия — по запросу. Входные цены и поставщики не раскрываются клиенту.</div>
      <div style="margin-top:18px;display:flex;gap:10px;justify-content:flex-end;" class="no-print"><button class="btn" onclick="closeKpModal()">Закрыть</button><button class="btn btn-primary" onclick="window.print()">🖨 Печать / Сохранить PDF</button></div>`;
    document.getElementById('kp-print-modal').classList.add('open');
  });
}
function closeKpModal(){ document.getElementById('kp-print-modal').classList.remove('open'); }

async function renderBuyerTraps(main){
  const data=await (await fetch('/api/v1/traps')).json(); appState.traps=data.items||[];
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">🪤 Капканы дефицита и целевой цены</div><div class="panel-subtitle">Мгновенное открытие · мониторинг новых прайсов каждые 5 мин · уведомления в Telegram</div></div></div>
    <div class="search-bar-row" style="margin-bottom:16px;"><input class="input" id="trap-sku" placeholder="Артикул (напр. P28352-B21)" style="flex:1;" /><input class="input" id="trap-price" type="number" placeholder="Цель USD (2350)" style="width:170px;" /><input class="input" id="trap-qty" type="number" value="4" style="width:110px;" /><button class="btn btn-primary" onclick="createTrap()">Поставить капкан</button></div>
    <div class="table-wrap"><table><thead><tr><th>SKU</th><th>Порог цены</th><th>Мин. склад</th><th>Канал</th><th>Статус мониторинга</th></tr></thead><tbody>${appState.traps.map(t=>`<tr><td><span class="sku-code">${t.sku}</span></td><td>до ${fmtUsd(t.target_price_usd)}</td><td>от ${t.min_qty} шт.</td><td>${t.channel}</td><td><span class="stock-pill ${t.triggered?'high':'medium'}">${t.triggered?'⚡ '+escHtml(t.hit_note):'⏳ '+escHtml(t.hit_note)}</span></td></tr>`).join('')}</tbody></table></div></div>`;
}
async function createTrap(){
  const sku=document.getElementById('trap-sku').value.trim(), price=Number(document.getElementById('trap-price').value||0), qty=Number(document.getElementById('trap-qty').value||1);
  if(!sku) return showToast('Введите артикул SKU');
  await fetch('/api/v1/traps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sku,target_price_usd:price,min_qty:qty})});
  await loadBootstrap(); renderSidebar(); renderBuyerTraps(document.getElementById('main-area')); showToast(`Капкан на ${sku} активирован`);
}
async function quickTrap(sku,curUsd){
  const target=Math.round(curUsd*0.97);
  await fetch('/api/v1/traps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sku,target_price_usd:target,min_qty:5})});
  await loadBootstrap(); renderSidebar(); showToast(`Капкан: ${sku} при цене ≤ $${target}`);
}
function renderBuyerProjects(main){
  const prj=appState.boot.projects||[];
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">📁 Проекты и сделки</div><div class="panel-subtitle">Сквозная связь: Поиск → Спецификация → КП → Капкан → Проект</div></div></div>
    <div class="table-wrap"><table><thead><tr><th>Проект</th><th>Клиент (ИНН)</th><th>Стадия</th><th>Маржа</th><th>Дедлайн</th><th>Обновлён</th></tr></thead><tbody>${prj.map(p=>`<tr><td><strong>${escHtml(p.title)}</strong><br/><span style="color:var(--text-muted);font-size:11.5px;">${p.id}</span></td><td>${escHtml(p.client)}<br/><span style="color:var(--text-muted);">ИНН ${p.inn}</span></td><td><span class="stock-pill ${p.stage.includes('отправлено')?'high':'medium'}">${escHtml(p.stage)}</span></td><td>${p.margin_pct}%</td><td>${escHtml(p.deadline)}</td><td>${escHtml(p.updated_at)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// ============ PARTNER ============
async function fetchPartnerData(){ appState.partnerData=await (await fetch('/api/v1/partner/offers')).json(); }

function renderPartnerUpload(main){
  const p=appState.partnerData;
  const sample=`Артикул\tНаименование\tВендор\tЦена\tВалюта\tСклад\tТранзит
P28352-B21\tСерверный накопитель HPE 3.84TB SAS 12G Read Intensive SFF SSD\tHPE\t1890\tUSD\t14\t20
X710-DA2\tСетевой адаптер Intel Ethernet X710-DA2 2x10GbE SFP+ PCIe 3.0\tIntel\t215\tUSD\t42\t0
MZ7L33T8HBLT-00A07\tSSD Samsung PM893 3.84TB SATA 2.5" Enterprise\tSamsung\t2330\tUSD\t25\t30
BAD-ROW-ZERO\tТестовая позиция без цены (проверка фильтра ошибок)\tOEM\t0\tUSD\t10\t0`;
  const visNote = p.visibility_policy==='1A' ? 'Политика 1А: бенчмарк полностью скрыт' : p.visibility_policy==='1B' ? 'Политика 1Б: видите только «Ваша цена лучшая / +X% к рынку» (имена конкурентов скрыты)' : 'Политика 1В: видите имя и цену лучшего конкурента';
  const modNote = { '2A':'1-й прайс нового ЮЛ — на проверку · далее мгновенно, но аномалии >50% задерживаются', '2B':'Мгновенная публикация (с меткой «Непроверенный склад» для новых)', '2C':'Каждая загрузка — в очередь модератора' }[p.moderation_policy]||'';
  const preview=appState.partnerPastePreview?`
    <div style="margin-top:14px;padding:14px;border-radius:10px;background:var(--bg);border:1px solid var(--border-strong);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <div><strong style="color:var(--green);">✓ Готово к публикации: ${appState.partnerPastePreview.accepted_count} поз.</strong> ${appState.partnerPastePreview.held_count>0?`<span style="color:var(--amber);margin-left:8px;">⏳ Задержано на модерацию: ${appState.partnerPastePreview.held_count}</span>`:''} ${appState.partnerPastePreview.skipped_count>0?`<span style="color:var(--red);margin-left:8px;">✕ Отклонено: ${appState.partnerPastePreview.skipped_count}</span>`:''}</div>
        <button class="btn btn-green" onclick="submitPartnerPaste(false)">🚀 Опубликовать валидные позиции</button>
      </div>
      ${appState.partnerPastePreview.errors.map(e=>`<div style="font-size:12px;color:var(--red);">Строка ${e.line}: ${escHtml(e.reason)}</div>`).join('')}
      <div class="table-wrap" style="margin-top:8px;"><table><thead><tr><th>SKU</th><th>Наименование</th><th>Вендор</th><th>Цена</th><th>Склад/Транзит</th><th>Статус публикации</th></tr></thead><tbody>${appState.partnerPastePreview.rows.map(r=>`<tr><td><span class="sku-code">${escHtml(r.sku)}</span></td><td>${escHtml(r.name)}</td><td>${escHtml(r.vendor)}</td><td>${r.price} ${r.currency}</td><td>${r.stock_qty} / ${r.transit_qty}</td><td><span class="stock-pill ${r.target_status==='published'?'high':'amber'}">${escHtml(r.mod_note)}</span></td></tr>`).join('')}</tbody></table></div>
    </div>`:'';

  main.innerHTML=`
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Поставщик (Ваш профиль)</div><div class="kpi-value" style="font-size:17px;">ООО «ИТ-Коф Поставка»</div><div class="kpi-sub fresh">● ${p.partner_tier==='pro'?'PRO · Верифицированный склад · Москва':'FREE · Базовый'}</div></div>
      <div class="kpi-card"><div class="kpi-label">Опубликовано ваших SKU</div><div class="kpi-value">${p.offers.length} артикулов</div><div class="kpi-sub">${visNote}</div></div>
      <div class="kpi-card"><div class="kpi-label">Лучшая цена на рынке</div><div class="kpi-value" style="color:var(--green);">${p.offers.filter(o=>o.market_benchmark.status==='best'||o.market_benchmark.status==='unique').length} из ${p.offers.length}</div><div class="kpi-sub">Политика видимости: ${p.visibility_policy}</div></div>
      <div class="kpi-card"><div class="kpi-label">Модерация прайсов</div><div class="kpi-value">${modNote.slice(0,28)}</div><div class="kpi-sub">Очередь: ${p.moderation_queue.length} · ${p.moderation_policy}</div></div>
    </div>
    <div class="panel-card"><div class="panel-header"><div><div class="panel-title">📤 Быстрая вставка прайс-листа (Excel / CSV)</div><div class="panel-subtitle">Скопируйте строки из Excel — нулевые цены, дубли и опечатки аномалии отсекаются автоматически по политике модерации</div></div></div>
      <textarea class="textarea" id="partner-paste-box" rows="7" style="width:100%;font-family:monospace;margin-bottom:12px;">${sample}</textarea>
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;"><span style="font-size:12px;color:var(--text-muted);">Формат: Артикул | Наименование | Вендор | Цена | Валюта | Склад | Транзит</span>
        <div style="display:flex;gap:8px;"><button class="btn" onclick="submitPartnerPaste(true)">🔍 Проверить прайс (Предпросмотр)</button><button class="btn btn-green" onclick="submitPartnerPaste(false)">⚡ Сразу загрузить на витрину</button></div>
      </div>${preview}
    </div>
    <div class="panel-card"><div class="panel-title" style="margin-bottom:10px;">История загрузок прайсов</div>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>Источник</th><th>Всего</th><th>Опубликовано</th><th>Задержано</th><th>Отклонено</th><th>Статус</th></tr></thead><tbody>${p.imports.map(imp=>`<tr><td><code>${imp.id}</code></td><td>${escHtml(imp.source)}</td><td>${imp.total_rows}</td><td style="color:var(--green);font-weight:600;">${imp.accepted_rows}</td><td style="color:var(--amber);">${imp.held_rows||0}</td><td style="color:var(--red);">${imp.skipped_rows}</td><td><span class="stock-pill ${imp.status==='published'?'high':'amber'}">${imp.status}</span></td></tr>`).join('')}</tbody></table></div>
    </div>`;
}
async function submitPartnerPaste(previewOnly){
  const text=document.getElementById('partner-paste-box').value;
  const r=await fetch('/api/v1/partner/import-paste',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,preview_only:previewOnly})});
  const res=await r.json();
  if(previewOnly){ appState.partnerPastePreview=res; renderPartnerUpload(document.getElementById('main-area')); showToast(`Проверено: ${res.accepted_count} валидных · ${res.held_count} на модерацию · ${res.skipped_count} отклонено`); }
  else { appState.partnerPastePreview=null; await loadBootstrap(); await fetchPartnerData(); renderSidebar(); setTab('partner-items'); showToast(`Прайс обновлён! Опубликовано ${res.accepted_count} — уже доступны Закупщикам и в API`); }
}
function renderPartnerItems(main){
  const offers=appState.partnerData.offers;
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">📦 Мои артикулы, остатки и цены на витрине</div><div class="panel-subtitle">Меняйте цену и остаток прямо в строке — изменения мгновенно расходятся в поиск Закупщика и в ETag прайсов</div></div><button class="btn btn-green" onclick="setTab('partner-upload')">+ Загрузить новые строки</button></div>
    <div class="table-wrap"><table><thead><tr><th>SKU</th><th>Наименование</th><th>Вендор</th><th>Ваша цена</th><th>Склад</th><th>Транзит</th><th>Позиция на рынке</th><th></th></tr></thead><tbody>${offers.map(o=>`<tr><td><span class="sku-code">${escHtml(o.sku)}</span></td><td>${escHtml(o.name)}</td><td>${escHtml(o.vendor)}</td><td><input type="number" step="0.01" class="input" style="width:105px;" id="p-price-${o.id}" value="${o.price}" /> <span style="font-size:12px;color:var(--text-muted);">${o.currency}</span></td><td><input type="number" class="input" style="width:80px;" id="p-stock-${o.id}" value="${o.stock_qty}" /></td><td><input type="number" class="input" style="width:80px;" id="p-trans-${o.id}" value="${o.transit_qty}" /></td><td><span class="bench-pill ${o.market_benchmark.status}">${escHtml(o.market_benchmark.text)}</span></td><td><button class="btn btn-sm btn-primary" onclick="savePartnerRow(${o.id})">Сохранить</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
async function savePartnerRow(id){
  const price=Number(document.getElementById(`p-price-${id}`).value), stock_qty=Number(document.getElementById(`p-stock-${id}`).value), transit_qty=Number(document.getElementById(`p-trans-${id}`).value);
  await fetch('/api/v1/partner/offer-update',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,price,stock_qty,transit_qty})});
  await fetchPartnerData(); renderPartnerItems(document.getElementById('main-area')); showToast('Позиция обновлена — уже видна Закупщикам и в NDJSON');
}
function renderPartnerModeration(main){
  const q=appState.partnerData.moderation_queue||[];
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">⏳ Очередь модерации прайса</div><div class="panel-subtitle">Аномальные скачки цены >50% и первые загрузки нового ЮЛ задерживаются по политике 2А/2В. Модератор подтверждает в 1 клик.</div></div></div>
    <div class="table-wrap"><table><thead><tr><th>SKU</th><th>Наименование</th><th>Старая цена</th><th>Новая цена</th><th>Причина задержки</th><th></th></tr></thead><tbody>${q.map(m=>`<tr><td><span class="sku-code">${escHtml(m.sku)}</span></td><td>${escHtml(m.name)}</td><td>${m.old_price?fmtUsd(m.old_price):'—'}</td><td><strong>${fmtUsd(m.price)}</strong> ${m.currency}</td><td><span style="color:var(--amber);">${escHtml(m.reason)}</span><br/><span style="font-size:11px;color:var(--text-muted);">${m.created_at}</span></td><td style="white-space:nowrap;"><button class="btn btn-sm btn-green" onclick="moderationAct('${m.q_id}','approve')">✓ Подтвердить</button><button class="btn btn-sm btn-danger" onclick="moderationAct('${m.q_id}','reject')">✕ Отклонить</button></td></tr>`).join('')}${q.length===0?'<tr><td colspan="6" style="text-align:center;padding:18px;">Очередь пуста — все прайсы прошли валидацию.</td></tr>':''}</tbody></table></div></div>`;
}
async function moderationAct(q_id,action){
  await fetch('/api/v1/partner/moderation-act',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q_id,action})});
  await loadBootstrap(); await fetchPartnerData(); renderSidebar(); renderPartnerModeration(document.getElementById('main-area')); showToast(action==='approve'?'Строка опубликована':'Строка отклонена');
}
function renderPartnerDemand(main){
  const md=appState.partnerData.missed_demand||[];
  const locked=appState.partnerData.demand_locked;
  if(!locked){
    main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">📈 Горячий и упущенный спрос (7 дней)</div><div class="panel-subtitle">Артикулы, которые закупщики активно ищут, но на складах дефицит — привезите и заработайте первым</div></div></div>
    <div class="table-wrap"><table><thead><tr><th>Разыскиваемый SKU</th><th>Описание</th><th>Поисков за 7 дн.</th><th>Средний запрос</th><th>Предложений</th><th></th></tr></thead><tbody>${md.map(m=>`<tr><td><span class="sku-code">${escHtml(m.sku)}</span></td><td>${escHtml(m.query_name)}</td><td><strong>${m.searches_7d}</strong></td><td>${m.avg_qty_requested} шт.</td><td><span class="stock-pill ${m.active_offers===0?'low':'medium'}">${m.active_offers} пост.</span></td><td><button class="btn btn-sm btn-green" onclick="setTab('partner-upload')">Предложить сток →</button></td></tr>`).join('')}</tbody></table></div></div>`;
    return;
  }
  // Мягкий paywall: показываем 2 строки открыто + размытый тизер, чтобы захотелось купить — без жестких ограничений, но с желанием апгрейда
  const previewRows = md.slice(0,2);
  const teaserRows = md.slice(2,5);
  main.innerHTML=`<div class="panel-card">
    <div class="panel-header"><div><div class="panel-title">📈 Горячий и упущенный спрос (7 дней)</div><div class="panel-subtitle">На FREE — превью спроса. Pro открывает все 47 запросов, контакты и капканы в 1 клик</div></div><button class="btn btn-gold" onclick="setTab('partner-billing')">💳 Открыть Pro за 5 000 ₽/мес →</button></div>
    <div style="background:linear-gradient(90deg,#fff7e6 0%,#eef6ff 100%);border:1px solid #e8dcc0;border-radius:10px;padding:10px 14px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
      <span style="font-weight:800;color:#7a5a00;">🔥 На FREE вы теряете ~ 3 сделки / неделю</span>
      <span style="color:var(--text-muted);">Pro показывает что именно ищут 13 дистрибьюторов и их клиенты — привезите первым и заберите маржу</span>
      <span style="margin-left:auto;background:var(--green-soft);color:var(--green);padding:3px 9px;border-radius:999px;font-weight:700;font-size:11px;">ROI: 1 позиция окупает подписку</span>
    </div>
    <div class="table-wrap">
      <table><thead><tr><th>Разыскиваемый SKU</th><th>Описание</th><th>Поисков за 7 дн.</th><th>Средний запрос</th><th>Предложений</th><th></th></tr></thead><tbody>
        ${previewRows.map(m=>`<tr><td><span class="sku-code">${escHtml(m.sku)}</span></td><td>${escHtml(m.query_name)}</td><td><strong>${m.searches_7d}</strong></td><td>${m.avg_qty_requested} шт.</td><td><span class="stock-pill low">${m.active_offers} пост.</span></td><td><button class="btn btn-sm btn-green" onclick="setTab('partner-upload')">Предложить →</button></td></tr>`).join('')}
        ${teaserRows.map(m=>`<tr style="filter:blur(5px);opacity:0.45;"><td><span class="sku-code">${escHtml(m.sku)}</span></td><td>${escHtml(m.query_name)}</td><td><strong>${m.searches_7d}</strong></td><td>${m.avg_qty_requested} шт.</td><td><span class="stock-pill low">0 пост.</span></td><td><button class="btn btn-sm" disabled>•••</button></td></tr>`).join('')}
      </tbody></table>
    </div>
    <div style="background:#fff;border:1px solid var(--border);box-shadow:var(--shadow);border-radius:12px;padding:14px 18px;text-align:center;max-width:520px;margin:14px auto 0;">
        <div style="font-weight:800;margin-bottom:4px;">🔒 Ещё +${Math.max(0, md.length - previewRows.length)} горячих запросов скрыто · всего 47</div>
        <div style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px;">На FREE видите 2 строки. Pro открывает все поиски + контакты закупщиков + капканы в 1 клик</div>
        <button class="btn btn-primary" onclick="setTab('partner-billing')">💳 Открыть Pro — 60 000 ₽/год (5 000 ₽/мес) →</button>
        <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">3 дня демо бесплатно · отмена в 1 клик · безлимит SKU</div>
      </div>
    <div style="margin-top:10px;font-size:12px;color:var(--text-muted);display:flex;gap:12px;flex-wrap:wrap;"><span>✓ Безлимит SKU и на FREE</span><span>✓ Данные обновляются ежедневно</span><span>✓ 1 позиция из списка окупает месяц Pro</span></div>
  </div>`;
}
function renderPartnerFeeds(main){
  const isFree = appState.boot?.partner_tier==='free';
  const feeds=appState.partnerData.auto_feeds||[];
  const freeBanner = isFree ? `<div style="background:linear-gradient(90deg,#fff7e6 0%,#eef6ff 100%);border:1px solid #e8dcc0;border-radius:10px;padding:10px 14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px;"><span style="font-weight:800;color:#7a5a00;">⏱ На FREE — обновление по ссылке раз в сутки (вручную)</span><span style="color:var(--text-muted);">Pro — автосинхронизация каждые 15 мин · прайс всегда свежий, без ручной заливки</span><button class="btn btn-gold" style="margin-left:auto;" onclick="setTab('partner-billing')">💳 Подключить Pro за 5 000 ₽/мес →</button></div>` : '';
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">🔄 Авто-обновление прайса по ссылке (PRO)</div><div class="panel-subtitle">В версии монетизации 5Б автосинхронизация каждые 15 мин доступна только на тарифе PRO — в 5А бесплатно для всех</div></div></div>
    ${freeBanner}
    <div class="table-wrap"><table><thead><tr><th>Ссылка на файл</th><th>Интервал</th><th>Последняя синхронизация</th><th>Позиций</th><th>Статус</th></tr></thead><tbody>${feeds.map(f=>`<tr><td style="font-family:monospace;font-size:12px;">${escHtml(f.url)}</td><td>каждые ${f.interval_min} мин</td><td>${f.last_sync}</td><td>${f.items_synced}</td><td><span class="stock-pill high">${f.status}</span></td></tr>`).join('')}${feeds.length===0?'<tr><td colspan="5" style="text-align:center;padding:14px;">Пока нет подключённых фидов.</td></tr>':''}</tbody></table></div>
    <div style="margin-top:12px;display:flex;gap:8px;"><input class="input" placeholder="https://ваш-домен/export/pricelist.xlsx" style="flex:1;" id="feed-url" /><select class="select" id="feed-interval"><option value="15" ${isFree?'disabled':''}>Каждые 15 мин ${isFree?'(только Pro)':''}</option><option value="60">Каждый час</option><option value="1440">Раз в сутки</option></select><button class="btn btn-primary" onclick="if(${isFree}){setTab('partner-billing');}else{showToast('Фид добавлен (демо). В PRO — автосинхронизация включена.')}">${isFree?'Подключить Pro для 15 мин':'Подключить'}</button></div>
  </div>`;
}

async function renderPartnerBilling(main){
  const billing = appState.boot?.billing || {plans:[{id:'monthly',name:'Pro · Месяц',price:16000,priceLabel:'16 000 ₽',interval:'мес',hint:'Списание каждый месяц'},{id:'yearly',name:'Pro · Год',price:60000,priceLabel:'60 000 ₽',interval:'год',hint:'Эквивалент 5 000 ₽/мес',badge:'Выгоднее на 132 000 ₽',popular:true}],current:{planId:'yearly',status:'active',expiresAt:'2027-12-09'},features:['Упущенный спрос','Авто-прайсы 15 мин','Приоритет выдачи']};
  const isPro = appState.boot?.partner_tier === 'pro' || billing.current?.status==='active';
  const yearly = billing.plans.find(p=>p.id==='yearly');
  const monthly = billing.plans.find(p=>p.id==='monthly');
  main.innerHTML=`
    <div class="kpi-grid">
      <div class="kpi-card" style="border-top:3px solid var(--blue);"><div class="kpi-label">Текущий тариф</div><div class="kpi-value" style="color:${isPro?'var(--blue)':'var(--text-muted)'};">${isPro?'PRO · Активен':'FREE'}</div><div class="kpi-sub">${isPro?`До ${billing.current.expiresAt} · автопродление`:'Ограниченный доступ — без аналитики спроса и автосинхронизации'}</div></div>
      <div class="kpi-card"><div class="kpi-label">Экономия на годовом</div><div class="kpi-value" style="color:var(--green);">132 000 ₽</div><div class="kpi-sub">16 000×12 = 192 000 ₽ → 60 000 ₽/год (−68%)</div></div>
      <div class="kpi-card"><div class="kpi-label">Что даёт Pro</div><div class="kpi-value">5 фич</div><div class="kpi-sub">${billing.features.join(' · ')}</div></div>
      <div class="kpi-card"><div class="kpi-label">Счета и акты</div><div class="kpi-value">НДС 20%</div><div class="kpi-sub">Счёт-оферта, УПД, закрывающие</div></div>
    </div>
    <div class="panel-card">
      <div class="panel-header"><div><div class="panel-title">💳 Подписка CoffeeIT Pro — финальные тарифы</div><div class="panel-subtitle">60 000 ₽ в год или 16 000 ₽ в месяц · НДС включён · отмена в 1 клик · без скрытых комиссий</div></div>
      ${isPro?`<span class="stock-pill high">● PRO активен до ${billing.current.expiresAt}</span>`:''}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:6px;">
        <div class="panel-card" style="margin:0;border:${monthly.popular?'2px solid var(--blue)':''};position:relative;">
          ${monthly.popular?'<span style="position:absolute;top:-10px;right:12px;background:var(--blue);color:#fff;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;">Популярный</span>':''}
          <div style="font-weight:700;font-size:15px;margin-bottom:4px;">${monthly.name}</div>
          <div style="display:flex;align-items:baseline;gap:6px;margin-bottom:6px;"><span style="font-size:28px;font-weight:800;color:var(--text);">${monthly.priceLabel}</span><span style="color:var(--text-muted);">/ ${monthly.interval}</span></div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:14px;">${monthly.hint}</div>
          <ul style="font-size:13px;line-height:1.7;margin:0 0 16px 18px;color:var(--text-sec);">${billing.features.map(f=>`<li>${f}</li>`).join('')}</ul>
          <button class="btn ${isPro && billing.current.planId==='monthly'?'':'btn-primary'}" style="width:100%;justify-content:center;" onclick="checkoutBilling('monthly')">${isPro && billing.current.planId==='monthly'?'✓ Активен':'Оформить за 16 000 ₽ →'}</button>
          <div style="font-size:11px;color:var(--text-muted);text-align:center;margin-top:6px;">Списание ежемесячно</div>
        </div>
        <div class="panel-card" style="margin:0;border:2px solid ${yearly.popular?'var(--gold)':'var(--border)'};position:relative;background:${yearly.popular?'linear-gradient(180deg,#fff 0%,#fffbf0 100%)':'var(--bg-card)'};">
          <span style="position:absolute;top:-10px;right:12px;background:var(--gold);color:#111;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:800;">${yearly.badge}</span>
          <div style="font-weight:800;font-size:15px;margin-bottom:4px;display:flex;gap:8px;align-items:center;">${yearly.name} <span style="background:var(--green-soft);color:var(--green);padding:1px 6px;border-radius:6px;font-size:11px;">−68%</span></div>
          <div style="display:flex;align-items:baseline;gap:6px;margin-bottom:6px;"><span style="font-size:28px;font-weight:800;color:var(--text);">${yearly.priceLabel}</span><span style="color:var(--text-muted);">/ ${yearly.interval}</span><span style="font-size:12px;color:var(--text-muted);text-decoration:line-through;margin-left:6px;">192 000 ₽</span></div>
          <div style="font-size:12px;color:var(--green);font-weight:600;margin-bottom:4px;">${yearly.hint}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:14px;">Всего 5 000 ₽/мес при оплате за год</div>
          <ul style="font-size:13px;line-height:1.7;margin:0 0 16px 18px;color:var(--text-sec);">${billing.features.map(f=>`<li>✓ ${f}</li>`).join('')}</ul>
          <button class="btn btn-gold" style="width:100%;justify-content:center;background:var(--gold);color:#111;border-color:var(--gold);font-weight:800;" onclick="checkoutBilling('yearly')">${isPro && billing.current.planId==='yearly'?'✓ Активен — продлить':'Оформить за 60 000 ₽ →'}</button>
          <div style="font-size:11px;color:var(--text-muted);text-align:center;margin-top:6px;">Счёт на оплату + акт · можно по безналу</div>
        </div>
      </div>
      <div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;align-items:center;background:var(--bg);padding:10px 12px;border-radius:10px;border:1px solid var(--border);">
        <span style="font-size:12px;color:var(--text-muted);">💡 Годовой тариф экономит <strong style="color:var(--green);">132 000 ₽</strong> в год · 5 000 ₽/мес вместо 16 000 ₽/мес</span>
        <span style="display:flex;gap:8px;">${isPro?'<button class="btn btn-sm" onclick="cancelBilling()">Отменить подписку</button>':''}<button class="btn btn-sm" onclick="showToast(\'Демо: в проде — эквайринг / СБП / счёт для юр. лиц\')">Реквизиты и договор →</button></span>
      </div>
    </div>
    <div class="panel-card" style="background:var(--bg-elev);">
      <div class="panel-title" style="margin-bottom:8px;">Частые вопросы</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:13px;color:var(--text-sec);">
        <div><strong>Можно по безналу?</strong><br/><span style="color:var(--text-muted);">Да — выставляем счёт-оферту с НДС 20%, УПД и акт. Оплата по счёту активирует Pro в течение 15 мин.</span></div>
        <div><strong>Что если отменить?</strong><br/><span style="color:var(--text-muted);">Доступ Pro сохраняется до конца оплаченного периода, затем — FREE (без потери прайсов).</span></div>
        <div><strong>Сколько SKU можно?</strong><br/><span style="color:var(--text-muted);">Безлимит на обоих тарифах. Ограничения только по интервалу автосинхронизации.</span></div>
        <div><strong>Демо-доступ?</strong><br/><span style="color:var(--text-muted);"><strong style="color:var(--blue);">3 дня Pro бесплатно</strong> для новых партнёров — активируется после первой загрузки прайса, без карты.</span></div>
      </div>
    </div>
  `;
}
async function checkoutBilling(planId){
  const r=await fetch('/api/v1/billing/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({planId})});
  const j=await r.json();
  if(j.ok){
    await loadBootstrap();
    renderSidebar();
    const main=document.getElementById('main-area');
    await renderPartnerBilling(main);
    showToast(j.message||'Подписка активирована');
  } else showToast('Ошибка оплаты');
}
async function cancelBilling(){
  if(!confirm('Отменить Pro и перейти на FREE?')) return;
  await fetch('/api/v1/billing/cancel',{method:'POST'});
  await loadBootstrap(); renderSidebar(); await renderPartnerBilling(document.getElementById('main-area')); showToast('Подписка отменена — FREE');
}

// ============ DEVELOPER ============
function renderDevKeys(main){
  const dev=appState.boot.developer||{tokens:[],logs:[]}; const liveTok=dev.tokens[0]?.token||'dlk_live_...'; const origin=window.location.origin;
  main.innerHTML=`
    <div class="kpi-grid"><div class="kpi-card"><div class="kpi-label">Активных токенов</div><div class="kpi-value">${dev.tokens.length} / 10</div><div class="kpi-sub fresh">● IP-привязка активна</div></div>
    <div class="kpi-card"><div class="kpi-label">Формат прайсов</div><div class="kpi-value">NDJSON + ETag</div><div class="kpi-sub">304 Not Modified с маркером _eof</div></div>
    <div class="kpi-card"><div class="kpi-label">Квота</div><div class="kpi-value">60 / 600</div><div class="kpi-sub">в минуту / в час</div></div>
    <div class="kpi-card"><div class="kpi-label">MCP Gateway</div><div class="kpi-value">Ready</div><div class="kpi-sub">Claude · Cursor · ChatGPT · 1С</div></div></div>
    <div class="panel-card"><div class="panel-header"><div><div class="panel-title">🔑 Токены Delect API Lite & MCP</div><div class="panel-subtitle">Изолировано для роли Разработчика. Передача токена — в заголовке Bearer либо X-Delect-API-Key</div></div>
      <div style="display:flex;gap:8px;"><button class="btn" onclick="issueDevToken('sample')">+ Sandbox (100 строк)</button><button class="btn btn-primary" onclick="issueDevToken('live')">+ Боевой dlk_live</button></div></div>
      <div class="table-wrap" style="margin-bottom:16px;"><table><thead><tr><th>Назначение</th><th>Токен</th><th>Режим</th><th>IP</th><th>Квота</th><th>Сегодня</th></tr></thead><tbody>${dev.tokens.map(t=>`<tr><td><strong>${escHtml(t.label)}</strong></td><td><span class="sku-code" onclick="copyText('${t.token}','Токен скопирован')">${t.token.slice(0,26)}…</span></td><td><span class="stock-pill ${t.mode==='live'?'high':'medium'}">${t.mode.toUpperCase()}</span></td><td style="font-size:12px;">${escHtml(t.bound_ip)}</td><td>${t.rpm_limit}/мин</td><td><strong>${t.requests_today}</strong></td></tr>`).join('')}</tbody></table></div>
      <div class="two-col"><div><div class="kpi-label" style="margin-bottom:6px;">cURL · NDJSON + ETag (экономия трафика)</div><div class="code-box">curl "${origin}/api/v1/lite/export/Partner-Demo" \\
  -H "Authorization: Bearer ${liveTok}" \\
  -H 'If-None-Match: "${appState.lastEtag||'dlk-...'}"' \\
  -i</div></div>
      <div><div class="kpi-label" style="margin-bottom:6px;">1С:Предприятие 8.3 (BSL) — фрагмент</div><div class="code-box">Заголовки = Новый Соответствие;
Заголовки.Вставить("Authorization", "Bearer ${liveTok}");
Если ЗначениеЗаполнено(ПрошлыйETag) Тогда
    Заголовки.Вставить("If-None-Match", ПрошлыйETag);
КонецЕсли;
Запрос = Новый HTTPЗапрос("/api/v1/lite/export/Treolan", Заголовки);
Ответ = Соединение.Получить(Запрос, ПутьКФайлуNDJSON); // 304 = прайс не менялся!</div></div></div>
    </div>
    <div class="panel-card"><div class="panel-title" style="margin-bottom:10px;">📡 Журнал обращений API & MCP (live)</div>
      <div class="table-wrap"><table><thead><tr><th>Время</th><th>Эндпоинт</th><th>Статус</th><th>мс</th><th>Ключ</th><th>Детали</th></tr></thead><tbody>${dev.logs.map(l=>`<tr><td style="font-family:monospace;">${l.ts}</td><td><code>${escHtml(l.method)} ${escHtml(l.path)}</code></td><td><span class="status-code status-${l.status}">${l.status}</span></td><td>${l.ms}</td><td><code>${escHtml(l.token)}</code></td><td style="color:var(--text-muted);">${escHtml(l.note)}</td></tr>`).join('')}</tbody></table></div>
    </div>`;
}
async function issueDevToken(mode){
  await fetch('/api/v1/dev/tokens',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,label:mode==='live'?'Новый ERP контур':'Тестовый ключ'})});
  await loadBootstrap(); renderSidebar(); renderDevKeys(document.getElementById('main-area')); showToast('Новый API-токен выпущен');
}
function renderDevPlayground(main){
  const dev=appState.boot.developer||{tokens:[]}; const dList=appState.boot.distributors||[];
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">🧪 Live API Playground</div><div class="panel-subtitle">Сначала получите NDJSON и ETag, затем повторите тот же запрос с <code>If-None-Match</code> — увидите мгновенный <code>304 Not Modified</code> без тела</div></div></div>
    <div class="search-bar-row"><select class="select" id="pg-token">${dev.tokens.map(t=>`<option value="${t.token}">${escHtml(t.label)} (${t.mode})</option>`).join('')}<option value="invalid_token_test">Неверный токен (401)</option></select>
      <select class="select" id="pg-dist"><option value="Partner-Demo">Partner-Demo</option>${dList.filter(d=>d.slug!=='Partner-Demo').map(d=>`<option value="${d.slug}">${escHtml(d.name)}</option>`).join('')}<option value="all">Все поставщики (all)</option></select>
      <button class="btn btn-primary" onclick="runApiPlayground(false)">▶ Выполнить GET</button><button class="btn" onclick="runApiPlayground(true)" ${!appState.lastEtag?'disabled':''}>⚡ Повторить с ETag ${appState.lastEtag?`(${appState.lastEtag.slice(0,18)}…)` :''}</button></div>
    <div class="code-box" id="pg-output" style="min-height:260px;white-space:pre-wrap;">${escHtml(appState.playgroundOutput)}</div></div>`;
}
async function runApiPlayground(sendEtag){
  const token=document.getElementById('pg-token').value, dist=document.getElementById('pg-dist').value;
  const headers={'Authorization':`Bearer ${token}`}; if(sendEtag && appState.lastEtag) headers['If-None-Match']=appState.lastEtag;
  const t0=performance.now();
  const resp=await fetch(`/api/v1/lite/export/${encodeURIComponent(dist)}`,{headers});
  const ms=Math.round(performance.now()-t0), etag=resp.headers.get('etag')||'';
  if(etag) appState.lastEtag=etag;
  const bodyText=resp.status===304?'<Тело пустое: прайс не менялся — экономия 100% трафика>':await resp.text();
  appState.playgroundOutput=`HTTP/${resp.status} (${ms} мс)\nETag: ${etag||'—'}\nX-Delect-Sample: ${resp.headers.get('x-delect-sample')||'false'}\nX-RateLimit-Remaining: ${resp.headers.get('x-ratelimit-remaining')||'—'}\n------------------------------------------------------------\n${bodyText}`;
  renderDevPlayground(document.getElementById('main-area'));
}
function renderDevMcp(main){
  const dev=appState.boot.developer||{tokens:[]}; const tok=dev.tokens[0]?.token||'dlk_live_...'; const origin=window.location.origin;
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">🤖 MCP Gateway (Model Context Protocol)</div><div class="panel-subtitle">Внешние ИИ-ассистенты проверяют живые цены без галлюцинаций напрямую по вашему складу</div></div><button class="btn btn-primary" onclick="testMcpCall()">▶ Протестировать catalog_find</button></div>
    <div class="two-col"><div><div class="kpi-label" style="margin-bottom:6px;">mcp.json для Cursor / Claude Desktop</div><div class="code-box">{
  "mcpServers": {
    "delect-b2b": {
      "url": "${origin}/mcp",
      "headers": { "Authorization": "Bearer ${tok}" }
    }
  }
}</div><div style="margin-top:10px;display:flex;gap:8px;"><input class="input" id="mcp-query" placeholder="Артикул для проверки, напр. MZ7L33T8HBLT" style="flex:1;" value="MZ7L33T8HBLT" /><button class="btn btn-sm" onclick="testMcpCall()">Отправить</button></div></div>
    <div><div class="kpi-label" style="margin-bottom:6px;">Ответ POST /mcp (JSON-RPC)</div><div class="code-box" id="mcp-test-box">Нажмите «Протестировать» чтобы отправить запрос к шлюзу.</div></div></div></div>`;
}
async function testMcpCall(){
  const q=document.getElementById('mcp-query')?.value||'MZ7L33T8HBLT';
  const r=await fetch('/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,tool:'catalog_find',arguments:{query:q}})});
  const j=await r.json(); const box=document.getElementById('mcp-test-box'); if(box) box.textContent=JSON.stringify(j,null,2); showToast('MCP вернул живые цены');
}
function renderDevWebhooks(main){
  const dev=appState.boot.developer||{webhooks:[]};
  main.innerHTML=`<div class="panel-card"><div class="panel-header"><div><div class="panel-title">🔗 Webhooks и события</div><div class="panel-subtitle">Уведомления о срабатывании Капканов и обновлении прайсов во внешнюю ERP</div></div><button class="btn btn-primary" onclick="showToast('Webhook добавлен (демо)')">+ Добавить webhook</button></div>
    <div class="table-wrap"><table><thead><tr><th>Событие</th><th>Target URL</th><th>Статус</th><th>Последний код</th></tr></thead><tbody>${(dev.webhooks||[]).map(w=>`<tr><td><code>${w.event}</code></td><td style="font-family:monospace;font-size:12px;">${escHtml(w.target_url)}</td><td><span class="stock-pill high">${w.status}</span></td><td>${w.last_code}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// ============ POLICY LAB (All 5 Forks) ============
function openPolicyLab(){ renderPolicyLab(); document.getElementById('policy-lab-drawer').classList.add('open'); }
function closePolicyLab(){ document.getElementById('policy-lab-drawer').classList.remove('open'); }
function renderPolicyLab(){
  const p=appState.boot?.policies||{partner_market_visibility:'1B',partner_moderation:'2A',org_role_model:'3A',fx_calculation:'4A',monetization_model:'5B'};
  const tier=appState.boot?.partner_tier||'pro';
  const ver=appState.boot?.partner_verified;
  const body=document.getElementById('policy-lab-body');
  body.innerHTML=`
    <div style="background:var(--gold-soft);border:1px solid var(--gold);border-radius:9px;padding:10px 12px;font-size:12.5px;margin-bottom:14px;">Все варианты встроены в код сервера. Переключайте карточки — база, поиск, цены и права перестроятся <strong>мгновенно</strong> без перезапуска.</div>

    <div class="variant-group"><div class="variant-group-title">1. Видимость рынка для Партнёра-поставщика</div>
      <div class="variant-options">
        <div class="variant-card ${p.partner_market_visibility==='1A'?'selected':''}" onclick="setPolicy('partner_market_visibility','1A')"><div class="variant-card-head">1А Полная слепота <span>${p.partner_market_visibility==='1A'?'●':''}</span></div><div class="variant-card-desc">Партнёр не видит вообще ничего кроме своих цен. Макс. защита данных конкурентов.</div></div>
        <div class="variant-card ${p.partner_market_visibility==='1B'?'selected':''}" onclick="setPolicy('partner_market_visibility','1B')"><div class="variant-card-head">1Б Обезличенный бенчмарк ✓ <span>${p.partner_market_visibility==='1B'?'●':''}</span></div><div class="variant-card-desc">Видит только: «Ваша цена лучшая» или «+X% к лучшей цене» — без имён конкурентов. Стимулирует демпинг.</div></div>
        <div class="variant-card ${p.partner_market_visibility==='1C'?'selected':''}" onclick="setPolicy('partner_market_visibility','1C')"><div class="variant-card-head">1В Гибрид <span>${p.partner_market_visibility==='1C'?'●':''}</span></div><div class="variant-card-desc">Полный каталог открыт Партнёру + подсветка лучшего конкурента с ценой. Макс. прозрачность.</div></div>
      </div>
    </div>

    <div class="variant-group"><div class="variant-group-title">2. Модерация прайсов Партнёра</div>
      <div class="variant-options">
        <div class="variant-card ${p.partner_moderation==='2A'?'selected':''}" onclick="setPolicy('partner_moderation','2A')"><div class="variant-card-head">2А Вериф. + аномалии ✓</div><div class="variant-card-desc">1-й прайс нового ЮЛ — на проверку, дальше мгновенно; скачки цены &gt;50% уходят в очередь.</div></div>
        <div class="variant-card ${p.partner_moderation==='2B'?'selected':''}" onclick="setPolicy('partner_moderation','2B')"><div class="variant-card-head">2Б Мгновенно (с бейджем)</div><div class="variant-card-desc">Публикуется сразу; у новых — бейдж «Непроверенный склад» до верификации.</div></div>
        <div class="variant-card ${p.partner_moderation==='2C'?'selected':''}" onclick="setPolicy('partner_moderation','2C')"><div class="variant-card-head">2В Ручная очередь всего</div><div class="variant-card-desc">Каждая загрузка — в очередь модератора. Безопасно, но задержки обновления остатков.</div></div>
      </div>
      <div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><label class="toggle-chip"><input type="checkbox" ${ver?'checked':''} onchange="setVerified(this.checked)" /> Партнёр верифицирован (прошёл проверку 1-го прайса)</label><span style="font-size:11.5px;color:var(--text-muted);">Переключите чтобы протестировать барьер входа нового ЮЛ</span></div>
    </div>

    <div class="variant-group"><div class="variant-group-title">3. Модель организации и ролей</div>
      <div class="variant-options">
        <div class="variant-card ${p.org_role_model==='3A'?'selected':''}" onclick="setPolicy('org_role_model','3A')"><div class="variant-card-head">3А Единая организация + RBAC ✓</div><div class="variant-card-desc">Один ИНН — несколько сотрудников: Закупщик, Менеджер прайсов, Инженер 1С. Права выдаёт владелец.</div></div>
        <div class="variant-card ${p.org_role_model==='3B'?'selected':''}" onclick="setPolicy('org_role_model','3B')"><div class="variant-card-head">3Б Изолированные кабинеты</div><div class="variant-card-desc">Три независимые регистрации на разных доменах (buyer. / partner. / dev.) — без единого ИНН.</div></div>
      </div>
    </div>

    <div class="variant-group"><div class="variant-group-title">4. Курс пересчёта валютных прайсов (USD → RUB)</div>
      <div class="variant-options">
        <div class="variant-card ${p.fx_calculation==='4A'?'selected':''}" onclick="setPolicy('fx_calculation','4A')"><div class="variant-card-head">4А Курс каждого поставщика ✓</div><div class="variant-card-desc">ЦБ 83,7995 + индивидуальная наценка поставщика (напр. +2.4%). Цена «как в счёте».</div></div>
        <div class="variant-card ${p.fx_calculation==='4B'?'selected':''}" onclick="setPolicy('fx_calculation','4B')"><div class="variant-card-head">4Б Строго курс ЦБ РФ</div><div class="variant-card-desc">Единый курс ЦБ для всех дистрибьюторов — удобно для чистого сравнения USD-цен.</div></div>
      </div>
    </div>

    <div class="variant-group"><div class="variant-group-title">5. Монетизация Партнёров и API</div>
      <div class="variant-options">
        <div class="variant-card ${p.monetization_model==='5A'?'selected':''}" onclick="setPolicy('monetization_model','5A')"><div class="variant-card-head">5А Партнёры бесплатно</div><div class="variant-card-desc">Загрузка прайсов бесплатна для наращивания складов; платят только Покупатели и API-потребители.</div></div>
        <div class="variant-card ${p.monetization_model==='5B'?'selected':''}" onclick="setPolicy('monetization_model','5B')"><div class="variant-card-head">5Б Двусторонняя + Pro ✓</div><div class="variant-card-desc">FREE: загрузка прайса · PRO: аналитика «Упущенный спрос» + автофиды каждые 15 мин + приоритет выдачи.</div></div>
      </div>
      ${p.monetization_model==='5B'?`<div style="margin-top:10px;display:flex;gap:8px;"><button class="btn ${tier==='free'?'btn-primary':''}" onclick="setTier('free')">Переключить Партнёра на FREE</button><button class="btn ${tier==='pro'?'btn-primary':''}" onclick="setTier('pro')">Переключить Партнёра на PRO</button><span style="font-size:12px;color:var(--text-muted);align-self:center;">Сейчас: <strong>${tier.toUpperCase()}</strong></span></div>`:''}
    </div>
  `;
}
async function setPolicy(key,value){
  await fetch('/api/v1/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({policies:{[key]:value}})});
  await loadBootstrap(); renderPolicyLab(); renderSidebar(); await renderActiveTab(); showToast(`Политика переключена: ${value}`);
}
async function setTier(tier){
  await fetch('/api/v1/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({partner_tier:tier})});
  await loadBootstrap(); renderPolicyLab(); await renderActiveTab(); showToast(`Тариф Партнёра: ${tier.toUpperCase()}`);
}
async function setVerified(v){
  await fetch('/api/v1/policies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({partner_verified:v})});
  await loadBootstrap(); renderPolicyLab(); await renderActiveTab(); showToast(v?'Партнёр верифицирован':'Партнёр: Непроверенный поставщик');
}

// ============ SKU Drawer with Price History ============
async function openSkuDrawer(sku){
  const data=await (await fetch(`/api/v1/catalog/search?q=${encodeURIComponent(sku)}`)).json();
  const group=data.grouped_skus.find(g=>g.sku===sku);
  if(!group){ showToast('Карточка не найдена'); return; }
  const hist=group.history_usd||[];
  const histHtml=`<div style="display:flex;align-items:end;gap:4px;height:64px;margin:12px 0 8px;">${hist.map((v,i)=>{ const h=Math.round((v/Math.max(...hist))*54)+8; return `<div title="${fmtUsd(v)}" style="flex:1;background:${i===hist.length-1?'var(--gold)':'var(--blue)'};height:${h}px;border-radius:5px 5px 0 0;"></div>`; }).join('')}</div><div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);"><span>4 недели назад</span><span>Сегодня</span></div><div style="display:flex;gap:8px;margin-top:6px;">${hist.map(v=>`<span style="flex:1;text-align:center;font-size:11.5px;font-weight:600;">${fmtUsd(v)}</span>`).join('')}</div>`;
  document.getElementById('sku-drawer-body').innerHTML=`
    <div class="panel-header"><div><div class="panel-title">${escHtml(group.name)}</div><div class="panel-subtitle">SKU ${group.sku} · ${group.vendor} · ${group.category}</div></div><button class="btn btn-sm" onclick="closeSkuDrawer()">✕</button></div>
    <div class="kpi-grid" style="grid-template-columns:1fr 1fr;"><div class="kpi-card"><div class="kpi-label">Лучшая цена сейчас</div><div class="kpi-value">${fmtRub(group.min_price_rub)} <span style="font-size:13px;color:var(--text-muted);">${fmtUsd(group.min_price_usd)}</span></div><div class="kpi-sub">у ${escHtml(group.best_distributor)} из ${group.offers_count} поставщиков</div></div>
    <div class="kpi-card"><div class="kpi-label">Суммарный склад</div><div class="kpi-value">${group.total_stock} шт.</div><div class="kpi-sub">+ ${group.total_transit} в транзите</div></div></div>
    <div class="panel-card" style="margin:0;"><div class="panel-title" style="font-size:13px;margin-bottom:4px;">Динамика цены (USD) — последние 4 недели</div>${histHtml}</div>
    <div class="panel-card" style="margin-top:12px;"><div class="panel-title" style="font-size:13px;margin-bottom:8px;">Все предложения по SKU</div>
      <div class="table-wrap"><table><thead><tr><th>Поставщик</th><th>Цена RUB / USD</th><th>Остаток</th><th></th></tr></thead><tbody>${group.offers.map(o=>`<tr><td><strong>${escHtml(o.distributor_name)}</strong><br/><span style="font-size:11px;color:var(--text-muted);">${escHtml(o.warehouse)} · ${o.updated_mins_ago} мин</span></td><td><div class="price-dual"><span class="price-rub">${fmtRub(o.price_rub)}</span><span class="price-usd">${fmtUsd(o.price_usd)}</span></div></td><td><span class="stock-pill ${o.stock_tier}">${o.stock_label}</span></td><td><button class="btn btn-sm btn-primary" onclick="addToSpec('${o.sku}',${o.id});closeSkuDrawer();">В спеку</button></td></tr>`).join('')}</tbody></table></div></div>
    <div style="display:flex;gap:8px;margin-top:14px;"><button class="btn btn-primary" style="flex:1;" onclick="addToSpec('${group.sku}',${group.best_offer_id});closeSkuDrawer();">Добавить лучшую цену в спецификацию</button><button class="btn" onclick="quickTrap('${group.sku}',${group.min_price_usd});">🪤 Капкан -3%</button></div>
  `;
  document.getElementById('sku-drawer').classList.add('open');
}
function closeSkuDrawer(){ document.getElementById('sku-drawer').classList.remove('open'); }

// ============ AI Drawer ============
function openAiDrawer(){ document.getElementById('ai-drawer').classList.add('open'); }
function closeAiDrawer(){ document.getElementById('ai-drawer').classList.remove('open'); }
async function runAiPrompt(prompt){
  const q=(prompt||document.getElementById('ai-prompt-input').value||'').trim();
  if(!q) return showToast('Введите задачу для ассистента');
  document.getElementById('ai-results-box').innerHTML='<div style="color:var(--text-muted);">⏳ Делектус подбирает по живому складу...</div>';
  const r=await fetch('/api/v1/ai/assist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:q})});
  const data=await r.json();
  const picksHtml=data.picks.map(p=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border);border-radius:9px;background:var(--bg);margin-bottom:8px;gap:10px;flex-wrap:wrap;">
      <div style="flex:1;min-width:180px;"><div style="font-weight:600;">${escHtml(p.name)}</div><span class="sku-code">${p.sku}</span> · ${p.vendor} · <span style="color:var(--green);font-weight:600;">${p.stock_qty} шт.</span></div>
      <div style="text-align:right;"><div style="font-weight:700;">${fmtRub(p.price_rub)} <span style="font-weight:400;color:var(--text-muted);">${fmtUsd(p.price_usd)}</span></div><span style="font-size:11px;color:var(--text-muted);">рекомендовано ${p.rec_qty} шт.</span></div>
      <button class="btn btn-sm btn-primary" onclick="addAiPickToSpec('${p.sku}',${p.id},${p.rec_qty})">+ В спеку ×${p.rec_qty}</button>
    </div>`).join('');
  document.getElementById('ai-results-box').innerHTML=`<div style="font-size:13px;font-weight:600;margin-bottom:10px;">${escHtml(data.explanation)}</div>${picksHtml}<div style="margin-top:10px;"><button class="btn btn-gold" onclick="addAllAiPicksToSpec()">Добавить всю сборку в спецификацию →</button></div>`;
  appState.aiResults=data;
}
function addAiPickToSpec(sku,id,qty){ const ex=appState.specItems.find(x=>x.sku===sku); if(ex){ ex.qty=qty; ex.selectedOfferId=id; } else appState.specItems.push({sku,qty,selectedOfferId:id}); showToast(`Добавлено: ${sku} ×${qty}`); renderSidebar(); }
function addAllAiPicksToSpec(){
  if(!appState.aiResults) return;
  for(const p of appState.aiResults.picks) addAiPickToSpec(p.sku,p.id,p.rec_qty);
  closeAiDrawer(); setTab('spec'); showToast('Вся сборка Делектуса перенесена в спецификацию');
}

// ============ Modals ============
function openOrgModal(){ renderOrgModal(); document.getElementById('org-modal').classList.add('open'); }
function closeOrgModal(){ document.getElementById('org-modal').classList.remove('open'); }
function renderOrgModal(){
  const org=appState.boot.organization; const isUnified=appState.boot.policies.org_role_model==='3A';
  document.getElementById('org-modal-body').innerHTML=`
    <div class="panel-header"><div><div class="panel-title">🏢 Организация и команда (ИНН 772583832100)</div><div class="panel-subtitle">${isUnified?'Модель 3А: единая организация с ролями сотрудников (RBAC) — владелец выдаёт доступ':'Модель 3Б: изолированные кабинеты на разных доменах — единого ИНН нет'}</div></div><button class="btn btn-sm" onclick="closeOrgModal()">✕</button></div>
    <div class="two-col"><div><label style="font-size:11px;color:var(--text-muted);">Наименование ЮЛ</label><input class="input" id="org-name-input" value="${escHtml(org.name)}" style="width:100%;margin-bottom:8px;" />
      <label style="font-size:11px;color:var(--text-muted);">ИНН (10/12 цифр)</label><input class="input" id="org-inn-input" value="${escHtml(org.inn)}" style="width:100%;margin-bottom:8px;" />
      <label style="font-size:11px;color:var(--text-muted);">КПП</label><input class="input" id="org-kpp-input" value="${escHtml(org.kpp)}" style="width:100%;margin-bottom:8px;" />
      <label style="font-size:11px;color:var(--text-muted);">Ставка НДС</label><select class="select" id="org-vat-input" style="width:100%;"><option value="20" ${org.vat_rate==20?'selected':''}>20% (основная)</option><option value="0" ${org.vat_rate==0?'selected':''}>0% / Без НДС (УСН)</option></select></div>
      <div><label style="font-size:11px;color:var(--text-muted);">Юридический адрес</label><input class="input" id="org-addr-input" value="${escHtml(org.address)}" style="width:100%;margin-bottom:8px;" />
      <label style="font-size:11px;color:var(--text-muted);">Контакты отдела</label><input class="input" id="org-contact-input" value="${escHtml(org.contact)}" style="width:100%;margin-bottom:8px;" />
      <label style="font-size:11px;color:var(--text-muted);">Тариф платформы</label><input class="input" value="${escHtml(org.plan)}" disabled style="width:100%;opacity:0.7;" />
      </div>
    </div>
    <div style="margin-top:14px;"><div style="font-weight:700;font-size:13px;margin-bottom:8px;">👥 Сотрудники и роли ${isUnified?'(единый ИНН)':'(изолированные аккаунты)'}</div>
      <div class="table-wrap"><table><thead><tr><th>Сотрудник</th><th>Email</th><th>Роль в системе</th><th></th></tr></thead><tbody>${org.members.map(m=>`<tr><td><strong>${escHtml(m.name)}</strong><br/><span style="font-size:11px;color:var(--text-muted);">${escHtml(m.title)}</span></td><td style="font-family:monospace;font-size:12px;">${escHtml(m.email)}</td><td><span class="stock-pill ${m.role==='owner'?'high':m.role==='buyer'?'medium':m.role==='partner'?'high':'purple'}">${m.role}</span></td><td><code>${escHtml(m.id)}</code></td></tr>`).join('')}</tbody></table></div>
      ${isUnified?`<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;"><input class="input" id="new-member-name" placeholder="Имя сотрудника" style="flex:1;" /><input class="input" id="new-member-email" placeholder="email@company.ru" style="flex:1;" /><select class="select" id="new-member-role"><option value="buyer">Закупщик</option><option value="partner">Партнёр</option><option value="developer">Разработчик</option></select><button class="btn btn-primary" onclick="addMember()">+ Добавить</button></div>
      <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;">Владелец (owner) может выдавать и отзывать любую из трёх ролей. Партнёр видит только прайсы, Разработчик — только API.</div>`: `<div style="font-size:12px;color:var(--text-muted);margin-top:8px;background:var(--bg);padding:10px;border-radius:8px;">В модели 3Б каждая роль — отдельный аккаунт без связи по ИНН. Переключитесь в <strong>Конструктор версий → 3А</strong>, чтобы увидеть единую команду.</div>`}
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;"><button class="btn" onclick="closeOrgModal()">Отмена</button><button class="btn btn-primary" onclick="saveOrgProfile()">Сохранить организацию</button></div>
  `;
}
async function saveOrgProfile(){
  const name=document.getElementById('org-name-input').value, inn=document.getElementById('org-inn-input').value, kpp=document.getElementById('org-kpp-input').value, vat_rate=document.getElementById('org-vat-input').value, address=document.getElementById('org-addr-input').value, contact=document.getElementById('org-contact-input').value;
  await fetch('/api/v1/org',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,inn,kpp,vat_rate,address,contact})});
  await loadBootstrap(); document.getElementById('org-btn').textContent=`🏢 ${name.slice(0,22)} · ИНН ${inn}`; closeOrgModal(); showToast('Организация и команда сохранены');
}
async function addMember(){
  const name=document.getElementById('new-member-name').value.trim(), email=document.getElementById('new-member-email').value.trim(), role=document.getElementById('new-member-role').value;
  if(!email) return showToast('Укажите email сотрудника');
  await fetch('/api/v1/org',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({new_member:{name,email,role}})});
  await loadBootstrap(); renderOrgModal(); showToast(`Сотрудник ${email} добавлен с ролью ${role}`);
}
function openSmartCatch(){ document.getElementById('smart-catch-modal').classList.add('open'); }
function closeSmartCatch(){ document.getElementById('smart-catch-modal').classList.remove('open'); }
async function runSmartCatch(){
  const text=document.getElementById('smart-catch-input').value;
  const r=await fetch('/api/v1/spec/smart-catch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
  const data=await r.json();
  let added=0;
  for(const row of data.items){ if(row.found && row.selected_offer){ const ex=appState.specItems.find(x=>x.sku===row.sku); if(ex){ ex.qty=row.qty; ex.selectedOfferId=row.selected_offer.id; } else appState.specItems.push({sku:row.sku,qty:row.qty,selectedOfferId:row.selected_offer.id}); added++; } }
  closeSmartCatch(); renderSidebar(); setTab('spec'); showToast(`Smart Catch: добавлено ${added} из ${data.count} строк`);
}

// Init
(async function init(){ await loadBootstrap(); renderSidebar(); await renderActiveTab(); })();
