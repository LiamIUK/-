/* 统一 API 封装与通用工具 */
const API = {
  _token() { return localStorage.getItem('ar_token'); },

  async request(path, options = {}) {
    const opts = { ...options };
    const headers = { ...(options.headers || {}) };
    if (opts.body && typeof opts.body !== 'string' && !(opts.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    const token = this._token();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    opts.headers = headers;

    let res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      throw new Error('无法连接后端服务，请确认已运行 python run.py');
    }
    if (res.status === 401) {
      localStorage.removeItem('ar_token');
      localStorage.removeItem('ar_user');
      if (!location.pathname.endsWith('/login.html')) location.href = '/login.html';
      throw new Error('登录已过期，请重新登录');
    }
    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      try {
        const d = await res.json();
        if (d.detail) msg = typeof d.detail === 'string' ? d.detail : JSON.stringify(d.detail);
      } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    return res.json();
  },

  // 认证
  login: (data) => API.request('/api/auth/login', { method: 'POST', body: data }),
  register: (data) => API.request('/api/auth/register', { method: 'POST', body: data }),
  me: () => API.request('/api/auth/me'),

  // 基础
  overview: () => API.request('/api/overview'),
  tasks: () => API.request('/api/tasks'),
  patients: () => API.request('/api/patients'),
  patient: (id) => API.request(`/api/patients/${id}`),
  createPatient: (data) => API.request('/api/patients', { method: 'POST', body: data }),
  deletePatient: (id) => API.request(`/api/patients/${id}`, { method: 'DELETE' }),
  sessions: (id, taskType) => API.request(
    `/api/patients/${id}/sessions` + (taskType ? `?task_type=${encodeURIComponent(taskType)}` : '')
  ),
  stats: (id) => API.request(`/api/patients/${id}/stats`),
  saveSession: (data) => API.request('/api/sessions', { method: 'POST', body: data }),
  seed: () => API.request('/api/demo/seed', { method: 'POST' }),

  // 资料
  materials: (pid) => API.request(`/api/patients/${pid}/materials`),
  addMaterial: (pid, formData) => API.request(`/api/patients/${pid}/materials`, { method: 'POST', body: formData }),
  reviewMaterial: (mid, data) => API.request(`/api/materials/${mid}/review`, { method: 'POST', body: data }),
  deleteMaterial: (mid) => API.request(`/api/materials/${mid}`, { method: 'DELETE' }),

  // 报告
  reports: (pid) => API.request(`/api/patients/${pid}/reports`),
  addReport: (pid, data) => API.request(`/api/patients/${pid}/reports`, { method: 'POST', body: data }),
  updateReport: (rid, data) => API.request(`/api/reports/${rid}`, { method: 'PUT', body: data }),
  deleteReport: (rid) => API.request(`/api/reports/${rid}`, { method: 'DELETE' }),

  // 账号（管理员）
  users: () => API.request('/api/users'),
  createUser: (data) => API.request('/api/users', { method: 'POST', body: data }),
};

const TASK_NAMES = {
  cpt: '持续注意力 (CPT)',
  gonogo: '反应抑制 (Go/No-Go)',
  stroop: '干扰抑制 (Stroop)',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

let __toastTimer = null;
function toast(message, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = 'toast show' + (type === 'error' ? ' error' : '');
  clearTimeout(__toastTimer);
  __toastTimer = setTimeout(() => { el.className = 'toast'; }, 3000);
}

function fmtTime(value) {
  if (!value) return '—';
  return value.slice(5, 16);
}

function scoreClass(score) {
  if (score >= 80) return 'score-hi';
  if (score >= 60) return 'score-mid';
  return 'score-low';
}
