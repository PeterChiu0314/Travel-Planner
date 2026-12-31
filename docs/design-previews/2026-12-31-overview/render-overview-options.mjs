import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const folder = dirname(fileURLToPath(import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const fromRepo = name => pathToFileURL(resolve(repo, name)).href;
const baseURL = process.env.OVERVIEW_PREVIEW_URL || 'http://127.0.0.1:5191';
const inspectLayout = process.argv[2];
const inspectWidth = Number(process.argv[3] || 1920);
const viewports = [[1920, 1080], [1366, 768]];
if (inspectLayout && (!['current', 'wide', 'tall'].includes(inspectLayout) || !viewports.some(([width]) => width === inspectWidth))) {
  throw new Error('Usage: node render-overview-options.mjs [current|wide|tall] [1920|1366]');
}
const { chromium, expect } = await import(fromRepo('node_modules/@playwright/test/index.mjs'));
const helperSource = (await readFile(resolve(repo, 'tests/helpers/formalBudgetMock.js'), 'utf8'))
  .replace('"@playwright/test"', JSON.stringify(fromRepo('node_modules/@playwright/test/index.mjs')))
  .replace('"../../src/demo/saveBudgetRecord.js"', JSON.stringify(fromRepo('src/demo/saveBudgetRecord.js')))
  .replace('activeSection: "budget"', 'activeSection: "today"');
const { backend, boot } = await import('data:text/javascript;base64,' + Buffer.from(helperSource).toString('base64'));

const trip = { title: '京都春日之旅', destination: '日本・京都', start_date: '2027-04-05', end_date: '2027-04-10' };
const asOf = '2026-12-31';
const stops = [
  ['八坂神社', 35.0037, 135.7785],
  ['下鴨神社', 35.0389, 135.7724],
  ['銀閣寺', 35.0270, 135.7982],
  ['京都御苑', 35.0222, 135.7639],
  ['伏見稻荷大社', 34.9671, 135.7727],
  ['東福寺', 34.9764, 135.7730],
];
const days = stops.map((_, index) => '04/' + String(5 + index).padStart(2, '0'));
const countdown = Math.round((Date.parse(trip.start_date) - Date.parse(asOf)) / 86400000);
const stays = [
  { title: '祇園四條飯店', start: 1, nights: 3, status: 'booked', label: '已訂房' },
  { title: '東山町家', start: 4, nights: 2, status: 'planned', label: '待確認' },
];
const todo = { total: 10, done: 7, next: '確認機場接駁' };
const luggage = [{ title: '個人行李', done: 8, total: 12 }, { title: '我負責的公物', done: 2, total: 3 }];
const budget = [
  { name: '機票', amount: 28000, paid: true, color: '#658d9f' },
  { name: '住宿', amount: 24000, paid: false, color: '#688b72' },
  { name: '餐飲', amount: 10000, paid: false, color: '#bf806e' },
  { name: '交通', amount: 6500, paid: false, color: '#b49a64' },
  { name: '門票', amount: 3500, paid: false, color: '#8e82a5' },
];
const money = number => 'NT$ ' + number.toLocaleString('en-US');
const budgetTotal = budget.reduce((sum, row) => sum + row.amount, 0);
const paidRatio = Math.round(100 * budget.filter(row => row.paid).reduce((sum, row) => sum + row.amount, 0) / budgetTotal);
const tripDates = trip.start_date.replaceAll('-', '.') + ' – ' + trip.end_date.slice(5).replaceAll('-', '.');
const visits = stops.map(([title, lat, lng], index) => ({
  id: 'visit-' + index, title, day_index: index, date: '2027-04-' + String(5 + index).padStart(2, '0'),
  start_time: '10:30', end_time: '12:10', item_type: 'visit', type: 'attraction', location: trip.destination,
  trip_id: 'trip', sort_order: 100, map_url: 'https://www.google.com/maps?q=' + lat + ',' + lng,
}));
visits.push(...[
  ['08:45', '祇園散策', 'attraction', 0],
  ['12:30', '錦市場午餐', 'food', 850],
  ['16:00', '祇園四條飯店', 'hotel', 2600],
].map(([start_time, title, type, cost], index) => ({
  id: 'extra-' + index, title, start_time, type, cost, item_type: 'visit', day_index: 0,
  date: trip.start_date, trip_id: 'trip', sort_order: index * 100 + 200,
})));

const iconPaths = {
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M9 18h6a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6"/>',
  chart: '<path d="M12 2a10 10 0 1 0 10 10H12Z"/><path d="M15 2.5A10 10 0 0 1 21.5 9H15Z"/>',
  todo: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
  luggage: '<rect x="6" y="6" width="12" height="14" rx="2"/><path d="M10 6V3h4v3M10 10v6m4-6v6M9 20v1m6-1v1"/>',
  bed: '<path d="M3 18V8m18 10V9a2 2 0 0 0-2-2h-7v8M3 15h18"/><path d="M3 11h9"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-4 4 3 4-6 5 7"/>',
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + '</svg>';
const more = (target, label = '查看') => '<a class="ov-more" href="#" data-go="' + target + '">' + label + icon('arrow') + '</a>';
const heading = (glyph, title, extra) => '<header class="ov-panel-head"><h2>' + icon(glyph) + title + '</h2>' + extra + '</header>';
const ring = (done, total, color) => '<div class="ov-ring" style="--progress:' + (done / total * 100) + '%;--ring-color:' + color + '"><strong>' + done + '/' + total + '</strong></div>';
const cover = 'data:image/jpeg;base64,' + (await readFile(resolve(folder, 'overview-cover.jpg'))).toString('base64');
const css = await readFile(resolve(folder, 'overview-options.css'), 'utf8');

function markup(layout) {
  let cursor = 0;
  const segments = budget.map(row => {
    const from = cursor;
    cursor += 100 * row.amount / budgetTotal;
    return row.color + ' ' + from + '% ' + cursor + '%';
  }).join(',');
  const legend = budget.map(row => '<span title="' + money(row.amount) + '"><i style="background:' + row.color + '"></i>' + row.name + '</span>').join('');
  const slots = days.map((day, index) => '<div class="ov-day" style="grid-column:' + (index + 1) + '">D' + (index + 1) + '<b>' + day + '</b></div>').join('');
  const stayBars = stays.map(stay => '<div class="ov-stay" style="grid-area:2/' + stay.start + '/3/span ' + stay.nights + '" data-status="' + stay.status + '"><b>' + stay.title + '</b><span>' + stay.nights + ' 晚 · ' + stay.label + '</span></div>').join('');
  const gear = luggage.map((group, index) => '<div>' + ring(group.done, group.total, index ? '#8b9272' : '#5b856d') + '<small>' + group.title + '</small></div>').join('');
  return [
    '<section class="ov-page" data-layout="' + layout + '" aria-label="行前總覽">',
    '<section class="ov-hero" aria-label="旅程主視覺"><img class="ov-hero-photo" alt="" src="' + cover + '">',
    '<span class="ov-glass ov-phase">旅程規劃中</span><div class="ov-identity"><p>' + trip.destination + '</p><h1>' + trip.title + '</h1><div class="ov-date ov-glass"><span>' + tripDates + '</span><span>6 天 5 夜</span></div></div>',
    '<div class="ov-tools"><button type="button" class="ov-glass" aria-label="更換封面" title="更換封面">' + icon('image') + '</button></div>',
    '<div class="ov-glass ov-count"><p>距離出發</p><strong>' + countdown + '</strong><span>天</span></div>',
    '<a class="ov-credit" href="https://unsplash.com/photos/yuno4WWSJ58">Cristina Aragon / Unsplash</a></section>',
    '<div class="ov-middle"><section class="ov-map ov-panel">' + heading('route', '旅程路線', more('行程路線', '查看完整行程')),
    '<div class="ov-map-scene" aria-label="京都旅程示意路線"><span class="ov-map-credit">京都示意底圖</span></div></section>',
    '<div class="ov-side"><section class="ov-budget ov-panel">' + heading('chart', '旅程預算', more('預算管理')),
    '<div class="ov-budget-body"><div class="ov-donut" aria-label="預算分類占比" style="background:conic-gradient(' + segments + ')">' + icon('chart') + '</div>',
    '<div class="ov-budget-data"><div><small>旅程預估總額</small><strong>' + money(budgetTotal) + '</strong></div><div><small>我的預估負擔</small><strong>' + money(budgetTotal / 2) + '</strong></div><div class="ov-legend">' + legend + '</div></div></div>',
    '<div class="ov-paid"><span>付款進度</span><span class="ov-track"><span style="width:' + paidRatio + '%"></span></span><strong>' + paidRatio + '%</strong></div></section>',
    '<div class="ov-secondary"><section class="ov-mini ov-panel">' + heading('todo', '待辦事項', more('待辦指南')),
    '<div class="ov-mini-body">' + ring(todo.done, todo.total, '#5b856d') + '<div><strong>已完成 ' + todo.done + ' 項</strong><p>待辦 · ' + todo.next + '</p></div></div></section>',
    '<section class="ov-mini ov-panel">' + heading('luggage', '行李準備', more('行李清單')) + '<div class="ov-mini-body"><div class="ov-luggage-stats">' + gear + '</div></div></section></div></div></div>',
    '<section class="ov-stays ov-panel">' + heading('bed', '住宿安排', '<span>2 間住宿 · 5 晚</span>' + more('住宿資訊')),
    '<div class="ov-stay-grid">' + slots + stayBars + '<div class="ov-stay" data-status="empty" style="grid-area:2/6">退房返程</div></div></section></section>',
  ].join('');
}

function fixture() {
  const db = backend();
  Object.assign(db.trips[0], trip);
  Object.assign(db.trips[1], { title: '瀨戶內海小旅行', destination: '日本・香川', start_date: '2027-06-01', end_date: '2027-06-05' });
  db.members.forEach(member => { member.display_name = member.user_id === 'A' ? '小安' : '旅伴'; });
  db.rows.itinerary_items = visits;
  db.rows.pack_items = Array.from({ length: luggage[0].total }, (_, index) => ({
    id: 'pack-' + index, trip_id: 'trip', title: index === 0 ? '相機充電器' : '個人物品 ' + (index + 1),
    done: index >= luggage[0].total - luggage[0].done,
  }));
  db.rows.todo_items = Array.from({ length: todo.total }, (_, index) => ({
    id: 'todo-' + index, trip_id: 'trip', title: index === 0 ? todo.next : '行前待辦 ' + (index + 1), done: index >= todo.total - todo.done,
  }));
  db.rows.budget_items = budget.map((row, index) => ({
    id: 'expense-' + index, trip_id: 'trip', title: row.name, category: row.name, amount: row.amount, currency: 'TWD',
    exchange_rate: 1, twd_amount: row.amount, pricing_mode: 'split_total', payer_id: 'A', paid: row.paid,
  }));
  db.rows.budget_item_participants = db.rows.budget_items.flatMap(row => ['A', 'B'].map(user_id => ({ budget_item_id: row.id, user_id })));
  db.rows.accommodations = stays.map((stay, index) => ({
    id: 'stay-' + index, trip_id: 'trip', name: stay.title, check_in_date: '2027-04-0' + (stay.start + 4),
    check_out_date: '2027-04-' + String(stay.start + 4 + stay.nights).padStart(2, '0'),
  }));
  const request = db.request.bind(db);
  db.request = async query => {
    if (query.name === 'read_expense_snapshot') {
      const items = budget.map((row, index) => {
        const amount = { amount: row.amount, twd_amount: row.amount, currency: 'TWD', pooled_total: row.amount, pricing_mode: 'split_total' };
        return {
          id: 'expense-' + index, trip_id: 'trip', title: row.name, category: row.name, payer_id: 'A',
          payment_state: row.paid ? 'paid' : 'unpaid', budget: amount, paid: row.paid ? amount : null,
          payment_mode: 'single', payer_allocations: [], paid_at: row.paid ? asOf : null,
        };
      });
      const participants = items.flatMap(row => ['A','B'].map(user_id => ({
        expense_id: row.id, user_id, budget_selected: true, budget_share_amount: row.budget.twd_amount / 2,
        paid_selected: Boolean(row.paid), paid_share_amount: row.paid ? row.paid.twd_amount / 2 : 0,
      })));
      return { data: { tripId: 'trip', schemaVersion: 1, snapshotRevision: 1, items, participants, groups: [], links: [], members: db.members.filter(member => member.trip_id === 'trip'), rates: db.trips[0].budget_exchange_rates, itineraryItems: visits }, error: null };
    }
    const result = await request(query);
    if (result.error) console.log('fixture error', query.name || query.table, result.error.code || result.error.message);
    return result;
  };
  return db;
}

const browser = await chromium.launch({ headless: !inspectLayout });
const results = [];
try {
  const mapPage = await browser.newPage({ baseURL });
  await mapPage.goto('/demo/timeline');
  const basemap = await mapPage.locator('svg.kyoto-plan').evaluate(node => {
    const map = node.cloneNode(true);
    map.querySelector('polyline')?.remove();
    map.removeAttribute('class');
    map.querySelector('defs').insertAdjacentHTML('afterend', '<rect x="-2400" y="-1200" width="4800" height="3200" fill="url(#city-block)"/><path d="M790 -20H2400V800H795L864 745L832 704L873 650L843 570L892 514L857 459L915 397L870 349L922 281L873 187L911 127L831 96Z" fill="#dce9d5"/><path d="M870 4H2400V290L1029 336L992 277L957 260L919 199L946 130Z" fill="#cde2cb"/>');
    return map.outerHTML;
  });
  await mapPage.close();

  for (const [width, height] of viewports) {
    if (inspectLayout && width !== inspectWidth) continue;
    const context = await browser.newContext({ baseURL, timezoneId: 'Asia/Taipei', locale: 'zh-TW' });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(asOf + 'T12:00:00+08:00'));
    await boot(page, fixture(), 'A', { waitForBudget: false });
    await page.setViewportSize({ width, height });
    await page.locator('.section-nav').getByRole('button', { name: '旅程總覽' }).click();
    await expect(page.locator('.today-schedule li')).toHaveCount(4);
    await expect(page.getByText(trip.title, { exact: true }).first()).toBeVisible();
    await expect(page.locator('.trip-header-stage')).toContainText('規劃');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('[data-sonner-toast][data-type=error]')).toHaveCount(0);
    const baseline = await page.evaluate(() => {
      const workspace = document.querySelector('.workspace');
      const box = document.querySelector('.today-mode').getBoundingClientRect();
      return { scroll: workspace.scrollHeight - workspace.clientHeight, documentScroll: document.documentElement.scrollHeight - innerHeight, bottom: Math.round(box.bottom) };
    });
    if (inspectLayout === 'current') {
      await page.waitForEvent('close', { timeout: 0 });
      break;
    }
    if (!inspectLayout) {
      await page.screenshot({ path: resolve(folder, 'overview-' + width + '-current.png'), animations: 'disabled' });
    }
    await page.addStyleTag({ content: css });
    for (const layout of inspectLayout ? [inspectLayout] : ['wide', 'tall']) {
      await page.evaluate(({ html, layout, basemap, stops }) => {
        document.querySelector('.ov-page')?.remove();
        document.documentElement.dataset.overviewPreview = layout;
        const original = document.querySelector('.today-mode');
        original.insertAdjacentHTML('beforebegin', html);
        const panel = document.querySelector('.ov-page');
        const tools = document.querySelector('.trip-header-actions').cloneNode(true);
        panel.querySelector('.ov-tools').append(tools);
        const controls = [...document.querySelector('.trip-header-actions').querySelectorAll('button')];
        tools.querySelectorAll('button').forEach((button, index) => button.addEventListener('click', () => controls[index]?.click()));
        panel.querySelectorAll('[data-go]').forEach(link => link.addEventListener('click', event => {
          event.preventDefault();
          const label = link.dataset.go;
          panel.remove();
          delete document.documentElement.dataset.overviewPreview;
          document.querySelector('.section-nav [aria-label="' + label + '"]')?.click();
        }));
        const map = panel.querySelector('.ov-map-scene');
        map.insertAdjacentHTML('afterbegin', basemap);
        const svg = map.querySelector('svg');
        const points = stops.map(([title, lat, lng]) => ({ title, x: (lng - 135.73) * 8000, y: (35.05 - lat) * 8000 }));
        const xValues = points.map(p => p.x);
        const yValues = points.map(p => p.y);
        const aspect = map.clientWidth / map.clientHeight;
        const mapHeight = Math.max(Math.max(...yValues) - Math.min(...yValues) + 190, (Math.max(...xValues) - Math.min(...xValues) + 300) / aspect);
        const mapWidth = mapHeight * aspect;
        const left = (Math.min(...xValues) + Math.max(...xValues) - mapWidth) / 2;
        const top = (Math.min(...yValues) + Math.max(...yValues) - mapHeight) / 2;
        const viewBox = [left, top, mapWidth, mapHeight].join(' ');
        svg.setAttribute('viewBox', viewBox);
        svg.setAttribute('preserveAspectRatio', 'none');
        const route = points.map(p => p.x + ',' + p.y).join(' ');
        const dots = points.map(p => '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" fill="#426c55" stroke="#f3faf1" stroke-width="2"/>').join('');
        map.insertAdjacentHTML('beforeend', '<svg viewBox="' + viewBox + '" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + route + '" stroke="#f8fbf2" stroke-width="7" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><polyline points="' + route + '" stroke="#598069" stroke-width="3" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' + dots + '</svg>');
        const anchors = [['9px','-50%'],['-50%','-125%'],['9px','-50%'],['calc(-100% - 8px)','-50%'],['-50%','32%'],['9px','-100%']];
        points.forEach((point, index) => {
          const pin = document.createElement('span');
          pin.className = 'ov-pin';
          pin.style.left = (point.x - left) / mapWidth * 100 + '%';
          pin.style.top = (point.y - top) / mapHeight * 100 + '%';
          pin.style.setProperty('--pin-x', anchors[index][0]);
          pin.style.setProperty('--pin-y', anchors[index][1]);
          pin.innerHTML = '<b>D' + (index + 1) + '</b>' + point.title;
          map.append(pin);
          const mapBox = map.getBoundingClientRect();
          const pinBox = pin.getBoundingClientRect();
          const inset = 7;
          const xShift = Math.max(0, mapBox.left + inset - pinBox.left) - Math.max(0, pinBox.right - mapBox.right + inset);
          const yShift = Math.max(0, mapBox.top + inset - pinBox.top) - Math.max(0, pinBox.bottom - mapBox.bottom + inset);
          pin.style.marginLeft = xShift + 'px';
          pin.style.marginTop = yShift + 'px';
        });
      }, { html: markup(layout), layout, basemap, stops });
      await page.locator('.ov-hero-photo').evaluate(image => image.decode());
      const evidence = await page.evaluate(() => {
        const page = document.querySelector('.ov-page');
        const workspace = document.querySelector('.workspace');
        const mb = page.querySelector('.ov-map-scene').getBoundingClientRect();
        const boxes = [...page.querySelectorAll('.ov-pin')].map(pin => pin.getBoundingClientRect());
        const outside = [...page.querySelectorAll('.ov-panel,.ov-hero,.ov-stay')].filter(node => {
          const box = node.getBoundingClientRect();
          return box.top < 0 || box.bottom > innerHeight + 1 || box.left < 0 || box.right > innerWidth + 1;
        }).map(node => node.className);
        const clippedPins = boxes.filter(box => box.top < mb.top || box.bottom > mb.bottom || box.left < mb.left || box.right > mb.right).length;
        const overlappingPins = boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)).length;
        const overflowingPanels = [...page.querySelectorAll('.ov-panel')].filter(node =>
          node.scrollHeight - node.clientHeight > 1 || node.scrollWidth - node.clientWidth > 1).map(node => node.className);
        return {
          viewport: [innerWidth, innerHeight], documentScroll: document.documentElement.scrollHeight - innerHeight,
          workspaceScroll: workspace.scrollHeight - workspace.clientHeight,
          map: [Math.round(mb.width), Math.round(mb.height)],
          bottom: Math.round(page.querySelector('.ov-stays').getBoundingClientRect().bottom),
          outside, clippedPins, overlappingPins, overflowingPanels,
        };
      });
      if (inspectLayout) {
        await page.waitForEvent('close', { timeout: 0 });
        break;
      }
      await page.screenshot({ path: resolve(folder, 'overview-' + width + '-' + layout + '.png'), animations: 'disabled' });
      results.push({ width, height, layout, baseline, ...evidence, browserErrors: [...page.qaErrors] });
      const { documentScroll, workspaceScroll, clippedPins, overlappingPins, outside, overflowingPanels } = evidence;
      expect([documentScroll, workspaceScroll, clippedPins, overlappingPins, outside.length, overflowingPanels.length]).toEqual([0, 0, 0, 0, 0, 0]);
      expect(page.qaErrors).toEqual([]);
    }
    if (inspectLayout) break;
    await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    await page.locator('.ov-map .ov-more').click();
    await expect(page.locator('.section-nav').getByRole('button', { name: '行程路線' })).toHaveAttribute('aria-current', 'page');
    await context.close();
  }
} finally {
  await browser.close();
}
if (!inspectLayout) console.log(JSON.stringify(results, null, 2));
if (!inspectLayout) await writeFile(resolve(folder, 'overview-checks.json'), JSON.stringify(results, null, 2));
