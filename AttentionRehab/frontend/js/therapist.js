/* 康复师端：患者管理、资料审核、评估报告、账号管理 */
const $ = (sel) => document.querySelector(sel);
let me = null;
let patients = [];
let selectedId = null;
let cur = { stats: null, sessions: [], materials: [], reports: [] };

function init() {
  if (!Auth.requireRole(['therapist', 'admin'])) return;
  load();
}

async function load() {
  try {
    const m = await API.me();
    me = m.user;
    renderUser();
    await Promise.all([loadOverview(), loadPatients()]);
    if (me.role === 'admin') loadUsers();
  } catch (e) { toast(e.message, 'error'); }
}

function renderUser() {
  const roleLabel = me.role === 'admin' ? '管理员' : '康复师';
  $('#sidebarUser').innerHTML = `<div>${escapeHtml(me.name)}</div><div class="role">${roleLabel} · ${escapeHtml(me.username)}</div>`;
  $('#welcomeText').textContent = `${roleLabel} ${me.name}，欢迎使用患者管理工作台。`;
  if (me.role !== 'admin') {
    const link = document.querySelector('#nav a[data-sec="accounts"]');
    if (link) link.style.display = 'none';
  }
}

async function loadOverview() {
  const o = await API.overview();
  const items = [
    { label: '在管患者', value: o.total_patients, unit: '人', icon: '👤' },
    { label: '训练总次数', value: o.total_sessions, unit: '次', icon: '📊' },
    { label: '今日训练', value: o.today_sessions, unit: '次', icon: '🗓️' },
    { label: '待审核资料', value: o.pending_materials, unit: '份', icon: '📥' },
  ];
  $('#overview').innerHTML = items.map((i) => `
    <div class="stat-card">
      <div class="label"><span>${i.label}</span><span class="icon">${i.icon}</span></div>
      <div class="value">${i.value}<small>${i.unit}</small></div>
    </div>`).join('');
}

async function loadPatients() {
  const res = await API.patients();
  patients = res.items;
  $('#patientCount').textContent = `共 ${patients.length} 位`;
  renderPatients('');
}

function renderPatients(filter) {
  const list = $('#patientList');
  const kw = (filter || '').trim().toLowerCase();
  const items = patients.filter((p) => !kw || (p.name || '').toLowerCase().includes(kw) || String(p.id).includes(kw));
  if (!items.length) {
    list.innerHTML = `<div class="empty-sm">${kw ? '无匹配患者' : '还没有患者档案，点击右上角「新建患者」'}</div>`;
    return;
  }
  list.innerHTML = items.map((p) => {
    const lv = p.level || 1;
    const pending = p.pending_materials ? `<span class="status-badge pending">${p.pending_materials} 待审</span>` : '';
    return `
      <div class="patient-list-item ${p.id === selectedId ? 'active' : ''}" data-id="${p.id}">
        <div class="avatar">${escapeHtml((p.name || '?').slice(0, 1))}</div>
        <div class="pl-info">
          <h4>${escapeHtml(p.name)}</h4>
          <p>${p.age ? p.age + ' 岁 · ' : ''}${escapeHtml(p.gender || '未知')} · ${p.session_count || 0} 次训练</p>
        </div>
        <div class="pl-right"><span class="badge lv-${lv}">L${lv}</span><br>${pending}</div>
      </div>`;
  }).join('');
  list.querySelectorAll('.patient-list-item').forEach((el) =>
    el.addEventListener('click', () => selectPatient(Number(el.dataset.id))));
}

function selectPatient(id) {
  selectedId = id;
  renderPatients($('#searchInput').value);
  loadDetail(id);
}

async function loadDetail(id) {
  $('#detailEmpty').classList.add('hidden');
  $('#detailContent').classList.remove('hidden');
  try {
    const [stats, sessions, materials, reports] = await Promise.all([
      API.stats(id), API.sessions(id), API.materials(id), API.reports(id),
    ]);
    cur = { stats, sessions: sessions.items, materials: materials.items, reports: reports.items };
    renderDetailHead(stats);
    renderMaterials();
    renderTraining();
    renderReports();
    renderProfile(stats.patient);
    switchTab('materials');
  } catch (e) { toast(e.message, 'error'); }
}

function renderDetailHead(stats) {
  const p = stats.patient;
  $('#detailHead').innerHTML = `
    <div class="avatar">${escapeHtml((p.name || '?').slice(0, 1))}</div>
    <div>
      <h2>${escapeHtml(p.name)} <span class="badge lv-${stats.level || 1}">L${stats.level || 1}</span></h2>
      <div class="meta">
        <span>${p.age ? p.age + ' 岁' : '年龄未填'}</span><span>·</span>
        <span>${escapeHtml(p.gender || '未知')}</span><span>·</span>
        <span>建档 ${(p.created_at || '').slice(0, 10)}</span>
      </div>
      ${p.note ? `<div class="note">${escapeHtml(p.note)}</div>` : ''}
    </div>
    <div class="spacer"></div>
    <a class="btn primary sm" href="/task.html?patient=${p.id}&type=cpt&from=therapist">发起训练</a>`;
}

/* ---- 资料审核 ---- */
function renderMaterials() {
  const box = $('#tabMaterials');
  const items = cur.materials;
  if (!items.length) { box.innerHTML = '<div class="empty-sm">该患者尚未提交资料</div>'; return; }
  box.innerHTML = items.map((m) => `
    <div class="material-card" data-mid="${m.id}">
      <div class="m-head">
        <h4>${escapeHtml(m.title)}</h4>
        <span class="status-badge ${m.status === '待审核' ? 'pending' : 'done'}">${escapeHtml(m.status)}</span>
      </div>
      ${m.category ? `<div class="m-meta"><span>📁 ${escapeHtml(m.category)}</span></div>` : ''}
      ${m.content ? `<div class="m-content">${escapeHtml(m.content)}</div>` : ''}
      <div class="m-meta">
        <span>${fmtTime(m.created_at)}</span>
        ${m.file_name ? `<a class="m-file" href="${escapeHtml(m.file_path)}" target="_blank">📎 ${escapeHtml(m.file_name)}</a>` : ''}
        <button class="btn danger sm" data-del-mat="${m.id}">删除</button>
      </div>
      <div class="review-box">
        <label class="tiny">审核标注</label>
        <textarea data-ann="${m.id}" rows="2" placeholder="填写审核意见 / 标注...">${escapeHtml(m.annotation)}</textarea>
        <div class="row">
          <select data-status="${m.id}">
            <option value="已审核" ${m.status === '已审核' ? 'selected' : ''}>已审核</option>
            <option value="待审核" ${m.status === '待审核' ? 'selected' : ''}>待审核</option>
          </select>
          <button class="btn primary sm" data-review="${m.id}">保存审核</button>
        </div>
      </div>
    </div>`).join('');

  box.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', async () => {
    const mid = b.dataset.review;
    try {
      await API.reviewMaterial(mid, {
        status: box.querySelector(`[data-status="${mid}"]`).value,
        annotation: box.querySelector(`[data-ann="${mid}"]`).value,
      });
      toast('审核已保存');
      refreshDetail();
    } catch (e) { toast(e.message, 'error'); }
  }));
  box.querySelectorAll('[data-del-mat]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('确定删除这份资料？')) return;
    try { await API.deleteMaterial(b.dataset.delMat); toast('已删除'); refreshDetail(); } catch (e) { toast(e.message, 'error'); }
  }));
}

/* ---- 训练数据 ---- */
function renderTraining() {
  const box = $('#tabTraining');
  const stats = cur.stats;
  const sessions = cur.sessions;
  const cards = [
    ['平均得分', stats.total_sessions ? Number(stats.avg_score).toFixed(1) : '—', stats.total_sessions ? '分' : ''],
    ['累计训练', stats.total_sessions, '次'],
    ['连续训练', stats.streak_days, '天'],
  ];
  box.innerHTML = `
    <div class="panel-head"><h4>发起训练</h4></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px">
      ${['cpt', 'gonogo', 'stroop'].map((t) => `<a class="btn ghost sm" href="/task.html?patient=${selectedId}&type=${t}&from=therapist">${TASK_NAMES[t]}</a>`).join('')}
    </div>
    <div class="stats-grid" style="grid-template-columns:repeat(3,1fr)">
      ${cards.map(([l, v, u]) => `<div class="stat-card"><div class="label"><span>${l}</span></div><div class="value">${v}<small>${u}</small></div></div>`).join('')}
    </div>
    <div class="panel-head" style="margin-top:18px"><h4>最近得分趋势</h4></div>
    <div class="chart-wrap" style="height:220px"><canvas id="detailChart"></canvas></div>
    <div class="panel-head" style="margin-top:18px"><h4>训练记录</h4><span class="muted">共 ${sessions.length} 条</span></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>时间</th><th>任务</th><th>难度</th><th>得分</th><th>正确率</th><th>反应时</th></tr></thead>
        <tbody>${sessions.length ? sessions.map((r) => `
          <tr><td>${fmtTime(r.created_at)}</td><td>${TASK_NAMES[r.task_type] || r.task_type}</td>
          <td><span class="badge lv-${r.level}">L${r.level}</span></td>
          <td><span class="score-chip ${scoreClass(r.score)}">${Number(r.score).toFixed(1)}</span></td>
          <td>${Math.round(r.accuracy * 100)}%</td><td>${r.mean_rt ? Math.round(r.mean_rt) + ' ms' : '—'}</td></tr>`).join('')
          : `<tr><td colspan="6" class="muted" style="text-align:center;padding:28px">暂无训练记录</td></tr>`}</tbody>
      </table>
    </div>`;
}

/* ---- 评估报告 ---- */
function renderReports() {
  const box = $('#tabReports');
  const items = cur.reports;
  const list = items.map((r) => `
    <div class="report-card">
      <div class="m-head">
        <h4>📋 ${escapeHtml(r.title)}</h4>
        <span><button class="btn ghost sm" data-edit-report="${r.id}">编辑</button> <button class="btn danger sm" data-del-report="${r.id}">删除</button></span>
      </div>
      <div class="r-meta">${escapeHtml(r.therapist_name || '康复师')} · ${fmtTime(r.updated_at)}</div>
      <div class="r-content">${escapeHtml(r.content)}</div>
    </div>`).join('');

  box.innerHTML = `
    <div class="panel-head"><h4>出具评估报告</h4></div>
    <form id="reportForm">
      <input type="hidden" name="rid">
      <label>报告标题 *
        <input name="title" required placeholder="例如：注意力评估报告（第 3 次复评）">
      </label>
      <label>报告内容 *
        <textarea name="content" rows="6" placeholder="评估结论、各维度表现、训练建议..."></textarea>
      </label>
      <div class="modal-actions"><button type="submit" class="btn primary">保存报告</button></div>
    </form>
    <div style="margin-top:18px">${items.length ? list : '<div class="empty-sm">暂无报告</div>'}</div>`;

  box.querySelectorAll('[data-del-report]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('确定删除该报告？')) return;
    try { await API.deleteReport(b.dataset.delReport); toast('已删除'); refreshDetail(); } catch (e) { toast(e.message, 'error'); }
  }));
  box.querySelectorAll('[data-edit-report]').forEach((b) => b.addEventListener('click', () => {
    const r = items.find((x) => x.id === Number(b.dataset.editReport));
    if (!r) return;
    const form = box.querySelector('#reportForm');
    form.rid.value = r.id;
    form.title.value = r.title;
    form.content.value = r.content;
    form.scrollIntoView({ behavior: 'smooth' });
  }));
  box.querySelector('#reportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = { title: f.title.value, content: f.content.value };
    try {
      if (f.rid.value) { await API.updateReport(f.rid.value, payload); toast('报告已更新'); }
      else { await API.addReport(selectedId, payload); toast('报告已出具'); }
      refreshDetail();
    } catch (err) { toast(err.message, 'error'); }
  });
}

/* ---- 档案信息 ---- */
function renderProfile(p) {
  const rows = [
    ['姓名', p.name], ['年龄', p.age != null ? p.age : '—'],
    ['性别', p.gender || '未知'], ['电话', p.phone || '—'],
    ['建档时间', p.created_at || '—'], ['备注', p.note || '—'],
  ];
  $('#tabProfile').innerHTML = `
    <div class="table-wrap"><table><tbody>
      ${rows.map(([k, v]) => `<tr><th style="width:140px">${k}</th><td>${escapeHtml(String(v))}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="modal-actions" style="margin-top:14px">
      <button class="btn danger" id="delPatientBtn">删除该患者</button>
    </div>`;
  $('#delPatientBtn').addEventListener('click', async () => {
    if (!confirm('删除患者将同时删除其训练记录、资料与报告，确定？')) return;
    try {
      await API.deletePatient(p.id);
      toast('已删除');
      selectedId = null;
      $('#detailContent').classList.add('hidden');
      $('#detailEmpty').classList.remove('hidden');
      loadPatients(); loadOverview();
    } catch (e) { toast(e.message, 'error'); }
  });
}

/* ---- tab 切换 ---- */
function switchTab(tab) {
  document.querySelectorAll('#tabBar button').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === tab));
  ['materials', 'training', 'reports', 'profile'].forEach((t) => {
    $('#tab' + t.charAt(0).toUpperCase() + t.slice(1)).classList.toggle('hidden', t !== tab);
  });
  if (tab === 'training' && cur.stats) drawLineChart($('#detailChart'), cur.stats.trend);
}
document.querySelectorAll('#tabBar button').forEach((b) =>
  b.addEventListener('click', () => switchTab(b.dataset.tab)));

async function refreshDetail() {
  if (selectedId) loadDetail(selectedId);
}

/* ---- 账号管理 ---- */
async function loadUsers() {
  const res = await API.users();
  $('#userCount').textContent = `共 ${res.items.length} 个`;
  $('#userBody').innerHTML = res.items.map((u) => `
    <tr><td>${escapeHtml(u.username)}</td><td>${escapeHtml(u.name)}</td>
    <td>${u.role === 'admin' ? '管理员' : u.role === 'therapist' ? '康复师' : '患者'}</td>
    <td>${escapeHtml((u.created_at || '').slice(0, 10))}</td></tr>`).join('');
}
$('#addUserBtn').addEventListener('click', async () => {
  const payload = {
    username: $('#uUsername').value, name: $('#uName').value,
    password: $('#uPassword').value, role: $('#uRole').value,
  };
  try {
    await API.createUser(payload);
    toast('账号已创建');
    $('#uUsername').value = ''; $('#uName').value = ''; $('#uPassword').value = '';
    loadUsers();
  } catch (e) { toast(e.message, 'error'); }
});

/* ---- 导航 ---- */
document.querySelectorAll('#nav a[data-sec]').forEach((a) => {
  a.addEventListener('click', () => {
    document.querySelectorAll('#nav a[data-sec]').forEach((x) => x.classList.remove('active'));
    a.classList.add('active');
    document.querySelectorAll('.sec').forEach((s) => s.classList.add('hidden'));
    $('#sec-' + a.dataset.sec).classList.remove('hidden');
    $('#pageTitle').textContent = a.dataset.sec === 'work' ? '工作台' : '账号管理';
  });
});

/* ---- 搜索 ---- */
$('#searchInput').addEventListener('input', (e) => renderPatients(e.target.value));

/* ---- 新建患者 modal ---- */
const modal = $('#modal');
function openModal() { modal.classList.remove('hidden'); modal.querySelector('input[name="name"]').focus(); }
function closeModal() { modal.classList.add('hidden'); $('#patientForm').reset(); }
$('#addBtn').addEventListener('click', openModal);
$('#closeModal').addEventListener('click', closeModal);
$('#cancelModal').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
$('#patientForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  const payload = {
    name: form.get('name'),
    age: form.get('age') ? Number(form.get('age')) : null,
    gender: form.get('gender'),
    phone: form.get('phone'),
    note: form.get('note'),
  };
  try {
    await API.createPatient(payload);
    closeModal();
    toast('已创建患者档案');
    loadPatients(); loadOverview();
  } catch (err) { toast(err.message, 'error'); }
});

/* ---- 演示数据 ---- */
$('#seedBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const res = await API.seed();
    toast(res.message);
    loadPatients(); loadOverview();
  } catch (err) { toast(err.message, 'error'); }
  finally { btn.disabled = false; }
});

/* ---- 退出 ---- */
function logout() { Auth.logout(); }
$('#logoutLink').addEventListener('click', (e) => { e.preventDefault(); logout(); });

init();
