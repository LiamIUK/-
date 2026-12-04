/* 训练任务执行页：CPT / Go-NoGo / Stroop */
const params = new URLSearchParams(location.search);
const patientId = Number(params.get('patient'));
const taskType = params.get('type') || 'cpt';
const from = params.get('from') || 'patient';
const HOME = from === 'therapist' ? '/therapist.html' : '/patient.html';

const COLORS = [
  { name: '红', hex: '#f43f5e' },
  { name: '黄', hex: '#f5b301' },
  { name: '蓝', hex: '#3b82f6' },
  { name: '绿', hex: '#22c55e' },
];

const CONFIG = {
  cpt: {
    title: '持续注意力测验',
    tag: '评估任务 · CPT',
    trials: 40,
    stimMs: 800,
    isiMs: 600,
    windowMs: 800,
    desc: '屏幕会逐个闪现字母。看到目标字母 X 时，立刻按【空格】或点击屏幕；其他字母不要反应。',
    hint: '看到 X 就按空格',
  },
  gonogo: {
    title: '反应抑制训练',
    tag: '训练任务 · Go / No-Go',
    trials: 32,
    stimMs: 800,
    isiMs: 650,
    windowMs: 800,
    desc: '出现绿色圆形时按【空格】或点击屏幕；出现红色方块时保持不动。先求准确，再求速度。',
    hint: '绿色按，红色不按',
  },
  stroop: {
    title: '干扰抑制训练',
    tag: '训练任务 · Stroop',
    trials: 32,
    stimMs: 2600,
    isiMs: 450,
    windowMs: 2600,
    desc: '忽略文字的意思，选择文字显示的颜色。例如“红”字用绿色显示时，请选择“绿”。',
    hint: '选择文字的颜色',
  },
};

const $ = (sel) => document.querySelector(sel);

let cfg = null;
let level = 1;
let trials = [];
let records = [];
let running = false;
let startedAt = 0;
let trialStart = 0;
let responseHandler = null;

/* ---------------------------------------------------------------- 初始化 */
async function init() {
  if (!Auth.require()) return;
  if (!patientId || !CONFIG[taskType]) { location.href = HOME; return; }
  cfg = CONFIG[taskType];

  $('#taskTitle').textContent = cfg.title;
  $('#introTitle').textContent = cfg.title;
  $('#introDesc').textContent = cfg.desc;
  $('#introTag').textContent = cfg.tag;
  $('#stageHint').textContent = cfg.hint;
  $('#backLink').href = HOME;
  $('#doneBtn').href = HOME;
  document.title = `${cfg.title} · 注意力康复`;

  const minutes = Math.max(1, Math.ceil((cfg.trials * (cfg.stimMs + cfg.isiMs)) / 60000));
  try {
    const stats = await API.stats(patientId);
    level = stats.plan.level || 1;
    $('#introMeta').innerHTML = `
      <span>👤 ${escapeHtml(stats.patient.name)}</span>
      <span>🎯 ${cfg.trials} 个试次</span>
      <span>⏱️ 约 ${minutes} 分钟</span>
      <span>📶 当前难度 L${level}</span>`;
  } catch (e) {
    $('#introMeta').innerHTML = `
      <span>🎯 ${cfg.trials} 个试次</span><span>⏱️ 约 ${minutes} 分钟</span>`;
  }

  buildColorButtons();
  bindInput();
  updateProgress(0, cfg.trials);

  $('#startBtn').addEventListener('click', start);
  $('#againBtn').addEventListener('click', start);
}

function buildColorButtons() {
  const wrap = $('#stroopOptions');
  wrap.innerHTML = COLORS.map((c, i) => `
    <button class="color-btn" data-color="${c.name}">${c.name}<small>${i + 1}</small></button>
  `).join('');
}

/* ---------------------------------------------------------------- 主流程 */
async function start() {
  if (running) return;

  $('#screenIntro').classList.add('hidden');
  $('#screenResult').classList.add('hidden');
  $('#screenRun').classList.remove('hidden');
  $('#stroopOptions').classList.add('hidden');

  trials = buildTrials();
  records = [];
  updateProgress(0, trials.length);

  await countdown();
  running = true;
  startedAt = performance.now();

  for (let i = 0; i < trials.length; i++) {
    if (!running) return;
    updateProgress(i, trials.length);
    await runTrial(trials[i]);
  }

  running = false;
  updateProgress(trials.length, trials.length);
  await finish();
}

function countdown() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'countdown';
    overlay.innerHTML = '<span>3</span>';
    document.body.appendChild(overlay);

    let n = 3;
    const tick = () => {
      n -= 1;
      if (n > 0) {
        overlay.innerHTML = `<span>${n}</span>`;
        setTimeout(tick, 700);
      } else if (n === 0) {
        overlay.innerHTML = '<span>开始</span>';
        setTimeout(tick, 500);
      } else {
        overlay.remove();
        resolve();
      }
    };
    setTimeout(tick, 700);
  });
}

/* ---------------------------------------------------------------- 试次生成 */
function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildTrials() {
  if (taskType === 'cpt') {
    const targetCount = 8;
    const order = shuffled([
      ...Array(targetCount).fill(true),
      ...Array(cfg.trials - targetCount).fill(false),
    ]);
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWYZ'; // 去掉 X
    return order.map((isTarget) => ({
      is_target: isTarget,
      stimulus: isTarget ? 'X' : letters[Math.floor(Math.random() * letters.length)],
    }));
  }

  if (taskType === 'gonogo') {
    const nogoCount = 10;
    const order = shuffled([
      ...Array(cfg.trials - nogoCount).fill(true),
      ...Array(nogoCount).fill(false),
    ]);
    return order.map((isGo) => ({ is_target: isGo }));
  }

  // Stroop：一半一致、一半不一致
  const half = Math.floor(cfg.trials / 2);
  const order = shuffled([
    ...Array(half).fill(true),
    ...Array(cfg.trials - half).fill(false),
  ]);
  return order.map((congruent) => {
    const word = COLORS[Math.floor(Math.random() * COLORS.length)];
    let ink = word;
    if (!congruent) {
      const others = COLORS.filter((c) => c.name !== word.name);
      ink = others[Math.floor(Math.random() * others.length)];
    }
    return { word: word.name, ink: ink.name, hex: ink.hex, congruent };
  });
}

/* ---------------------------------------------------------------- 单试次 */
function runTrial(trial) {
  return new Promise((resolve) => {
    showStimulus(trial);
    trialStart = performance.now();

    let settled = false;
    let timer = null;

    const settle = (resp) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      responseHandler = null;

      const rt = resp ? Math.round(performance.now() - trialStart) : null;

      if (taskType === 'stroop') {
        records.push({
          correct: resp === trial.ink,
          responded: !!resp,
          rt,
          congruent: trial.congruent,
          stimulus: trial.word,
        });
      } else {
        records.push({
          is_target: trial.is_target,
          responded: !!resp,
          correct: !!resp === trial.is_target,
          rt: resp ? rt : null,
          stimulus: trial.stimulus || (trial.is_target ? 'go' : 'nogo'),
        });
      }

      const correct = taskType === 'stroop' ? resp === trial.ink : !!resp === trial.is_target;
      showFeedback(correct);

      const elapsed = performance.now() - trialStart;
      const hold = taskType === 'stroop' ? 0 : Math.max(0, cfg.stimMs - elapsed);

      setTimeout(() => {
        hideStimulus();
        setTimeout(resolve, cfg.isiMs);
      }, hold);
    };

    responseHandler = settle;
    timer = setTimeout(() => settle(null), cfg.windowMs);
  });
}

function showStimulus(trial) {
  const el = $('#stimulus');
  el.className = 'stimulus';

  if (taskType === 'cpt') {
    el.textContent = trial.stimulus;
  } else if (taskType === 'gonogo') {
    el.innerHTML = `<div class="shape ${trial.is_target ? 'go' : 'nogo'}"></div>`;
  } else {
    el.innerHTML = `<div class="stroop-word" style="color:${trial.hex}">${trial.word}</div>`;
    $('#stroopOptions').classList.remove('hidden');
  }
}

function hideStimulus() {
  const el = $('#stimulus');
  el.textContent = '';
  el.className = 'stimulus';
  $('#stroopOptions').classList.add('hidden');
}

function showFeedback(correct) {
  const el = $('#feedback');
  if (!el) return;
  el.textContent = correct ? '✓' : '✗';
  el.className = 'feedback show-' + (correct ? 'correct' : 'wrong');
  clearTimeout(showFeedback._t);
  showFeedback._t = setTimeout(() => { el.className = 'feedback'; }, 450);
}

/* ---------------------------------------------------------------- 输入 */
function respond(value) {
  if (responseHandler) responseHandler(value);
}

function bindInput() {
  document.addEventListener('keydown', (e) => {
    if (!running) return;
    if (taskType === 'stroop') {
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0) {
        e.preventDefault();
        respond(COLORS[idx].name);
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      respond('press');
    }
  });

  $('#stage').addEventListener('click', () => {
    if (running && taskType !== 'stroop') respond('press');
  });

  $('#stroopOptions').addEventListener('click', (e) => {
    const btn = e.target.closest('.color-btn');
    if (btn && running) respond(btn.dataset.color);
  });
}

/* ---------------------------------------------------------------- 进度与结果 */
function updateProgress(current, total) {
  const pct = total ? Math.min(100, Math.round((current / total) * 100)) : 0;
  $('#progressBar').style.width = pct + '%';
  $('#progressText').textContent = `${current} / ${total}`;
}

async function finish() {
  const duration = Math.round((performance.now() - startedAt) / 1000);
  const payload = {
    patient_id: patientId,
    task_type: taskType,
    level,
    duration_sec: duration,
    trials: records,
  };
  try {
    const result = await API.saveSession(payload);
    showResult(result);
  } catch (e) {
    toast(e.message, 'error');
    $('#screenRun').classList.add('hidden');
    $('#screenIntro').classList.remove('hidden');
  }
}

function showResult(result) {
  $('#screenRun').classList.add('hidden');
  $('#screenResult').classList.remove('hidden');

  const score = Number(result.score) || 0;
  $('#scoreValue').textContent = Math.round(score);
  $('#scoreRing').style.background =
    `conic-gradient(#14b8a6 0 ${score}%, rgba(255,255,255,.08) ${score}% 100%)`;
  $('#resultTitle').textContent = score >= 70 ? '训练完成，表现不错' : '训练完成';
  $('#resultComment').textContent =
    `${result.comment} 下次建议难度：L${result.next_level}。`;

  const metrics = [
    ['正确率', Math.round(result.accuracy * 100) + '%'],
    ['平均反应时', result.mean_rt ? Math.round(result.mean_rt) + ' ms' : '—'],
  ];
  if (taskType === 'stroop') {
    metrics.push(['干扰量', (result.detail && result.detail.interference_ms != null
      ? result.detail.interference_ms : '—') + ' ms']);
    metrics.push(['建议难度', 'L' + result.next_level]);
  } else {
    metrics.push(['漏报', result.misses + ' 次']);
    metrics.push(['误报', result.false_alarms + ' 次']);
  }

  $('#resultMetrics').innerHTML = metrics.map(([k, v]) => `
    <div><span>${k}</span><strong>${v}</strong></div>
  `).join('');
}

init();
