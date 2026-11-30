// Limpa a foto/página do espelho antes do OCR: apaga as linhas da tabela (grade) e o fundo cinza.
// Com a grade, o OCR confunde as células com desenho e não lê os horários.
// Mesma regra do Android (espelho/TableCleaner.kt). Funções puras: testáveis no Node.

/** Escuro/claro com limiar local (aguenta foto com sombra): média de uma janela via imagem integral. */
export function binarize(gray, w, h, win = 0, bias = 12) {
  const r = win || Math.max(8, Math.round(Math.min(w, h) / 60));
  const integ = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integ[(y + 1) * (w + 1) + x + 1] = integ[y * (w + 1) + x + 1] + row;
    }
  }
  const dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = integ[y1 * (w + 1) + x1] - integ[y0 * (w + 1) + x1] - integ[y1 * (w + 1) + x0] + integ[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const g = gray[y * w + x];
      dark[y * w + x] = g < mean - bias && g < 200 ? 1 : 0;
    }
  }
  return dark;
}

/** Altura típica de um caractere: mediana da altura das manchas escuras (componentes conectados). */
export function textHeight(dark, w, h) {
  const parent = new Int32Array(w * h).fill(-1);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!dark[i]) continue;
    parent[i] = i;
    if (x > 0 && dark[i - 1]) union(i - 1, i);
    if (y > 0 && dark[i - w]) union(i - w, i);
  }
  const top = new Map(), bot = new Map(), left = new Map(), right = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!dark[i]) continue;
    const r = find(i);
    if (!top.has(r)) { top.set(r, y); bot.set(r, y); left.set(r, x); right.set(r, x); }
    else { bot.set(r, y); if (x < left.get(r)) left.set(r, x); if (x > right.get(r)) right.set(r, x); }
  }
  const hs = [];
  for (const [r, t] of top) {
    const hh = bot.get(r) - t + 1, ww = right.get(r) - left.get(r) + 1;
    if (hh >= 4 && hh < h / 10 && ww < w / 10) hs.push(hh);
  }
  if (!hs.length) return 12;
  hs.sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)];
}

/** Marca corridas longas (linhas da grade) para apagar. */
function lineMask(dark, w, h, minH, minV) {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = -1;
    for (let x = 0; x <= w; x++) {
      const d = x < w && dark[y * w + x];
      if (d && s < 0) s = x;
      if (!d && s >= 0) { if (x - s >= minH) for (let k = s; k < x; k++) m[y * w + k] = 1; s = -1; }
    }
  }
  for (let x = 0; x < w; x++) {
    let s = -1;
    for (let y = 0; y <= h; y++) {
      const d = y < h && dark[y * w + x];
      if (d && s < 0) s = y;
      if (!d && s >= 0) { if (y - s >= minV) for (let k = s; k < y; k++) m[k * w + x] = 1; s = -1; }
    }
  }
  return m;
}

/**
 * gray: tons de cinza (0–255). Devolve uma imagem em preto e branco, sem a grade, pronta para o OCR.
 * Linhas: horizontais com mais de 1/45 da largura; verticais com mais de 1,6× a altura do texto.
 */
export function cleanTable(gray, w, h) {
  const dark = binarize(gray, w, h);
  const th = textHeight(dark, w, h);
  const m = lineMask(dark, w, h, Math.max(20, Math.round(w / 45)), Math.max(10, Math.round(th * 1.6)));
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let kill = m[i];
    if (!kill) kill = (x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w]);
    out[i] = dark[i] && !kill ? 0 : 255;
  }
  return { pixels: out, textHeight: th };
}
