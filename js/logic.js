// Regras do Ponto Foto (mesmas do app Android), sem dependências de navegador.
// Datas: "AAAA-MM-DD". Data e hora: "AAAA-MM-DDTHH:mm". Horas do dia: minutos desde 00:00.

// ---------------- datas ----------------

export const pad2 = (n) => String(n).padStart(2, '0');

export function dateOf(dt) { return dt.slice(0, 10); }
export function minutesOf(dt) { return Number(dt.slice(11, 13)) * 60 + Number(dt.slice(14, 16)); }
export function makeDT(date, minutes) { return `${date}T${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`; }
export function hm(minutes) { return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`; }

function toUTC(date) { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); }
export function addDays(date, n) {
  const t = new Date(toUTC(date) + n * 86400000);
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
}
/** 0 = segunda ... 6 = domingo */
export function weekdayIndex(date) { return (new Date(toUTC(date)).getUTCDay() + 6) % 7; }
export function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function isValidDate(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return false;
  return d <= daysInMonth(`${y}-${pad2(m)}`);
}
export function localNow() {
  const n = new Date();
  return `${n.getFullYear()}-${pad2(n.getMonth() + 1)}-${pad2(n.getDate())}T${pad2(n.getHours())}:${pad2(n.getMinutes())}`;
}

// ---------------- formatação ----------------

/** "+1:05", "-0:30", "0:00" */
export function formatMinutes(total) {
  const sign = total > 0 ? '+' : total < 0 ? '-' : '';
  const a = Math.abs(total);
  return `${sign}${Math.floor(a / 60)}:${pad2(a % 60)}`;
}
/** "7h32", "8h", "45min" */
export function formatDuration(total) {
  const a = Math.abs(total);
  const h = Math.floor(a / 60), m = a % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${pad2(m)}`;
}
/** Aceita "1:30", "-2:00", "+0:45", "2h30", "2" */
export function parseSignedHHmm(text) {
  const t = String(text || '').trim().replace(/\s/g, '');
  if (!t) return null;
  const negative = t.startsWith('-');
  const body = t.replace(/^[-+]/, '');
  const parts = body.split(/[:hH]/).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  if (!parts.every((p) => /^\d+$/.test(p))) return null;
  const h = Number(parts[0]);
  const m = parts.length > 1 ? Number(parts[1]) : 0;
  if (m > 59) return null;
  const total = h * 60 + m;
  return negative ? -total : total;
}

// ---------------- dia e banco ----------------

export const DAY_TYPES = {
  FOLGA: { label: 'Folga', countsExpected: false },
  BANCO: { label: 'Folga do banco', countsExpected: true },
  FERIAS: { label: 'Férias', countsExpected: false },
  ATESTADO: { label: 'Atestado', countsExpected: false },
  FERIADO: { label: 'Feriado', countsExpected: false },
  FALTA: { label: 'Falta', countsExpected: true },
};

export const DEFAULT_CONFIG = { weekly: [480, 480, 480, 480, 480, 0, 0], tolerance: 10, lunch: 60 };

export function expectedFor(date, config) { return weeklyOn(date, config.weekly, config.phases)[weekdayIndex(date)] || 0; }

// ---------------- redução da jornada (EC 141/2026: 42 h em 15/12/2026, 40 h estimado em 16/12/2027) ----------------
// Igual ao Android (logic/Reduction.kt). As datas são editáveis.
export const DATE_42 = '2026-12-15', DATE_40 = '2027-12-16';
export const REDUCTION_METHODS = { SAIR_CEDO: 'Sair mais cedo', ENTRAR_TARDE: 'Entrar mais tarde', ALMOCO_MAIOR: 'Almoço maior', FOLGA_DIA: 'Folga num dia' };

/** Jornada que vale na data: a etapa mais recente que já começou, senão a atual. */
export function weeklyOn(date, base, phases) {
  if (!phases || !phases.length) return base;
  let w = base;
  for (const p of [...phases].sort((a, b) => a.from.localeCompare(b.from))) if (p.from <= date) w = p.weekly;
  return w;
}

/** Nova jornada semanal [target] a partir da atual, pelo jeito da empresa. days: 0=seg..6=dom (vazio = todos os dias de trabalho). */
export function reductionPlan(current, target, method, days, punchTimes = []) {
  const out = [...current];
  let delta = current.reduce((a, b) => a + b, 0) - target;
  if (delta <= 0) return { weekly: out, times: punchTimes.length ? punchTimes : null };
  const work = [0, 1, 2, 3, 4, 5, 6].filter((d) => current[d] > 0);
  if (method === 'FOLGA_DIA') {
    const off = days.find((d) => current[d] > 0) ?? work[work.length - 1];
    delta -= out[off]; out[off] = 0;
    const rest = work.filter((d) => d !== off);
    if (rest.length && delta !== 0) {
      const each = Math.trunc(delta / rest.length);
      let extra = delta - each * rest.length;
      for (const d of rest) { out[d] = Math.max(0, out[d] - each - (extra ? Math.sign(extra) : 0)); if (extra) extra -= Math.sign(extra); }
    }
    return { weekly: out, times: null };
  }
  const tgt = days.filter((d) => current[d] > 0);
  const list = tgt.length ? tgt : work;
  const each = Math.trunc(delta / list.length);
  let extra = delta - each * list.length;
  for (const d of list) { out[d] = Math.max(0, out[d] - each - (extra > 0 ? 1 : 0)); if (extra > 0) extra--; }
  const add = (t, m) => hm(((toMin(t) + m) % 1440 + 1440) % 1440);
  let times = null;
  if (punchTimes.length) {
    if (method === 'SAIR_CEDO') times = [...punchTimes.slice(0, -1), add(punchTimes[punchTimes.length - 1], -each)];
    else if (method === 'ENTRAR_TARDE') times = [add(punchTimes[0], each), ...punchTimes.slice(1)];
    else if (method === 'ALMOCO_MAIOR' && punchTimes.length === 4) times = [punchTimes[0], punchTimes[1], add(punchTimes[2], each), punchTimes[3]];
  }
  return { weekly: out, times };
}
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Regras: saldo = trabalhado - esperado; folga/férias/atestado/feriado zeram o esperado;
 * falta cobra a jornada; dia sem registro não conta; dobro (100%) conta as horas em dobro;
 * diferença até a tolerância vira zero.
 */
export function summarize(date, dayPunches, mark, config, now = null) {
  // Entrada/saída pela ORDEM dos horários (1ª = entrada, 2ª = saída...): fotos registradas fora de ordem
  // não podem inverter as batidas e criar saldo negativo.
  const sorted = [...(dayPunches || [])].sort((a, b) => a.dateTime.localeCompare(b.dateTime));
  let worked = 0, incomplete = false, openSince = null;
  for (let i = 0; i + 1 < sorted.length; i += 2) worked += Math.max(0, minutesOf(sorted[i + 1].dateTime) - minutesOf(sorted[i].dateTime));
  if (sorted.length % 2 === 1) {
    const last = sorted[sorted.length - 1];
    if (now && dateOf(now) === date && minutesOf(now) > minutesOf(last.dateTime)) {
      worked += minutesOf(now) - minutesOf(last.dateTime);
      openSince = last.dateTime;
    } else incomplete = true;
  }
  const type = mark?.type || null;
  const holiday = !!(config.holidays && config.holidays.has(date));
  const expected = (type && !DAY_TYPES[type].countsExpected) || (holiday && !type) ? 0 : owedFor(date, config);
  const doubled = isDoubled(date, mark, config);
  const credited = doubled ? worked * 2 : worked;
  // dia com batida faltando não entra no banco até ser corrigido
  const raw = (sorted.length === 0 && !type && !(config.owed && config.owed.has(date))) || incomplete ? 0 : credited - expected;
  const tolerated = sorted.length > 0 && Math.abs(raw) <= config.tolerance ? 0 : raw;
  const balance = extraValue(tolerated, date, doubled, config);
  return {
    date, punches: sorted, mark: mark || null, dayType: type, doubled, holiday,
    workedMinutes: worked, expectedMinutes: expected, balanceMinutes: balance, incomplete, openSince,
    hasRecords: sorted.length > 0 || !!type,
  };
}

/**
 * Horário dobrado (100%): escolha manual do dia (doubleMode 'ON'/'OFF') ou automático
 * em domingos e feriados (config.autoDouble, ligado por padrão).
 */
export function isDoubled(date, mark, config) {
  if (mark?.doubleMode === 'ON') return true;
  if (mark?.doubleMode === 'OFF') return false;
  if (mark?.doubled) return true;
  if (config.autoDouble === false) return false;
  return weekdayIndex(date) === 6 || !!(config.holidays && config.holidays.has(date)) || mark?.type === 'FERIADO';
}

export function groupByDate(punches) {
  const m = {};
  for (const p of punches) (m[dateOf(p.dateTime)] ||= []).push(p);
  return m;
}

/** Banco = saldo inicial + dias depois dele e antes de [before] + ajustes depois dele (até [adjustmentsUntil]). */
export function bank(byDate, marks, config, adjustments, checkpoint, before, adjustmentsUntil = null) {
  const cp = checkpoint && checkpoint.date < before ? checkpoint : null;
  const dates = new Set([...Object.keys(byDate), ...Object.keys(marks), ...(config.owed || [])]);
  let days = 0;
  for (const d of dates) {
    if (d < before && (!cp || d > cp.date)) days += summarize(d, byDate[d], marks[d], config).balanceMinutes;
  }
  let adj = 0;
  for (const a of adjustments) {
    if ((!cp || a.referenceDate > cp.date) && (!adjustmentsUntil || a.referenceDate <= adjustmentsUntil)) adj += a.minutesDelta;
  }
  return (cp ? cp.minutes : 0) + days + adj;
}

export function monthDays(ym, byDate, marks, config, now) {
  const out = [];
  for (let d = 1; d <= daysInMonth(ym); d++) {
    const date = `${ym}-${pad2(d)}`;
    out.push(summarize(date, byDate[date], marks[date], config, now));
  }
  return out;
}

export function stats(days, today) {
  const closed = days.filter((d) => d.date < today);
  const daysWorked = days.filter((d) => d.workedMinutes > 0).length;
  const worked = days.reduce((s, d) => s + d.workedMinutes, 0);
  return {
    workedMinutes: worked,
    balanceMinutes: closed.reduce((s, d) => s + d.balanceMinutes, 0),
    extraMinutes: closed.reduce((s, d) => s + Math.max(0, d.balanceMinutes), 0),
    owedMinutes: closed.reduce((s, d) => s + Math.max(0, -d.balanceMinutes), 0),
    daysWorked,
    averagePerDay: daysWorked ? Math.floor(worked / daysWorked) : 0,
  };
}

/** Tipo de uma batida nova: pela posição no dia (quantidade par = entrada). */
export function suggestType(dayPunches) {
  return (dayPunches || []).length % 2 === 0 ? 'ENTRADA' : 'SAIDA';
}

/** Regrava entrada/saída de todas as batidas pela ordem dos horários de cada dia. Devolve quantas mudaram. */
export function normalizeTypes(punches) {
  let changed = 0;
  const by = groupByDate(punches);
  for (const day of Object.values(by)) {
    day.sort((a, b) => a.dateTime.localeCompare(b.dateTime)).forEach((p, i) => {
      const t = i % 2 === 0 ? 'ENTRADA' : 'SAIDA';
      if (p.type !== t) { p.type = t; changed++; }
    });
  }
  return changed;
}

// ---------------- metas e previsão ----------------

export function workDays(from, to, config, marks) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const type = marks[d]?.type;
    const off = (type && !DAY_TYPES[type].countsExpected) || (config.holidays && config.holidays.has(d));
    if (expectedFor(d, config) > 0 && !off) n++;
  }
  return n;
}

export function plan(goal, bankUntilYesterday, today, config, marks) {
  const missing = goal.targetMinutes - bankUntilYesterday;
  const days = workDays(today, goal.deadline, config, marks);
  const expired = today > goal.deadline;
  const perDay = missing <= 0 ? 0 : days === 0 ? missing : Math.ceil(missing / days);
  const span = goal.targetMinutes - goal.startMinutes;
  const progress = span === 0 ? 1 : Math.min(1, Math.max(0, (bankUntilYesterday - goal.startMinutes) / span));
  return { missingMinutes: missing, workDaysLeft: days, extraPerDay: perDay, progress, reached: missing <= 0, expired: expired && missing > 0 };
}

export function forecast(s, config, extraGoal, now) {
  const expected = s.expectedMinutes;
  const p = s.punches;
  if (!p.length) return null;
  if (expected === 0 && extraGoal === 0) return null;
  const remJ = expected - s.workedMinutes;
  const remG = expected + extraGoal - s.workedMinutes;
  const nowM = minutesOf(now);
  if (s.openSince) {
    const lunchPending = p.length === 1 && expected > 360 && config.lunch > 0;
    const add = lunchPending ? config.lunch : 0;
    return {
      forJourney: remJ > 0 ? nowM + remJ + add : null,
      forGoal: extraGoal > 0 && remG > 0 ? nowM + remG + add : null,
      journeyDone: remJ <= 0, includesLunch: lunchPending, returnAt: null,
    };
  }
  const lastOut = minutesOf(p[p.length - 1].dateTime);
  const back = Math.max(lastOut + config.lunch, nowM);
  return {
    forJourney: remJ > 0 ? back + remJ : null,
    forGoal: extraGoal > 0 && remG > 0 ? back + remG : null,
    journeyDone: remJ <= 0, includesLunch: false,
    returnAt: remJ > 0 || (extraGoal > 0 && remG > 0) ? back : null,
  };
}

// ---------------- leitor do comprovante (REP e apps) ----------------
// Sem lookbehind nas regex: iPhones com iOS antigo não aceitam e o app inteiro pararia.

const NUM = '[0-9OILSB]';
const STOPS_COMPANY = 'L[O0]CAL|NREP|M[O0]DEL[O0]|CNPJ|CEI|CAEPF|CN[O0]|N[O0]ME|CPF|ENDERE';
const STOPS_NAME = 'CPF|PIS|NIS|NSR|DATA|H[O0]RA|MATR|CTPS';
const companyRx = new RegExp(`(?:R\\s*S\\s*[O0]\\s*C\\s*[I1L]\\s*A\\s*L|RAZ[AÃ]O\\s*S[O0]CIAL|EMPREGAD[O0]R)\\s*[:;]?\\s*(.*?)\\s*(?:${STOPS_COMPANY})\\s*[:;]`);
const nameRx = new RegExp(`(?:^|[^A-Z])(?:N[O0]ME\\s*[:;]?|(?:TRABALHAD[O0]R|C[O0]LAB[O0]RAD[O0]R|FUNCI[O0]N[AÁ]RI[O0])\\s*[:;])\\s*(.*?)\\s*(?:${STOPS_NAME})\\s*[:;]`);
const nsrRx = new RegExp(`NSR\\s*[:;]?\\s*(${NUM}{3,12})`);
const labeledDateRx = new RegExp(`(?:DATA|DIA|\\bDT)\\s*(?:D[OA]\\s*REGISTR[O0]|D[AE]\\s*MARCA[CÇ][AÃ][O0])?\\s*[:;]?\\s*(${NUM}{1,2})\\s*[/\\-.]\\s*(${NUM}{1,2})\\s*[/\\-.]\\s*(${NUM}{2,4})`);
const labeledTimeRx = new RegExp(`(?:H\\s*[O0]\\s*R\\s*A(?!\\s*S\\b)|\\bHR\\b|H[O0]R[AÁ]RI[O0]\\s*(?=D[OA]\\s*REGISTR|D[AE]\\s*MARCA))\\s*(?:D[OA]\\s*REGISTR[O0]|D[AE]\\s*MARCA[CÇ][AÃ][O0])?\\s*[:;]?\\s*(${NUM}{1,2})\\s*[:.;H]\\s*(${NUM}{2})`);

const dmyRx = /(\d{1,2})\s?[/\-.]\s?(\d{1,2})\s?[/\-.]\s?(\d{4}|\d{2})(?!\d)/g;
const ymdRx = /(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})(?!\d)/g;
const dmRx = /(\d{1,2})\/(\d{1,2})(?![\d/])/g;
const timeRx = /([01]?\d|2[0-3])\s?(?::|\s?H\s?)\s?([0-5]\d)(?:\s?:\s?[0-5]\d)?(?:\s?(AM|PM|A\.M\.|P\.M\.))?(?:\s?MIN)?(?![\d,])/g;
const MONTH = '(JAN(?:EIRO|UARY)?|FEV(?:EREIRO)?|FEB(?:RUARY)?|MAR(?:[CÇ]O|CH)?|ABR(?:IL)?|APR(?:IL)?|MAI[O0]?|MAY|JUN(?:H[O0]|E)?|JUL(?:H[O0]|Y)?|AG[O0](?:ST[O0])?|AUG(?:UST)?|SET(?:EMBR[O0])?|SEP(?:TEMBER)?|[O0]UT(?:UBR[O0])?|[O0]CT(?:[O0]BER)?|N[O0]V(?:EMBR[O0]|EMBER)?|DEZ(?:EMBR[O0])?|DEC(?:EMBER)?)(?![A-Z])';
const monthWordRx = new RegExp(`(\\d{1,2})\\s*(?:DE\\s+)?[/\\-.]?\\s*${MONTH}\\.?\\s*(?:DE\\s+)?[/\\-.,]?\\s*(\\d{4}|\\d{2})?(?![\\d:H])`, 'g');
const monthFirstRx = new RegExp(`${MONTH}\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})(?!\\d)`, 'g');
const MONTHS = { JAN: 1, FEV: 2, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAI: 5, MAY: 5, JUN: 6, JUL: 7, AGO: 8, AUG: 8, SET: 9, SEP: 9, OUT: 10, OCT: 10, NOV: 11, DEZ: 12, DEC: 12 };
const monthOf = (w) => MONTHS[w.replace(/0/g, 'O').slice(0, 3)] || null;

const TIME_GOOD = /(H[O0]RA(?!S)|\bHR\b|H[O0]R[AÁ]RI[O0]\s*(?:D[OA]\s*(?:REGISTR|MARCA|PONT))|\b[AÀ]S\b|(?:^|\s)ÀS\s|REGISTRAD|MARCAD|BATID|MARCA[CÇ][AÃ][O0]|REGISTR[O0]|ENTRADA|SA[IÍ]DA|PONT[O0]\s*(?:REGISTRAD|BATID))/;
const TIME_BAD = /(JORNADA|ESCALA|TURN[O0]|EXPEDIENTE|INTERVAL|CARGA|PREVIST|IMPRESS|EMISS|EMITID|GERAD[O0]|VALIDADE|ATUALIZAD|SINCRONIZ|H[O0]RAS\b|SALD[O0]|BANC[O0]|TOTAL|EXTRA|ATRAS)/;
const DATE_GOOD = /(DATA|\bDIA\b|\bDT\b|REGISTRAD|MARCAD|\bEM\b)/;
const DATE_BAD = /(NASC|ADMISS|EMISS|IMPRESS|VALIDADE|VENC|PER[IÍ]OD|COMPET|GERAD[O0]|ATUALIZAD|DESDE)/;
const RANGE_AFTER = /^\s*(-|[AÀ]S|ATÉ|ATE|A)\s*\d{1,2}\s?[:H]\s?\d{2}/;
const RANGE_BEFORE = /\d{1,2}\s?[:H]\s?\d{2}\s*(-|[AÀ]S|ATÉ|ATE|A)\s*$/;

const fixDigits = (s) => s.replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
const isDigit = (c) => c >= '0' && c <= '9';

/** Junta as linhas: em papel de largura fixa, linha "cheia" foi quebrada pelo papel (pode cortar palavra) -> cola sem espaço. */
export function joinLines(raw) {
  const lines = String(raw || '').toUpperCase().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return '';
  const max = Math.max(...lines.map((l) => l.length));
  const fixed = max >= 24 && lines.filter((l) => l.length >= max * 0.9).length >= 3;
  let out = '';
  lines.forEach((l, i) => { out += l; if (i < lines.length - 1 && (!fixed || l.length < max * 0.9)) out += ' '; });
  return out;
}

function clean(s) {
  const c = s.replace(/\s+/g, ' ').replace(/^[\s:;.,-]+|[\s:;.,-]+$/g, '');
  return c || null;
}

function buildDate(d, m, y) {
  const year = String(y).length === 2 ? 2000 + Number(y) : Number(y);
  if (year < 2000 || year > 2100) return null;
  return isValidDate(year, Number(m), Number(d)) ? `${year}-${pad2(Number(m))}-${pad2(Number(d))}` : null;
}
function buildTime(h, m) {
  const H = Number(h), M = Number(m);
  return H >= 0 && H < 24 && M >= 0 && M < 60 ? H * 60 + M : null;
}
function yearless(d, m, today) {
  const y = Number(today.slice(0, 4));
  let iso = buildDate(String(d), String(m), String(y));
  if (!iso) return null;
  if (iso > addDaysIso(today, 2)) iso = buildDate(String(d), String(m), String(y - 1));
  return iso;
}
function addDaysIso(iso, n) {
  const dt = new Date(iso + 'T12:00:00'); dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}
function* matches(rx, text, prevForbidden) {
  rx.lastIndex = 0; let m;
  while ((m = rx.exec(text))) {
    const prev = text[m.index - 1] || '', prev2 = text[m.index - 2] || '';
    if (prevForbidden(prev, prev2)) { rx.lastIndex = m.index + 1; continue; }
    yield m;
  }
}

/** Interpreta o texto do comprovante: data, hora (minutos), NSR — e nome/empresa só para conferência (não são salvos). */
export function parseReceipt(rawText, today = null) {
  // "30/1 1/2026": os dois "1" finos da impressora térmica às vezes saem separados.
  const text = joinLines(rawText).replace(/(\d{1,2}\s?\/\s?\d)\s(\d\s?\/\s?\d{2,4})/g, '$1$2');
  if (!text) return {};
  const now = today || (() => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; })();
  const lines = String(rawText).toUpperCase().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sb = lines[0] && lines[0].length <= 18 && !/\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}/.test(lines[0]) ? lines[0] : null;

  let m, labeledDate = null, labeledTime = null;
  if ((m = labeledDateRx.exec(text))) labeledDate = buildDate(fixDigits(m[1]), fixDigits(m[2]), fixDigits(m[3]));
  if ((m = labeledTimeRx.exec(text))) labeledTime = buildTime(fixDigits(m[1]), fixDigits(m[2]));

  const dates = [];
  const addDate = (date, start, end, hasYear) => {
    if (!date) return;
    const before = text.slice(Math.max(0, start - 28), start);
    let score = hasYear ? 1 : 0.4;
    const good = DATE_GOOD.test(before);
    if (good) score += 2;
    if (DATE_BAD.test(before)) score -= 3;
    if (date > addDaysIso(now, 2)) score -= 2;
    dates.push({ date, start, end, score, labeled: good, hasYear });
  };
  for (const x of matches(dmyRx, text, (p) => isDigit(p))) addDate(buildDate(x[1], x[2], x[3]), x.index, x.index + x[0].length, true);
  for (const x of matches(ymdRx, text, (p) => isDigit(p))) addDate(buildDate(x[3], x[2], x[1]), x.index, x.index + x[0].length, true);
  for (const x of matches(monthFirstRx, text, () => false)) { const mo = monthOf(x[1]); if (mo) addDate(buildDate(x[2], String(mo), x[3]), x.index, x.index + x[0].length, true); }
  for (const x of matches(monthWordRx, text, (p) => isDigit(p))) {
    const mo = monthOf(x[2]); if (!mo) continue;
    if (x[3]) addDate(buildDate(x[1], String(mo), x[3]), x.index, x.index + x[0].length, true);
    else addDate(yearless(Number(x[1]), mo, now), x.index, x.index + x[0].length, false);
  }
  if (!dates.some((d) => d.hasYear)) {
    for (const x of matches(dmRx, text, (p) => isDigit(p) || p === '/' || p === '.' || p === '-')) addDate(yearless(Number(x[1]), Number(x[2]), now), x.index, x.index + x[0].length, false);
  }

  const times = [];
  for (const x of matches(timeRx, text, (p, p2) => isDigit(p) || ((p === ':' || p === '.' || p === ',') && isDigit(p2)))) {
    let h = Number(x[1]); const mi = Number(x[2]); const ap = x[3] || '';
    if (ap.startsWith('P') && h < 12) h += 12;
    if (ap.startsWith('A') && h === 12) h = 0;
    const t = buildTime(h, mi); if (t === null) continue;
    const start = x.index, end = x.index + x[0].length;
    const before = text.slice(Math.max(0, start - 24), start), after = text.slice(end, end + 14);
    let score = 1; const good = TIME_GOOD.test(before);
    if (good) score += 3;
    if (TIME_BAD.test(before)) score -= 3;
    if (RANGE_AFTER.test(after)) score -= 2;
    if (RANGE_BEFORE.test(before)) score -= 2;
    if (sb && start < sb.length + 1) score -= 2;
    times.push({ time: t, start, end, score, labeled: good });
  }
  for (const t of times) {
    if (dates.some((d) => (t.start - d.end >= 0 && t.start - d.end <= 16) || (d.start - t.end >= 0 && d.start - t.end <= 16))) { t.score += 2.5; t.labeled = true; }
  }
  const best = (arr) => arr.reduce((a, b) => (!a || b.score > a.score || (b.score === a.score && b.start < a.start) ? b : a), null);
  const bt = best(times), bd = best(dates);
  const time = labeledTime ?? (bt ? bt.time : null);
  const date = labeledDate ?? (bd ? bd.date : null);
  return {
    company: (m = companyRx.exec(text)) ? clean(m[1]) : null,
    employeeName: (m = nameRx.exec(text)) ? clean(m[1]) : null,
    date, time,
    dateLabeled: labeledDate !== null || !!(bd && bd.labeled),
    timeLabeled: labeledTime !== null || times.some((t) => t.time === time && t.labeled),
    nsr: (m = nsrRx.exec(text)) ? fixDigits(m[1]) : null,
  };
}

// ---------------- dados pessoais (para tarjar a foto) ----------------

const SENSITIVE_LABEL = /(CPF|\bPIS|PASEP|\bNIS\b|CTPS|MATR[IÍ]C|N[O0]ME|RS[O0]CIAL|RAZ[AÃ][O0]|EMPREGAD[O0]R|EMPRESA|CNPJ|\bCEI\b|CAEPF|\bCN[O0]\b|L[O0]CAL\b|ENDERE[CÇ]|\bRUA\b|\bAV\b|AVENIDA|BAIRR[O0]|\bCEP\b|TRABALHAD[O0]R\s*:|C[O0]LAB[O0]RAD[O0]R|FUNCI[O0]N[AÁ]RI[O0]|\bRG\b|E-?MAIL|TELEF|CELULAR|@)/;
const SENSITIVE_NUMBER = /\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{5}\.?\d{2}-?\d/;
const COMMON_WORDS = new Set(['LTDA', 'EIRELI', 'COMERCIO', 'INDUSTRIA', 'SERVICOS', 'DOS', 'DAS', 'COM', 'EPP']);
const plainWords = (s) => String(s).toUpperCase().normalize('NFD').replace(/\p{Mn}+/gu, '').split(/[^A-Z0-9]+/);

export function personalWords(r) {
  return new Set([r.employeeName, r.company].filter(Boolean).flatMap(plainWords).filter((w) => w.length >= 3 && !COMMON_WORDS.has(w)));
}
export function isSensitiveLine(line, words) {
  const up = String(line).toUpperCase();
  if (SENSITIVE_LABEL.test(up) || SENSITIVE_NUMBER.test(up)) return true;
  if (!words || !words.size) return false;
  return plainWords(up).some((w) => w.length >= 3 && words.has(w));
}
export function isBareLabel(line) {
  const up = String(line).toUpperCase().trim();
  return up.length <= 22 && up.endsWith(':') && SENSITIVE_LABEL.test(up);
}
/** Só o primeiro nome é guardado. */
export function firstName(full) {
  const t = String(full || '').trim().split(/\s+/)[0] || '';
  return t.length >= 2 ? t[0].toUpperCase() + t.slice(1).toLowerCase() : '';
}

function normName(s) {
  return s.toUpperCase().normalize('NFD').replace(/\p{Mn}+/gu, '').replace(/0/g, 'O').replace(/[^A-Z]/g, '');
}
export function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
export function sameName(a, b) {
  if (!a || !b) return true;
  const x = normName(a), y = normName(b);
  if (x === y || x.includes(y) || y.includes(x) || editDistance(x, y) <= 2) return true;
  const fa = plainWords(a).find(Boolean)?.replace(/0/g, 'O'), fb = plainWords(b).find(Boolean)?.replace(/0/g, 'O');
  if (!fa || !fb) return true;
  return fa === fb || (fa.length >= 4 && editDistance(fa, fb) <= 1);
}

/** Escolhe o valor mais votado. items: [{value, weight}] */
export function vote(items) {
  const acc = new Map();
  for (const { value, weight } of items) if (value !== null && value !== undefined) acc.set(value, (acc.get(value) || 0) + weight);
  let best = null, bw = -1;
  for (const [v, w] of acc) if (w > bw) { best = v; bw = w; }
  return best;
}

// ---------------- espelho de ponto ----------------

const WEEKDAYS = ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'];
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{Mn}+/gu, '');
const fuzzyEq = (a, b) => a === b || (Math.abs(a.length - b.length) <= 2 && editDistance(a, b) <= (b.length >= 6 ? 2 : 1));
const digitsLoose = (s) => s.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
const dateTokRx = /^([0-9OIlS]{1,2})[/.\-]([0-9OIlS]{1,2})[/.\-]([0-9OIlS]{4})(.*)$/;
const timeTokRx = /^([0-9OIlSB]{1,2})[:.;,]([0-9OIlSB]{2})([OIP0Q]?)$/;
const suffixRx = /^[OIP0Q]$/;
const bankValRx = /^[-–—~]?\d{1,4}[,.]\d{2}$/;
const cx = (w) => (w.left + w.right) / 2;
const cy = (w) => (w.top + w.bottom) / 2;
const hgt = (w) => w.bottom - w.top;

function isWeekday(text) {
  const t = norm(text).replace(/^[.,\s]+|[.,\s]+$/g, '');
  if (t.length < 4) return false;
  return WEEKDAYS.some((wd) => fuzzyEq(t.slice(0, wd.length), wd));
}
function parseDateTok(text) {
  const m = dateTokRx.exec(text.trim());
  if (!m) return null;
  const y = Number(digitsLoose(m[3])), mo = Number(digitsLoose(m[2])), d = Number(digitsLoose(m[1]));
  if (!isValidDate(y, mo, d)) return null;
  return { date: `${y}-${pad2(mo)}-${pad2(d)}`, rest: m[4] };
}

function parseEspelhoPage(words) {
  if (!words.length) return [];
  const dated = [];
  for (const w of words) { const p = parseDateTok(w.text); if (p) dated.push({ w, date: p.date, rest: p.rest }); }
  if (!dated.length) return [];
  const hasWeekday = (a) => {
    if (isWeekday(a.rest)) return true;
    const next = words.filter((o) => o !== a.w && o.left >= a.w.right - hgt(a.w) && Math.abs(cy(o) - cy(a.w)) < hgt(a.w) * 0.8)
      .sort((x, y) => x.left - y.left)[0];
    return !!next && isWeekday(next.text);
  };
  const withWd = dated.filter(hasWeekday);
  if (!withWd.length) return [];
  const xs = withWd.map((a) => cx(a.w)).sort((a, b) => a - b);
  const colX = xs[Math.floor(xs.length / 2)];
  const tol = (withWd.reduce((s, a) => s + (a.w.right - a.w.left), 0) / withWd.length) * 0.6;
  const seen = new Set();
  const anchors = dated.filter((a) => Math.abs(cx(a.w) - colX) < tol)
    .filter((a) => (seen.has(a.date) ? false : (seen.add(a.date), true)))
    .sort((a, b) => cy(a.w) - cy(b.w));

  const gaps = anchors.slice(1).map((a, i) => cy(a.w) - cy(anchors[i].w)).filter((g) => g > 0).sort((a, b) => a - b);
  const hs = words.map(hgt).sort((a, b) => a - b);
  const medH = hs[Math.floor(hs.length / 2)];
  const rowH = Math.max(gaps.length ? gaps[Math.floor(gaps.length / 2)] : medH * 2, medH * 1.1);

  const anchorWords = new Set(anchors.map((a) => a.w));
  const minLeft = Math.min(...anchors.map((a) => a.w.left)) - rowH;
  const cands = words.filter((w) => !anchorWords.has(w) && cx(w) > minLeft);

  // inclinação da foto
  const samples = [];
  for (const a of anchors) {
    let predY = cy(a.w), lastX = cx(a.w);
    for (const w of cands.filter((w) => cx(w) > a.w.right).sort((x, y) => cx(x) - cx(y))) {
      if (Math.abs(cy(w) - predY) < rowH * 0.35 && cx(w) - lastX < rowH * 12) {
        predY = predY * 0.5 + cy(w) * 0.5; lastX = cx(w);
        const dx = cx(w) - cx(a.w);
        if (dx > rowH * 6) samples.push((cy(w) - cy(a.w)) / dx);
      }
    }
  }
  samples.sort((a, b) => a - b);
  const slope = samples.length ? Math.max(-0.15, Math.min(0.15, samples[Math.floor(samples.length / 2)])) : 0;

  const rows = new Map(anchors.map((a) => [a, []]));
  for (const w of cands) {
    let best = null, bd = Infinity;
    for (const a of anchors) {
      if (cx(w) < a.w.left) continue;
      const d = Math.abs(cy(w) - (cy(a.w) + slope * (cx(w) - cx(a.w))));
      if (d < bd) { bd = d; best = a; }
    }
    if (best && bd < rowH * 0.48) rows.get(best).push(w);
  }

  const abono = words.find((w) => fuzzyEq(norm(w.text).replace(/\.+$/, ''), 'abono'));
  const boundaryX = abono ? abono.left : null;
  const tableLeft = Math.min(...anchors.map((a) => a.w.left));
  const allRow = [...rows.values()].flat();
  const tableRight = allRow.length ? Math.max(...allRow.map((w) => w.right)) : tableLeft;

  return anchors.map((a) => {
    const row = rows.get(a).sort((x, y) => cx(x) - cx(y));
    const marks = [], totals = [];
    const used = new Set();
    for (let i = 0; i < row.length; i++) {
      const w = row[i];
      const m = timeTokRx.exec(w.text.trim().toUpperCase());
      if (!m) continue;
      used.add(w);
      const t = buildTime(digitsLoose(m[1]), digitsLoose(m[2]));
      let suffix = !!m[3];
      if (!suffix) {
        const nx = row[i + 1];
        if (nx && suffixRx.test(nx.text.trim().toUpperCase()) && nx.left - w.right < hgt(w) * 2) { suffix = true; used.add(nx); i++; }
      }
      const beforeAbono = boundaryX !== null ? cx(w) < boundaryX - hgt(w) * 0.5
        : (cx(w) - tableLeft) / Math.max(1, tableRight - tableLeft) < 0.565;
      if (t === null) continue;
      if (suffix || beforeAbono) marks.push(t); else totals.push(t);
    }
    const text = row.map((w) => norm(w.text)).join(' ');
    const absent = /aus[eo]nte/.test(text);
    const atestado = text.includes('atestado');
    const note = atestado ? 'Atestado médico' : text.includes('compensado') ? 'Compensado'
      : (text.includes('d.s.r') || text.includes('dsr')) ? 'D.S.R.' : absent ? 'Ausente' : null;
    // Observação livre (ex.: "DIA DE FINADOS", "CONSCIENCIA NEGRA"): nome de feriado da empresa.
    const obs = row.filter((w) => !used.has(w) && /[a-zà-ú]{2,}/i.test(w.text) && !isWeekday(w.text) && !/^\*+$/.test(w.text))
      .map((w) => w.text.replace(/[*|[\]{}]/g, '').trim()).filter((t) => t.length >= 2);
    const obsText = obs.join(' ');
    const holiday = !note && obs.some((t) => t.length >= 3) && obsText.replace(/[^a-zà-ú]/gi, '').length >= 5
      ? obsText.toUpperCase().slice(0, 40) : null;
    const uniq = [...new Set(marks)].sort((x, y) => x - y);
    return { date: a.date, marks: uniq, absent, atestado, note, holiday, totals, ...checkDay(uniq, totals) };
  });
}

/** Minutos trabalhados pelas marcações (pares entrada/saída). */
function workedOf(marks) {
  let w = 0;
  for (let i = 0; i + 1 < marks.length; i += 2) w += ((marks[i + 1] - marks[i]) + 1440) % 1440;
  return w;
}

// Dígitos que o OCR troca entre si (para tentar corrigir pelo total do dia).
const CONFUSE = { 0: '68', 1: '7', 2: '7', 3: '8', 4: '9', 5: '6', 6: '058', 7: '12', 8: '0369', 9: '48' };

/**
 * Confere o dia pelos totais da própria linha (Jornada, H.E.): se algum total bate com as marcações, o dia está certo.
 * Se não bate, tenta trocar um dígito confundível de uma marcação; só corrige quando há exatamente uma troca que bate.
 */
export function checkDay(marks, totals) {
  if (marks.length < 2 || marks.length % 2 || !totals.length) return { verified: null };
  if (totals.includes(workedOf(marks))) return { verified: true };
  const found = [];
  marks.forEach((t, i) => {
    const s = pad2(Math.floor(t / 60)) + pad2(t % 60);
    for (let k = 0; k < 4; k++) for (const c of CONFUSE[s[k]] || '') {
      const n = s.slice(0, k) + c + s.slice(k + 1);
      const h = Number(n.slice(0, 2)), m = Number(n.slice(2));
      if (h > 23 || m > 59) continue;
      const alt = [...marks]; alt[i] = h * 60 + m;
      if (alt.some((x, j) => j && x <= alt[j - 1])) continue;
      if (totals.includes(workedOf(alt))) found.push(alt);
    }
  });
  if (found.length === 1) return { verified: true, fixed: true, marksRead: marks, marksFix: found[0] };
  return { verified: false };
}

function bankNumber(t) {
  const neg = /^[-–—~]/.test(t);
  const [h, m] = t.replace(/^[-–—~]/, '').split(/[,.]/).map(Number);
  if (!(m <= 59)) return null;
  return (neg ? -1 : 1) * (h * 60 + m);
}

/** Valor do quadro "Banco de Horas" abaixo de um título (Saldo Anterior, Débito, Crédito, Saldo Atual). */
function findBankField(words, key, withSaldo) {
  const cands = words.filter((w) => fuzzyEq(norm(w.text).replace(/[.:]+$/, ''), key)).filter((at) => {
    const next = words.filter((o) => o.left > at.right - 2 && Math.abs(cy(o) - cy(at)) < hgt(at) * 0.8).sort((a, b) => a.left - b.left)[0];
    return !next || !norm(next.text).startsWith('valor');
  });
  for (const at of cands) {
    const saldo = withSaldo ? words.filter((w) => fuzzyEq(norm(w.text), 'saldo') && w.right <= at.left + 4 && Math.abs(cy(w) - cy(at)) < hgt(at))
      .sort((a, b) => b.right - a.right)[0] : null;
    if (withSaldo && !saldo) continue;
    const centerX = ((saldo ? saldo.left : at.left) + at.right) / 2;
    const vals = words.filter((w) => bankValRx.test(w.text.trim()) && cy(w) > at.bottom - 2 && cy(w) < at.bottom + hgt(at) * 5)
      .sort((a, b) => Math.abs(cx(a) - centerX) - Math.abs(cx(b) - centerX));
    const value = vals[0];
    if (!value || Math.abs(cx(value) - centerX) > (at.right - at.left) * 4 + hgt(at) * 6) continue;
    let t = value.text.trim();
    // sinal de menos lido separado ("-" "83,53")
    const dash = words.find((w) => /^[-–—~]$/.test(w.text.trim()) && w.right <= value.left + 2 && value.left - w.right < hgt(value) * 1.5 && Math.abs(cy(w) - cy(value)) < hgt(value) * 0.7);
    if (dash && !/^[-–—~]/.test(t)) t = '-' + t;
    const n = bankNumber(t);
    if (n !== null) return n;
  }
  return null;
}

function findBank(words) {
  const current = findBankField(words, 'atual', true);
  if (current === null) return null;
  return {
    previous: findBankField(words, 'anterior', true),
    debit: findBankField(words, 'debito', false),
    credit: findBankField(words, 'credito', false),
    current,
  };
}

/** Data de emissão do espelho ("Emissão: 26/11/2026"): dias a partir dela ainda não estavam fechados. */
function findIssued(words) {
  const em = words.find((w) => norm(w.text).replace(/[^a-z]/g, '').startsWith('emiss'));
  if (!em) return null;
  const glued = parseDateTok(em.text.replace(/^[^0-9]*/, ''));
  if (glued) return glued.date;
  const next = words.filter((w) => w !== em && w.left >= em.left && Math.abs(cy(w) - cy(em)) < hgt(em) * 0.8).sort((a, b) => a.left - b.left)
    .map((w) => parseDateTok(w.text)).find(Boolean);
  return next ? next.date : null;
}

/** pages: lista de páginas, cada uma lista de {text,left,top,right,bottom}. today: 'AAAA-MM-DD' (opcional). */
export function parseEspelho(pages, today = null) {
  const byDate = new Map();
  for (const page of pages) for (const d of parseEspelhoPage(page)) {
    const prev = byDate.get(d.date);
    if (!prev || d.marks.length > prev.marks.length || (d.verified && !prev.verified && d.marks.length === prev.marks.length)) byDate.set(d.date, d);
  }
  let issued = null, bank = null;
  for (const p of pages) { issued = issued || findIssued(p); bank = bank || findBank(p); }
  const limit = [issued, today].filter(Boolean).sort()[0] || null;
  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d) => {
    let x = d.fixed ? { ...d, marks: d.marksFix } : d;
    // "Ausente" no dia da emissão ou depois: o dia ainda não tinha acontecido (não é falta).
    if (limit && x.date >= limit && x.absent && !x.marks.length) x = { ...x, absent: false, note: 'Ainda não fechado', future: true };
    return x;
  });
  const companyBank = bank ? bank.current : null;
  return { days, companyBank, bank, issued, start: days[0]?.date || null, end: days[days.length - 1]?.date || null };
}

/** Qual saldo da empresa usar como ponto de partida. Mês não fechado (débito e crédito zerados): o saldo anterior, antes do 1º dia. */
export function companyCheckpoint(esp) {
  const b = esp.bank;
  if (!b || !esp.start) return null;
  const open = b.previous !== null && (b.debit === 0 || b.debit === null) && (b.credit === 0 || b.credit === null) && b.previous === b.current;
  if (open) return { date: addDays(esp.start, -1), minutes: b.previous, open: true };
  return { date: esp.end, minutes: b.current, open: false };
}

/**
 * Pareia as marcações do espelho com as do app na ordem do dia (alinhamento ótimo, não "o mais perto primeiro"):
 * cada horário do espelho fica com no máximo um do app, sem cruzar a ordem. Diferença acima de 90 min não é o mesmo ponto.
 */
export function alignDay(esp, app, maxDiff = 90) {
  const n = esp.length, m = app.length, SKIP = maxDiff + 1;
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (!i && !j) continue;
    let best = Infinity;
    if (i) best = cost[i - 1][j] + SKIP;
    if (j) best = Math.min(best, cost[i][j - 1] + SKIP);
    if (i && j) { const d = Math.abs(esp[i - 1] - app[j - 1]); if (d <= maxDiff) best = Math.min(best, cost[i - 1][j - 1] + d); }
    cost[i][j] = best;
  }
  const pairs = [];
  let i = n, j = m;
  while (i || j) {
    if (i && j) { const d = Math.abs(esp[i - 1] - app[j - 1]); if (d <= maxDiff && cost[i][j] === cost[i - 1][j - 1] + d) { pairs.push([i - 1, j - 1]); i--; j--; continue; } }
    if (i && cost[i][j] === cost[i - 1][j] + SKIP) { pairs.push([i - 1, null]); i--; } else { pairs.push([null, j - 1]); j--; }
  }
  return pairs.reverse();
}

/**
 * Compara um dia do espelho com as marcações do app. O espelho é a referência: o que for aplicado deixa o dia
 * do app igual ao da empresa. Batida que só existe no app vem marcada para excluir (senão inverte entrada/saída),
 * a não ser que tenha vindo de um comprovante (aí é prova sua: leve ao RH).
 */
export function compareDay(day, app, mark) {
  const issues = [];
  const expType = (i) => (i % 2 === 0 ? 'ENTRADA' : 'SAIDA');
  if (day.future) return issues;
  const appSorted = [...app].sort((a, b) => a.dateTime.localeCompare(b.dateTime));
  const pairs = alignDay(day.marks, appSorted.map((p) => minutesOf(p.dateTime)));
  const replace = day.marks.length > 0 && day.marks.length % 2 === 0;
  for (const [ei, ai] of pairs) {
    if (ei !== null && ai !== null) {
      const p = appSorted[ai], t = day.marks[ei];
      if (minutesOf(p.dateTime) !== t || (day.marks.length % 2 === 0 && p.type !== expType(ei)))
        issues.push({ kind: 'different', date: day.date, punch: p, time: t, type: expType(ei), selected: true });
    } else if (ei !== null) issues.push({ kind: 'missing', date: day.date, time: day.marks[ei], type: expType(ei), selected: true });
    else { const p = appSorted[ai]; issues.push({ kind: 'onlyInApp', date: day.date, punch: p, selected: replace && p.source !== 'PHOTO' }); }
  }
  if (day.marks.length % 2 === 1) issues.push({ kind: 'odd', date: day.date, count: day.marks.length, selected: false, info: true });
  if (day.verified === false) issues.push({ kind: 'unsure', date: day.date, selected: false, info: true });
  if (day.atestado && mark?.type !== 'ATESTADO') issues.push({ kind: 'mark', date: day.date, type: 'ATESTADO', selected: true });
  else if (day.absent && !day.atestado && !day.marks.length && !app.length && !mark?.type) issues.push({ kind: 'mark', date: day.date, type: 'FALTA', selected: false });
  else if (day.holiday && !day.marks.length && !app.length && !mark?.type) issues.push({ kind: 'mark', date: day.date, type: 'FERIADO', selected: true, name: day.holiday });
  const key = (x) => (x.kind === 'missing' || x.kind === 'different' ? x.time : x.kind === 'onlyInApp' ? minutesOf(x.punch.dateTime) : 9999);
  return issues.sort((a, b) => key(a) - key(b));
}

export function compareEspelho(esp, byDate, marks) {
  return esp.days.map((d) => {
    const app = [...(byDate[d.date] || [])].sort((a, b) => a.dateTime.localeCompare(b.dateTime));
    return { date: d.date, espelho: d, app, issues: compareDay(d, app, marks[d.date]) };
  });
}

// ---------------- assistente de leitura (aprende o modelo de comprovante do usuário) ----------------
// Guarda só posições (relativas à área do texto) e rótulos genéricos ("HORA", "ÀS"). Nunca texto do comprovante.

/** Horários de um trecho (uma linha da foto). */
export function timesIn(line) {
  const text = String(line).toUpperCase();
  const out = [];
  const m = labeledTimeRx.exec(text);
  if (m) { const t = buildTime(fixDigits(m[1]), fixDigits(m[2])); if (t !== null) out.push(t); }
  for (const x of matches(timeRx, text, (p, p2) => isDigit(p) || ((p === ':' || p === '.' || p === ',') && isDigit(p2)))) {
    let h = Number(x[1]); const ap = x[3] || '';
    if (ap.startsWith('P') && h < 12) h += 12;
    if (ap.startsWith('A') && h === 12) h = 0;
    const t = buildTime(h, Number(x[2])); if (t !== null && !out.includes(t)) out.push(t);
  }
  return out;
}
/** Datas de um trecho (uma linha da foto). */
export function datesIn(line, today = null) {
  const r = parseReceipt(line, today);
  return r.date ? [r.date] : [];
}

const box = (l, t, r, b) => ({ l, t, r, b });
const cxOf = (b) => (b.l + b.r) / 2, cyOf = (b) => (b.t + b.b) / 2;
export function textArea(lines) {
  if (!lines.length) return null;
  const a = lines.reduce((u, x) => box(Math.min(u.l, x.box.l), Math.min(u.t, x.box.t), Math.max(u.r, x.box.r), Math.max(u.b, x.box.b)), lines[0].box);
  return a.r - a.l > 0.02 && a.b - a.t > 0.02 ? a : null;
}
export const toRelative = (b, a) => box((b.l - a.l) / (a.r - a.l), (b.t - a.t) / (a.b - a.t), (b.r - a.l) / (a.r - a.l), (b.b - a.t) / (a.b - a.t));
export const toAbsolute = (b, a) => box(a.l + b.l * (a.r - a.l), a.t + b.t * (a.b - a.t), a.l + b.r * (a.r - a.l), a.t + b.b * (a.b - a.t));

const GENERIC_LABELS = new Set(['HORA', 'HR', 'HORARIO', 'ÀS', 'AS', 'DATA', 'DIA', 'DT', 'EM', 'REGISTRADO', 'REGISTRADA', 'MARCACAO', 'MARCAÇÃO', 'BATIDA', 'ENTRADA', 'SAIDA', 'SAÍDA', 'PONTO', 'REGISTRO']);
const cleanT = (s) => s.toUpperCase().replace(/O/g, '0').replace(/ /g, '');
function timePatterns(t) {
  const h = Math.floor(t / 60), m = pad2(t % 60);
  return [`${pad2(h)}:${m}`, `${h}:${m}`, `${pad2(h)}H${m}`, `${h}H${m}`, `${pad2(h)}.${m}`];
}
function datePatterns(d) {
  const [y, mo, da] = d.split('-');
  return [`${da}/${mo}/${y}`, `${da}/${mo}/${y.slice(2)}`, `${Number(da)}/${Number(mo)}/${y}`, d, `${da}-${mo}-${y}`, `${da}.${mo}.${y}`, `${da}/${mo}`];
}
export function locate(lines, patterns) {
  for (const p of patterns) {
    const hit = lines.find((l) => cleanT(l.text).includes(p));
    if (!hit) continue;
    const up = hit.text.toUpperCase();
    const idx = up.replace(/O/g, '0').indexOf(p.slice(0, 2));
    const before = idx > 0 ? up.slice(0, idx) : '';
    const m = /([A-ZÀ-Ú]{2,14})\s*[:;.\-]?\s*$/.exec(before);
    return { line: hit, label: m && GENERIC_LABELS.has(m[1]) ? m[1] : null };
  }
  return null;
}
function mergeHint(old, b, label, manual) {
  if (!old || manual) return { box: b, label: label || old?.label || null, samples: (old?.samples || 0) + 1, manual: manual || !!old?.manual };
  const w = Math.min(0.7, old.samples / (old.samples + 1));
  const mix = (a, c) => a * w + c * (1 - w);
  return { box: box(mix(old.box.l, b.l), mix(old.box.t, b.t), mix(old.box.r, b.r), mix(old.box.b, b.b)), label: label || old.label, samples: old.samples + 1, manual: old.manual };
}
export const isTrained = (p) => !!p && ((p.time?.samples || 0) >= 2 || !!p.time?.manual);

/** Aprende com uma leitura confirmada/corrigida. manualTime/manualDate: área marcada pelo usuário (frações da imagem). */
export function learnLayout(profile, lines, time, date, corrected, manualTime = null, manualDate = null) {
  const p = { time: null, date: null, confirmed: 0, corrected: 0, ...(profile || {}) };
  const area = textArea(lines) || box(0, 0, 1, 1);
  const th = time !== null && time !== undefined ? locate(lines, timePatterns(time)) : null;
  const tb = manualTime || th?.line.box;
  if (tb) p.time = mergeHint(p.time, toRelative(tb, area), th?.label, !!manualTime);
  const dh = date ? locate(lines, datePatterns(date)) : null;
  const db = manualDate || dh?.line.box;
  if (db) p.date = mergeHint(p.date, toRelative(db, area), dh?.label, !!manualDate);
  if (corrected) p.corrected++; else p.confirmed++;
  return p;
}

/** Lê hora e data procurando primeiro onde o padrão do usuário diz que elas ficam. */
export function guidedRead(profile, lines, today = null) {
  const area = textArea(lines);
  if (!area || !profile) return { time: null, date: null, timeScore: 0, dateScore: 0 };
  const best = (hint, read) => {
    if (!hint) return [null, 0];
    const target = toAbsolute(hint.box, area);
    let bv = null, bs = 0;
    for (const line of lines) {
      const dist = Math.hypot((cxOf(line.box) - cxOf(target)) / Math.max(area.r - area.l, 0.01), (cyOf(line.box) - cyOf(target)) / Math.max(area.b - area.t, 0.01));
      if (dist > 0.3) continue;
      const vals = read(line.text);
      if (!vals.length) continue;
      let s = 1 / (1 + dist * 10);
      if (hint.label && line.text.toUpperCase().includes(hint.label)) s += 0.5;
      s *= Math.max(0.4, Math.min(hint.samples, 4) / 4) + (hint.manual ? 0.5 : 0);
      if (s > bs) { bs = s; bv = vals[0]; }
    }
    return [bv, bs];
  };
  const [time, timeScore] = best(profile.time, (t) => timesIn(t));
  const [date, dateScore] = best(profile.date, (t) => datesIn(t, today));
  return { time, date, timeScore, dateScore };
}

/** Valida um backup vindo de fora antes de importar (formato, tipos e limites). Lança erro se inválido. */
export function validateBackup(b) {
  if (!b || typeof b !== 'object') throw new Error('Arquivo inválido');
  const isDT = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s);
  const isD = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.slice(0, 10));
  const num = (n) => Number.isInteger(n) && Math.abs(n) <= 100000;
  const punches = b.punches || [], adj = b.adjustments || [], marks = b.dayMarks || [];
  if (!Array.isArray(punches) || punches.length > 50000) throw new Error('Pontos inválidos');
  for (const p of punches) if (!isDT(p.dateTime) || !['ENTRADA', 'SAIDA'].includes(p.type)) throw new Error('Ponto inválido');
  if (!Array.isArray(adj) || adj.length > 10000) throw new Error('Ajustes inválidos');
  for (const a of adj) if (!isD(a.referenceDate) || !num(a.minutesDelta)) throw new Error('Ajuste inválido');
  if (!Array.isArray(marks) || marks.length > 20000) throw new Error('Dias inválidos');
  for (const m of marks) if (!isD(m.date) || (m.type && !DAY_TYPES[m.type])) throw new Error('Dia inválido');
  if (b.checkpoint && (!isD(b.checkpoint.date) || !num(b.checkpoint.minutes))) throw new Error('Saldo inválido');
  return true;
}

// ---------------- consultas, faltas e folgas agendadas ----------------

/** Jornada cobrada no dia, já descontado o abono de compromissos agendados. */
export function owedFor(date, config) {
  return Math.max(0, expectedFor(date, config) - ((config.abono && config.abono[date]) || 0));
}
export function appointmentMinutes(a) { return a.start && a.end ? Math.max(0, toMinutesHM(a.end) - toMinutesHM(a.start)) : 0; }
const toMinutesHM = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Aplica os compromissos à configuração: abonado com horário tira esses minutos da jornada;
 * abonado o dia todo zera a jornada; "desconta do banco" o dia todo conta como falta mesmo sem batidas.
 */
export function applyAppointments(config, appts) {
  const abono = {}, owed = new Set();
  for (const a of appts || []) {
    const allDay = !a.start || !a.end;
    if (a.treatment === 'ABONADA') abono[a.date] = Math.min(1440, (abono[a.date] || 0) + (allDay ? 1440 : appointmentMinutes(a)));
    else if (a.treatment === 'BANCO' && allDay) owed.add(a.date);
  }
  return { ...config, abono, owed };
}

/** Próximos compromissos (inclui os de hoje que ainda não acabaram). */
export function upcomingAppointments(appts, nowDT, days = 60) {
  const today = dateOf(nowDT), limit = addDaysISO(today, days), nowM = minutesOf(nowDT);
  return (appts || []).filter((a) => a.date <= limit && (a.date > today || (a.date === today && (!a.end || toMinutesHM(a.end) > nowM))))
    .sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
}
function addDaysISO(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

export const APPT_KINDS = { CONSULTA: 'Consulta', EXAME: 'Exame', FALTA: 'Falta', FOLGA_BANCO: 'Folga do banco', OUTRO: 'Compromisso' };
export const APPT_TREATMENTS = { ABONADA: 'Abonada', BANCO: 'Desconta do banco', SO_LEMBRETE: 'Só lembrete' };
export function leaveAt(a) { return a.start ? hm(Math.max(0, toMinutesHM(a.start) - (a.travel || 0))) : null; }
export function describeAppointment(a) {
  const time = a.start && a.end ? `${a.start}–${a.end}` : 'dia todo';
  const leave = a.start && a.travel ? ` · sair às ${leaveAt(a)}` : '';
  const eff = a.treatment === 'ABONADA' ? ' · abonada' : a.treatment === 'BANCO' ? ' · desconta do banco' : '';
  return `${a.title || APPT_KINDS[a.kind] || 'Compromisso'} ${time}${leave}${eff}`;
}

// ---------------- horas extras em R$ e adicional noturno ----------------

export function payRate(p) { return p?.hourly > 0 ? p.hourly : p?.salary > 0 && p?.hours > 0 ? p.salary / p.hours : 0; }
export function nightMinutes(fromDT, toDT) {
  const toAbs = (dt) => Date.parse(dt.slice(0, 16) + ':00Z') / 60000;
  const a = toAbs(fromDT), b = toAbs(toDT);
  if (!(b > a)) return 0;
  let total = 0;
  const day0 = Math.floor(a / 1440) - 1, day1 = Math.floor(b / 1440);
  for (let d = day0; d <= day1; d++) {
    const ns = d * 1440 + 22 * 60, ne = d * 1440 + 1440 + 5 * 60;
    total += Math.max(0, Math.min(b, ne) - Math.max(a, ns));
  }
  return total;
}
/** Estimativa do mês: extras, domingos/feriados e adicional noturno. */
export function monthPay(days, p, until) {
  let extra = 0, holiday = 0, night = 0;
  for (const s of days) {
    if (s.date > until || s.incomplete) continue;
    for (let i = 0; i + 1 < s.punches.length; i += 2) night += nightMinutes(s.punches[i].dateTime, s.punches[i + 1].dateTime);
    if (s.doubled) holiday += s.workedMinutes; else extra += Math.max(0, s.workedMinutes - s.expectedMinutes);
  }
  const r = payRate(p), e = p?.extraPct ?? 50, h = p?.holidayPct ?? 100, n = p?.nightPct ?? 20;
  const nightH = night / 60 * (p?.nightReduced === false ? 1 : 60 / 52.5);
  const extraValue = extra / 60 * r * (1 + e / 100), holidayValue = holiday / 60 * r * (1 + h / 100), nightValue = nightH * r * n / 100;
  return { extra, holiday, night, extraValue, holidayValue, nightValue, total: extraValue + holidayValue + nightValue };
}
export function money(v) {
  const c = Math.round(v * 100), r = Math.floor(Math.abs(c) / 100), cents = Math.abs(c) % 100;
  return `${c < 0 ? '-' : ''}R$ ${String(r).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${pad2(cents)}`;
}

// ---------------- corridas e entregas ----------------

export const GIG_PLATFORMS = ['Uber', '99', 'iFood', 'inDrive', 'Rappi', 'Loggi', 'Lalamove', 'Shopee', 'Mercado Livre', 'Outro'];
export function gigExpense(s, c) { return s.expenses > 0 ? s.expenses : (s.km || 0) * (c?.kmPerLiter > 0 && c?.fuelPrice > 0 ? c.fuelPrice / c.kmPerLiter : 0); }
export function gigSummary(shifts, from, to, costs) {
  const list = (shifts || []).filter((s) => s.date >= from && s.date <= to);
  const earnings = list.reduce((a, s) => a + (s.earnings || 0) + (s.tips || 0), 0);
  const expenses = list.reduce((a, s) => a + gigExpense(s, costs), 0);
  const online = list.reduce((a, s) => a + (s.online || 0), 0);
  const trips = list.reduce((a, s) => a + (s.trips || 0), 0);
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const byPlatform = {};
  list.forEach((s) => { byPlatform[s.platform] = (byPlatform[s.platform] || 0) + (s.earnings || 0) + (s.tips || 0); });
  const net = earnings - expenses;
  return { earnings, expenses, net, online, trips, km, byPlatform,
    perHour: online > 0 ? net / (online / 60) : 0, perKm: km > 0 ? earnings / km : 0, perTrip: trips > 0 ? earnings / trips : 0 };
}
/** Lê o texto de um print de ganhos (Uber, 99, iFood...): os apps não têm integração para o trabalhador. */
export function parseEarnings(raw) {
  const t = String(raw).toUpperCase().normalize('NFD').replace(/\p{Mn}+/gu, '');
  const platform = /UBER/.test(t) ? 'Uber' : /\b99\b|99POP|99FOOD/.test(t) ? '99' : /IFOOD/.test(t) ? 'iFood' : /INDRIVE/.test(t) ? 'inDrive'
    : /RAPPI/.test(t) ? 'Rappi' : /LOGGI/.test(t) ? 'Loggi' : /LALAMOVE/.test(t) ? 'Lalamove' : /SHOPEE/.test(t) ? 'Shopee' : /MERCADO (LIVRE|ENVIOS)/.test(t) ? 'Mercado Livre' : null;
  const vals = [...t.matchAll(/R\$\s*(\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d+,\d{2})/g)].map((m) => ({ i: m.index, v: Number(m[1].replace(/[.\s]/g, '').replace(',', '.')) }));
  const lab = vals.find((x) => /(GANHO|TOTAL|RECEBID|FATUR|VOCE GANHOU|SEUS GANHOS)/.test(t.slice(Math.max(0, x.i - 40), x.i)));
  const earnings = lab ? lab.v : vals.length ? Math.max(...vals.map((x) => x.v)) : null;
  const tip = vals.find((x) => /(GORJETA|CAIXINHA)/.test(t.slice(Math.max(0, x.i - 30), x.i)));
  let m;
  const trips = (m = /(\d{1,4})\s*(VIAGENS|VIAGEM|CORRIDAS|CORRIDA|ENTREGAS|ENTREGA|PEDIDOS)/.exec(t)) ? Number(m[1]) : null;
  const online = (m = /(\d{1,3})\s*H\s*(\d{1,2})\s*(MIN|M)\b/.exec(t)) ? Number(m[1]) * 60 + Number(m[2])
    : (m = /ONLINE\s*:?\s*(\d{1,3}):(\d{2})/.exec(t)) ? Number(m[1]) * 60 + Number(m[2]) : null;
  const km = (m = /(\d{1,4}(?:,\d{1,2})?)\s*KM\b/.exec(t)) ? Number(m[1].replace(',', '.')) : null;
  return { platform, earnings, tips: tip ? tip.v : null, trips, online, km };
}

// ---------- Tarja (mesma regra do Android: ocr/Redaction.kt) ----------
const R_DATE = /\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]\s*\d{2,4}|\d{1,2}\.\d{1,2}\.\d{2,4}/;
const R_TIME = /\d{1,2}\s*[:hH]\s*[0-5O]\d/;
const R_LABEL = /^(DATA|HORA|H[O0]|RA|DT|HR)\W*$/;

/** Palavra da data/hora do ponto: fica sempre visível (CPF/PIS nunca entram aqui). */
export function isProtectedWord(text) {
  const u = String(text || '').toUpperCase().trim();
  if ((u.match(/\d/g) || []).length >= 9) return false;
  return R_DATE.test(u) || R_TIME.test(u) || u.includes('DATA') || u.includes('HORA') || R_LABEL.test(u);
}

/** Folga pequena e recorte em volta das áreas protegidas. Caixas {x0,y0,x1,y1} em frações; aspect = W/H. */
export function prepareRedaction(boxes, protect, aspect) {
  const h = (b) => b.y1 - b.y0, w = (b) => b.x1 - b.x0, cy = (b) => (b.y0 + b.y1) / 2;
  let out = boxes.map((b) => { const py = h(b) * 0.10, px = h(b) * 0.20 / aspect; return { x0: b.x0 - px, y0: b.y0 - py, x1: b.x1 + px, y1: b.y1 + py }; });
  for (const p of protect) {
    const gap = h(p) * 0.15 / aspect;
    out = out.flatMap((r) => {
      const ox = Math.min(r.x1, p.x1) - Math.max(r.x0, p.x0), oy = Math.min(r.y1, p.y1) - Math.max(r.y0, p.y0);
      if (ox <= 0 || oy <= 0) return [r];
      if (oy < Math.min(h(r), h(p)) * 0.45) return [cy(p) > cy(r) ? { ...r, y1: p.y0 } : { ...r, y0: p.y1 }];
      return [{ ...r, x1: p.x0 - gap }, { ...r, x0: p.x1 + gap }].filter((b) => w(b) > 0);
    });
  }
  return out.filter((b) => w(b) > 0.002 && h(b) > 0.002);
}

// ---------------- data lida suspeita (evita salvar o ponto no dia errado) ----------------
/**
 * Motivo para conferir a data/hora lida da foto antes de salvar, ou null se está tudo plausível.
 * date 'AAAA-MM-DD', time em minutos, now 'AAAA-MM-DDTHH:MM'. fromCamera: foto tirada agora pelo app.
 * Igual ao Android (WorkHoursCalculator.suspiciousRead).
 */
export function suspiciousRead(date, time, now, fromCamera) {
  const today = now.slice(0, 10), nowMin = minutesOf(now);
  const dmTxt = `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  if (date > today) return `A data lida (${dmTxt}) está no futuro. Confira a data.`;
  if (date === today && time > nowMin + 10) return `O horário lido (${hm(time)}) ainda não chegou. Confira a hora.`;
  if (fromCamera && date !== today && !(date === addDays(today, -1) && nowMin < 6 * 60)) return `A data lida é ${dmTxt}, mas a foto foi tirada hoje. Confira a data.`;
  if (date < addDays(today, -62)) return `A data lida (${dmTxt}) é de mais de 2 meses atrás. Confira a data.`;
  return null;
}

// ---------------- próximos pontos do dia e banco em tempo real ----------------
const round5 = (m) => Math.round(m / 5) * 5;

/**
 * Horários previstos dos próximos pontos de hoje, para a jornada normal e para o sugerido (jornada + extra da meta).
 * planned: horários habituais ['07:30','12:00','13:00','17:30'] (lembretes), para saber quando costuma sair para o almoço.
 * Devolve [{ kind: 'ENTRADA'|'ALMOCO'|'VOLTA'|'SAIDA', label, normal, suggested }] (minutos do dia).
 * Igual ao Android (Planner.nextPunches).
 */
export function nextPunches(s, config, extra, now, planned = []) {
  if (!planned.length && s.date) planned = schedulePlanned(scheduleOn(s.date, config));
  const E = s.expectedMinutes, L = s.date ? lunchOn(s.date, config) : (config.lunch || 0), p = s.punches, n = p.length, nowM = minutesOf(now);
  if (E <= 0 && !extra) return [];
  const toMin = (t) => (typeof t === 'string' ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : t);
  const pl = planned.map(toMin).filter((x) => Number.isFinite(x));
  const hasLunch = E > 360 && L > 0;
  const morningPlanned = pl.length >= 2 && pl[1] > pl[0] ? pl[1] - pl[0] : null;
  const morning = Math.min(E, morningPlanned && morningPlanned < E ? morningPlanned : round5(E / 2));
  const out = [];
  const push = (kind, label, normal, suggested = null) => out.push({ kind, label, normal, suggested: suggested !== null && suggested !== normal ? suggested : null });
  if (n === 0) {
    if (!pl.length) return [];
    const start = Math.max(pl[0], nowM);
    push('ENTRADA', 'Entrada', start);
    if (hasLunch) {
      const lo = start + morning; push('ALMOCO', 'Saída para o almoço', lo); push('VOLTA', 'Volta do almoço', lo + L);
      push('SAIDA', 'Saída', lo + L + (E - morning), extra ? lo + L + (E - morning) + extra : null);
    } else push('SAIDA', 'Saída', start + E, extra ? start + E + extra : null);
    return out;
  }
  const worked = s.workedMinutes, rem = E - worked;
  if (n === 1 && s.openSince) {
    const t0 = minutesOf(p[0].dateTime);
    if (hasLunch) {
      const lo = Math.max(t0 + morning, nowM);
      const back = lo + L;
      const left = E - (lo - t0);
      push('ALMOCO', 'Saída para o almoço', lo); push('VOLTA', 'Volta do almoço', back);
      push('SAIDA', 'Saída', back + Math.max(0, left), extra ? back + Math.max(0, left) + extra : null);
    } else push('SAIDA', 'Saída', nowM + Math.max(0, rem), extra ? nowM + Math.max(0, rem + extra) : null);
    return out;
  }
  if (!s.openSince) {
    if (rem <= 0 && !(extra && rem + extra > 0)) return out; // dia cumprido
    const lastOut = minutesOf(p[n - 1].dateTime);
    const back = Math.max(lastOut + (n === 2 && hasLunch ? L : 0), nowM);
    push('VOLTA', n === 2 && hasLunch ? 'Volta do almoço' : 'Volta', back);
    push('SAIDA', 'Saída', back + Math.max(0, rem), extra ? back + Math.max(0, rem + extra) : null);
    return out;
  }
  // trabalhando à tarde (3ª marcação em diante)
  push('SAIDA', 'Saída', nowM + Math.max(0, rem), extra ? nowM + Math.max(0, rem + extra) : null);
  return out;
}

/**
 * Quanto o dia de hoje já mexe no banco, em tempo real (sem esperar o dia acabar):
 * hora extra entra na hora; o que falta da jornada só desconta quando o dia está encerrado
 * (4 marcações, ou jornada curta sem almoço já fechada, ou mais de almoço + 30 min desde a última saída).
 */
export function liveDelta(s, config, now) {
  const p = s.punches;
  if (!p.length || p.length % 2 === 1 && !s.openSince) return 0;
  const delta = s.balanceMinutes ?? (s.workedMinutes - s.expectedMinutes);
  if (delta >= 0) return delta;
  if (s.openSince) return 0;
  const lastOut = minutesOf(p[p.length - 1].dateTime), nowM = minutesOf(now);
  const closed = p.length >= 4 || s.expectedMinutes <= 360 || nowM - lastOut > (config.lunch || 60) + 30;
  return closed ? delta : 0;
}

// ---------------- data que faz sentido (igual ao Android: WorkHoursCalculator.plausibleDate) ----------------
function plausibleOn(d, now, fromCamera) {
  const today = now.slice(0, 10);
  return fromCamera ? d === today || (d === addDays(today, -1) && minutesOf(now) < 360) : d <= today && d >= addDays(today, -62);
}
const DIGIT_SWAPS = { 0: '86', 1: '7', 2: '7', 3: '8', 4: '9', 5: '6', 6: '508', 7: '12', 8: '0369', 9: '48' };
function numVariants(n) {
  const s = pad2(n), out = new Set([n]);
  if (n >= 1 && n <= 9) { out.add(n * 10 + 1); out.add(10 + n); out.add(n * 11); }
  if (s[0] === s[1]) out.add(Number(s[0]));
  if (n >= 10) { out.add(Number(s[0])); out.add(Number(s[1])); }
  for (let k = 0; k < 2; k++) for (const c of DIGIT_SWAPS[s[k]] || '') out.add(Number(s.slice(0, k) + c + s.slice(k + 1)));
  if (s[0] === '0') out.add(Number('1' + s[1]));
  return out;
}
/**
 * Data do comprovante mais provável: se a lida não faz sentido (ex.: 30/01 numa foto tirada hoje, 30/11), usa outra
 * leitura das passadas do OCR ou uma variação típica de erro que faça sentido. Senão devolve a lida (o app pede para conferir).
 */
export function plausibleDate(read, candidates, now, fromCamera) {
  if (plausibleOn(read, now, fromCamera)) return read;
  const today = now.slice(0, 10);
  const dist = (d) => Math.abs(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)));
  const count = new Map();
  for (const c of candidates || []) if (c && plausibleOn(c, now, fromCamera)) count.set(c, (count.get(c) || 0) + 1);
  if (count.size) return [...count.entries()].sort((a, b) => b[1] - a[1] || dist(a[0]) - dist(b[0]))[0][0];
  const [y, m, d] = read.split('-').map(Number);
  const vars = [];
  for (const dd of numVariants(d)) for (const mm of numVariants(m)) for (const yy of new Set([y, Number(today.slice(0, 4))])) {
    if ((dd !== d) + (mm !== m) > 1) continue;
    if (!isValidDate(yy, mm, dd)) continue;
    const iso = `${yy}-${pad2(mm)}-${pad2(dd)}`;
    if (plausibleOn(iso, now, fromCamera)) vars.push(iso);
  }
  return vars.sort((a, b) => dist(a) - dist(b))[0] || read;
}

// ---------------- jornada por período e regras do banco (igual ao Android: Reduction.kt / WorkHoursCalculator) ----------------
/** Carga do dia pelo horário: saída − entrada − almoço. d = { start:'07:36', end:'17:00', lunch:60, lunchAt?:'12:00' } */
export function scheduleMinutes(d) {
  if (!d) return 0;
  return Math.max(0, ((toMin(d.end) - toMin(d.start)) % 1440 + 1440) % 1440 - (d.lunch || 0));
}
/** Horários previstos do dia: entrada, saída e volta do almoço, saída. */
export function schedulePlanned(d) {
  if (!d) return [];
  if (!d.lunch) return [d.start, d.end];
  const m = scheduleMinutes(d);
  const out = d.lunchAt || hm((toMin(d.start) + Math.floor((Math.floor(m / 2) + 2) / 5) * 5) % 1440);
  return [d.start, out, hm((toMin(out) + d.lunch) % 1440), d.end];
}
/** Etapa da jornada que vale na data (a mais recente que já começou), ou null. */
export function phaseOn(date, phases) {
  return [...(phases || [])].sort((a, b) => a.from.localeCompare(b.from)).filter((p) => p.from <= date).pop() || null;
}
/** Monta uma etapa a partir do horário de cada dia (seg..dom; null = folga). */
export function phaseFromSchedule(from, schedule, label = null) {
  const weekly = schedule.map(scheduleMinutes);
  const first = schedule.find(Boolean);
  return { from, label: label || `${formatDuration(weekly.reduce((a, b) => a + b, 0))} por semana`, weekly, punchTimes: first ? schedulePlanned(first) : null, schedule };
}
/** Horário do dia na jornada que vale na data. */
export function scheduleOn(date, config) {
  const i = weekdayIndex(date), ph = phaseOn(date, config.phases);
  return (ph ? ph.schedule?.[i] : config.baseSchedule?.[i]) || null;
}
export function lunchOn(date, config) { const d = scheduleOn(date, config); return d ? d.lunch || 0 : config.lunch || 0; }
/** Valor da extra do dia: limite por dia e quanto vale cada hora (dia útil ou sábado). Débito e dias em dobro não mudam. */
export function extraValue(balance, date, doubled, config) {
  if (balance <= 0 || doubled) return balance;
  const capped = config.dailyExtraCap > 0 ? Math.min(balance, config.dailyExtraCap) : balance;
  const f = weekdayIndex(date) === 5 ? (config.extraFactorSaturday || 1) : (config.extraFactorWeekday || 1);
  return Math.round(capped * f);
}
