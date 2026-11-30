// Modelo "Espelho do Ponto" com colunas 1a E. ... 4a S., Abono, H.E., Hr.Val, Absent., Jornada e Observação.
// Dados fictícios (nenhum nome, CPF ou empresa real).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const X = { data: 40, dia: 95, m: [130, 170, 210, 250, 290, 330, 370, 410], abono: 450, he: 490, hrval: 530, abs: 570, jor: 610, obs: 700 };
function page(rows, extra = []) {
  const words = [];
  const add = (text, x, y, w = text.length * 4) => words.push({ text, left: x, top: y - 4, right: x + w, bottom: y + 4 });
  add('Emissão:', 268, 40); add('12/03/2026', 300, 40);
  ['Data', 'Dia', '1a', 'E.', 'Abono', 'H.E.', 'Absent.', 'Jornada', 'Observação'].forEach((t, i) => add(t, [X.data, X.dia, X.m[0], X.m[0] + 10, X.abono, X.he, X.abs, X.jor, X.obs][i], 100));
  rows.forEach(([d, dia, marks, o = {}], i) => {
    const y = 120 + i * 14;
    add(d, X.data, y); add(dia, X.dia, y);
    marks.forEach((m, k) => { add(m, X.m[k], y); add('O', X.m[k] + 22, y, 3); });
    if (o.he) add(o.he, X.he, y);
    if (o.abs) add(o.abs, X.abs, y);
    if (o.jor) add(o.jor, X.jor, y);
    if (o.obs) o.obs.split(' ').forEach((t, k) => add(t, X.obs + k * 30, y));
  });
  const by = 600;
  [['Saldo', 20], ['Anterior', 45], ['Débito', 330], ['Crédito', 430], ['Saldo', 530], ['Atual', 555], ['Saldo', 640], ['Atual', 665], ['Valorizado', 690]].forEach(([t, x]) => add(t, x, by));
  [['-', 22], ['12,34', 27], ['0,00', 332], ['0,00', 432], ['-', 532], ['12,34', 537], ['-4,10', 650]].forEach(([t, x]) => add(t, x, by + 14));
  return [...words, ...extra];
}
const rows = [
  ['01/03/2026', 'Domingo', ['07:06', '12:27'], { he: '05:21', obs: '** D.S.R. **' }],
  ['02/03/2026', 'Segunda', ['07:04', '13:31', '14:10', '17:08'], { he: '00:23', jor: '09:23' }], // 17:08 é erro de leitura (era 17:06)
  ['03/03/2026', 'Terca', [], { obs: 'DIA DE FINADOS' }],
  ['04/03/2026', 'Quarta', ['08:30', '12:09', '12:58', '17:10'], { abs: '00:09', jor: '07:51' }],
  ['12/03/2026', 'Quinta', [], { abs: '09:00', obs: '** Ausente **' }],
  ['13/03/2026', 'Sexta', [], { abs: '08:00', obs: '** Ausente **' }],
];

test('espelho: leitura ambígua fica para conferir', () => {
  const r = L.checkDay([7 * 60 + 4, 13 * 60 + 31, 14 * 60 + 16, 17 * 60 + 6], [9 * 60 + 23]);
  assert.equal(r.verified, false); // 14:16→14:10 ou 13:31→13:37: não dá para saber, o app pede para conferir
});

test('espelho: totais conferem e corrigem um dígito trocado', () => {
  const e = L.parseEspelho([page(rows)]);
  const d2 = e.days.find((d) => d.date === '2026-03-02');
  assert.deepEqual(d2.marks.map(L.hm), ['07:04', '13:31', '14:10', '17:06']);
  assert.deepEqual(d2.marksRead.map(L.hm), ['07:04', '13:31', '14:10', '17:08']);
  assert.ok(d2.fixed && d2.verified);
  assert.equal(e.days.find((d) => d.date === '2026-03-04').verified, true);
  assert.equal(e.days.find((d) => d.date === '2026-03-01').verified, true);
});

test('espelho: feriado da observação, emissão e quadro do banco', () => {
  const e = L.parseEspelho([page(rows)]);
  assert.equal(e.days.find((d) => d.date === '2026-03-03').holiday, 'DIA DE FINADOS');
  assert.equal(e.issued, '2026-03-12');
  const d12 = e.days.find((d) => d.date === '2026-03-12');
  assert.equal(d12.absent, false); assert.ok(d12.future); // emitido nesse dia: ainda não era falta
  assert.deepEqual(e.bank, { previous: -(12 * 60 + 34), debit: 0, credit: 0, current: -(12 * 60 + 34) });
  const cp = L.companyCheckpoint(e);
  assert.deepEqual(cp, { date: '2026-02-28', minutes: -(12 * 60 + 34), open: true }); // mês ainda não fechado: saldo anterior
});

test('espelho: o espelho prevalece sem inverter entrada e saída', () => {
  const day = { date: '2026-03-04', marks: [8 * 60 + 30, 12 * 60 + 9, 12 * 60 + 58, 17 * 60 + 10], verified: true };
  const P = (hm, type, source = 'MANUAL_PUNCH') => ({ id: hm, dateTime: `2026-03-04T${hm}`, type, source });
  // app: entrada certa, uma batida a mais por engano (10:00), almoço 12:40 (diferente), sem volta, saída 17:10
  const app = [P('08:30', 'ENTRADA'), P('10:00', 'SAIDA'), P('12:40', 'ENTRADA'), P('17:10', 'SAIDA')];
  const issues = L.compareDay(day, app, null);
  const by = (k) => issues.filter((i) => i.kind === k);
  assert.equal(by('onlyInApp').length, 1); assert.equal(by('onlyInApp')[0].punch.id, '10:00'); assert.ok(by('onlyInApp')[0].selected);
  // 12:40 fica com o horário mais próximo (12:58); o 12:09 entra como saída para o almoço
  assert.deepEqual(by('different').map((i) => [i.punch.id, L.hm(i.time), i.type]), [['12:40', '12:58', 'ENTRADA']]);
  assert.deepEqual(by('missing').map((i) => [L.hm(i.time), i.type]), [['12:09', 'SAIDA']]);
  // aplicado, o dia fica igual ao espelho: 08:30 E, 12:09 S, 12:58 E, 17:10 S
});

test('data lida suspeita pede para conferir', () => {
  const now = '2026-11-30T08:10';
  assert.match(L.suspiciousRead('2026-12-01', 480, now, false), /futuro/);
  assert.match(L.suspiciousRead('2026-11-30', 9 * 60, now, false), /ainda não chegou/);
  assert.match(L.suspiciousRead('2026-11-17', 480, now, true), /foto foi tirada hoje/);
  assert.equal(L.suspiciousRead('2026-11-17', 480, now, false), null); // da galeria: pode ser de outro dia
  assert.equal(L.suspiciousRead('2026-11-29', 23 * 60, '2026-11-30T01:10', true), null); // virada da noite
  assert.equal(L.suspiciousRead('2026-11-30', 8 * 60 + 5, now, true), null);
});

test('próximos pontos: normal e sugerido', () => {
  const cfg = { lunch: 60 };
  const P = (hm) => ({ dateTime: `2026-11-30T${hm}` });
  // entrou 07:00, jornada 8h48, almoço habitual 12:00 (4h30 de manhã), meta pede +1h
  let s = { expectedMinutes: 528, workedMinutes: 70, punches: [P('07:00')], openSince: '2026-11-30T07:00' };
  let r = L.nextPunches(s, cfg, 60, '2026-11-30T08:10', ['07:30', '12:00', '13:00', '17:48']);
  assert.deepEqual(r.map((x) => [x.kind, L.hm(x.normal), x.suggested === null ? null : L.hm(x.suggested)]),
    [['ALMOCO', '11:30', null], ['VOLTA', '12:30', null], ['SAIDA', '16:48', '17:48']]);
  // no almoço desde 12:10: volta 13:10, saída pelo que falta
  s = { expectedMinutes: 528, workedMinutes: 310, punches: [P('07:00'), P('12:10')], openSince: null };
  r = L.nextPunches(s, cfg, 0, '2026-11-30T12:20', []);
  assert.deepEqual(r.map((x) => [x.kind, L.hm(x.normal)]), [['VOLTA', '13:10'], ['SAIDA', '16:48']]);
});

test('banco em tempo real: extra entra na hora, débito só com o dia encerrado', () => {
  const P = (hm) => ({ dateTime: `2026-11-30T${hm}` });
  const cfg = { lunch: 60 };
  assert.equal(L.liveDelta({ expectedMinutes: 480, workedMinutes: 500, punches: [P('07:00'), P('11:00'), P('12:00')], openSince: 'x' }, cfg, '2026-11-30T16:20'), 20);
  assert.equal(L.liveDelta({ expectedMinutes: 480, workedMinutes: 240, punches: [P('07:00'), P('11:00')], openSince: null }, cfg, '2026-11-30T11:30'), 0); // no almoço
  assert.equal(L.liveDelta({ expectedMinutes: 480, workedMinutes: 420, punches: [P('07:00'), P('11:00'), P('12:00'), P('15:00')], openSince: null }, cfg, '2026-11-30T15:05'), -60); // saiu cedo
});

test('data do comprovante que faz sentido (30/01 lido numa foto de 30/11)', () => {
  const now = '2026-11-30T09:50';
  assert.equal(L.plausibleDate('2026-01-30', [], now, true), '2026-11-30');
  assert.equal(L.plausibleDate('2026-01-30', ['2026-01-30', '2026-11-30'], now, true), '2026-11-30');
  assert.equal(L.plausibleDate('2026-11-28', [], now, false), '2026-11-28');
  assert.equal(L.plausibleDate('2025-03-14', [], now, true), '2025-03-14');
  const r = L.parseReceipt('COMPROVANTE DE REGISTRO DE PONTO DO TRABALHADOR\nNSR:000045 DATA:30/1 1/2026 HO\nRA:07:50 AD:XXXXXXXX', '2026-11-30');
  assert.equal(r.date, '2026-11-30'); assert.equal(r.time, 7 * 60 + 50);
});
