/* 轻量 Canvas 折线图（零依赖，替代 Chart.js） */
function drawLineChart(canvas, points, options = {}) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const box = canvas.parentElement.getBoundingClientRect();
  const w = Math.max(300, Math.round(box.width || 600));
  const h = Math.max(180, Math.round(box.height || 260));

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const padL = 40, padR = 16, padT = 18, padB = 30;
  const iw = w - padL - padR;
  const ih = h - padT - padB;

  // 网格与 Y 轴刻度
  ctx.font = '11px "Microsoft YaHei", system-ui';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const y = padT + (ih * i) / 4;
    ctx.strokeStyle = '#eef4f3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();

    ctx.fillStyle = '#93a8a4';
    ctx.fillText(String(100 - i * 25), padL - 8, y);
  }

  if (!points || !points.length) {
    ctx.fillStyle = '#93a8a4';
    ctx.font = '13px "Microsoft YaHei", system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('暂无训练数据，完成一次训练后这里会出现趋势', w / 2, padT + ih / 2);
    return;
  }

  const n = points.length;
  const xOf = (i) => padL + (n === 1 ? iw / 2 : (iw * i) / (n - 1));
  const yOf = (v) => padT + ih * (1 - Math.max(0, Math.min(100, v)) / 100);

  // 面积渐变
  const grad = ctx.createLinearGradient(0, padT, 0, padT + ih);
  grad.addColorStop(0, 'rgba(20,184,166,.22)');
  grad.addColorStop(1, 'rgba(20,184,166,0)');
  ctx.beginPath();
  ctx.moveTo(xOf(0), yOf(points[0].score));
  points.forEach((p, i) => ctx.lineTo(xOf(i), yOf(p.score)));
  ctx.lineTo(xOf(n - 1), padT + ih);
  ctx.lineTo(xOf(0), padT + ih);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // 折线
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(xOf(i), yOf(p.score));
    else ctx.lineTo(xOf(i), yOf(p.score));
  });
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 数据点与日期
  const step = Math.max(1, Math.ceil(n / 7));
  points.forEach((p, i) => {
    const x = xOf(i);
    const y = yOf(p.score);

    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f766e';
    ctx.stroke();

    if (i % step === 0 || i === n - 1) {
      ctx.fillStyle = '#93a8a4';
      ctx.font = '10.5px "Microsoft YaHei", system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(p.date || '').slice(5), x, h - 18);
    }
  });

  // 最新得分
  const last = points[n - 1];
  ctx.fillStyle = '#0f766e';
  ctx.font = 'bold 11px "Microsoft YaHei", system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(String(Math.round(last.score)), xOf(n - 1), yOf(last.score) - 10);
}
