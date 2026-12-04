/* 登录 / 注册页 */
const tabLogin = document.getElementById('tabLogin');
const tabRegister = document.getElementById('tabRegister');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');

function setTab(login) {
  tabLogin.classList.toggle('active', login);
  tabRegister.classList.toggle('active', !login);
  loginForm.classList.toggle('hidden', !login);
  registerForm.classList.toggle('hidden', login);
}
tabLogin.addEventListener('click', () => setTab(true));
tabRegister.addEventListener('click', () => setTab(false));

function redirectByRole(user) {
  location.href = user.role === 'patient' ? '/patient.html' : '/therapist.html';
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const res = await API.login({ username: fd.get('username'), password: fd.get('password') });
    Auth.save(res.token, res.user);
    redirectByRole(res.user);
  } catch (err) { toast(err.message, 'error'); }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = {
    username: fd.get('username'),
    password: fd.get('password'),
    name: fd.get('name'),
    age: fd.get('age') ? Number(fd.get('age')) : null,
    gender: fd.get('gender'),
  };
  try {
    const res = await API.register(payload);
    Auth.save(res.token, res.user);
    toast('注册成功，欢迎加入');
    setTimeout(() => { location.href = '/patient.html'; }, 600);
  } catch (err) { toast(err.message, 'error'); }
});

// 已登录则直接进入对应端
if (Auth.token()) {
  const u = Auth.user();
  if (u) redirectByRole(u);
}
