/* 工作台首页 */
async function loadDashboard() {
  try {
    const [overview, patients] = await Promise.all([API.overview(), API.patients()]);
    renderOverview(overview);
    renderPatients(patients.items);
  } catch (e) {
    toast(e.message, 'error');
  }
}

function renderOverview(o) {
  const items = [
    { label: '在管患者', value: o.total_patients, unit: '人', icon: '👤' },
    { label: '训练总次数', value: o.total_sessions, unit: '次', icon: '📊' },
    { label: '今日训练', value: o.today_sessions, unit: '次', icon: '🗓️' },
    { label: '平均得分', value: o.avg_score, unit: '分', icon: '🎯' },
  ];
  document.getElementById('overview').innerHTML = items.map((i) => `
    <div class="stat-card">
      <div class="label"><span>${i.label}</span><span class="icon">${i.icon}</span></div>
      <div class="value">${i.value}<small>${i.unit}</small></div>
    </div>
  `).join('');
}

function renderPatients(items) {
  const grid = document.getElementById('patientGrid');
  document.getElementById('patientCount').textContent = `共 ${items.length} 位`;

  if (!items.length) {
    grid.innerHTML = `
      <div class="empty" style="grid-column:1/-1">
        <h4>还没有患者档案</h4>
        <p>点击右上角「新建患者」，或先「载入演示数据」快速体验完整流程。</p>
      </div>`;
    return;
  }

  grid.innerHTML = items.map((p) => {
    const lv = p.level || 1;
    const initial = (p.name || '?').slice(0, 1);
    const last = p.last_score != null ? Number(p.last_score).toFixed(1) : '—';
    return `
      <article class="patient-card">
        <div class="pc-head">
          <div class="avatar">${escapeHtml(initial)}</div>
          <div>
            <h4>${escapeHtml(p.name)}</h4>
            <p>${p.age ? p.age + ' 岁 · ' : ''}${escapeHtml(p.gender || '未知')}</p>
          </div>
          <span class="badge lv-${lv}">L${lv}</span>
        </div>
        <div class="pc-meta">
          <div><span>训练次数</span><strong>${p.session_count || 0} 次</strong></div>
          <div><span>最近得分</span><strong>${last}</strong></div>
          <div><span>最近训练</span><strong>${p.last_session_at ? p.last_session_at.slice(5, 10) : '—'}</strong></div>
        </div>
        <div class="pc-actions">
          <a class="btn ghost sm" href="/patient.html?id=${p.id}">查看档案</a>
          <a class="btn primary sm" href="/task.html?patient=${p.id}&type=cpt">开始训练</a>
        </div>
      </article>`;
  }).join('');
}

/* ---------------------------------------------------------------- modal */
const modal = document.getElementById('modal');
function openModal() {
  modal.classList.remove('hidden');
  modal.querySelector('input[name="name"]').focus();
}
function closeModal() {
  modal.classList.add('hidden');
  document.getElementById('patientForm').reset();
}

document.getElementById('addBtn').addEventListener('click', openModal);
document.getElementById('closeModal').addEventListener('click', closeModal);
document.getElementById('cancelModal').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

document.getElementById('patientForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  const payload = {
    name: form.get('name'),
    age: form.get('age') ? Number(form.get('age')) : null,
    gender: form.get('gender'),
    note: form.get('note'),
  };
  try {
    const p = await API.createPatient(payload);
    closeModal();
    toast(`已创建患者档案：${p.name}`);
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
  }
});

/* ---------------------------------------------------------------- seed */
document.getElementById('seedBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const res = await API.seed();
    toast(res.message);
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

loadDashboard();
