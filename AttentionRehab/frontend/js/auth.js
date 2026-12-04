/* 前端会话管理：token 与当前用户信息（存 localStorage） */
const Auth = {
  token() { return localStorage.getItem('ar_token'); },
  user() {
    try { return JSON.parse(localStorage.getItem('ar_user') || 'null'); }
    catch (e) { return null; }
  },
  save(token, user) {
    localStorage.setItem('ar_token', token);
    localStorage.setItem('ar_user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('ar_token');
    localStorage.removeItem('ar_user');
  },
  require() {
    if (!this.token()) { location.href = '/login.html'; return false; }
    return true;
  },
  requireRole(roles) {
    const u = this.user();
    if (!u || !roles.includes(u.role)) { location.href = '/login.html'; return false; }
    return true;
  },
  logout() {
    this.clear();
    location.href = '/login.html';
  },
};
