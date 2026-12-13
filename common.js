// Shared helpers for all pages
const FL = {
  ROLE: { manager: 'Building Manager', tenant: 'Tenant', flat_owner: 'Flat Owner', shop_owner: 'Shop Owner / Tenant' },
  BILL: { rent: 'Rent', service: 'Service charge', shared: 'Shared water & generator', electricity: 'Electricity (postpaid)', gas: 'Gas (postpaid)' },
  METHOD: { bkash: 'bKash', nagad: 'Nagad', bank: 'Bank', cash: 'Cash' },

  user() { try { return JSON.parse(localStorage.getItem('fl_user')); } catch { return null; } },
  setUser(u) { localStorage.setItem('fl_user', JSON.stringify(u)); },
  logout() { localStorage.removeItem('fl_user'); location.href = 'index.html'; },

  // call the server: FL.api('/bills') or FL.api('/payments', {method:'POST', body:{...}})
  async api(path, opts = {}) {
    const u = FL.user();
    const res = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(u ? { 'x-user-id': u.id } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && u) { FL.logout(); }
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  },

  money(n) { const v = Math.round(Number(n) || 0); return (v < 0 ? '−' : '') + '৳' + Math.abs(v).toLocaleString('en-US'); },
  esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  monthName(m) { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' }); },
  date(s) { if (!s) return '—'; const d = new Date(s.replace(' ', 'T')); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); },
  dateTime(s) { if (!s) return '—'; const d = new Date(s.replace(' ', 'T')); return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); },
  thisMonth() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; },
  place(p) { return `${p.ptype === 'shop' || p.type === 'shop' ? 'Shop' : 'Flat'} ${p.number}`; },

  toast(msg, kind = 'success') {
    let box = document.getElementById('toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = `fl-toast ${kind}`;
    t.innerHTML = `<i class="bi ${kind === 'success' ? 'bi-check-circle-fill' : kind === 'error' ? 'bi-x-circle-fill' : 'bi-info-circle-fill'}"></i><span>${FL.esc(msg)}</span>`;
    box.appendChild(t);
    setTimeout(() => t.classList.add('hide'), 3500);
    setTimeout(() => t.remove(), 4000);
  }
};
