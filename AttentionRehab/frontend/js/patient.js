/* 患者端：我的首页 / 训练任务 / 我的资料 / 我的报告 */
const $ = (sel) => document.querySelector(sel);
let me = null;
let pid = null;

function init() {
  if (!Auth.requireRole(['patient'])) return;
  load();
}

async function load() {
  try {
    const m = await API.me();
    me = m.user;
    pid = m.patient_id;
    if (!pid) { toast('账号未关联患者档案，请联系康复师', 'error'); return; }
    renderUser();
    await Promise.all([loadHome(), loadTasks(), loadMaterials(), loadReports()]);
  } catch (e) { toast(e.message, 'error'); }
}

function renderUser() {
  $('#sidebarUser').innerHTML = `<div>${escapeHtml(me.name)}</div><div class="role">患者 · ${escapeHtml(me.username)}</div>`;
  $('#welcomeText').textContent = `欢迎，${me.name}。这里是你的训练与康复进度。`;
}

/* ---- 首页 ---- */
async function loadHome() {
  const [stats, sessions] = await Promise.all([API.stats(pid), API.sessions(pid)]);
  renderStats(stats);
  renderPlan(stats.plan);
  renderSessions(sessions.items);
  drawLineChart($('#trendChart'), stats.trend);
}

function renderStats(stats) {
  const last = stats.trend.length ? stats.trend[stats.trend.length - 1].score : 0;
  const items = [
    { label: '最近得分', value: stats.trend.length ? Number(last).toFixed(1) : '—', unit: stats.trend.length ? '分' : '' },
    { label: '平均得分', value: stats.total_sessions ? Number(stats.avg_score).toFixed(1) : '—', unit: stats.total_sessions ? '分' : '' },
    { label: '累计训练', value: stats.total_sessions, unit: '次' },
    { label: '连续训练', value: stats.streak_days, unit: '天' },
  ];
  $('#myStats').innerHTML = items.map((i) => `
    <div class="stat-card">
      <div class="label"><span>${i.label}</span></div>
      <div class="value">${i.value}<small>${i.unit}</small></div>
    </div>`).join('');
}

function renderPlan(plan) {
  $('#planLevel').textContent = plan.level_label;
  $('#planLevel').className = `badge lv-${plan.level}`;
  $('#planBox').innerHTML = `
    <div class="plan-focus">
      <div><div class="k">当前训练重点</div><strong>${escapeHtml(plan.focus_name)}</strong></div>
      <span class="badge lv-${plan.level}">${escapeHtml(plan.level_label)}</span>
    </div>
    <ul class="plan-list">${plan.suggestions.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
    <div class="plan-foot">
      <div><span>建议频率</span><span>${escapeHtml(plan.frequency)}</span></div>
      <div><span>复评节奏</span><span>${escapeHtml(plan.review)}</span></div>
    </div>`;
}

function renderSessions(items) {
  $('#sessionCount').textContent = `共 ${items.length} 条`;
  const body = $('#sessionBody');
  if (!items.length) {
    body.innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:32px">暂无训练记录，去「训练任务」开始第一次训练吧</td></tr>`;
    return;
  }
  body.innerHTML = items.map((r) => {
    const remark = r.task_type === 'stroop'
      ? `干扰 ${r.detail && r.detail.interference_ms != null ? r.detail.interference_ms + ' ms' : '—'}`
      : `漏 ${r.misses} · 误 ${r.false_alarms}`;
    return `<tr>
      <td>${fmtTime(r.created_at)}</td>
      <td>${TASK_NAMES[r.task_type] || r.task_type}</td>
      <td><span class="badge lv-${r.level}">L${r.level}</span></td>
      <td><span class="score-chip ${scoreClass(r.score)}">${Number(r.score).toFixed(1)}</span></td>
      <td>${Math.round(r.accuracy * 100)}%</td>
      <td>${r.mean_rt ? Math.round(r.mean_rt) + ' ms' : '—'}</td>
      <td class="muted">${remark}</td>
    </tr>`;
  }).join('');
}

/* ---- 训练任务 ---- */
async function loadTasks() {
  const tasks = await API.tasks();
  $('#taskGrid').innerHTML = tasks.items.map((t) => `
    <div class="task-card">
      <h4>${escapeHtml(t.name)}</h4>
      <p>${escapeHtml(t.desc)}</p>
      <div class="task-meta"><span>${t.trials} 试次</span><span>约 ${t.minutes} 分钟</span></div>
      <a class="btn primary sm" href="/task.html?patient=${pid}&type=${t.type}&from=patient">开始训练 ›</a>
    </div>`).join('');
}

/* ---- 资料 ---- */
async function loadMaterials() {
  const res = await API.materials(pid);
  $('#materialCount').textContent = `共 ${res.items.length} 份`;
  const list = $('#materialList');
  if (!res.items.length) {
    list.innerHTML = `<div class="empty-sm">还没有提交资料。可填写主诉、病史，或上传量表/病历照片。</div>`;
    return;
  }
  list.innerHTML = res.items.map((m) => `
    <div class="material-card">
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
      ${m.annotation ? `<div class="m-ann">💬 康复师标注：${escapeHtml(m.annotation)}</div>` : ''}
    </div>`).join('');
  list.querySelectorAll('[data-del-mat]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('确定删除这份资料？')) return;
    try { await API.deleteMaterial(b.dataset.delMat); toast('已删除'); loadMaterials(); } catch (e) { toast(e.message, 'error'); }
  }));
}

$('#materialForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    await API.addMaterial(pid, fd);
    form.reset();
    toast('资料已提交，等待康复师审核');
    loadMaterials();
  } catch (err) { toast(err.message, 'error'); }
  finally { submit.disabled = false; }
});

/* ---- 报告 ---- */
async function loadReports() {
  const res = await API.reports(pid);
  $('#reportCount').textContent = `共 ${res.items.length} 份`;
  const list = $('#reportList');
  if (!res.items.length) {
    list.innerHTML = `<div class="empty-sm">暂无评估报告，康复师出具后会显示在这里。</div>`;
    return;
  }
  list.innerHTML = res.items.map((r) => `
    <div class="report-card">
      <h4>📋 ${escapeHtml(r.title)}</h4>
      <div class="r-meta">${escapeHtml(r.therapist_name || '康复师')} · ${fmtTime(r.updated_at)}</div>
      <div class="r-content">${escapeHtml(r.content)}</div>
    </div>`).join('');
}

/* ---- 导航 ---- */
const SECTION_TITLES = { home: '我的首页', train: '训练任务', material: '我的资料', report: '我的报告' };
document.querySelectorAll('#nav a[data-sec]').forEach((a) => {
  a.addEventListener('click', () => {
    document.querySelectorAll('#nav a[data-sec]').forEach((x) => x.classList.remove('active'));
    a.classList.add('active');
    document.querySelectorAll('.sec').forEach((s) => s.classList.add('hidden'));
    $('#sec-' + a.dataset.sec).classList.remove('hidden');
    $('#pageTitle').textContent = SECTION_TITLES[a.dataset.sec] || '我的首页';
  });
});

function logout() { Auth.logout(); }
$('#logoutBtn').addEventListener('click', logout);
$('#logoutLink').addEventListener('click', (e) => { e.preventDefault(); logout(); });

init();
