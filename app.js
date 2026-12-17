// ================= KONFIGURASI =================
// DEFAULT_DB didefinisikan di data.js (seed dari db_dispendukcapil.sql)
const STORAGE_KEY = 'sa_dispendukcapil_v1';
const STATUS_LIST = ['Menunggu Verifikasi', 'Diproses', 'Perlu Perbaikan', 'Selesai', 'Dibatalkan'];
const BERKAS_LIST = ['Belum Diperiksa', 'Valid', 'Ditolak'];
const AGAMA_LIST = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'];
const KAWIN_LIST = ['Belum Kawin', 'Kawin', 'Cerai Hidup', 'Cerai Mati'];
const JABATAN_LIST = ['Kepala Seksi', 'Verifikator', 'Operator'];
const DEFAULT_SETTINGS = { nama_instansi: 'Dispendukcapil', kota: 'Surabaya', maintenance: false, izinkan_pengajuan: true, kuota_harian: 50 };
const DEFAULT_ADMIN = { username: 'superadmin', password: 'superadmin123' };
const VIEWS = {
  dashboard: 'Dashboard',
  pengajuan: 'Manajemen Pengajuan',
  penduduk: 'Data Penduduk',
  kk: 'Kartu Keluarga',
  layanan: 'Jenis Layanan',
  syarat: 'Syarat Dokumen',
  petugas: 'Petugas & Akses',
  laporan: 'Laporan',
  audit: 'Log Aktivitas',
  pengaturan: 'Pengaturan Sistem'
};
const STATUS_STYLE = {
  'Selesai': 'bg-emerald-100 text-emerald-800',
  'Diproses': 'bg-blue-100 text-blue-800',
  'Menunggu Verifikasi': 'bg-amber-100 text-amber-800',
  'Perlu Perbaikan': 'bg-orange-100 text-orange-800',
  'Dibatalkan': 'bg-rose-100 text-rose-800',
  'Valid': 'bg-emerald-100 text-emerald-800',
  'Ditolak': 'bg-rose-100 text-rose-800',
  'Belum Diperiksa': 'bg-slate-200 text-slate-700'
};

// ================= STATE & PENYIMPANAN =================
function normalizeDB(d) {
  d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
  d.admin = { ...DEFAULT_ADMIN, ...(d.admin || {}) };
  d.audit = Array.isArray(d.audit) ? d.audit : [];
  return d;
}

function loadDB() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { d = null; }
  if (!d || !Array.isArray(d.pengajuan_layanan)) d = structuredClone(DEFAULT_DB);
  return normalizeDB(d);
}

let db = loadDB();
let sessionUser = null;
let currentView = 'dashboard';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowStr = () => new Date().toLocaleString('sv-SE').slice(0, 19);
const todayStr = () => nowStr().slice(0, 10);
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(db));

// Simpan perubahan sekaligus mencatat log aktivitas
function commit(aksi, detail = '') {
  if (aksi) db.audit.unshift({ waktu: nowStr(), oleh: sessionUser?.username || '-', aksi, detail });
  db.audit = db.audit.slice(0, 500);
  save();
}

const getPenduduk = nik => db.penduduk.find(p => p.nik === nik) || {};
const getLayanan = kode => db.jenis_layanan.find(l => l.kode_layanan === kode) || {};
const getPetugas = id => db.petugas.find(p => p.id_petugas === id) || {};
const getSyarat = id => db.syarat_dokumen.find(s => s.id_syarat === id) || {};
const getPengajuan = noReg => db.pengajuan_layanan.find(p => p.nomor_registrasi === noReg);
const countStatus = st => db.pengajuan_layanan.filter(p => p.status_pengajuan === st).length;
const petugasAktif = () => db.petugas.filter(p => p.aktif !== false);
const pengajuanUsing = (field, val) => db.pengajuan_layanan.some(p => p[field] === val);

// Membuat kode berurutan, mis. PTG-011
const nextCode = (prefix, list, key) =>
  `${prefix}-${String(Math.max(0, ...list.map(x => parseInt(String(x[key]).replace(/\D/g, ''), 10) || 0)) + 1).padStart(3, '0')}`;

// Tambah atau ubah data master. Mengembalikan 'add' | 'edit' | 'dup'
function upsert(list, key, id, data) {
  const idx = id ? list.findIndex(x => x[key] === id) : -1;
  if (idx >= 0) { list[idx] = data; return 'edit'; }
  if (list.some(x => x[key] === data[key])) return 'dup';
  list.push(data);
  return 'add';
}

// ================= UI HELPERS =================
const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600';
const filterCls = 'border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600';

const statusBadge = s => `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${STATUS_STYLE[s] || 'bg-slate-100 text-slate-700'}">${esc(s)}</span>`;
const card = (inner, extra = '') => `<div class="bg-white rounded-xl border border-slate-200 shadow-sm ${extra}">${inner}</div>`;
const statCard = (label, val, color) => card(`<div class="p-4"><p class="text-xs text-slate-500">${label}</p><p class="text-2xl font-bold mt-1 ${color}">${val}</p></div>`);
const bar = (label, n, base, color = 'bg-blue-700') =>
  `<div><div class="flex justify-between text-xs mb-1"><span class="text-slate-600">${esc(label)}</span><span class="font-semibold">${n}</span></div><div class="h-2 bg-slate-100 rounded-full"><div class="h-2 rounded-full ${color}" style="width:${base ? Math.round((n / base) * 100) : 0}%"></div></div></div>`;

const tableWrap = (cols, rows) => card(
  `<div class="overflow-x-auto"><table class="w-full text-left text-sm">
    <thead class="bg-slate-50 text-slate-600 text-xs uppercase"><tr>${cols.map(c => `<th class="px-4 py-3 font-semibold">${c}</th>`).join('')}</tr></thead>
    <tbody class="divide-y divide-slate-100">${rows || `<tr><td colspan="${cols.length}" class="px-4 py-6 text-center text-slate-400">Tidak ada data.</td></tr>`}</tbody>
  </table></div>`, 'overflow-hidden');

const TONES = {
  slate: 'bg-slate-100 text-slate-700 hover:bg-slate-200',
  blue: 'bg-blue-50 text-blue-800 hover:bg-blue-100',
  red: 'bg-rose-50 text-rose-700 hover:bg-rose-100',
  green: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
};
const btn = (act, id, label, tone = 'slate') =>
  `<button type="button" data-act="${act}" data-id="${esc(id)}" class="text-xs font-semibold px-2.5 py-1.5 rounded-lg transition ${TONES[tone]}">${label}</button>`;

const toolbar = (inner, addAct, addLabel) =>
  `<div class="flex flex-col md:flex-row gap-3 justify-between">${inner}${addAct ? `<button type="button" data-act="${addAct}" class="self-start md:self-auto bg-blue-800 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg shadow-sm">${addLabel}</button>` : ''}</div>`;

const field = (label, html) => `<label class="block"><span class="block text-xs font-semibold text-slate-600 mb-1">${label}</span>${html}</label>`;
const inp = (name, val = '', attrs = '') => `<input name="${name}" value="${esc(val)}" class="${inputCls} ${attrs.includes('readonly') ? 'bg-slate-100' : ''}" ${attrs} />`;
const sel = (name, options, cur = '') =>
  `<select name="${name}" class="${inputCls}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const strOpts = arr => arr.map(x => [x, x]);
const checkbox = (name, checked, label) =>
  `<label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''} class="rounded text-blue-700" />${label}</label>`;
const grid2 = inner => `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${inner}</div>`;
const formOf = (form, id, inner) => `<form data-form="${form}" data-id="${esc(id)}" class="space-y-3 text-sm">${inner}</form>`;
const formBtns = (label, cancel = true) =>
  `<div class="pt-3 flex justify-end gap-2">${cancel ? '<button type="button" data-act="close-modal" class="px-4 py-2 rounded-lg border border-slate-300 text-slate-600 text-sm">Batal</button>' : ''}<button type="submit" class="px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-700 text-white text-sm font-semibold">${label}</button></div>`;

function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  const tone = type === 'ok' ? 'bg-emerald-600' : type === 'warn' ? 'bg-amber-600' : 'bg-rose-600';
  el.className = `px-4 py-2.5 rounded-lg shadow-lg text-sm text-white ${tone}`;
  el.textContent = msg;
  $('toast-wrap').appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

function openModal(title, html) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html;
  $('modal').classList.remove('hidden');
  $('modal').classList.add('flex');
}
function closeModal() {
  $('modal').classList.remove('flex');
  $('modal').classList.add('hidden');
}

function downloadFile(name, content, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ================= LOGIN =================
function handleLogin(e) {
  e.preventDefault();
  const u = $('login-user').value.trim();
  const p = $('login-pass').value;
  if (u === db.admin.username && p === db.admin.password) {
    sessionUser = { username: u };
    $('login-screen').classList.add('hidden');
    $('app-shell').classList.remove('hidden');
    commit('Login', 'Masuk ke panel superadmin');
    render();
  } else {
    $('login-error').classList.remove('hidden');
  }
}

function logout() {
  commit('Logout', '');
  sessionUser = null;
  location.reload();
}

// ================= NAVIGASI & RENDER =================
const VIEW_FN = {
  dashboard: viewDashboard, pengajuan: viewPengajuan, penduduk: viewPenduduk, kk: viewKK,
  layanan: viewLayanan, syarat: viewSyarat, petugas: viewPetugas, laporan: viewLaporan,
  audit: viewAudit, pengaturan: viewPengaturan
};
const LIST_FN = { pengajuan: listPengajuan, penduduk: listPenduduk, audit: listAudit };

function buildNav() {
  $('side-nav').innerHTML = Object.entries(VIEWS).map(([k, label]) =>
    `<button type="button" data-nav="${k}" class="w-full text-left px-3 py-2 rounded-lg text-sm transition hover:bg-blue-900 text-blue-200">${label}</button>`
  ).join('');
}

function go(view) {
  currentView = view;
  render();
}

function render() {
  document.querySelectorAll('[data-nav]').forEach(b => {
    const on = b.dataset.nav === currentView;
    b.classList.toggle('bg-blue-800', on);
    b.classList.toggle('text-white', on);
    b.classList.toggle('text-blue-200', !on);
  });
  $('page-title').textContent = VIEWS[currentView];
  $('who').textContent = sessionUser?.username || '-';
  $('side-instansi').textContent = db.settings.nama_instansi;
  $('banner').classList.toggle('hidden', !db.settings.maintenance);
  $('content').innerHTML = VIEW_FN[currentView]();
  renderList();
}

// Hanya bagian daftar yang dirender ulang saat memfilter, agar input tidak kehilangan fokus
function renderList() {
  const fn = LIST_FN[currentView];
  if (fn && $('list-area')) $('list-area').innerHTML = fn();
}

// ================= DASHBOARD =================
function viewDashboard() {
  const total = db.pengajuan_layanan.length;
  const aktif = db.pengajuan_layanan.filter(p => !['Selesai', 'Dibatalkan'].includes(p.status_pengajuan));
  const perLayanan = db.jenis_layanan
    .map(l => ({ nama: l.nama_layanan, n: db.pengajuan_layanan.filter(p => p.kode_layanan === l.kode_layanan).length }))
    .sort((a, b) => b.n - a.n).slice(0, 5);
  const topN = Math.max(1, ...perLayanan.map(x => x.n));

  const prioritasRows = aktif.slice().sort((a, b) => b.is_prioritas - a.is_prioritas).slice(0, 6).map(p => {
    const pdk = getPenduduk(p.nik), lyn = getLayanan(p.kode_layanan);
    return `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs font-semibold text-blue-800">${esc(p.nomor_registrasi)}${p.is_prioritas ? ' <span class="bg-red-100 text-red-700 text-[10px] px-1.5 py-0.5 rounded font-semibold">PRIORITAS</span>' : ''}</td>
      <td class="px-4 py-3">${esc(pdk.nama_penduduk || p.nik)}</td>
      <td class="px-4 py-3 text-slate-700">${esc(lyn.nama_layanan || p.kode_layanan)}</td>
      <td class="px-4 py-3">${statusBadge(p.status_pengajuan)}</td>
      <td class="px-4 py-3 text-right">${btn('open-pengajuan', p.nomor_registrasi, 'Kelola', 'blue')}</td>
    </tr>`;
  }).join('');

  const logItems = db.audit.slice(0, 6).map(a => `
    <li class="text-xs border-b border-slate-100 pb-2">
      <p class="font-semibold text-slate-700">${esc(a.aksi)}</p>
      <p class="text-slate-500 truncate">${esc(a.detail)}</p>
      <p class="text-slate-400 font-mono">${esc(a.waktu)}</p>
    </li>`).join('') || '<li class="text-xs text-slate-400">Belum ada aktivitas.</li>';

  return `
    <div class="grid grid-cols-2 lg:grid-cols-6 gap-4">
      ${statCard('Total Penduduk', db.penduduk.length, 'text-slate-900')}
      ${statCard('Kartu Keluarga', db.kartu_keluarga.length, 'text-slate-900')}
      ${statCard('Total Pengajuan', total, 'text-blue-800')}
      ${statCard('Antrean Aktif', aktif.length, 'text-amber-600')}
      ${statCard('Selesai', countStatus('Selesai'), 'text-emerald-600')}
      ${statCard('Petugas Aktif', petugasAktif().length, 'text-slate-900')}
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      ${card(`<div class="px-5 py-4 border-b border-slate-200 font-bold text-sm">Distribusi Status Pengajuan</div>
        <div class="p-5 space-y-3">${STATUS_LIST.map(s => bar(s, countStatus(s), total)).join('')}</div>`)}
      ${card(`<div class="px-5 py-4 border-b border-slate-200 font-bold text-sm">Layanan Terbanyak</div>
        <div class="p-5 space-y-3">${perLayanan.map(x => bar(x.nama, x.n, topN, 'bg-emerald-600')).join('') || '<p class="text-xs text-slate-400">Belum ada data.</p>'}</div>`)}
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div class="xl:col-span-2">
        ${tableWrap(['No. Registrasi', 'Pemohon', 'Layanan', 'Status', 'Aksi'], prioritasRows)}
      </div>
      ${card(`<div class="px-5 py-4 border-b border-slate-200 font-bold text-sm">Aktivitas Terbaru</div>
        <ul class="p-5 space-y-2">${logItems}</ul>`)}
    </div>`;
}

// ================= PENGAJUAN =================
function viewPengajuan() {
  const opts = [['', 'Semua Status'], ...strOpts(STATUS_LIST)];
  return toolbar(`<div class="flex flex-col sm:flex-row gap-2 flex-1">
      <input data-filter id="f-peng-q" type="text" placeholder="Cari No. Reg, NIK, atau nama..." class="${filterCls} flex-1" />
      <select data-filter id="f-peng-st" class="${filterCls}">${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>
    </div>`, 'add-pengajuan', '+ Pengajuan Baru') + `<div id="list-area" class="mt-4"></div>`;
}

function listPengajuan() {
  const q = ($('f-peng-q')?.value || '').toLowerCase().trim();
  const st = $('f-peng-st')?.value || '';
  const rows = db.pengajuan_layanan.filter(p => {
    const nama = (getPenduduk(p.nik).nama_penduduk || '').toLowerCase();
    const cocok = !q || p.nomor_registrasi.toLowerCase().includes(q) || p.nik.includes(q) || nama.includes(q);
    return cocok && (!st || p.status_pengajuan === st);
  }).map(p => {
    const pdk = getPenduduk(p.nik), lyn = getLayanan(p.kode_layanan), ptg = getPetugas(p.id_petugas);
    return `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs font-semibold text-blue-800">${esc(p.nomor_registrasi)}</td>
      <td class="px-4 py-3 text-xs text-slate-500">${esc(p.tanggal_pengajuan.split(' ')[0])}</td>
      <td class="px-4 py-3"><div class="font-medium">${esc(pdk.nama_penduduk || '-')}</div><div class="text-xs text-slate-400 font-mono">${esc(p.nik)}</div></td>
      <td class="px-4 py-3">${esc(lyn.nama_layanan || p.kode_layanan)}</td>
      <td class="px-4 py-3 text-xs">${esc(ptg.nama_petugas || '-')}</td>
      <td class="px-4 py-3">${p.is_prioritas ? '<span class="bg-red-100 text-red-700 text-xs px-2 py-0.5 rounded font-semibold">Prioritas</span>' : '<span class="text-xs text-slate-400">Reguler</span>'}</td>
      <td class="px-4 py-3">${statusBadge(p.status_pengajuan)}</td>
      <td class="px-4 py-3 font-mono text-xs text-emerald-700">${esc(p.nomor_dokumen_terbit || '-')}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">${btn('open-pengajuan', p.nomor_registrasi, 'Kelola', 'blue')}${btn('del-pengajuan', p.nomor_registrasi, 'Hapus', 'red')}</td>
    </tr>`;
  }).join('');
  return tableWrap(['No. Registrasi', 'Tanggal', 'Pemohon', 'Layanan', 'Petugas', 'Prioritas', 'Status', 'No. Dokumen', 'Aksi'], rows);
}

function openFormPengajuan() {
  openModal('Buat Pengajuan Layanan Baru', formOf('pengajuan-baru', '', `
    ${field('Pemohon (NIK)', sel('nik', db.penduduk.map(p => [p.nik, `${p.nik} — ${p.nama_penduduk}`])))}
    ${field('Jenis Layanan', sel('layanan', db.jenis_layanan.map(l => [l.kode_layanan, `${l.nama_layanan} (${l.estimasi_hari} hari)`])))}
    ${field('Petugas', sel('petugas', petugasAktif().map(p => [p.id_petugas, `${p.nama_petugas} (${p.jabatan_petugas})`])))}
    ${checkbox('prioritas', false, 'Layanan prioritas (lansia / disabilitas / mendesak)')}
    ${formBtns('Simpan Pengajuan')}`));
}

function openDetail(noReg) {
  const p = getPengajuan(noReg);
  if (!p) return;
  const pdk = getPenduduk(p.nik), lyn = getLayanan(p.kode_layanan);
  const berkas = db.verifikasi_berkas.filter(v => v.nomor_registrasi === noReg);
  const petugasOpts = db.petugas
    .filter(x => x.aktif !== false || x.id_petugas === p.id_petugas)
    .map(x => [x.id_petugas, `${x.nama_petugas} (${x.jabatan_petugas})`]);

  const berkasHtml = berkas.length ? berkas.map(b => {
    const s = getSyarat(b.id_syarat);
    return `<div class="border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row justify-between sm:items-center gap-2 text-xs">
      <div>
        <p class="font-semibold text-slate-800">${esc(s.nama_syarat || b.id_syarat)}</p>
        <p class="font-mono text-slate-400">${esc(b.file_berkas)}</p>
        ${b.catatan_verifikasi ? `<p class="text-rose-600 mt-1">Catatan: ${esc(b.catatan_verifikasi)}</p>` : ''}
      </div>
      <div class="flex items-center gap-2">${statusBadge(b.status_validasi)}${btn('toggle-berkas', `${b.id_verifikasi}|${noReg}`, 'Ubah', 'slate')}</div>
    </div>`;
  }).join('') : '<p class="text-xs text-slate-400">Belum ada rincian berkas.</p>';

  openModal(`Detail ${noReg}`, `
    <div class="flex justify-end mb-3">${btn('del-pengajuan', noReg, 'Hapus Pengajuan', 'red')}</div>
    <div class="bg-slate-50 p-3.5 rounded-xl text-xs grid grid-cols-2 gap-3 mb-4">
      <div><span class="text-slate-400">Pemohon:</span> <strong>${esc(pdk.nama_penduduk || '-')}</strong></div>
      <div><span class="text-slate-400">Layanan:</span> <strong>${esc(lyn.nama_layanan || p.kode_layanan)}</strong></div>
      <div><span class="text-slate-400">Estimasi:</span> <strong>${lyn.estimasi_hari ?? '-'} hari</strong></div>
      <div><span class="text-slate-400">Tgl Pengajuan:</span> <strong>${esc(p.tanggal_pengajuan)}</strong></div>
      <div class="col-span-2"><span class="text-slate-400">No. Dokumen:</span> <strong class="text-emerald-700">${esc(p.nomor_dokumen_terbit || 'Belum terbit')}</strong></div>
    </div>
    ${formOf('detail', noReg, `
      ${grid2(field('Status', sel('status', strOpts(STATUS_LIST), p.status_pengajuan)) + field('Petugas', sel('petugas', petugasOpts, p.id_petugas)))}
      ${checkbox('prioritas', p.is_prioritas, 'Layanan prioritas (lansia / disabilitas / mendesak)')}
      <div>
        <h4 class="text-xs font-bold text-slate-700 mb-2">Checklist Verifikasi Berkas</h4>
        <div class="space-y-2">${berkasHtml}</div>
      </div>
      ${formBtns('Simpan Perubahan')}`)}`);
}

function nextDocNumber(kode) {
  const prefix = (kode.split('-')[1] || 'DOC').replace(/\d/g, '');
  const maxNum = Math.max(0, ...db.pengajuan_layanan.map(p => parseInt((p.nomor_dokumen_terbit || '').split('-').pop(), 10) || 0));
  return `${prefix}-${nowStr().slice(0, 4)}-${String(maxNum + 1).padStart(4, '0')}`;
}

function toggleBerkas(idv, noReg) {
  const b = db.verifikasi_berkas.find(x => x.id_verifikasi === idv);
  if (!b) return;
  const next = BERKAS_LIST[(BERKAS_LIST.indexOf(b.status_validasi) + 1) % BERKAS_LIST.length];
  b.status_validasi = next;
  b.catatan_verifikasi = next === 'Ditolak' ? 'Berkas tidak terbaca jelas, mohon unggah ulang' : null;
  b.tanggal_verifikasi = next === 'Belum Diperiksa' ? null : nowStr();
  commit('Verifikasi berkas', `${noReg} — ${getSyarat(b.id_syarat).nama_syarat || b.id_syarat}: ${next}`);
  openDetail(noReg);
}

function deletePengajuan(noReg) {
  if (!confirm(`Hapus pengajuan ${noReg}? Berkas terkait ikut terhapus.`)) return;
  db.pengajuan_layanan = db.pengajuan_layanan.filter(p => p.nomor_registrasi !== noReg);
  db.verifikasi_berkas = db.verifikasi_berkas.filter(v => v.nomor_registrasi !== noReg);
  commit('Hapus pengajuan', noReg);
  closeModal();
  toast('Pengajuan dihapus');
  render();
}

// ================= PENDUDUK =================
function viewPenduduk() {
  return toolbar(`<div class="flex flex-col sm:flex-row gap-2 flex-1">
      <input data-filter id="f-pdd-q" type="text" placeholder="Cari NIK, nama, pekerjaan, atau No. KK..." class="${filterCls} flex-1" />
      <select data-filter id="f-pdd-jk" class="${filterCls}">
        <option value="">Semua Gender</option><option value="L">Laki-laki (L)</option><option value="P">Perempuan (P)</option>
      </select>
    </div>`, 'add-penduduk', '+ Tambah Penduduk') + `<div id="list-area" class="mt-4"></div>`;
}

function listPenduduk() {
  const q = ($('f-pdd-q')?.value || '').toLowerCase();
  const jk = $('f-pdd-jk')?.value || '';
  const rows = db.penduduk.filter(p =>
    (!q || p.nik.includes(q) || p.nama_penduduk.toLowerCase().includes(q) || (p.pekerjaan || '').toLowerCase().includes(q) || p.nomor_kk.includes(q)) &&
    (!jk || p.jenis_kelamin === jk)
  ).map(p => `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs">${esc(p.nik)}</td>
      <td class="px-4 py-3 font-semibold">${esc(p.nama_penduduk)}</td>
      <td class="px-4 py-3 font-mono text-xs text-blue-700">${esc(p.nomor_kk)}</td>
      <td class="px-4 py-3 text-xs">${esc(p.tempat_lahir)}, ${esc(p.tanggal_lahir)}</td>
      <td class="px-4 py-3 text-xs font-semibold">${esc(p.jenis_kelamin)}</td>
      <td class="px-4 py-3 text-xs">${esc(p.status_kawin)}</td>
      <td class="px-4 py-3 text-xs">${esc(p.pekerjaan)}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">${btn('edit-penduduk', p.nik, 'Edit', 'blue')}${btn('del-penduduk', p.nik, 'Hapus', 'red')}</td>
    </tr>`).join('');
  return tableWrap(['NIK', 'Nama Lengkap', 'No. KK', 'TTL', 'L/P', 'Status Kawin', 'Pekerjaan', 'Aksi'], rows);
}

function openFormPenduduk(nik = '', presetKK = '') {
  const p = nik ? getPenduduk(nik) : { nomor_kk: presetKK, jenis_kelamin: 'L', agama: 'Islam', status_kawin: 'Belum Kawin' };
  const kkOpts = db.kartu_keluarga.map(k => [k.nomor_kk, `${k.nomor_kk} — ${k.kepala_keluarga}`]);
  openModal(nik ? 'Edit Penduduk' : 'Tambah Penduduk', formOf('penduduk', nik, `
    ${grid2(
      field('NIK (16 digit)', inp('nik', p.nik, nik ? 'readonly' : 'required maxlength="16"')) +
      field('Nomor KK', sel('nomor_kk', kkOpts, p.nomor_kk)) +
      field('Nama Lengkap', inp('nama', p.nama_penduduk, 'required')) +
      field('Tempat Lahir', inp('tempat_lahir', p.tempat_lahir)) +
      field('Tanggal Lahir', inp('tanggal_lahir', p.tanggal_lahir, 'type="date"')) +
      field('Jenis Kelamin', sel('jk', [['L', 'Laki-laki (L)'], ['P', 'Perempuan (P)']], p.jenis_kelamin)) +
      field('Agama', sel('agama', strOpts(AGAMA_LIST), p.agama)) +
      field('Status Kawin', sel('status_kawin', strOpts(KAWIN_LIST), p.status_kawin)) +
      field('Pekerjaan', inp('pekerjaan', p.pekerjaan))
    )}
    ${formBtns('Simpan')}`));
}

// ================= KARTU KELUARGA =================
function viewKK() {
  const cards = db.kartu_keluarga.map(kk => {
    const anggota = db.penduduk.filter(p => p.nomor_kk === kk.nomor_kk);
    const list = anggota.map(a => `<li class="text-xs flex justify-between bg-slate-50 px-3 py-1.5 rounded-lg">
        <span class="font-medium">${esc(a.nama_penduduk)} <span class="text-slate-400">(${esc(a.jenis_kelamin)})</span></span>
        <span class="font-mono text-slate-500">${esc(a.nik)}</span></li>`).join('') || '<li class="text-xs text-slate-400">Belum ada anggota.</li>';
    return card(`<div class="p-5">
      <div class="flex justify-between items-start gap-3 border-b border-slate-100 pb-3">
        <div>
          <span class="text-xs font-mono text-blue-800 font-bold">NO. KK: ${esc(kk.nomor_kk)}</span>
          <h4 class="font-bold text-base mt-0.5">${esc(kk.kepala_keluarga)}</h4>
          <p class="text-xs text-slate-500">${esc(kk.alamat_kk)}, RT/RW ${esc(kk.rt_rw)}, Kel. ${esc(kk.kelurahan)}, Kec. ${esc(kk.kecamatan)}</p>
          <p class="text-xs text-slate-400 mt-0.5">Terbit: ${esc(kk.tanggal_terbit_kk)}</p>
        </div>
        <div class="flex flex-col gap-1 items-end">${btn('edit-kk', kk.nomor_kk, 'Edit', 'blue')}${btn('del-kk', kk.nomor_kk, 'Hapus', 'red')}</div>
      </div>
      <div class="mt-3">
        <div class="flex justify-between items-center mb-2">
          <p class="text-xs font-semibold text-slate-500">Anggota (${anggota.length} jiwa)</p>
          ${btn('add-penduduk-kk', kk.nomor_kk, '+ Anggota', 'green')}
        </div>
        <ul class="space-y-1.5">${list}</ul>
      </div>
    </div>`);
  }).join('');
  return toolbar('', 'add-kk', '+ Tambah Kartu Keluarga') + `<div class="grid grid-cols-1 md:grid-cols-2 gap-4">${cards}</div>`;
}

function openFormKK(no = '') {
  const k = no ? db.kartu_keluarga.find(x => x.nomor_kk === no) || {} : {};
  openModal(no ? 'Edit Kartu Keluarga' : 'Tambah Kartu Keluarga', formOf('kk', no, `
    ${grid2(
      field('Nomor KK (16 digit)', inp('nomor_kk', k.nomor_kk, no ? 'readonly' : 'required maxlength="16"')) +
      field('Nama Kepala Keluarga', inp('kepala', k.kepala_keluarga, 'required')) +
      field('Alamat', inp('alamat', k.alamat_kk)) +
      field('RT/RW', inp('rt_rw', k.rt_rw, 'placeholder="001/002"')) +
      field('Kelurahan', inp('kelurahan', k.kelurahan)) +
      field('Kecamatan', inp('kecamatan', k.kecamatan)) +
      field('Tanggal Terbit', inp('tanggal_terbit', k.tanggal_terbit_kk, 'type="date"'))
    )}
    ${formBtns('Simpan')}`));
}

// ================= JENIS LAYANAN =================
function viewLayanan() {
  const rows = db.jenis_layanan.map(l => `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs font-semibold text-blue-800">${esc(l.kode_layanan)}</td>
      <td class="px-4 py-3 font-medium">${esc(l.nama_layanan)}</td>
      <td class="px-4 py-3 text-xs text-slate-500">${esc(l.kategori_dokumen)}</td>
      <td class="px-4 py-3 text-xs font-semibold text-emerald-700">${esc(l.estimasi_hari)} Hari Kerja</td>
      <td class="px-4 py-3 text-center">${db.pengajuan_layanan.filter(p => p.kode_layanan === l.kode_layanan).length}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">${btn('edit-layanan', l.kode_layanan, 'Edit', 'blue')}${btn('del-layanan', l.kode_layanan, 'Hapus', 'red')}</td>
    </tr>`).join('');
  return toolbar('', 'add-layanan', '+ Tambah Layanan') +
    `<div>${tableWrap(['Kode', 'Nama Layanan', 'Kategori', 'Estimasi', 'Dipakai', 'Aksi'], rows)}</div>`;
}

function openFormLayanan(kode = '') {
  const l = kode ? db.jenis_layanan.find(x => x.kode_layanan === kode) || {} : {};
  openModal(kode ? 'Edit Jenis Layanan' : 'Tambah Jenis Layanan', formOf('layanan', kode, `
    ${grid2(
      field('Kode Layanan', inp('kode', l.kode_layanan, kode ? 'readonly' : 'required')) +
      field('Nama Layanan', inp('nama', l.nama_layanan, 'required')) +
      field('Kategori Dokumen', inp('kategori', l.kategori_dokumen)) +
      field('Estimasi (hari kerja)', inp('estimasi', l.estimasi_hari ?? 3, 'type="number" min="1" required'))
    )}
    ${formBtns('Simpan')}`));
}

// ================= SYARAT DOKUMEN =================
function viewSyarat() {
  const rows = db.syarat_dokumen.map(s => `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs font-semibold text-slate-700">${esc(s.id_syarat)}</td>
      <td class="px-4 py-3 font-medium">${esc(s.nama_syarat)}</td>
      <td class="px-4 py-3">${s.wajib_asli ? '<span class="text-xs bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-semibold">Asli</span>' : '<span class="text-xs text-slate-400">Fotokopi</span>'}</td>
      <td class="px-4 py-3 text-center">${db.verifikasi_berkas.filter(b => b.id_syarat === s.id_syarat).length}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">${btn('edit-syarat', s.id_syarat, 'Edit', 'blue')}${btn('del-syarat', s.id_syarat, 'Hapus', 'red')}</td>
    </tr>`).join('');
  return toolbar('', 'add-syarat', '+ Tambah Syarat') + `<div>${tableWrap(['ID', 'Nama Syarat', 'Bentuk', 'Dipakai', 'Aksi'], rows)}</div>`;
}

function openFormSyarat(id = '') {
  const s = id ? getSyarat(id) : { id_syarat: nextCode('SYR', db.syarat_dokumen, 'id_syarat'), wajib_asli: 0 };
  openModal(id ? 'Edit Syarat Dokumen' : 'Tambah Syarat Dokumen', formOf('syarat', id, `
    ${grid2(
      field('ID Syarat', inp('id', s.id_syarat, id ? 'readonly' : 'required')) +
      field('Nama Syarat', inp('nama', s.nama_syarat, 'required'))
    )}
    ${checkbox('wajib', s.wajib_asli === 1, 'Wajib dilampirkan dalam bentuk asli')}
    ${formBtns('Simpan')}`));
}

// ================= PETUGAS & AKSES =================
function viewPetugas() {
  const rows = db.petugas.map(p => {
    const beban = db.pengajuan_layanan.filter(x => x.id_petugas === p.id_petugas && !['Selesai', 'Dibatalkan'].includes(x.status_pengajuan)).length;
    const on = p.aktif !== false;
    return `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs font-semibold">${esc(p.id_petugas)}</td>
      <td class="px-4 py-3"><div class="font-medium">${esc(p.nama_petugas)}</div><div class="text-xs font-mono text-slate-400">NIP. ${esc(p.nip)}</div></td>
      <td class="px-4 py-3 text-xs">${esc(p.jabatan_petugas)}</td>
      <td class="px-4 py-3 text-xs font-mono">${esc(p.nomor_hp)}</td>
      <td class="px-4 py-3 text-center">${beban}</td>
      <td class="px-4 py-3">${btn('toggle-petugas', p.id_petugas, on ? 'Aktif' : 'Nonaktif', on ? 'green' : 'red')}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">${btn('edit-petugas', p.id_petugas, 'Edit', 'blue')}${btn('del-petugas', p.id_petugas, 'Hapus', 'red')}</td>
    </tr>`;
  }).join('');
  return toolbar('', 'add-petugas', '+ Tambah Petugas') +
    `<div>${tableWrap(['ID', 'Nama & NIP', 'Jabatan', 'Kontak', 'Beban Aktif', 'Status Akun', 'Aksi'], rows)}</div>`;
}

function openFormPetugas(id = '') {
  const p = id ? getPetugas(id) : {};
  openModal(id ? 'Edit Petugas' : 'Tambah Petugas', formOf('petugas', id, `
    <p class="text-xs text-slate-500">ID: <span class="font-mono font-semibold">${esc(id || nextCode('PTG', db.petugas, 'id_petugas'))}</span></p>
    ${grid2(
      field('Nama Lengkap', inp('nama', p.nama_petugas, 'required')) +
      field('NIP (18 digit)', inp('nip', p.nip, 'required maxlength="18"')) +
      field('Jabatan', sel('jabatan', strOpts(JABATAN_LIST), p.jabatan_petugas || 'Operator')) +
      field('Nomor HP', inp('hp', p.nomor_hp))
    )}
    ${checkbox('aktif', id ? p.aktif !== false : true, 'Akun petugas aktif (dapat ditugaskan)')}
    ${formBtns('Simpan')}`));
}

function togglePetugas(id) {
  const p = db.petugas.find(x => x.id_petugas === id);
  if (!p) return;
  p.aktif = p.aktif === false;
  commit('Ubah status petugas', `${id} → ${p.aktif ? 'Aktif' : 'Nonaktif'}`);
  render();
}

// ================= LAPORAN =================
const rekap = list => ({
  total: list.length,
  selesai: list.filter(p => p.status_pengajuan === 'Selesai').length,
  aktif: list.filter(p => !['Selesai', 'Dibatalkan'].includes(p.status_pengajuan)).length,
  batal: list.filter(p => p.status_pengajuan === 'Dibatalkan').length
});
const selisihHari = (a, b) => (new Date(b.replace(' ', 'T')) - new Date(a.replace(' ', 'T'))) / 86400000;

function viewLaporan() {
  const exportBtns = ['pengajuan', 'penduduk', 'kk', 'layanan', 'petugas']
    .map(n => btn('export', n, `Unduh ${n} (CSV)`, 'slate')).join(' ');

  const rowsLayanan = db.jenis_layanan.map(l => {
    const list = db.pengajuan_layanan.filter(p => p.kode_layanan === l.kode_layanan);
    const r = rekap(list);
    const done = list.filter(p => p.tanggal_selesai);
    const avg = done.length ? (done.reduce((s, p) => s + selisihHari(p.tanggal_pengajuan, p.tanggal_selesai), 0) / done.length).toFixed(1) + ' hari' : '-';
    return `<tr class="hover:bg-slate-50"><td class="px-4 py-3 font-mono text-xs">${esc(l.kode_layanan)}</td><td class="px-4 py-3">${esc(l.nama_layanan)}</td>
      <td class="px-4 py-3 text-center">${r.total}</td><td class="px-4 py-3 text-center">${r.selesai}</td><td class="px-4 py-3 text-center">${r.aktif}</td><td class="px-4 py-3 text-center">${avg}</td></tr>`;
  }).join('');

  const rowsPetugas = db.petugas.map(p => {
    const r = rekap(db.pengajuan_layanan.filter(x => x.id_petugas === p.id_petugas));
    return `<tr class="hover:bg-slate-50"><td class="px-4 py-3">${esc(p.nama_petugas)}</td><td class="px-4 py-3 text-xs">${esc(p.jabatan_petugas)}</td>
      <td class="px-4 py-3 text-center">${r.total}</td><td class="px-4 py-3 text-center">${r.selesai}</td><td class="px-4 py-3 text-center">${r.aktif}</td></tr>`;
  }).join('');

  const perBulan = {};
  db.pengajuan_layanan.forEach(p => {
    const k = p.tanggal_pengajuan.slice(0, 7);
    perBulan[k] = perBulan[k] || [];
    perBulan[k].push(p);
  });
  const rowsBulan = Object.keys(perBulan).sort().reverse().map(k => {
    const r = rekap(perBulan[k]);
    return `<tr class="hover:bg-slate-50"><td class="px-4 py-3 font-mono text-xs">${k}</td><td class="px-4 py-3 text-center">${r.total}</td>
      <td class="px-4 py-3 text-center">${r.selesai}</td><td class="px-4 py-3 text-center">${r.aktif}</td><td class="px-4 py-3 text-center">${r.batal}</td></tr>`;
  }).join('');

  return `
    <div class="flex flex-wrap gap-2">${exportBtns}</div>
    <h3 class="font-bold text-sm">Rekap per Jenis Layanan</h3>
    ${tableWrap(['Kode', 'Layanan', 'Total', 'Selesai', 'Aktif', 'Rata-rata Proses'], rowsLayanan)}
    <h3 class="font-bold text-sm">Kinerja Petugas</h3>
    ${tableWrap(['Nama', 'Jabatan', 'Total', 'Selesai', 'Aktif'], rowsPetugas)}
    <h3 class="font-bold text-sm">Pengajuan per Bulan</h3>
    ${tableWrap(['Bulan', 'Total', 'Selesai', 'Aktif', 'Dibatalkan'], rowsBulan)}`;
}

// ================= LOG AKTIVITAS =================
function viewAudit() {
  return `<div class="flex flex-col md:flex-row gap-3 justify-between">
      <input data-filter id="f-audit" type="text" placeholder="Cari aktivitas, detail, atau user..." class="${filterCls} md:w-96" />
      <button type="button" data-act="clear-audit" class="self-start bg-rose-50 text-rose-700 hover:bg-rose-100 text-sm font-semibold px-4 py-2 rounded-lg">Bersihkan Log</button>
    </div>
    <div id="list-area" class="mt-4"></div>`;
}

function listAudit() {
  const q = ($('f-audit')?.value || '').toLowerCase();
  const rows = db.audit
    .filter(a => !q || `${a.aksi} ${a.detail} ${a.oleh}`.toLowerCase().includes(q))
    .slice(0, 300)
    .map(a => `<tr class="hover:bg-slate-50">
      <td class="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">${esc(a.waktu)}</td>
      <td class="px-4 py-3 text-xs">${esc(a.oleh)}</td>
      <td class="px-4 py-3 font-semibold text-slate-800">${esc(a.aksi)}</td>
      <td class="px-4 py-3 text-xs text-slate-600">${esc(a.detail)}</td></tr>`).join('');
  return tableWrap(['Waktu', 'Oleh', 'Aktivitas', 'Detail'], rows);
}

// ================= PENGATURAN =================
function viewPengaturan() {
  const s = db.settings;
  return `<div class="grid grid-cols-1 xl:grid-cols-2 gap-6">
    ${card(`<div class="px-5 py-4 border-b border-slate-200 font-bold text-sm">Identitas & Operasional Layanan</div>
      <div class="p-5">${formOf('settings', '', `
        ${grid2(
          field('Nama Instansi', inp('nama_instansi', s.nama_instansi)) +
          field('Kota / Kabupaten', inp('kota', s.kota)) +
          field('Kuota Pengajuan per Hari', inp('kuota_harian', s.kuota_harian, 'type="number" min="0"'))
        )}
        ${checkbox('izinkan', s.izinkan_pengajuan, 'Izinkan pengajuan layanan baru dari loket')}
        ${checkbox('maintenance', s.maintenance, 'Mode pemeliharaan (nonaktifkan semua pengajuan baru)')}
        ${formBtns('Simpan Pengaturan', false)}`)}</div>`)}

    ${card(`<div class="px-5 py-4 border-b border-slate-200 font-bold text-sm">Akun Superadmin</div>
      <div class="p-5">${formOf('akun', '', `
        ${grid2(
          field('Username Baru', inp('user_baru', db.admin.username, 'required')) +
          field('Password Lama', inp('pass_lama', '', 'type="password" required'))
        )}
        ${grid2(
          field('Password Baru (min. 6)', inp('pass_baru', '', 'type="password" required')) +
          field('Ulangi Password Baru', inp('pass_ulang', '', 'type="password" required'))
        )}
        ${formBtns('Perbarui Akun', false)}`)}</div>`)}

    ${card(`<div class="px-5 py-4 border-b border-slate-200 font-bold text-sm">Backup & Restore</div>
      <div class="p-5 space-y-4 text-sm">
        <div>
          <p class="text-xs text-slate-500 mb-2">Unduh seluruh data sistem (penduduk, KK, pengajuan, petugas, log) dalam format JSON.</p>
          ${btn('backup', '', 'Unduh Backup JSON', 'blue')}
        </div>
        <div>
          <p class="text-xs text-slate-500 mb-2">Pulihkan data dari file backup JSON. Data saat ini akan diganti.</p>
          <input type="file" id="restore-file" accept="application/json" class="text-xs" />
        </div>
      </div>`)}

    ${card(`<div class="px-5 py-4 border-b border-rose-200 font-bold text-sm text-rose-700">Zona Berbahaya</div>
      <div class="p-5 space-y-3 text-sm">
        <p class="text-xs text-slate-500">Reset mengembalikan data tabel ke kondisi awal SQL. Akun dan pengaturan tetap dipertahankan.</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" data-act="reset-db" class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold px-3.5 py-2 rounded-lg">Reset Data ke SQL Awal</button>
          <button type="button" data-act="clear-audit" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-lg">Kosongkan Log</button>
        </div>
      </div>`)}
  </div>`;
}


// ================= AKSI DATA =================
function removeItem(list, key, id, label, used) {
  if (used) return toast(`${label} tidak bisa dihapus karena masih dipakai data lain.`, 'err');
  if (!confirm(`Hapus ${label.toLowerCase()} ${id}?`)) return;
  db[list] = db[list].filter(x => x[key] !== id);
  commit(`Hapus ${label.toLowerCase()}`, id);
  toast('Data dihapus');
  render();
}

function exportData(name) {
  const sources = {
    pengajuan: () => db.pengajuan_layanan.map(p => ({
      nomor_registrasi: p.nomor_registrasi, tanggal_pengajuan: p.tanggal_pengajuan, nik: p.nik,
      nama_pemohon: getPenduduk(p.nik).nama_penduduk || '', kode_layanan: p.kode_layanan,
      nama_layanan: getLayanan(p.kode_layanan).nama_layanan || '', id_petugas: p.id_petugas,
      status_pengajuan: p.status_pengajuan, is_prioritas: p.is_prioritas,
      nomor_dokumen_terbit: p.nomor_dokumen_terbit || '', tanggal_selesai: p.tanggal_selesai || ''
    })),
    penduduk: () => db.penduduk,
    kk: () => db.kartu_keluarga,
    layanan: () => db.jenis_layanan,
    petugas: () => db.petugas
  };
  const rows = sources[name]?.() || [];
  if (!rows.length) return toast('Tidak ada data untuk diekspor', 'warn');
  const cols = Object.keys(rows[0]);
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
  downloadFile(`${name}-${todayStr()}.csv`, '\ufeff' + csv, 'text/csv');
  commit('Ekspor data', `${name} (CSV)`);
}

function backupJSON() {
  downloadFile(`backup-dispendukcapil-${todayStr()}.json`, JSON.stringify(db, null, 2), 'application/json');
  commit('Buat backup', 'Backup JSON diunduh');
  toast('Backup diunduh');
}

async function restoreBackup(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
    if (!Array.isArray(data.pengajuan_layanan) || !Array.isArray(data.penduduk)) throw new Error('format');
  } catch (err) {
    return toast('File backup tidak valid', 'err');
  }
  if (!confirm('Ganti seluruh data dengan isi file backup ini?')) return;
  db = normalizeDB(data);
  commit('Pulihkan backup', file.name);
  toast('Backup berhasil dipulihkan');
  render();
}

function resetDB() {
  if (!confirm('Reset seluruh data tabel ke kondisi awal SQL?')) return;
  db = normalizeDB({ ...structuredClone(DEFAULT_DB), settings: db.settings, admin: db.admin, audit: db.audit });
  commit('Reset data', 'Dikembalikan ke data awal SQL');
  closeModal();
  toast('Data direset');
  render();
}

function clearAudit() {
  if (!confirm('Kosongkan seluruh log aktivitas?')) return;
  db.audit = [];
  commit('Bersihkan log', '');
  toast('Log dibersihkan');
  render();
}

// ================= FORM SUBMIT =================
// Menutup modal (jika ada), memberi notifikasi, lalu merender ulang
function done(msg) {
  closeModal();
  toast(msg);
  render();
}

function handleForm(form) {
  const t = form.dataset.form, id = form.dataset.id || '';
  const f = new FormData(form);
  const v = k => (f.get(k) ?? '').toString().trim();
  const isOn = k => f.get(k) === 'on';
  const fail = msg => toast(msg, 'err');

  switch (t) {
    case 'settings': {
      const kuota = Math.max(0, parseInt(v('kuota_harian'), 10) || 0);
      db.settings = {
        ...db.settings,
        nama_instansi: v('nama_instansi') || 'Dispendukcapil',
        kota: v('kota'),
        kuota_harian: kuota,
        izinkan_pengajuan: isOn('izinkan'),
        maintenance: isOn('maintenance')
      };
      commit('Ubah pengaturan', `Maintenance: ${db.settings.maintenance ? 'ON' : 'OFF'}, kuota ${kuota}/hari`);
      return done('Pengaturan disimpan');
    }

    case 'akun': {
      if (v('pass_lama') !== db.admin.password) return fail('Password lama tidak sesuai.');
      if (!v('user_baru')) return fail('Username tidak boleh kosong.');
      const pb = v('pass_baru');
      if (pb.length < 6) return fail('Password baru minimal 6 karakter.');
      if (pb !== v('pass_ulang')) return fail('Konfirmasi password tidak cocok.');
      db.admin = { username: v('user_baru'), password: pb };
      sessionUser = { username: db.admin.username };
      commit('Ubah akun superadmin', `Username: ${db.admin.username}`);
      form.reset();
      return done('Akun diperbarui');
    }

    case 'detail': {
      const p = getPengajuan(id);
      if (!p) return;
      const oldSt = p.status_pengajuan, newSt = v('status');
      p.status_pengajuan = newSt;
      p.id_petugas = v('petugas');
      p.is_prioritas = isOn('prioritas') ? 1 : 0;
      if (newSt === 'Selesai' && !p.nomor_dokumen_terbit) {
        p.nomor_dokumen_terbit = nextDocNumber(p.kode_layanan);
        p.tanggal_selesai = nowStr();
      }
      commit('Ubah pengajuan', `${id}: ${oldSt} → ${newSt}`);
      return done('Pengajuan diperbarui');
    }

    case 'pengajuan-baru': {
      if (!db.settings.izinkan_pengajuan || db.settings.maintenance) return fail('Pengajuan baru sedang dinonaktifkan.');
      const hariIni = db.pengajuan_layanan.filter(p => p.tanggal_pengajuan.startsWith(todayStr())).length;
      if (hariIni >= db.settings.kuota_harian) return fail(`Kuota harian (${db.settings.kuota_harian}) sudah terpenuhi.`);
      if (!v('petugas')) return fail('Belum ada petugas aktif yang bisa ditugaskan.');

      let seq = db.pengajuan_layanan.length + 1, noReg;
      do { noReg = `REG-${todayStr().replaceAll('-', '')}-${String(seq++).padStart(3, '0')}`; } while (getPengajuan(noReg));

      db.pengajuan_layanan.unshift({
        nomor_registrasi: noReg, nik: v('nik'), kode_layanan: v('layanan'), id_petugas: v('petugas'),
        tanggal_pengajuan: nowStr(), status_pengajuan: 'Menunggu Verifikasi',
        is_prioritas: isOn('prioritas') ? 1 : 0, nomor_dokumen_terbit: null, tanggal_selesai: null
      });
      const nextId = Math.max(0, ...db.verifikasi_berkas.map(x => x.id_verifikasi)) + 1;
      db.verifikasi_berkas.push(
        { id_verifikasi: nextId, nomor_registrasi: noReg, id_syarat: 'SYR-02', file_berkas: `${noReg.toLowerCase()}_syr02.pdf`, status_validasi: 'Belum Diperiksa', catatan_verifikasi: null, tanggal_verifikasi: null },
        { id_verifikasi: nextId + 1, nomor_registrasi: noReg, id_syarat: 'SYR-10', file_berkas: `${noReg.toLowerCase()}_syr10.pdf`, status_validasi: 'Belum Diperiksa', catatan_verifikasi: null, tanggal_verifikasi: null }
      );
      commit('Buat pengajuan', `${noReg} — NIK ${v('nik')}`);
      return done(`Pengajuan ${noReg} dibuat`);
    }

    case 'penduduk': {
      const nik = v('nik');
      if (!/^\d{16}$/.test(nik)) return fail('NIK harus 16 digit angka.');
      if (!v('nama')) return fail('Nama lengkap wajib diisi.');
      if (!v('nomor_kk')) return fail('Pilih nomor KK terlebih dahulu.');
      const data = {
        nik, nomor_kk: v('nomor_kk'), nama_penduduk: v('nama'), tempat_lahir: v('tempat_lahir'),
        tanggal_lahir: v('tanggal_lahir'), jenis_kelamin: v('jk'), agama: v('agama'),
        status_kawin: v('status_kawin'), pekerjaan: v('pekerjaan')
      };
      const r = upsert(db.penduduk, 'nik', id, data);
      if (r === 'dup') return fail('NIK sudah terdaftar.');
      commit(`${r === 'edit' ? 'Ubah' : 'Tambah'} penduduk`, `${nik} — ${data.nama_penduduk}`);
      return done('Data penduduk disimpan');
    }

    case 'kk': {
      const no = v('nomor_kk');
      if (!/^\d{16}$/.test(no)) return fail('Nomor KK harus 16 digit angka.');
      if (!v('kepala')) return fail('Nama kepala keluarga wajib diisi.');
      const data = {
        nomor_kk: no, kepala_keluarga: v('kepala'), alamat_kk: v('alamat'), rt_rw: v('rt_rw'),
        kelurahan: v('kelurahan'), kecamatan: v('kecamatan'), tanggal_terbit_kk: v('tanggal_terbit')
      };
      const r = upsert(db.kartu_keluarga, 'nomor_kk', id, data);
      if (r === 'dup') return fail('Nomor KK sudah terdaftar.');
      commit(`${r === 'edit' ? 'Ubah' : 'Tambah'} Kartu Keluarga`, no);
      return done('Kartu Keluarga disimpan');
    }

    case 'layanan': {
      const data = {
        kode_layanan: v('kode').toUpperCase(), nama_layanan: v('nama'), kategori_dokumen: v('kategori'),
        estimasi_hari: Math.max(1, parseInt(v('estimasi'), 10) || 1)
      };
      if (!data.kode_layanan || !data.nama_layanan) return fail('Kode dan nama layanan wajib diisi.');
      const r = upsert(db.jenis_layanan, 'kode_layanan', id, data);
      if (r === 'dup') return fail('Kode layanan sudah ada.');
      commit(`${r === 'edit' ? 'Ubah' : 'Tambah'} jenis layanan`, data.kode_layanan);
      return done('Jenis layanan disimpan');
    }

    case 'syarat': {
      const data = { id_syarat: v('id').toUpperCase(), nama_syarat: v('nama'), wajib_asli: isOn('wajib') ? 1 : 0 };
      if (!data.id_syarat || !data.nama_syarat) return fail('ID dan nama syarat wajib diisi.');
      const r = upsert(db.syarat_dokumen, 'id_syarat', id, data);
      if (r === 'dup') return fail('ID syarat sudah ada.');
      commit(`${r === 'edit' ? 'Ubah' : 'Tambah'} syarat dokumen`, data.id_syarat);
      return done('Syarat dokumen disimpan');
    }

    case 'petugas': {
      const data = {
        id_petugas: id || nextCode('PTG', db.petugas, 'id_petugas'), nip: v('nip'),
        nama_petugas: v('nama'), jabatan_petugas: v('jabatan'), nomor_hp: v('hp'), aktif: isOn('aktif')
      };
      if (!data.nama_petugas) return fail('Nama petugas wajib diisi.');
      if (!/^\d{18}$/.test(data.nip)) return fail('NIP harus 18 digit angka.');
      const r = upsert(db.petugas, 'id_petugas', id, data);
      commit(`${r === 'edit' ? 'Ubah' : 'Tambah'} petugas`, `${data.id_petugas} — ${data.nama_petugas}`);
      return done('Data petugas disimpan');
    }
  }
}

// ================= DISPATCHER =================
function handleAct(act, id) {
  const [a, b] = (id || '').split('|');
  switch (act) {
    case 'close-modal': return closeModal();

    case 'open-pengajuan': return openDetail(id);
    case 'add-pengajuan': return openFormPengajuan();
    case 'del-pengajuan': return deletePengajuan(id);
    case 'toggle-berkas': return toggleBerkas(Number(a), b);

    case 'add-penduduk': return openFormPenduduk();
    case 'add-penduduk-kk': return openFormPenduduk('', id);
    case 'edit-penduduk': return openFormPenduduk(id);
    case 'del-penduduk': return removeItem('penduduk', 'nik', id, 'Penduduk', pengajuanUsing('nik', id));

    case 'add-kk': return openFormKK();
    case 'edit-kk': return openFormKK(id);
    case 'del-kk': return removeItem('kartu_keluarga', 'nomor_kk', id, 'Kartu Keluarga', db.penduduk.some(p => p.nomor_kk === id));

    case 'add-layanan': return openFormLayanan();
    case 'edit-layanan': return openFormLayanan(id);
    case 'del-layanan': return removeItem('jenis_layanan', 'kode_layanan', id, 'Jenis Layanan', pengajuanUsing('kode_layanan', id));

    case 'add-syarat': return openFormSyarat();
    case 'edit-syarat': return openFormSyarat(id);
    case 'del-syarat': return removeItem('syarat_dokumen', 'id_syarat', id, 'Syarat Dokumen', db.verifikasi_berkas.some(x => x.id_syarat === id));

    case 'add-petugas': return openFormPetugas();
    case 'edit-petugas': return openFormPetugas(id);
    case 'del-petugas': return removeItem('petugas', 'id_petugas', id, 'Petugas', pengajuanUsing('id_petugas', id));
    case 'toggle-petugas': return togglePetugas(id);

    case 'export': return exportData(id);
    case 'backup': return backupJSON();
    case 'reset-db': return resetDB();
    case 'clear-audit': return clearAudit();
  }
}

// ================= EVENT LISTENER GLOBAL =================
document.addEventListener('click', e => {
  const nav = e.target.closest('[data-nav]');
  if (nav) return go(nav.dataset.nav);
  const act = e.target.closest('[data-act]');
  if (act) handleAct(act.dataset.act, act.dataset.id);
});

document.addEventListener('submit', e => {
  if (e.target.dataset.form) {
    e.preventDefault();
    handleForm(e.target);
  }
});

document.addEventListener('input', e => {
  if (e.target.dataset.filter !== undefined) renderList();
});

document.addEventListener('change', e => {
  if (e.target.id === 'restore-file' && e.target.files[0]) {
    restoreBackup(e.target.files[0]);
    e.target.value = '';
  } else if (e.target.dataset.filter !== undefined) {
    renderList();
  }
});

buildNav();
