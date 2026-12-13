// FlatLedger dashboard: one page, sections switch from the sidebar.
const me = FL.user();
if (!me) location.href = 'index.html';
const $ = s => document.querySelector(s);
const content = $('#content');
const isManager = me.role === 'manager';
const canPay = ['tenant', 'shop_owner', 'flat_owner'].includes(me.role);

// ---------- sidebar per role ----------
const SECTIONS = {
  overview: { label: 'Overview', icon: 'bi-grid-1x2' },
  premises: { label: isManager ? 'Flats & Shops' : 'My Flats', icon: 'bi-building' },
  meters: { label: 'Meters', icon: 'bi-lightning-charge' },
  bills: { label: 'Bills', icon: 'bi-receipt' },
  shared: { label: 'Shared Charges', icon: 'bi-droplet-half' },
  payments: { label: 'Payments', icon: 'bi-credit-card' },
  reports: { label: 'Reports', icon: 'bi-bar-chart-line' },
  notifications: { label: 'Notifications', icon: 'bi-bell' }
};
const BY_ROLE = {
  manager: ['overview', 'premises', 'meters', 'bills', 'shared', 'payments', 'reports', 'notifications'],
  tenant: ['overview', 'meters', 'bills', 'shared', 'payments', 'notifications'],
  shop_owner: ['overview', 'meters', 'bills', 'payments', 'notifications'],
  flat_owner: ['overview', 'premises', 'meters', 'bills', 'shared', 'payments', 'reports', 'notifications']
};
const allowed = BY_ROLE[me.role];

$('#userName').textContent = me.name;
$('#userRole').textContent = FL.ROLE[me.role];
$('#avatar').textContent = me.name.split(' ').map(w => w[0]).slice(0, 2).join('');
$('#nav').innerHTML = allowed.map(k => `<a href="#${k}" data-k="${k}"><i class="bi ${SECTIONS[k].icon}"></i>${SECTIONS[k].label}</a>`).join('');
$('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

function route() {
  let k = location.hash.slice(1);
  if (!allowed.includes(k)) k = 'overview';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.k === k));
  $('#pageTitle').textContent = SECTIONS[k].label;
  $('#sidebar').classList.remove('open');
  content.innerHTML = '<div class="empty"><div class="spinner-big"></div></div>';
  VIEWS[k]().catch(e => { content.innerHTML = `<div class="alert alert-danger">${FL.esc(e.message)}</div>`; });
}
window.addEventListener('hashchange', route);
const reload = () => route();

// ---------- small render helpers ----------
const statCard = (icon, color, val, lbl) =>
  `<div class="col-sm-6 col-xl-3"><div class="card-fl stat"><span class="ico ${color}"><i class="bi ${icon}"></i></span><div><div class="val">${val}</div><div class="lbl">${lbl}</div></div></div></div>`;
const empty = (icon, text) => `<div class="empty"><i class="bi ${icon}"></i>${text}</div>`;
const isOverdue = b => b.status === 'unpaid' && b.due_date < new Date().toISOString().slice(0, 10);
const statusPill = b => b.status === 'paid' ? '<span class="pill paid"><i class="bi bi-check2"></i>Paid</span>'
  : isOverdue(b) ? '<span class="pill overdue">Overdue</span>' : '<span class="pill unpaid">Unpaid</span>';
const unitColor = m => m.status === 'Low balance' ? 'var(--fl-red)' : m.remaining_units < m.low_level * 2 ? 'var(--fl-amber)' : 'var(--fl-green)';

function meterCard(m, actions = true) {
  if (m.payment_type !== 'prepaid') {
    return `<div class="meter"><div class="top"><div><b>${FL.esc(m.meter_number)}</b><div class="meta">${FL.place(m)} · ${m.utility} · ${FL.esc(m.provider)}</div></div><span class="pill gray">Postpaid</span></div>
      <div class="meta mt-3"><i class="bi bi-info-circle"></i> Monthly bills from ${FL.esc(m.provider)} appear under Bills.</div></div>`;
  }
  const pct = Math.min(100, Math.round((m.remaining_units / 200) * 100));
  return `<div class="meter"><div class="top"><div><b>${FL.esc(m.meter_number)}</b><div class="meta">${FL.place(m)} · ${m.utility} · ${FL.esc(m.provider)}</div></div>
      <span class="pill ${m.status === 'Low balance' ? 'low' : 'ok'}">${m.status}</span></div>
    <div class="units" style="color:${unitColor(m)}">${m.remaining_units} <small>units left</small></div>
    <div class="bar"><span style="width:${pct}%;background:${unitColor(m)}"></span></div>
    <div class="meta">Alert below ${m.low_level} units · used ${m.consumption ?? 0} · updated ${FL.dateTime(m.updated_at)}</div>
    ${actions ? `<div class="d-flex gap-2 mt-3">
      <button class="btn btn-sm btn-outline-primary" data-refresh="${m.id}"><i class="bi bi-arrow-repeat"></i> Fetch from ${FL.esc(m.provider)}</button>
      <button class="btn btn-sm btn-light border" data-recharge="${m.id}"><i class="bi bi-plus-circle"></i> Recharge</button></div>` : ''}</div>`;
}
function wireMeterButtons() {
  content.querySelectorAll('[data-refresh]').forEach(b => b.onclick = async () => {
    b.disabled = true; b.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Fetching…';
    try {
      const r = await FL.api(`/meters/${b.dataset.refresh}/refresh`, { method: 'POST' });
      FL.toast(r.low ? `Low balance! ${r.remaining} units left. SMS & email alert sent.` : `Updated: ${r.remaining} units left (${r.used} used).`, r.low ? 'error' : 'success');
    } catch (e) { FL.toast(e.message, 'error'); }
    reload();
  });
  content.querySelectorAll('[data-recharge]').forEach(b => b.onclick = () => openModal(`
    <h3 class="h5">Recharge prepaid meter</h3><p class="text-muted small">Simulated recharge. A confirmation SMS is sent.</p>
    <label class="form-label">Units to add</label><input id="rUnits" type="number" class="form-control mb-3" value="100" min="1">
    <div class="d-flex gap-2 justify-content-end"><button class="btn btn-light" onclick="closeModal()">Cancel</button><button class="btn btn-primary" id="rGo">Recharge</button></div>`,
    () => $('#rGo').onclick = async () => {
      try { const r = await FL.api(`/meters/${b.dataset.recharge}/recharge`, { method: 'POST', body: { units: $('#rUnits').value } }); closeModal(); FL.toast(`Recharged. ${r.remaining} units now.`); reload(); }
      catch (e) { FL.toast(e.message, 'error'); }
    }));
}

function billRow(b, withPay) {
  const total = b.amount + b.late_fee;
  return `<tr><td class="nw">${FL.monthName(b.month)}</td><td class="nw"><b>${FL.place(b)}</b></td><td>${FL.BILL[b.type]}${b.note ? `<div class="meta">${FL.esc(b.note)}</div>` : ''}</td>
    <td class="text-end nw">${FL.money(b.amount)}</td><td class="text-end nw">${b.late_fee ? `<span class="text-danger">+${FL.money(b.late_fee)}</span>` : '—'}</td>
    <td class="nw">${FL.date(b.due_date)}</td><td>${statusPill(b)}</td>
    <td class="text-end">${b.status === 'unpaid' && withPay ? `<button class="btn btn-sm btn-primary" data-pay='${JSON.stringify({ id: b.id, total, label: `${FL.place(b)} · ${FL.BILL[b.type]} · ${FL.monthName(b.month)}` }).replace(/'/g, '&#39;')}'>${isManager ? 'Record cash' : 'Pay'} ${FL.money(total)}</button>` : ''}</td></tr>`;
}
const billTable = (bills, withPay) => bills.length ? `<div class="table-wrap"><table class="table table-fl table-hover">
  <thead><tr><th>Month</th><th>Flat / Shop</th><th>Bill</th><th class="text-end">Amount</th><th class="text-end">Late fee</th><th>Due</th><th>Status</th><th></th></tr></thead>
  <tbody>${bills.map(b => billRow(b, withPay)).join('')}</tbody></table></div>` : empty('bi-emoji-smile', 'No bills here.');
const BILL_ICON = { rent: ['bi-house', 'indigo'], service: ['bi-tools', 'teal'], shared: ['bi-droplet-half', 'teal'], electricity: ['bi-lightning-charge', 'amber'], gas: ['bi-fire', 'pink'] };
function billList(bills) {
  if (!bills.length) return empty('bi-emoji-smile', 'All bills are paid. 🎉');
  return bills.map(b => {
    const total = b.amount + b.late_fee;
    const [icon, color] = BILL_ICON[b.type];
    const data = JSON.stringify({ id: b.id, total, label: `${FL.place(b)} · ${FL.BILL[b.type]} · ${FL.monthName(b.month)}` }).replace(/'/g, '&#39;');
    return `<div class="bill-item"><span class="ico ${color}"><i class="bi ${icon}"></i></span>
      <div class="what"><b>${FL.place(b)} · ${FL.BILL[b.type]}</b><span class="meta">${FL.monthName(b.month)} · due ${FL.date(b.due_date)}</span> ${isOverdue(b) ? '<span class="pill overdue ms-1">Overdue</span>' : ''}</div>
      <div class="amt">${FL.money(total)}${b.late_fee ? `<div class="meta text-danger">incl. late fee ${FL.money(b.late_fee)}</div>` : ''}</div>
      <button class="btn btn-sm btn-primary" data-pay='${data}'>${isManager ? 'Record cash' : 'Pay'}</button></div>`;
  }).join('');
}
function wirePayButtons() { content.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => payModal(JSON.parse(b.dataset.pay))); }

// ---------- modal ----------
function openModal(html, after) { $('#modalBox').innerHTML = html; $('#modal').classList.add('show'); if (after) after(); }
function closeModal() { $('#modal').classList.remove('show'); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

function payModal(bill) {
  const methods = isManager ? ['cash'] : ['bkash', 'nagad', 'bank'];
  let chosen = methods[0];
  openModal(`<div class="d-flex justify-content-between align-items-start"><h3 class="h5 mb-1">${isManager ? 'Record cash payment' : 'Pay bill'}</h3><button class="btn-close" onclick="closeModal()"></button></div>
    <p class="text-muted small mb-3">${FL.esc(bill.label)}</p>
    <div class="display-6 fw-bold mb-3">${FL.money(bill.total)}</div>
    <div class="methods mb-3">${methods.map(m => `<div class="method ${m === chosen ? 'on' : ''}" data-m="${m}"><span class="m-${m}">${FL.METHOD[m]}</span></div>`).join('')}</div>
    ${isManager ? '' : `<div class="form-check mb-3"><input class="form-check-input" type="checkbox" id="failSim"><label class="form-check-label small" for="failSim">Simulate a failed verification (for demo)</label></div>`}
    <div id="payMsg"></div>
    <button class="btn btn-primary w-100 btn-lg" id="payGo">${isManager ? 'Record payment' : 'Pay now'}</button>
    <p class="meta text-center mt-2 mb-0">${isManager ? 'A digital receipt is generated for cash payments.' : 'bKash / Nagad payment and verification are simulated in this prototype.'}</p>`,
  () => {
    document.querySelectorAll('.method').forEach(el => el.onclick = () => {
      chosen = el.dataset.m; document.querySelectorAll('.method').forEach(x => x.classList.toggle('on', x === el));
    });
    $('#payGo').onclick = async () => {
      const fail = $('#failSim') && $('#failSim').checked;
      $('#modalBox').innerHTML = `<div class="text-center py-4"><div class="spinner-big"></div><h3 class="h6 mt-3">Verifying payment with ${FL.METHOD[chosen]}…</h3><p class="meta">Checking the transaction ID</p></div>`;
      await new Promise(r => setTimeout(r, 1200));
      try {
        const r = await FL.api('/payments', { method: 'POST', body: { bill_id: bill.id, method: chosen, simulate_failure: fail } });
        if (r.ok) { FL.toast('Payment verified. Confirmation sent by SMS & email.'); showReceipt(r.payment_id); }
        else {
          openModal(`<div class="text-center py-3"><div class="ico red mx-auto mb-3" style="width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:2rem"><i class="bi bi-x-lg"></i></div>
            <h3 class="h5">Payment could not be verified</h3><p class="text-muted small">Transaction ${FL.esc(r.transaction_id)} was recorded as failed. The bill is still unpaid and you were notified by SMS & email.</p>
            <div class="d-flex gap-2 justify-content-center"><button class="btn btn-light" onclick="closeModal()">Close</button><button class="btn btn-primary" id="retry">Try again</button></div></div>`,
            () => $('#retry').onclick = () => payModal(bill));
        }
        reload();
      } catch (e) { closeModal(); FL.toast(e.message, 'error'); }
    };
  });
}

function qrSvg(text) {           // decorative QR-style code made from the transaction ID (not scannable)
  let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const n = 21, cells = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const lx = x >= n - 7 ? x - (n - 7) : x, ly = y >= n - 7 ? y - (n - 7) : y;
    const inFinder = (x < 7 || x >= n - 7) && (y < 7 || y >= n - 7) && !(x >= n - 7 && y >= n - 7);
    let on;
    if (inFinder) on = Math.max(Math.abs(lx - 3), Math.abs(ly - 3)) !== 2;
    else { h = (h * 1103515245 + 12345) >>> 0; on = (h >> 16) & 1; }
    if (on) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
  }
  return `<svg class="qr" viewBox="-1 -1 23 23" xmlns="http://www.w3.org/2000/svg"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><g fill="#111827">${cells.join('')}</g></svg>`;
}

async function showReceipt(paymentId) {
  const r = await FL.api(`/receipts/${paymentId}`);
  openModal(`<div id="printArea"><div class="d-flex justify-content-between align-items-start mb-3">
      <div><div class="d-flex align-items-center gap-2"><span class="brand-mark sm"><i class="bi bi-buildings"></i></span><b class="fs-5">FlatLedger</b></div>
      <div class="meta mt-1">Payment receipt</div></div>${qrSvg(r.transaction_id)}</div>
    <div class="text-center mb-3"><span class="pill paid fs-6"><i class="bi bi-patch-check-fill"></i> Payment verified</span></div>
    <div class="receipt">
      <div class="row-r"><span>Receipt no.</span><b>${FL.esc(r.receipt_no)}</b></div>
      <div class="row-r"><span>Date</span><span>${FL.dateTime(r.issued_at)}</span></div>
      <div class="row-r"><span>Paid by</span><span>${FL.esc(r.payer)}</span></div>
      <div class="row-r"><span>Flat / Shop</span><span>${FL.place(r)}</span></div>
      <div class="row-r"><span>Bill</span><span>${FL.BILL[r.type]} · ${FL.monthName(r.month)}</span></div>
      <div class="row-r"><span>Bill amount</span><span>${FL.money(r.bill_amount)}</span></div>
      ${r.late_fee ? `<div class="row-r"><span>Late fee</span><span>${FL.money(r.late_fee)}</span></div>` : ''}
      <div class="row-r"><span>Method</span><span class="pill ${r.method}">${FL.METHOD[r.method]}</span></div>
      <div class="row-r"><span>Transaction ID</span><span class="font-monospace small">${FL.esc(r.transaction_id)}</span></div>
      <div class="d-flex justify-content-between align-items-center pt-3"><span class="text-muted">Total paid</span><span class="total">${FL.money(r.amount)}</span></div>
    </div></div>
    <div class="d-flex gap-2 justify-content-end mt-3 no-print"><button class="btn btn-light" onclick="window.print()"><i class="bi bi-printer"></i> Print</button><button class="btn btn-primary" onclick="closeModal()">Done</button></div>`);
}

// ---------- views ----------
const VIEWS = {
  async overview() {
    const d = await FL.api('/overview');
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const prepaid = d.meters.filter(m => m.payment_type === 'prepaid');
    let stats;
    if (isManager) {
      stats = statCard('bi-building', 'indigo', d.premises.length, 'Flats & shops') + statCard('bi-hourglass-split', 'amber', FL.money(d.unpaidTotal), `Unpaid dues (${d.unpaid.length} bills)`)
        + statCard('bi-cash-coin', 'green', FL.money(d.collected), `Collected in ${FL.monthName(d.month)}`) + statCard('bi-battery', 'red', d.lowMeters, 'Meters on low balance');
    } else {
      const m = prepaid[0];
      stats = statCard('bi-wallet2', 'amber', FL.money(d.unpaidTotal), 'Total due now') + statCard('bi-receipt', 'indigo', d.unpaid.length, 'Unpaid bills')
        + statCard('bi-lightning-charge', m && m.status === 'Low balance' ? 'red' : 'green', m ? `${m.remaining_units} units` : '—', m ? `Prepaid balance · ${FL.esc(m.number)}` : 'No prepaid meter')
        + statCard('bi-house-door', 'teal', d.premises.map(p => p.number).join(', ') || '—', me.role === 'flat_owner' ? 'Your flats' : 'Your flat / shop');
    }
    const actions = isManager ? `<div class="card-fl mb-4"><div class="card-head"><h2>Quick actions</h2><span class="sub">Run the monthly cycle in a few clicks</span></div>
      <div class="d-flex flex-wrap gap-2 align-items-center">
        <input type="month" class="form-control" id="qMonth" style="max-width:180px" value="${d.month}">
        <button class="btn btn-primary" id="qGen"><i class="bi bi-file-earmark-plus"></i> Generate monthly bills</button>
        <button class="btn btn-outline-primary" id="qPost"><i class="bi bi-download"></i> Import postpaid bills</button>
        <button class="btn btn-outline-primary" id="qDaily"><i class="bi bi-alarm"></i> Run daily check (reminders, late fees, meters)</button>
      </div></div>` : '';
    const notes = groupNotes(d.notifications).slice(0, 4);
    content.innerHTML = `
      <div class="hello"><div><h2>${greet}, ${FL.esc(me.name.split(' ')[0])} 👋</h2><p>${FL.ROLE[me.role]} · ${FL.monthName(d.month)}</p></div>
        ${canPay && d.unpaid.length ? `<a href="#bills" class="btn btn-primary"><i class="bi bi-credit-card"></i> Pay bills</a>` : ''}</div>
      <div class="row g-3 mb-4">${stats}</div>
      ${actions}
      <div class="row g-4">
        <div class="col-xl-8"><div class="card-fl h-100"><div class="card-head"><h2>Unpaid bills</h2><a href="#bills" class="ms-auto small">View all</a></div>
          ${billList(d.unpaid.slice(0, isManager ? 8 : 6))}</div></div>
        <div class="col-xl-4 d-flex flex-column gap-4">
          <div class="card-fl"><div class="card-head"><h2>Prepaid meters</h2><a href="#meters" class="ms-auto small">Details</a></div>
            ${prepaid.length ? prepaid.slice(0, isManager ? 4 : 2).map(m => `<div class="mb-3">${meterCard(m, false)}</div>`).join('') : empty('bi-lightning', 'No prepaid meters.')}</div>
          <div class="card-fl"><div class="card-head"><h2>${isManager ? 'Recent alerts sent' : 'Recent alerts'}</h2><a href="#notifications" class="ms-auto small">All</a></div>
            ${notes.length ? notes.map(noteRow).join('') : empty('bi-bell-slash', 'No alerts yet.')}</div>
        </div></div>`;
    wirePayButtons();
    if (isManager) {
      const run = async (btn, path, body, msg) => {
        btn.disabled = true;
        try { const r = await FL.api(path, { method: 'POST', body }); FL.toast(msg(r)); } catch (e) { FL.toast(e.message, 'error'); }
        reload();
      };
      $('#qGen').onclick = e => run(e.currentTarget, '/bills/generate', { month: $('#qMonth').value }, r => r.created ? `${r.created} bills generated. Residents notified by SMS & email.` : 'Bills for this month already exist.');
      $('#qPost').onclick = e => run(e.currentTarget, '/bills/import-postpaid', { month: $('#qMonth').value }, r => `${r.created} postpaid bills imported (simulated).`);
      $('#qDaily').onclick = e => run(e.currentTarget, '/daily-check', {}, r => `${r.reminders} reminders sent, ${r.lateFees} late fees added, ${r.metersChecked} meters checked.`);
    }
  },

  async premises() {
    const list = await FL.api('/premises');
    const users = isManager ? await FL.api('/users') : [];
    const opt = (role) => users.filter(u => role.includes(u.role)).map(u => `<option value="${u.id}">${FL.esc(u.name)} (${FL.ROLE[u.role]})</option>`).join('');
    content.innerHTML = `
      <div class="card-fl mb-4"><div class="card-head"><h2>${isManager ? 'All flats and shops' : 'My flats'}</h2><span class="sub">${list.length} total</span></div>
        ${list.length ? `<div class="table-wrap"><table class="table table-fl"><thead><tr><th>Number</th><th>Type</th><th>Floor</th><th>Area (sq ft)</th><th>Occupants</th><th class="text-end">Rent</th><th class="text-end">Service charge</th><th>Owner</th><th>Occupant</th></tr></thead><tbody>
          ${list.map(p => `<tr><td><b>${FL.esc(p.number)}</b></td><td><span class="pill ${p.type === 'flat' ? 'info' : 'gray'}">${p.type}</span></td><td>${p.floor === 0 ? 'Ground' : p.floor}</td><td>${p.area}</td><td>${p.type === 'flat' ? p.occupants : '—'}</td>
            <td class="text-end">${FL.money(p.rent)}</td><td class="text-end">${FL.money(p.service_charge)}</td><td>${FL.esc(p.owner || '—')}</td><td>${p.occupant ? FL.esc(p.occupant) : '<span class="pill gray">Vacant</span>'}</td></tr>`).join('')}
        </tbody></table></div>` : empty('bi-building', 'No flats yet.')}</div>
      ${isManager ? `<div class="card-fl"><div class="card-head"><h2>Register a flat or shop</h2></div>
        <form id="pForm" class="row g-3">
          <div class="col-md-2"><label class="form-label">Number</label><input class="form-control" name="number" placeholder="8A" required></div>
          <div class="col-md-2"><label class="form-label">Type</label><select class="form-select" name="type"><option value="flat">Flat</option><option value="shop">Shop</option></select></div>
          <div class="col-md-2"><label class="form-label">Floor</label><input class="form-control" name="floor" type="number" value="8"></div>
          <div class="col-md-2"><label class="form-label">Area (sq ft)</label><input class="form-control" name="area" type="number" value="1200"></div>
          <div class="col-md-2"><label class="form-label">Occupants</label><input class="form-control" name="occupants" type="number" value="3"></div>
          <div class="col-md-2"><label class="form-label">Rent (৳)</label><input class="form-control" name="rent" type="number" value="20000"></div>
          <div class="col-md-3"><label class="form-label">Service charge (৳)</label><input class="form-control" name="service_charge" type="number" value="3500"></div>
          <div class="col-md-4"><label class="form-label">Owner</label><select class="form-select" name="owner_id"><option value="">—</option>${opt(['flat_owner', 'shop_owner'])}</select></div>
          <div class="col-md-5"><label class="form-label">Occupant (tenant / shop tenant)</label><select class="form-select" name="occupant_id"><option value="">Vacant</option>${opt(['tenant', 'shop_owner'])}</select></div>
          <div class="col-12"><button class="btn btn-primary"><i class="bi bi-plus-lg"></i> Register</button></div>
        </form></div>` : ''}`;
    if (isManager) $('#pForm').onsubmit = async e => {
      e.preventDefault();
      try { await FL.api('/premises', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); FL.toast('Flat/shop registered.'); reload(); }
      catch (err) { FL.toast(err.message, 'error'); }
    };
  },

  async meters() {
    const [meters, premises] = await Promise.all([FL.api('/meters'), FL.api('/premises')]);
    content.innerHTML = `
      <div class="card-fl mb-4"><div class="card-head"><h2>Meters</h2><span class="sub">Remaining prepaid units come from the electricity provider (simulated DPDC / DESCO data)</span></div>
        ${meters.length ? `<div class="row g-3">${meters.map(m => `<div class="col-md-6 col-xl-4">${meterCard(m)}</div>`).join('')}</div>` : empty('bi-lightning', 'No meters registered yet.')}</div>
      ${premises.length ? `<div class="card-fl"><div class="card-head"><h2>Register a meter</h2><span class="sub">Linked to your flat / shop number</span></div>
        <form id="mForm" class="row g-3">
          <div class="col-md-2"><label class="form-label">Flat / shop</label><select class="form-select" name="premises_id">${premises.map(p => `<option value="${p.id}">${FL.place(p)}</option>`).join('')}</select></div>
          <div class="col-md-3"><label class="form-label">Meter number</label><input class="form-control" name="meter_number" placeholder="DPDC-8A-55100" required></div>
          <div class="col-md-2"><label class="form-label">Utility</label><select class="form-select" name="utility"><option value="electricity">Electricity</option><option value="gas">Gas</option></select></div>
          <div class="col-md-2"><label class="form-label">Type</label><select class="form-select" name="payment_type" id="mType"><option value="prepaid">Prepaid</option><option value="postpaid">Postpaid</option></select></div>
          <div class="col-md-2"><label class="form-label">Provider</label><select class="form-select" name="provider"><option>DPDC</option><option>DESCO</option><option>Titas Gas</option><option>Other</option></select></div>
          <div class="col-md-1"><label class="form-label">Alert at</label><input class="form-control" name="low_level" type="number" value="25" title="Low-balance alert level (units)"></div>
          <div class="col-12"><button class="btn btn-primary"><i class="bi bi-plus-lg"></i> Register meter</button></div>
        </form></div>` : ''}`;
    wireMeterButtons();
    if ($('#mForm')) $('#mForm').onsubmit = async e => {
      e.preventDefault();
      try { await FL.api('/meters', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); FL.toast('Meter registered.'); reload(); }
      catch (err) { FL.toast(err.message, 'error'); }
    };
  },

  async bills(filter = 'unpaid') {
    const bills = await FL.api('/bills' + (filter === 'all' ? '' : `?status=${filter}`));
    content.innerHTML = `<div class="card-fl"><div class="card-head"><h2>Bills</h2>
        <div class="seg ms-auto">${['unpaid', 'paid', 'all'].map(f => `<button class="${f === filter ? 'on' : ''}" data-f="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div></div>
      ${isManager ? '<p class="meta">Use "Record cash" when a resident pays the manager in cash. Generate new bills from the Overview page.</p>' : ''}
      ${billTable(bills, true)}</div>`;
    content.querySelectorAll('[data-f]').forEach(b => b.onclick = () => VIEWS.bills(b.dataset.f));
    wirePayButtons();
  },

  async shared() {
    const d = await FL.api('/shared');
    const RULE = { equal: 'Equal share', occupant: 'Per occupant', area: 'By flat area' };
    content.innerHTML = `
      ${isManager ? `<div class="card-fl mb-4"><div class="card-head"><h2>Record shared water & generator fuel</h2><span class="sub">Split among all flats and added to their monthly bills</span></div>
        <form id="sForm" class="row g-3 align-items-end">
          <div class="col-md-3"><label class="form-label">Month</label><input class="form-control" type="month" name="month" value="${FL.thisMonth()}"></div>
          <div class="col-md-2"><label class="form-label">Water bill (৳)</label><input class="form-control" type="number" name="water" value="12000"></div>
          <div class="col-md-2"><label class="form-label">Generator fuel (৳)</label><input class="form-control" type="number" name="fuel" value="6000"></div>
          <div class="col-md-3"><label class="form-label">Splitting rule</label><select class="form-select" name="rule">${Object.entries(RULE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
          <div class="col-md-2"><button type="button" class="btn btn-outline-primary w-100" id="sPrev">Preview split</button></div>
        </form><div id="sPreview" class="mt-3"></div></div>` : ''}
      <div class="row g-4">
        <div class="col-lg-${isManager ? 5 : 7}"><div class="card-fl h-100"><div class="card-head"><h2>${isManager ? 'All flat shares' : 'Your share'}</h2></div>
          ${d.shares.length ? `<div class="table-wrap"><table class="table table-fl"><thead><tr><th>Month</th><th>Flat</th><th class="text-end">Share</th><th>Status</th></tr></thead><tbody>
          ${d.shares.map(b => `<tr><td>${FL.monthName(b.month)}</td><td><b>${FL.esc(b.number)}</b></td><td class="text-end">${FL.money(b.amount)}</td><td>${statusPill(b)}</td></tr>`).join('')}</tbody></table></div>` : empty('bi-droplet', 'No shared charges yet.')}</div></div>
        <div class="col-lg-${isManager ? 7 : 5}"><div class="card-fl h-100"><div class="card-head"><h2>Monthly shared expenses</h2></div>
          ${d.records.length ? d.records.map(r => `<div class="note"><span class="ico teal"><i class="bi bi-droplet-half"></i></span><div class="flex-grow-1">
            <div class="d-flex justify-content-between"><b>${FL.monthName(r.month)}</b><b>${FL.money(r.water + r.fuel)}</b></div>
            <div class="meta">Water ${FL.money(r.water)} + generator fuel ${FL.money(r.fuel)} · ${RULE[r.rule]}</div></div></div>`).join('') : empty('bi-droplet', 'Nothing recorded yet.')}</div></div>
      </div>`;
    if (!isManager) return;
    const form = $('#sForm');
    $('#sPrev').onclick = async () => {
      const body = Object.fromEntries(new FormData(form));
      const rows = await FL.api('/shared/preview', { method: 'POST', body });
      const total = rows.reduce((t, r) => t + r.share, 0);
      $('#sPreview').innerHTML = `<div class="table-wrap"><table class="table table-fl"><thead><tr><th>Flat</th><th>Occupants</th><th>Area</th><th class="text-end">Share</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td><b>${r.number}</b></td><td>${r.occupants}</td><td>${r.area}</td><td class="text-end fw-semibold">${FL.money(r.share)}</td></tr>`).join('')}
        <tr class="table-light"><td colspan="3"><b>Total</b></td><td class="text-end"><b>${FL.money(total)}</b></td></tr></tbody></table></div>
        <button class="btn btn-primary mt-3" id="sSave"><i class="bi bi-check2-circle"></i> Save and add to ${FL.monthName(body.month)} bills</button>`;
      $('#sSave').onclick = async () => {
        try { await FL.api('/shared', { method: 'POST', body }); FL.toast('Shared charges saved and added to bills. Residents notified.'); reload(); }
        catch (e) { FL.toast(e.message, 'error'); }
      };
    };
  },

  async payments() {
    const list = await FL.api('/payments');
    content.innerHTML = `<div class="card-fl"><div class="card-head"><h2>Payment history</h2><span class="sub">${list.length} transactions</span></div>
      ${list.length ? `<div class="table-wrap"><table class="table table-fl table-hover"><thead><tr><th>Date</th><th>Flat / Shop</th><th>Bill</th><th>Method</th><th>Transaction ID</th><th class="text-end">Amount</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map(p => `<tr><td>${FL.dateTime(p.paid_at)}</td><td><b>${FL.place(p)}</b>${isManager ? `<div class="meta">${FL.esc(p.payer)}</div>` : ''}</td><td>${FL.BILL[p.type]}<div class="meta">${FL.monthName(p.month)}</div></td>
        <td><span class="pill ${p.method}">${FL.METHOD[p.method]}</span></td><td class="font-monospace small">${FL.esc(p.transaction_id)}</td><td class="text-end">${FL.money(p.amount)}</td>
        <td><span class="pill ${p.status}">${p.status === 'verified' ? 'Verified' : 'Failed'}</span></td>
        <td class="text-end">${p.receipt_no ? `<button class="btn btn-sm btn-light border" data-rc="${p.id}"><i class="bi bi-receipt"></i> Receipt</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : empty('bi-credit-card', 'No payments yet.')}</div>`;
    content.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => showReceipt(b.dataset.rc));
  },

  async reports(month = FL.thisMonth()) {
    const r = await FL.api(`/report?month=${month}`);
    const max = Math.max(1, ...r.byType.map(t => t.total));
    content.innerHTML = `
      <div class="d-flex align-items-center gap-2 mb-3"><label class="fw-semibold">Month</label><input type="month" class="form-control" id="rMonth" style="max-width:190px" value="${month}"></div>
      <div class="row g-3 mb-4">
        ${statCard('bi-cash-coin', 'green', FL.money(r.collected), 'Collected this month')}
        ${isManager ? statCard('bi-wallet2', 'pink', FL.money(r.expenseTotal), 'Expenses this month') + statCard('bi-graph-up-arrow', r.collected - r.expenseTotal >= 0 ? 'indigo' : 'red', FL.money(r.collected - r.expenseTotal), 'Collection − expenses') : ''}
        ${statCard('bi-hourglass-split', 'amber', FL.money(r.unpaid), 'Unpaid dues (all months)')}
      </div>
      <div class="row g-4">
        <div class="col-lg-6"><div class="card-fl h-100"><div class="card-head"><h2>Collection by bill type</h2><span class="sub">${FL.monthName(month)}</span></div>
          ${r.byType.length ? r.byType.map(t => `<div class="hbar"><span>${FL.BILL[t.type]}</span><div class="track"><span style="width:${Math.round(t.total / max * 100)}%"></span></div><b class="text-end">${FL.money(t.total)}</b></div>`).join('') : empty('bi-bar-chart', 'No payments in this month.')}</div></div>
        ${isManager ? `<div class="col-lg-6"><div class="card-fl h-100"><div class="card-head"><h2>Building expenses</h2><span class="sub">${FL.monthName(month)}</span></div>
          <div class="table-wrap mb-3"><table class="table table-fl"><thead><tr><th>Category</th><th class="text-end">Amount</th></tr></thead><tbody>
            ${r.expenses.map(e => `<tr><td>${FL.esc(e.category)}</td><td class="text-end">${FL.money(e.amount)}</td></tr>`).join('')}
            ${r.shared ? `<tr><td>Water bill (shared)</td><td class="text-end">${FL.money(r.shared.water)}</td></tr><tr><td>Generator fuel (shared)</td><td class="text-end">${FL.money(r.shared.fuel)}</td></tr>` : ''}
            <tr class="table-light"><td><b>Total</b></td><td class="text-end"><b>${FL.money(r.expenseTotal)}</b></td></tr></tbody></table></div>
          <form id="eForm" class="row g-2"><div class="col-6"><input class="form-control" name="category" placeholder="e.g. Lift maintenance" required></div>
            <div class="col-3"><input class="form-control" name="amount" type="number" placeholder="Amount" required></div>
            <div class="col-3"><button class="btn btn-primary w-100">Add</button></div></form></div></div>` : ''}
      </div>`;
    $('#rMonth').onchange = e => VIEWS.reports(e.target.value);
    if ($('#eForm')) $('#eForm').onsubmit = async e => {
      e.preventDefault();
      try { await FL.api('/expenses', { method: 'POST', body: { ...Object.fromEntries(new FormData(e.target)), month } }); FL.toast('Expense recorded.'); VIEWS.reports(month); }
      catch (err) { FL.toast(err.message, 'error'); }
    };
  },

  async notifications() {
    const list = groupNotes(await FL.api('/notifications'));
    content.innerHTML = `<div class="card-fl"><div class="card-head"><h2>Notifications</h2><span class="sub">Important alerts are sent by SMS and email (simulated) and shown here</span></div>
      ${list.length ? list.map(noteRow).join('') : empty('bi-bell-slash', 'No notifications yet.')}</div>`;
  }
};

// notifications are stored once per channel; show each message once with its channels
function groupNotes(rows) {
  const map = new Map();
  for (const n of rows) {
    const k = n.user_id + '|' + n.type + '|' + n.message + '|' + n.created_at.slice(0, 16);
    if (!map.has(k)) map.set(k, { ...n, channels: [] });
    map.get(k).channels.push(n.channel);
  }
  return [...map.values()];
}
const NOTE_ICON = { 'Low balance': ['bi-battery', 'red'], Payment: ['bi-check2-circle', 'green'], 'Payment failed': ['bi-x-circle', 'red'],
  Bill: ['bi-receipt', 'indigo'], Reminder: ['bi-alarm', 'amber'], Overdue: ['bi-exclamation-triangle', 'red'], Recharge: ['bi-lightning-charge', 'teal'] };
function noteRow(n) {
  const [icon, color] = NOTE_ICON[n.type] || ['bi-bell', 'indigo'];
  return `<div class="note"><span class="ico ${color}"><i class="bi ${icon}"></i></span><div class="flex-grow-1"><div class="msg">${FL.esc(n.message)}</div>
    <div class="when mt-1">${n.recipient && isManager ? `To ${FL.esc(n.recipient)} · ` : ''}${FL.dateTime(n.created_at)} · ${(n.channels || [n.channel]).filter(c => c !== 'In-app').map(c => `<span class="pill gray">${c === 'SMS' ? '<i class="bi bi-phone"></i>' : '<i class="bi bi-envelope"></i>'} ${c}</span>`).join(' ')}</div></div></div>`;
}

route();
