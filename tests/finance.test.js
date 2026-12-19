// Financeiro: presenças, cashback, pagamentos do dia, aportes, rankings por ciclo, Pix e reset (RN-118 a RN-128).
// Dados fictícios de teste. Datas sem "Z" (hora local) para não depender do fuso.
import { suite, test, assert } from './harness.js';
import { mkSession } from './helpers.js';
import {
  FINANCE_RULES, formatMoney, parseMoney, financeSettings, setPixConfig, setPixQr, attendanceRecords, cyclesAvailable,
  cycleRanking, cycleCashback, statement, groupCashback, paymentSummary, setPayment, addContribution, removeContribution,
  resetPreview, resetCycle, validate, cycleList, currentCycle, closeCycle, startCycle, suggestCycleLabel, FIRST_CYCLE_ID, NEXT_CYCLE,
  isPaid, closedCycleOf, assertSessionDeletable, reopenInfo, reopenCycle, settleParty, unsettleParty, financeAthletes, cashbackTable, cashbackTotals, FIELD_DURATIONS, DEFAULT_FIELD_DURATION, pricesOn, sessionPrices, fieldDurationOf, setFieldDuration, setPrices, removePrices, peladasFrom, dayClosing, priceHistory, presenceText, CASHBACK_SORTS, ordinal, resetWord,
  CALL_PAYMENT_METHODS, PAYMENT_METHODS, toggleCallPayment, keepCallPayments, drawPayments, cashReport, callPaymentOf, createSession, redraw,
} from '../src/domain/index.js';

/** Fecha o ciclo aberto e abre outro (datas explícitas). */
const turn = (f, end, start, label, resetCashback = false) => startCycle(closeCycle(f, {}, end).finance, { label, resetCashback }, start).finance;

const L = (id, name = id) => ({ id, name, stars: 2, type: 'line', positions: ['M'] });
const G = (id, name = id) => ({ id, name, stars: 2, type: 'gk', positions: [] });
const pel = (id, date, players, { status = 'finished', payments } = {}) => ({
  id, title: `Pelada ${id}`, status, createdAt: date, startedAt: status === 'draft' ? null : date,
  snapshot: Object.fromEntries(players.map((p) => [p.id, p])), ...(payments ? { payments } : {}),
});
const fin = (contributions = []) => ({ ...financeSettings({}), contributions });

suite('Financeiro — dinheiro e configuração', () => {
  test('Valores em centavos: formatação e leitura do que o admin digita', () => {
    assert.equal(formatMoney(123456), 'R$ 1.234,56');
    assert.equal(formatMoney(300), 'R$ 3,00');
    assert.equal(parseMoney('30'), 3000);
    assert.equal(parseMoney('30,50'), 3050);
    assert.equal(parseMoney('R$ 1.234,56'), 123456);
    assert.equal(parseMoney('30.5'), 3050);
    assert.equal(parseMoney('1.000'), 100000);
    assert.throws(() => parseMoney(''), /Informe/);
    assert.throws(() => parseMoney('abc'), /inválido/);
    assert.throws(() => parseMoney('0'), /maior que zero/);
    assert.throws(() => parseMoney('20000'), /limite/);
  });

  test('Regras de custo: R$ 18 = R$ 15 operacional + R$ 3 de cashback; festa R$ 300; Top 32 e Top 4', () => {
    assert.equal(FINANCE_RULES.lineFee, FINANCE_RULES.operational + FINANCE_RULES.cashbackPerGame);
    assert.equal(FINANCE_RULES.lineFee, 1800);
    assert.equal(FINANCE_RULES.partyFee, 30000);
    assert.equal(FINANCE_RULES.topLine, 32);
    assert.equal(FINANCE_RULES.topGk, 4);
  });

  test('RN-153: modo teste encerrado — sempre ciclo oficial, mesmo com "test" gravado na nuvem; padrões vazios', () => {
    const f = financeSettings({});
    assert.equal(f.mode, 'official');
    assert.deepEqual(f.contributions, []);
    assert.equal(financeSettings({ finance: { mode: 'test' } }).mode, 'official', 'aviso de modo teste não volta');
    assert.equal(financeSettings({ finance: { mode: 'official' } }).mode, 'official');
    const s = [pel('a', '2026-11-29T09:00:00', [L('x')]), pel('b', '2026-12-06T09:00:00', [L('x')])];
    const t = cashbackTable([], s, financeSettings({ finance: { mode: 'test' } }));
    assert.equal(t.cycle.id, FIRST_CYCLE_ID);
    assert.equal(t.cycle.total, 2, 'as peladas já registradas continuam no 1º ciclo oficial');
  });

  test('RN-125: chave Pix, recebedor, "Copia e Cola" e QR Code validados', () => {
    const f = setPixConfig(fin(), { pixKey: ' tesouraria@abr.com ', pixName: 'ABR', pixCopyPaste: '000201 0102ab' });
    assert.equal(f.pixKey, 'tesouraria@abr.com');
    assert.equal(f.pixCopyPaste, '0002010102ab', 'espaços e quebras de linha removidos');
    assert.throws(() => setPixConfig(fin(), { pixCopyPaste: 'abc' }), /000201/);
    assert.throws(() => setPixConfig(fin(), { pixKey: 'x'.repeat(78) }), /77/);
    assert.equal(setPixQr(fin(), 'data:image/png;base64,iVBORw0KGgo=').qrImage, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(setPixQr(fin(), '').qrImage, '');
    assert.throws(() => setPixQr(fin(), 'javascript:alert(1)'), /inválida/);
    assert.throws(() => setPixQr(fin(), 'data:image/png;base64,' + 'A'.repeat(400000)), /grande/);
  });
});

suite('Financeiro — presenças e rankings por ciclo', () => {
  test('RN-118: só pelada iniciada conta presença; o tipo vem do snapshot daquela pelada', () => {
    const s = [
      pel('a', '2026-08-02T09:00:00', [L('wender', 'Wender'), L('x')]),
      pel('b', '2026-08-09T09:00:00', [G('wender', 'Wender'), L('x')], { status: 'live' }),
      pel('c', '2026-08-16T09:00:00', [L('wender', 'Wender'), L('x')], { status: 'draft' }),
    ];
    const recs = attendanceRecords(s).filter((r) => r.pid === 'wender');
    assert.equal(recs.length, 2, 'rascunho (sorteio não iniciado) não conta');
    assert.deepEqual(recs.map((r) => r.type), ['line', 'gk'], 'mesmo atleta: uma vez na linha, outra no gol');
  });

  test('RN-128: sem ciclo cadastrado há um 1º ciclo aberto; o ranking não depende do calendário', () => {
    const f = fin();
    assert.deepEqual(cycleList(f).map((c) => [c.id, c.open]), [[FIRST_CYCLE_ID, true]]);
    const s = [pel('a', '2026-06-28T09:00:00', [L('erik', 'Erik')]), pel('b', '2026-07-05T09:00:00', [L('erik', 'Erik')])];
    const r = cycleRanking(s, f, FIRST_CYCLE_ID, 'line');
    assert.equal(r.total, 2, 'junho e julho no mesmo ciclo: a virada do semestre não zera mais nada sozinha');
    assert.deepEqual(r.rows.map((x) => x.count), [2]);
    assert.equal(suggestCycleLabel('2026-12-10T10:00:00'), '1º semestre de 2027');
  });

  test('RN-128: encerrar e iniciar ciclo manualmente; o ciclo encerrado continua consultável', () => {
    let f = fin();
    f = closeCycle(f, { label: '2º semestre de 2026' }, '2026-11-20T12:00:00').finance;
    assert.equal(currentCycle(f), null, 'na folga não há ciclo aberto');
    assert.throws(() => closeCycle(f, {}, '2026-11-21T12:00:00'), /Não há ciclo aberto/);
    assert.throws(() => startCycle(f, { label: '2º semestre de 2026' }, '2027-01-05T08:00:00'), /mesmo nome|Já existe/);
    assert.throws(() => startCycle(f, { label: '' }, '2027-01-05T08:00:00'), /nome/);
    assert.throws(() => startCycle(f, { label: 'Antes' }, '2026-11-19T08:00:00'), /depois do encerramento/);
    f = startCycle(f, { label: '1º semestre de 2027' }, '2027-01-05T08:00:00').finance;
    assert.throws(() => startCycle(f, { label: 'Outro' }, '2027-01-06T08:00:00'), /Encerre o ciclo atual/);
    assert.equal(currentCycle(f).label, '1º semestre de 2027');
    const s = [
      pel('a', '2026-11-15T09:00:00', [L('erik', 'Erik'), L('joao', 'João')]), // antes do encerramento
      pel('b', '2026-11-29T09:00:00', [L('erik', 'Erik')]), // na folga: conta no próximo ciclo
      pel('c', '2027-01-10T09:00:00', [L('joao', 'João')]),
    ];
    const [novo, velho] = cyclesAvailable(s, f);
    assert.equal(novo.label, '1º semestre de 2027', 'mais recente primeiro');
    const r1 = cycleRanking(s, f, velho.id, 'line');
    const r2 = cycleRanking(s, f, novo.id, 'line');
    assert.equal(r1.total, 1);
    assert.deepEqual(r1.rows.map((x) => x.name), ['Erik', 'João'], 'ranking do ciclo encerrado guardado para o campeonato');
    assert.equal(r2.total, 2, 'a pelada da folga entrou no ciclo novo');
    assert.deepEqual(r2.rows.map((x) => [x.name, x.count]), [['Erik', 1], ['João', 1]]);
    assert.equal(r1.cycle.end, '2026-11-20T12:00:00');
  });

  test('RN-128: pelada na folga aparece como "próximo ciclo" até o admin iniciá-lo', () => {
    const f = closeCycle(fin(), {}, '2026-11-20T12:00:00').finance;
    const s = [pel('a', '2026-11-15T09:00:00', [L('x')]), pel('b', '2026-11-29T09:00:00', [L('x'), L('y')])];
    const list = cyclesAvailable(s, f);
    assert.deepEqual(list.map((c) => c.id), [NEXT_CYCLE, FIRST_CYCLE_ID]);
    assert.equal(cycleRanking(s, f, NEXT_CYCLE, 'line').total, 1);
    assert.equal(cycleRanking(s, f, FIRST_CYCLE_ID, 'line').total, 1);
    assert.deepEqual(attendanceRecords(s, f).map((r) => r.cycleId), [FIRST_CYCLE_ID, NEXT_CYCLE, NEXT_CYCLE]);
  });

  test('RN-122: Top 32 na linha e Top 4 no gol têm vaga; empates por ordem alfabética; aviso de empate no corte', () => {
    const lines = Array.from({ length: 35 }, (_, i) => L(`l${String(i + 1).padStart(2, '0')}`));
    const gks = ['Bruno', 'Ana', 'Caio', 'Davi', 'Eli'].map((n) => G(n.toLowerCase(), n));
    const s = [
      pel('a', '2026-08-02T09:00:00', [...lines, ...gks]),
      pel('b', '2026-08-09T09:00:00', [...lines.slice(0, 32), ...gks.slice(0, 3)]),
    ];
    const rl = cycleRanking(s, fin(), FIRST_CYCLE_ID, 'line');
    assert.equal(rl.rows.length, 35);
    assert.equal(rl.rows.filter((r) => r.qualified).length, 32);
    assert.ok(rl.rows.slice(0, 32).every((r) => r.count === 2) && !rl.cutTie, 'os 32 com 2 presenças ficam dentro');
    assert.ok(rl.rows.every((r) => r.pid.startsWith('l')), 'linha não mistura goleiros');
    const rg = cycleRanking(s, fin(), FIRST_CYCLE_ID, 'gk');
    assert.deepEqual(rg.rows.map((r) => r.name), ['Ana', 'Bruno', 'Caio', 'Davi', 'Eli'], 'empate em 2 (Ana, Bruno, Caio) por nome');
    assert.deepEqual(rg.rows.map((r) => r.qualified), [true, true, true, true, false]);
    assert.ok(rg.cutTie, 'Davi e Eli empatados na linha de corte');
    assert.equal(rg.rows[0].pct, 100);
  });
});

suite('Financeiro — cashback, extrato e aportes', () => {
  test('RN-120/RN-128: linha soma R$ 3 por presença; goleiro só por aportes; zera só quando o admin manda', () => {
    const paid = { payments: { rog: 'pix' } };
    const s = [
      pel('a', '2025-12-20T09:00:00', [L('rog', 'Rogério')], paid),
      pel('b', '2026-01-10T09:00:00', [L('rog', 'Rogério'), G('jp', 'JP')], paid),
      pel('c', '2026-08-10T09:00:00', [L('rog', 'Rogério'), G('jp', 'JP')], paid),
    ];
    let f = fin();
    f = addContribution(f, { pid: 'jp', name: 'JP', amount: '50,00', at: '2025-11-01T10:00:00' }).finance;
    f = addContribution(f, { pid: 'jp', name: 'JP', amount: '30', at: '2026-09-01T10:00:00' }).finance;
    assert.equal(cycleCashback('rog', s, f, FIRST_CYCLE_ID).total, 900, 'virada do ano não zera sozinha');
    // fecha em 2025 e inicia 2026 zerando o cashback (novo ano da festa); 1º → 2º semestre sem zerar
    f = turn(f, '2026-01-01T00:00:00', '2026-01-02T00:00:00', '1º semestre de 2026', true);
    f = turn(f, '2026-07-01T00:00:00', '2026-07-02T00:00:00', '2º semestre de 2026', false);
    const cur = currentCycle(f).id;
    const r = cycleCashback('rog', s, f, cur);
    assert.equal(r.lineGames, 2);
    assert.equal(r.total, 600, 'presença de antes do "zerar cashback" não entra');
    assert.equal(r.sinceLabel, '1º semestre de 2026', 'cashback soma desde o ciclo que zerou');
    assert.equal(r.partyRemaining, 29400);
    assert.equal(cycleCashback('rog', s, f, FIRST_CYCLE_ID).total, 300,'ciclo antigo guarda o próprio cashback para o acerto');
    const g = cycleCashback('jp', s, f, cur);
    assert.equal(g.gkGames, 2);
    assert.equal(g.lineCents, 0, 'goleiro não acumula R$ 3 por jogo');
    assert.equal(g.total, 3000, 'só o aporte do período atual');
    assert.equal(groupCashback(s, f, cur).total, 600 + 3000);
    const st = statement('rog', s, f);
    assert.deepEqual(st.previousCashbacks.map((p) => p.total), [300], 'extrato mostra o cashback do período zerado, para o acerto da festa');
    assert.deepEqual(statement('rog', s, fin()).previousCashbacks, []);
  });

  test('RN-123: festa de R$ 300 — paga só a diferença; quitada quando o cashback chega a R$ 300', () => {
    const many = Array.from({ length: 100 }, (_, i) => pel(`p${i}`, `2026-0${1 + (i % 9)}-0${1 + (i % 9)}T09:00:00`, [L('erik', 'Erik')], { payments: { erik: i % 2 ? 'card' : 'cash' } }));
    const r = cycleCashback('erik', many, fin(), FIRST_CYCLE_ID);
    assert.equal(r.total, 30000);
    assert.ok(r.partyPaid);
    assert.equal(r.partyRemaining, 0);
  });

  test('RN-124/RN-128: na folga o extrato mostra o ciclo encerrado e avisa o que vai para o próximo', () => {
    const s = [pel('a', '2026-11-15T09:00:00', [L('erik', 'Erik')], { payments: { erik: 'pix' } }), pel('b', '2026-11-29T09:00:00', [L('erik', 'Erik')])];
    const f = closeCycle(fin(), { label: '2º semestre de 2026' }, '2026-11-20T12:00:00').finance;
    const st = statement('erik', s, f);
    assert.equal(st.cycle.label, '2º semestre de 2026');
    assert.deepEqual([st.cycle.total, st.cycle.line], [1, 1]);
    assert.equal(st.cashback.total, 300);
    assert.equal(st.waiting, 1, 'pelada da folga aguarda o próximo ciclo');
  });

  test('RN-124: extrato traz frequência do ciclo, cashback, pendências e lançamentos', () => {
    const s = [
      pel('a', '2026-08-02T09:00:00', [L('erik', 'Erik'), L('x')], { payments: { erik: 'pix' } }),
      pel('b', '2026-08-09T09:00:00', [L('x')]),
      pel('c', '2026-08-16T09:00:00', [G('erik', 'Erik'), L('x')]),
      pel('d', '2026-08-23T09:00:00', [L('erik', 'Erik'), L('x')]),
    ];
    const f = addContribution(fin(), { pid: 'erik', name: 'Erik', amount: '10', note: 'Aporte', at: '2026-08-24T10:00:00' }).finance;
    const st = statement('erik', s, f);
    assert.equal(st.name, 'Erik');
    assert.deepEqual([st.cycle.total, st.cycle.line, st.cycle.gk, st.cycle.linePct], [4, 2, 1, 50]);
    assert.equal(st.waiting, 0);
    assert.equal(st.cashback.total, 300 + 1000, 'só a pelada paga ("a") gera R$ 3; "d" está pendente');
    assert.equal(st.cashback.uncredited, 1);
    assert.equal(st.pending, 1, 'pelada "d" sem pagamento registrado');
    assert.equal(st.entries.length, 4);
    assert.equal(st.entries[0].kind, 'contribution', 'mais recente primeiro');
    assert.deepEqual(st.entries.filter((e) => e.kind === 'game').map((e) => e.cents), [0, 0, 300], 'd pendente, c no gol, a paga');
  });

  test('Aportes: valida atleta, valor e observação; remove pelo id', () => {
    assert.throws(() => addContribution(fin(), { pid: '', amount: '10' }), /atleta/);
    assert.throws(() => addContribution(fin(), { pid: 'a', amount: '-5' }), /inválido/);
    assert.throws(() => addContribution(fin(), { pid: 'a', amount: '5', note: 'x'.repeat(81) }), /80/);
    const { finance, message } = addContribution(fin(), { pid: 'a', name: 'Ana', amount: '30', id: 'c1' });
    assert.ok(/R\$ 30,00/.test(message));
    assert.equal(removeContribution(finance, 'c1').contributions.length, 0);
    assert.throws(() => removeContribution(finance, 'zz'), /não encontrado/);
  });
});

suite('Financeiro — pagamentos do dia e reset', () => {
  test('RN-119: pagamento por Pix/Cartão/Isento é comando puro; goleiro isento por padrão e não paga taxa', () => {
    const s = mkSession([5, 5], { gks: [1, 0] });
    const pid = s.teams.t1.line[0].pid;
    const { state } = setPayment(s, pid, 'pix');
    assert.equal(state.payments[pid], 'pix');
    assert.equal(setPayment(s, pid, 'cash').state.payments[pid], 'cash', 'Dinheiro é forma de pagamento');
    assert.deepEqual(s.payments, {}, 'o estado recebido não muda (pelada nova começa sem pagamentos)');
    validate(state);
    assert.throws(() => setPayment(s, 'T1G1', 'pix'), /isento/);
    assert.throws(() => setPayment(s, 'ninguem', 'pix'), /não participou/);
    assert.throws(() => setPayment(s, pid, 'boleto'), /inválida/);
    assert.equal(setPayment(state, pid, null).state.payments[pid], undefined, 'limpar volta a pendente');
  });

  test('RN-119: resumo do caixa do dia — R$ 18 por pagante (R$ 15 + R$ 3), isentos e pendentes', () => {
    let s = mkSession([5, 5], { gks: [1, 1] });
    const ids = Object.values(s.snapshot).filter((p) => p.type === 'line').map((p) => p.id);
    s = setPayment(s, ids[0], 'pix').state;
    s = setPayment(s, ids[1], 'pix').state;
    s = setPayment(s, ids[2], 'card').state;
    s = { ...s, payments: { ...s.payments, [ids[3]]: 'exempt' } }; // registro antigo (antes da RN-156)
    s = setPayment(s, ids[4], 'cash').state;
    const p = paymentSummary(s);
    assert.deepEqual([p.pix, p.card, p.cash, p.pending, p.exempt], [2, 1, 1, 5, 1 + 2]);
    assert.equal(p.collected, 4 * 1800);
    assert.equal(p.operational, 4 * 1500);
    assert.equal(p.cashbackRetained, 4 * 300);
    assert.equal(p.expected, 9 * 1800, 'linha isenta não entra no esperado');
    assert.equal(p.rows.find((r) => r.pid === 'T1G1').method, 'exempt');
  });

  test('RN-127/RN-132/RN-153: zerar (APAGAR TUDO) apaga peladas e aportes, mantém Pix e cadastro e recomeça o 1º ciclo', () => {
    const draft = pel('b', '2026-08-09T09:00:00', [L('x')], { status: 'draft' });
    const s = [pel('a', '2026-08-02T09:00:00', [L('x')])];
    let f = setPixConfig(fin(), { pixKey: 'chave' });
    f = addContribution(f, { pid: 'x', amount: '30' }).finance;
    assert.deepEqual(resetPreview([...s, draft], f), { peladas: 2, started: 1, contributions: 1, live: false, draft: true, official: true });
    assert.equal(resetWord(f), 'APAGAR TUDO', 'RN-153: já no ciclo oficial, a palavra é a mais forte');
    assert.throws(() => resetCycle({ sessions: [...s, draft], finance: f, confirm: 'APAGAR TUDO' }), /rascunho/, 'RN-132: rascunho bloqueia o zerar');
    assert.throws(() => resetCycle({ sessions: s, finance: f, confirm: 'ZERAR' }), /Digite APAGAR TUDO/);
    const r = resetCycle({ sessions: s, finance: f, confirm: ' apagar tudo ' }, '2027-01-01T00:00:00');
    assert.deepEqual(r.sessions, []);
    assert.deepEqual(r.finance.contributions, []);
    assert.equal(r.finance.pixKey, 'chave');
    assert.equal(r.finance.mode, 'official');
    assert.equal(r.finance.cycleStart, '2027-01-01T00:00:00');
    assert.deepEqual(cycleList(r.finance).map((c) => [c.id, c.start, c.open]), [[FIRST_CYCLE_ID, '2027-01-01T00:00:00', true]], 'ciclos voltam ao 1º');
    assert.throws(() => resetCycle({ sessions: [pel('c', '2026-08-02T09:00:00', [L('x')], { status: 'live' })], finance: f, confirm: 'APAGAR TUDO' }), /andamento/);
  });
});

suite('Financeiro — proteções (RN-120, RN-129 a RN-132)', () => {
  test('RN-120: R$ 3 só com pelada paga (Pix, Cartão, Dinheiro); pendente e isento não geram; caixa e cashback batem', () => {
    const ps = [L('pix'), L('card'), L('cash'), L('pend'), L('isen'), G('gol')];
    const s = [pel('a', '2026-08-02T09:00:00', ps, { payments: { pix: 'pix', card: 'card', cash: 'cash', isen: 'exempt' } })];
    const recs = attendanceRecords(s);
    assert.deepEqual(recs.filter((r) => r.credited).map((r) => r.pid), ['pix', 'card', 'cash']);
    assert.equal(cycleCashback('pend', s, fin(), FIRST_CYCLE_ID).total, 0);
    assert.equal(cycleCashback('isen', s, fin(), FIRST_CYCLE_ID).total, 0);
    assert.equal(cycleCashback('gol', s, fin(), FIRST_CYCLE_ID).total, 0, 'goleiro continua só com aportes');
    assert.equal(cycleCashback('cash', s, fin(), FIRST_CYCLE_ID).total, 300);
    assert.equal(groupCashback(s, fin(), FIRST_CYCLE_ID).line, paymentSummary(s[0]).cashbackRetained, 'o que o caixa reteve = cashback prometido');
    assert.ok(isPaid('cash') && !isPaid('exempt') && !isPaid(null));
  });

  test('RN-129: ranking guardado no encerramento não muda se uma pelada for excluída depois; exclusão bloqueada', () => {
    const s = [
      pel('a', '2026-08-02T09:00:00', [L('ana', 'Ana'), L('bia', 'Bia'), G('gu', 'Gu')]),
      pel('b', '2026-08-09T09:00:00', [L('ana', 'Ana')]),
      pel('c', '2026-12-01T09:00:00', [L('bia', 'Bia')]), // folga
      pel('d', '2026-12-08T09:00:00', [L('bia', 'Bia')], { status: 'draft' }),
    ];
    const f = closeCycle(fin(), { sessions: s }, '2026-11-20T12:00:00').finance;
    const r = cycleRanking(s.filter((x) => x.id !== 'b'), f, FIRST_CYCLE_ID, 'line');
    assert.ok(r.frozen);
    assert.equal(r.total, 2);
    assert.deepEqual(r.rows.map((x) => [x.name, x.count]), [['Ana', 2], ['Bia', 1]], 'blindado contra a exclusão');
    assert.deepEqual(cycleRanking([], f, FIRST_CYCLE_ID, 'gk').rows.map((x) => x.name), ['Gu']);
    assert.equal(closedCycleOf(s[0], f).id, FIRST_CYCLE_ID);
    assert.throws(() => assertSessionDeletable(s[1], f), /já encerrado/);
    assert.equal(closedCycleOf(s[2], f), null, 'pelada da folga pode ser excluída');
    assert.equal(closedCycleOf(s[3], f), null, 'rascunho não é bloqueado');
    assert.equal(closedCycleOf(s[0], fin()), null, 'ciclo aberto: livre');
  });

  test('RN-130: reabrir o último ciclo encerrado (na folga ou desfazendo um ciclo novo ainda vazio)', () => {
    const s = [pel('a', '2026-08-02T09:00:00', [L('ana')]), pel('b', '2026-12-01T09:00:00', [L('ana')])];
    assert.equal(reopenInfo(fin(), s), null);
    assert.throws(() => reopenCycle(fin(), s), /Não há ciclo encerrado/);
    let f = closeCycle(fin(), { label: '2º semestre de 2026', sessions: s }, '2026-11-20T12:00:00').finance;
    const back = reopenCycle(f, s).finance;
    assert.equal(currentCycle(back).id, FIRST_CYCLE_ID);
    assert.equal(back.cycles[0].frozen, undefined, 'ranking guardado é descartado');
    assert.equal(cycleRanking(s, back, FIRST_CYCLE_ID, 'line').total, 2, 'a pelada da folga volta a contar');
    // ciclo novo vazio é desfeito; com pelada, não dá mais
    const started = startCycle(f, { label: '1º semestre de 2027' }, '2027-01-05T08:00:00').finance;
    const info = reopenInfo(started, s);
    assert.equal(info.drop.label, '1º semestre de 2027');
    assert.equal(info.blocked, '');
    const undone = reopenCycle(started, s).finance;
    assert.deepEqual(cycleList(undone).map((c) => [c.label, c.open]), [['2º semestre de 2026', true]]);
    const used = [...s, pel('c', '2027-01-10T09:00:00', [L('ana')])];
    assert.throws(() => reopenCycle(started, used), /já tem peladas/);
    f = addContribution(started, { pid: 'g', name: 'G', amount: '30', at: '2027-01-06T10:00:00' }).finance;
    assert.ok(reopenInfo(f, s).blocked, 'aporte no ciclo novo também bloqueia');
  });

  test('RN-131: extrato mostra todos os períodos anteriores e o acerto da festa registrado', () => {
    const paid = { payments: { rog: 'pix' } };
    const s = [
      pel('a', '2025-03-01T09:00:00', [L('rog', 'Rogério')], paid),
      pel('b', '2026-03-01T09:00:00', [L('rog', 'Rogério')], paid),
      pel('c', '2027-03-01T09:00:00', [L('rog', 'Rogério')], paid),
    ];
    let f = turn(fin(), '2026-01-01T00:00:00', '2026-01-02T00:00:00', '2026', true);
    f = turn(f, '2027-01-01T00:00:00', '2027-01-02T00:00:00', '2027', true);
    let st = statement('rog', s, f);
    assert.deepEqual(st.previousCashbacks.map((p) => [p.sinceLabel, p.total]), [['2026', 300], ['1º ciclo', 300]], 'dois períodos zerados, mais recente primeiro');
    const key = st.previousCashbacks[1].periodKey;
    f = settleParty(f, { pid: 'rog', name: 'Rogério', periodKey: key, cents: 300, note: 'pagou a diferença' }, '2026-01-10T10:00:00').finance;
    assert.throws(() => settleParty(f, { pid: 'rog', periodKey: key }), /já foi registrado/);
    st = statement('rog', s, f);
    assert.equal(st.previousCashbacks[1].settlement.note, 'pagou a diferença');
    assert.equal(st.previousCashbacks[1].total, 300, 'o acerto não altera o cashback');
    assert.equal(st.previousCashbacks[0].settlement, null);
    const id = st.previousCashbacks[1].settlement.id;
    assert.equal(unsettleParty(f, id).partySettlements.length, 0);
  });

  test('RN-155: presença única "X/Y · Z%", cada atleta uma vez, goleiros em cima; padrão por presença', () => {
    const players = [L('zeca', 'Zeca'), G('vito', 'Vito (Gol)'), L('ary', 'Ary'), G('abel', 'Abel (Gol)'), L('bia', 'Bia'), L('caio', 'Caio')];
    const paid = { zeca: 'pix', ary: 'card', bia: 'cash', caio: 'pix' };
    const s = [
      pel('a', '2026-11-22T09:00:00', [L('zeca', 'Zeca'), L('ary', 'Ary'), G('vito', 'Vito (Gol)'), G('abel', 'Abel (Gol)')], { payments: paid }),
      pel('b', '2026-11-29T09:00:00', [L('zeca', 'Zeca'), L('bia', 'Bia'), G('abel', 'Abel (Gol)')], { payments: paid }),
      pel('c', '2026-12-06T09:00:00', [L('zeca', 'Zeca'), L('bia', 'Bia'), L('caio', 'Caio'), G('abel', 'Abel (Gol)')], { payments: { zeca: 'pix', caio: 'pix' } }),
      pel('d', '2026-12-09T09:00:00', [L('caio', 'Caio')], { payments: paid }),
    ];
    const f = addContribution(fin(), { pid: 'vito', name: 'Vito (Gol)', amount: '30', at: '2026-12-01T10:00:00' }).finance;
    const t = cashbackTable(players, s, f);
    assert.equal(t.sort, 'presence');
    assert.deepEqual(t.goalkeepers.map((r) => [r.name, r.presence]), [['Abel (Gol)', '3/4 · 75%'], ['Vito (Gol)', '1/4 · 25%']]);
    // Zeca 3/4; Bia e Caio 2/4 (RN-158: empate pela ordem alfabética — o cashback maior do Caio não conta); Ary 1/4.
    assert.deepEqual(t.line.map((r) => [r.position, r.name, r.presence, r.cashbackCents]), [
      [1, 'Zeca', '3/4 · 75%', 900], [2, 'Bia', '2/4 · 50%', 300], [3, 'Caio', '2/4 · 50%', 600], [4, 'Ary', '1/4 · 25%', 300],
    ]);
    const ids = [...t.goalkeepers, ...t.line].map((r) => r.pid);
    assert.equal(new Set(ids).size, ids.length, 'ninguém repetido entre as seções');
    for (const r of [...t.goalkeepers, ...t.line]) assert.ok(!('line' in r) && !('gk' in r), 'sem colunas separadas de linha e gol');
    const abel = t.goalkeepers[0];
    assert.deepEqual([abel.contribCents, abel.cashbackCents], [0, 0], 'presença no gol não gera cashback automático');
    assert.deepEqual([t.goalkeepers[1].contribCents, t.goalkeepers[1].cashbackCents], [3000, 3000], 'cashback do goleiro vem do aporte');
    assert.deepEqual(cashbackTable(players, s, f, 'BI').line.map((r) => r.name), ['Bia'], 'busca por nome, sem diferenciar maiúsculas');
    assert.equal(presenceText(0, 4), '0/4 · 0%');
    assert.equal(presenceText(0, 0), '0/0 · 0%');
    assert.equal(presenceText(2, 3), '2/3 · 67%');
  });

  test('RN-155: alternância para ordem alfabética (A–Z) nas duas seções; só duas ordens', () => {
    const players = [L('zeca', 'Zeca'), G('vito', 'Vito (Gol)'), L('ary', 'Ary'), G('abel', 'Abel (Gol)'), L('bia', 'Bia')];
    const s = [
      pel('a', '2026-11-22T09:00:00', [L('zeca', 'Zeca'), G('vito', 'Vito (Gol)')]),
      pel('b', '2026-11-29T09:00:00', [L('zeca', 'Zeca'), L('bia', 'Bia'), G('vito', 'Vito (Gol)')]),
    ];
    assert.deepEqual(CASHBACK_SORTS, ['presence', 'alpha']);
    const p = cashbackTable(players, s, fin());
    assert.deepEqual(p.goalkeepers.map((r) => r.name), ['Vito (Gol)', 'Abel (Gol)']);
    assert.deepEqual(p.line.map((r) => r.name), ['Zeca', 'Bia', 'Ary']);
    const a = cashbackTable(players, s, fin(), '', 'alpha');
    assert.equal(a.sort, 'alpha');
    assert.deepEqual(a.goalkeepers.map((r) => r.name), ['Abel (Gol)', 'Vito (Gol)']);
    assert.deepEqual(a.line.map((r) => r.name), ['Ary', 'Bia', 'Zeca']);
    assert.equal(cashbackTable(players, s, fin(), '', 'qualquer').sort, 'presence', 'ordem desconhecida volta ao padrão');
  });

  test('RN-155: entrada de linha que jogou no gol fica só na Linha, com a presença total (sem repetir)', () => {
    const players = [L('cris', 'Cris'), G('davi', 'Davi (Gol)')];
    const s = [
      pel('a', '2026-11-22T09:00:00', [L('cris', 'Cris'), G('davi', 'Davi (Gol)')], { payments: { cris: 'pix' } }),
      pel('b', '2026-11-29T09:00:00', [G('cris', 'Cris'), G('davi', 'Davi (Gol)')]),
    ];
    const t = cashbackTable(players, s, fin());
    assert.deepEqual(t.goalkeepers.map((r) => r.name), ['Davi (Gol)']);
    assert.deepEqual(t.line.map((r) => [r.name, r.presence, r.cashbackCents]), [['Cris', '2/2 · 100%', 300]]);
    const gone = cashbackTable([L('cris', 'Cris')], s, fin());
    assert.deepEqual(gone.goalkeepers.map((r) => [r.name, r.removed]), [['Davi (Gol)', true]], 'fora do cadastro: seção da última presença');
  });


  test('RN-158: colocação 1º, 2º… e corte exato de 4 goleiros e 32 de linha por presença (empate: ordem alfabética)', () => {
    assert.equal(ordinal(1), '1º');
    assert.equal(ordinal(32), '32º');
    // 6 goleiros e 36 de linha; presenças decrescentes com empates na fronteira (4º/5º no gol, 32º/33º na linha).
    const pad = (i) => String(i).padStart(2, '0');
    const gks = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'].map((id, i) => G(id, `Gol ${String.fromCharCode(70 - i)}`)); // nomes F…A
    const lines = Array.from({ length: 36 }, (_, i) => L(`L${pad(i + 1)}`, `Atleta ${pad(36 - i)}`)); // nomes invertidos
    // presenças: G1=4, G2=3, G3=2, G4=G5=1 (empate no corte), G6=0. Linha: L01..L30 = 3; L31..L34 = 2 (empate no corte); L35 = 1; L36 = 0
    const gkCount = { G1: 4, G2: 3, G3: 2, G4: 1, G5: 1, G6: 0 };
    const lineCount = (i) => (i <= 30 ? 3 : i <= 34 ? 2 : i === 35 ? 1 : 0);
    const s = [0, 1, 2, 3].map((k) => pel(`p${k}`, `2026-11-${10 + k}T09:00:00`, [
      ...gks.filter((g) => gkCount[g.id] > k),
      ...lines.filter((l, i) => lineCount(i + 1) > k),
    ], { payments: Object.fromEntries(lines.map((l) => [l.id, k % 2 ? 'pix' : 'cash'])) }));
    const f = addContribution(fin(), { pid: 'G5', name: 'Gol B', amount: '100', at: '2026-11-12T10:00:00' }).finance;
    const t = cashbackTable([...gks, ...lines], s, f);
    assert.deepEqual(t.cut, { gk: 4, line: 32 });
    assert.deepEqual(t.goalkeepers.map((r) => [r.position, r.name, r.count, r.qualified]), [
      [1, 'Gol F', 4, true], [2, 'Gol E', 3, true], [3, 'Gol D', 2, true],
      [4, 'Gol B', 1, true], [5, 'Gol C', 1, false], // empate em 1: ordem alfabética decide (B antes de C)
      [null, 'Gol A', 0, false], // sem presença: sem colocação
    ]);
    assert.equal(t.goalkeepers.filter((r) => r.qualified).length, 4, 'exatamente 4 goleiros dentro');
    assert.ok(t.cutTie.gk, 'empate na fronteira do gol sinalizado');
    const gkB = t.goalkeepers.find((r) => r.name === 'Gol B');
    assert.equal(gkB.cashbackCents, 10000, 'aporte não muda a colocação');
    assert.equal(t.line.filter((r) => r.qualified).length, 32, 'exatamente 32 de linha dentro');
    assert.deepEqual(t.line.map((r) => r.position), [...Array.from({ length: 35 }, (_, i) => i + 1), null]);
    const at = (pos) => t.line.find((r) => r.position === pos);
    assert.deepEqual([at(32).count, at(33).count], [2, 2], 'empate de presença na fronteira da linha');
    assert.ok(at(31).name.localeCompare(at(32).name, 'pt-BR') < 0 && at(32).name.localeCompare(at(33).name, 'pt-BR') < 0, 'empate: ordem alfabética');
    assert.ok(at(32).qualified && !at(33).qualified);
    assert.ok(t.cutTie.line);
    for (const r of t.line) if (r.position) assert.ok(r.qualified === r.position <= 32);
  });

  test('RN-158: A–Z e busca mantêm a colocação e o corte calculados por presença', () => {
    const players = [L('zeca', 'Zeca'), L('ary', 'Ary'), L('bia', 'Bia'), G('vito', 'Vito (Gol)'), G('abel', 'Abel (Gol)')];
    const s = [
      pel('a', '2026-11-22T09:00:00', [L('zeca', 'Zeca'), L('bia', 'Bia'), G('vito', 'Vito (Gol)')]),
      pel('b', '2026-11-29T09:00:00', [L('zeca', 'Zeca'), L('ary', 'Ary'), G('vito', 'Vito (Gol)'), G('abel', 'Abel (Gol)')]),
    ];
    const p = cashbackTable(players, s, fin());
    const a = cashbackTable(players, s, fin(), '', 'alpha');
    const key = (r) => [r.name, r.position, r.qualified];
    assert.deepEqual(p.line.map(key), [['Zeca', 1, true], ['Ary', 2, true], ['Bia', 3, true]]);
    assert.deepEqual(a.line.map(key), [['Ary', 2, true], ['Bia', 3, true], ['Zeca', 1, true]], 'A–Z só muda a ordem de exibição');
    assert.deepEqual(a.goalkeepers.map(key), [['Abel (Gol)', 2, true], ['Vito (Gol)', 1, true]]);
    assert.deepEqual(cashbackTable(players, s, fin(), 'bia').line.map(key), [['Bia', 3, true]], 'busca mostra a colocação real');
  });
  test('Goleiro excluído do cadastro que só tem aportes continua com extrato acessível', () => {
    const f = addContribution(fin(), { pid: 'gk-x', name: 'Goleiro X', amount: '50' }).finance;
    const list = financeAthletes([{ id: 'ana', name: 'Ana' }], [pel('a', '2026-08-02T09:00:00', [L('bia', 'Bia')])], f);
    assert.deepEqual(list.map((x) => [x.name, x.removed]), [['Ana', false], ['Bia', true], ['Goleiro X', true]]);
    assert.equal(statement('gk-x', [], f).cashback.total, 5000);
  });
});

suite('Financeiro — pagamento na chamada e fechamento de caixa (RN-139, RN-140)', () => {
  const fee = FINANCE_RULES.lineFee;

  test('Chamada: tocar marca, tocar de novo desmarca (pendente); trocar de forma substitui', () => {
    assert.deepEqual(CALL_PAYMENT_METHODS, ['pix', 'card', 'cash']);
    let p = toggleCallPayment({}, 'a', 'pix');
    assert.deepEqual(p, { a: 'pix' });
    p = toggleCallPayment(p, 'a', 'cash');
    assert.deepEqual(p, { a: 'cash' }, 'troca de forma');
    const before = { ...p };
    const off = toggleCallPayment(p, 'a', 'cash');
    assert.deepEqual(off, {}, 'toque no botão ativo volta para pendente');
    assert.deepEqual(p, before, 'não altera o mapa recebido');
    assert.throws(() => toggleCallPayment({}, 'a', 'exempt'), /inválida/);
    assert.throws(() => toggleCallPayment({}, 'a', 'boleto'), /inválida/);
  });

  test('Chamada: desmarcar a presença descarta o pagamento marcado', () => {
    assert.deepEqual(keepCallPayments({ a: 'pix', b: 'card', c: 'cash' }, ['a', 'c']), { a: 'pix', c: 'cash' });
    assert.deepEqual(keepCallPayments({ a: 'lixo' }, ['a']), {}, 'valor inválido é descartado');
  });

  test('Sorteio leva os pagamentos da chamada para a pelada (só linha presente; goleiro segue isento)', () => {
    const base = mkSession([5, 5], { goalkeepers: 1 });
    const call = { T1P1: 'pix', T1P2: 'card', T2P1: 'cash', G1: 'pix', fora: 'pix' };
    const pay = drawPayments(base.snapshot, call);
    assert.deepEqual(pay, { T1P1: 'pix', T1P2: 'card', T2P1: 'cash' });
    const draw = { teams: Object.values(base.teams).map((t) => ({ line: t.line, gks: [] })), seed: 1, metrics: {}, ref: 2, withoutGk: [], unusedGoalkeepers: [] };
    const s = createSession({ title: 'X', config: base.config, snapshots: base.snapshot, draw, gkOrder: ['G1'], payments: pay });
    validate(s);
    assert.deepEqual(s.payments, pay);
    const r = paymentSummary(s);
    assert.equal(r.pix, 1);
    assert.equal(r.card, 1);
    assert.equal(r.cash, 1);
    assert.equal(r.pending, 7);
    // refazer sorteio: o que a pelada já tinha prevalece sobre a chamada
    const merged = drawPayments(s.snapshot, { T1P1: 'cash', T1P3: 'pix' }, s.payments);
    assert.equal(merged.T1P1, 'pix');
    assert.equal(merged.T1P3, 'pix');
    const s2 = redraw(s, { draw, payments: merged });
    assert.deepEqual(s2.payments, merged);
    assert.deepEqual(createSession({ title: 'Y', config: base.config, snapshots: base.snapshot, draw }).payments, {}, 'sem chamada: todos pendentes');
  });

  test('Chamada: atleta já na pelada em rascunho/ao vivo usa o pagamento da pelada; encerrada não', () => {
    let s = mkSession([5, 5]);
    s = setPayment(s, 'T1P1', 'card').state;
    assert.deepEqual(callPaymentOf({ T1P1: 'pix' }, s, 'T1P1'), { sid: s.id, method: 'card' });
    assert.deepEqual(callPaymentOf({ X: 'pix' }, s, 'X'), { sid: null, method: 'pix' }, 'fora da pelada: chamada');
    assert.deepEqual(callPaymentOf({}, { ...s, status: 'draft' }, 'T1P2'), { sid: s.id, method: null });
    assert.deepEqual(callPaymentOf({}, { ...s, status: 'finished' }, 'T1P1'), { sid: null, method: null }, 'encerrada: só pela aba Caixa');
    assert.deepEqual(callPaymentOf({}, null, 'T1P1'), { sid: null, method: null });
  });

  test('Fechamento de caixa: por forma, pendentes listados e soma geral batendo com o esperado', () => {
    let s = mkSession([5, 5], { goalkeepers: 2 });
    const marks = { T1P1: 'pix', T1P2: 'pix', T1P3: 'pix', T1P4: 'card', T1P5: 'card', T2P1: 'cash' };
    for (const [pid, m] of Object.entries(marks)) s = setPayment(s, pid, m).state;
    s = { ...s, payments: { ...s.payments, T2P2: 'exempt' } }; // isento de linha antigo (antes da RN-156)
    const r = cashReport(s);
    assert.deepEqual(r.methods.map((m) => [m.method, m.count, m.cents]), [['pix', 3, 3 * fee], ['card', 2, 2 * fee], ['cash', 1, fee]]);
    assert.deepEqual(r.pending.map((x) => x.pid).sort(), ['T2P3', 'T2P4', 'T2P5']);
    assert.equal(r.pendingCents, 3 * fee);
    assert.equal(r.lineCount, 10);
    assert.equal(r.exemptLine, 1);
    assert.equal(r.goalkeepers, 2, 'goleiros fora do esperado');
    assert.equal(r.total, 6 * fee);
    assert.equal(r.expected, 9 * fee, '10 de linha − 1 isento');
    assert.equal(r.difference, 3 * fee);
    assert.ok(!r.balanced);
    assert.equal(r.total + r.pendingCents, r.expected, 'recebido + pendente = esperado');
    for (const pid of ['T2P3', 'T2P4', 'T2P5']) s = setPayment(s, pid, 'pix').state;
    const done = cashReport(s);
    assert.ok(done.balanced);
    assert.equal(done.pending.length, 0);
    assert.equal(done.total, done.expected);
    assert.equal(done.methods[0].count, 6);
    assert.equal(formatMoney(done.total), formatMoney(9 * fee));
  });

  test('RN-156: atleta de linha só registra Pix, Cartão ou Dinheiro; "Isento" antigo continua lido; goleiro segue isento', () => {
    assert.deepEqual(CALL_PAYMENT_METHODS.map((m) => PAYMENT_METHODS[m]), ['Pix', 'Cartão', 'Dinheiro']);
    let s = mkSession([5], { gks: [1] });
    assert.throws(() => setPayment(s, 'T1P1', 'exempt'), /Pix, Cartão ou Dinheiro/);
    for (const m of CALL_PAYMENT_METHODS) assert.equal(setPayment(s, 'T1P1', m).state.payments.T1P1, m);
    assert.equal(setPayment(s, 'T1G1', 'exempt').state.payments.T1G1, 'exempt', 'goleiro continua isento');
    assert.throws(() => setPayment(s, 'T1G1', 'pix'), /Goleiro é isento/);
    s = { ...s, payments: { T1P2: 'exempt' } }; // registro antigo
    assert.equal(paymentSummary(s).rows.find((r) => r.pid === 'T1P2').method, 'exempt', 'histórico preservado');
    assert.equal(cashReport(s).exemptLine, 1);
    assert.equal(setPayment(s, 'T1P2', 'pix').state.payments.T1P2, 'pix', 'dá para trocar o antigo por uma forma paga');
    assert.equal(setPayment(s, 'T1P2', null).state.payments.T1P2, undefined, 'ou voltar a pendente');
  });

  test('Fechamento de caixa segue a regra do cashback: só pago gera os R$ 3 (RN-120 intacta)', () => {
    let s = mkSession([5]);
    s = setPayment(s, 'T1P1', 'cash').state;
    s = { ...s, payments: { ...s.payments, T1P2: 'exempt' } }; // registro antigo (antes da RN-156)
    const recs = attendanceRecords([{ ...s, createdAt: '2026-11-20T20:00:00' }], {});
    assert.equal(recs.filter((x) => x.credited).length, 1);
    assert.equal(cashReport(s).total, fee);
  });
});

suite('Financeiro — resumo do total de cashback (RN-179)', () => {
  test('Sem presença paga nem aporte: tudo zerado', () => {
    const players = [L('ana', 'Ana'), G('gil', 'Gil (Gol)')];
    const s = [pel('a', '2026-11-22T09:00:00', [L('ana', 'Ana'), G('gil', 'Gil (Gol)')])]; // linha pendente
    const t = cashbackTable(players, s, fin());
    assert.deepEqual(t.totals, { total: 0, line: 0, gk: 0, games: 0, paidGames: 0, contrib: 0, athletes: 0 });
    assert.deepEqual(cashbackTable([], [], fin()).totals.total, 0, 'sem atletas nem peladas');
    assert.deepEqual(cashbackTotals(), { total: 0, line: 0, gk: 0, games: 0, paidGames: 0, contrib: 0, athletes: 0 });
  });

  test('Presenças pagas + aportes: total, subtotais por seção e por origem batem com o grupo', () => {
    const players = [L('ana', 'Ana'), L('beto', 'Beto'), L('caio', 'Caio'), G('gil', 'Gil (Gol)'), G('hugo', 'Hugo (Gol)')];
    const s = [
      pel('a', '2026-11-22T09:00:00', [L('ana', 'Ana'), L('beto', 'Beto'), L('caio', 'Caio'), G('gil', 'Gil (Gol)')], { payments: { ana: 'pix', beto: 'cash' } }),
      pel('b', '2026-11-29T09:00:00', [L('ana', 'Ana'), L('caio', 'Caio'), G('gil', 'Gil (Gol)'), G('hugo', 'Hugo (Gol)')], { payments: { ana: 'card', caio: 'pix' } }),
    ];
    let f = addContribution(fin(), { pid: 'gil', name: 'Gil (Gol)', amount: '30', at: '2026-11-25T10:00:00' }).finance;
    f = addContribution(f, { pid: 'beto', name: 'Beto', amount: '50', at: '2026-11-26T10:00:00' }).finance;
    const t = cashbackTable(players, s, f);
    // Linha: Ana 2 pagas (6) + Beto 1 paga (3) + aporte 50 + Caio 1 paga (3; a outra pendente) = 62. Gol: Gil aporte 30; Hugo 0.
    assert.deepEqual(t.totals, { total: 9200, line: 6200, gk: 3000, games: 1200, paidGames: 4, contrib: 8000, athletes: 4 });
    assert.equal(t.totals.line + t.totals.gk, t.totals.total, 'seções somam o total');
    assert.equal(t.totals.games + t.totals.contrib, t.totals.total, 'origens somam o total');
    assert.equal(t.totals.total, groupCashback(s, f, cycleList(f)[0].id).total, 'igual ao total do grupo (aba Aportes)');
    const rows = [...t.goalkeepers, ...t.line];
    assert.equal(rows.reduce((a, r) => a + r.cashbackCents, 0), t.totals.total, 'igual à soma da coluna Cashback');
  });

  test('Busca e ordem não mudam o total; marcar pagamento atualiza o total', () => {
    const players = [L('ana', 'Ana'), L('beto', 'Beto')];
    const s = [pel('a', '2026-11-22T09:00:00', [L('ana', 'Ana'), L('beto', 'Beto')], { payments: { ana: 'pix' } })];
    const full = cashbackTable(players, s, fin()).totals;
    assert.deepEqual(cashbackTable(players, s, fin(), 'beto', 'alpha').totals, full, 'o resumo é de todos, não só da busca');
    assert.equal(full.total, 300);
    const paid = [{ ...s[0], payments: { ana: 'pix', beto: 'cash' } }];
    assert.equal(cashbackTable(players, paid, fin()).totals.total, 600, 'pagamento novo entra no total');
    const gkOnly = [pel('b', '2026-11-29T09:00:00', [G('gil', 'Gil (Gol)')])];
    assert.equal(cashbackTable([G('gil', 'Gil (Gol)')], gkOnly, fin()).totals.total, 0, 'presença no gol não gera cashback');
  });
});

suite('Financeiro — duração do campo, valores com vigência e resultado do dia (RN-180)', () => {
  const day = (id, date, line, payments) => pel(id, date, [...line.map((x) => L(x)), G('gol', 'Gol (Gol)')], { payments });

  test('Seleção 1h / 1h30 / 2h: exatamente três opções, padrão 2h, inválida recusada', () => {
    assert.deepEqual(FIELD_DURATIONS.map((d) => d.label), ['1h', '1h30', '2h']);
    assert.equal(DEFAULT_FIELD_DURATION, 120);
    const s = mkSession([5, 5]);
    assert.equal(fieldDurationOf(s), 120, 'sem escolha salva = 2h');
    const before = JSON.stringify(s);
    const r = setFieldDuration(s, 90);
    assert.equal(r.state.fieldDuration, 90);
    assert.equal(fieldDurationOf(r.state), 90);
    assert.equal(JSON.stringify(s), before, 'não muta o estado recebido');
    assert.equal(fieldDurationOf(setFieldDuration(r.state, '60').state), 60);
    assert.throws(() => setFieldDuration(s, 45), /Duração inválida/);
    assert.equal(fieldDurationOf({ fieldDuration: 75 }), 120, 'valor estranho da nuvem cai no padrão');
  });

  test('Separação do dia: recebido, campo pela duração, cashback só da linha paga e sobra', () => {
    const s = day('a', '2026-12-16T20:00:00', ['a', 'b', 'c', 'd'], { a: 'pix', b: 'card', c: 'cash' }); // d pendente
    let r = dayClosing(s, fin());
    assert.deepEqual([r.durationLabel, r.received, r.field, r.cashback, r.leftover, r.short, r.saved], ['2h', 5400, 24000, 900, -19500, true, false]);
    r = dayClosing({ ...s, fieldDuration: 60 }, fin());
    assert.deepEqual([r.field, r.leftover], [16000, 5400 - 16000 - 900]);
    // 19 de linha pagos (como no print): R$ 342 − campo 2h R$ 240 − cashback R$ 57 = R$ 45.
    const ids = Array.from({ length: 19 }, (_, i) => `p${i}`);
    const full = day('b', '2026-12-16T20:00:00', ids, Object.fromEntries(ids.map((x) => [x, 'pix'])));
    r = dayClosing(full, fin());
    assert.deepEqual([r.received, r.field, r.cashback, r.leftover, r.short], [34200, 24000, 5700, 4500, false]);
    assert.equal(dayClosing({ ...full, fieldDuration: 90 }, fin()).leftover, 34200 - 20000 - 5700);
  });

  test('Reajuste com data de vigência não altera dias anteriores; mesma data substitui; exclusão volta à faixa anterior', () => {
    const old = day('o', '2026-12-09T20:00:00', ['a', 'b'], { a: 'pix', b: 'pix' });
    const neu = day('n', '2026-12-23T20:00:00', ['a', 'b'], { a: 'pix', b: 'pix' });
    let f = fin();
    assert.deepEqual([pricesOn(f, '2026-12-09').peladaFee, pricesOn(f, null).field[120]], [1800, 24000], 'sem faixa: valores iniciais');
    f = setPrices(f, { from: '2026-12-20', peladaFee: '20,00', field: { 60: '170', 90: '210', 120: '260' } }, '2026-12-18T10:00:00').finance;
    assert.equal(sessionPrices(old, f).peladaFee, 1800, 'dia anterior mantém R$ 18');
    assert.equal(sessionPrices(neu, f).peladaFee, 2000, 'dia da vigência em diante: R$ 20');
    assert.deepEqual([pricesOn(f, '2026-12-19').field[120], pricesOn(f, '2026-12-20').field[120]], [24000, 26000]);
    const o = dayClosing(old, f);
    const n = dayClosing(neu, f);
    assert.deepEqual([o.received, o.field, o.cashback], [3600, 24000, 600]);
    assert.deepEqual([n.received, n.field, n.cashback, n.leftover], [4000, 26000, 600, 4000 - 26000 - 600]);
    const rep = cashReport(neu, f);
    assert.deepEqual([rep.fee, rep.total, rep.expected], [2000, 4000, 4000], 'fechamento usa o valor da data');
    assert.equal(paymentSummary(neu, f).operational, 2 * 1700, 'cashback continua R$ 3; o operacional é o resto');
    assert.equal(cashReport(old, f).total, 3600);
    // Mesma data substitui a faixa (sem duplicar).
    const f2 = setPrices(f, { from: '2026-12-20', peladaFee: '19', field: { 60: '170', 90: '210', 120: '250' } }).finance;
    assert.equal(f2.prices.length, 1);
    assert.equal(pricesOn(f2, '2026-12-25').peladaFee, 1900);
    assert.equal(pricesOn(removePrices(f2, f2.prices[0].id), '2026-12-25').peladaFee, 1800, 'sem a faixa, volta ao valor anterior');
    assert.equal(peladasFrom([old, neu], '2026-12-20'), 1, 'quantas peladas o reajuste alcança');
    assert.deepEqual(priceHistory(f2).map((p) => p.from), ['2026-12-20']);
  });

  test('Validação da tabela: data obrigatória, valores positivos e pelada ≥ cashback', () => {
    const ok = { from: '2027-01-01', peladaFee: '18', field: { 60: '160', 90: '200', 120: '240' } };
    assert.throws(() => setPrices(fin(), { ...ok, from: '' }), /data de vigência/);
    assert.throws(() => setPrices(fin(), { ...ok, from: '2027-02-31' }), /data de vigência/);
    assert.throws(() => setPrices(fin(), { ...ok, peladaFee: '2,00' }), /menor que o cashback/);
    assert.throws(() => setPrices(fin(), { ...ok, field: { 60: '0', 90: '200', 120: '240' } }), /Campo 1h: valor inválido/);
    assert.throws(() => setPrices(fin(), { ...ok, field: { 60: 'abc', 90: '200', 120: '240' } }), /Campo 1h: valor inválido/);
    assert.equal(setPrices(fin(), ok).finance.prices[0].field[90], 20000);
  });

  test('Persistência e compatibilidade: duração e tabela sobrevivem ao JSON; dados antigos/corrompidos caem no padrão', () => {
    const f = setPrices(fin(), { from: '2027-01-01', peladaFee: '20', field: { 60: '1', 90: '2', 120: '3' } }).finance;
    const back = financeSettings(JSON.parse(JSON.stringify({ finance: f })));
    assert.equal(pricesOn(back, '2027-01-05').peladaFee, 2000);
    assert.deepEqual(financeSettings({}).prices, [], 'nuvem sem tabela = lista vazia');
    const bad = { prices: [{ id: 'x', from: '2026-01-01', peladaFee: 'abc', field: { 60: -5 } }, { id: 'y', from: 'ontem' }, null] };
    const p = pricesOn(bad, '2026-06-01');
    assert.deepEqual([p.peladaFee, p.field[60], p.field[120]], [1800, 16000, 24000]);
    const s = setFieldDuration(mkSession([5, 5]), 60).state;
    assert.equal(fieldDurationOf(JSON.parse(JSON.stringify(s))), 60);
    assert.equal(dayClosing({ snapshot: {} }, undefined).field, 24000, 'pelada sem data nem duração: padrão seguro');
  });
});

suite('Financeiro — cashback por presença com vigência (RN-181)', () => {
  const ok = { from: '2026-12-20', peladaFee: '18', field: { 60: '160', 90: '200', 120: '240' } };

  test('Edição e validação: R$ 0 a R$ 5 aceitos, negativo e inválido recusados, pelada ≥ cashback', () => {
    const cb = (v) => pricesOn(setPrices(fin(), { ...ok, cashback: v }).finance, '2026-12-25').cashback;
    assert.deepEqual([cb('2'), cb('4,00'), cb('5'), cb('0,00'), cb('0'), cb('R$ 0')], [200, 400, 500, 0, 0, 0]);
    assert.throws(() => setPrices(fin(), { ...ok, cashback: '-2' }), /Cashback por presença: valor inválido/);
    assert.throws(() => setPrices(fin(), { ...ok, cashback: -100 }), /Cashback por presença: valor inválido/);
    assert.throws(() => setPrices(fin(), { ...ok, cashback: '' }), /Cashback por presença: valor inválido/);
    assert.throws(() => setPrices(fin(), { ...ok, cashback: 'abc' }), /Cashback por presença: valor inválido/);
    assert.throws(() => setPrices(fin(), { ...ok, peladaFee: '5', cashback: '6' }), /menor que o cashback/);
    assert.equal(setPrices(fin(), ok).finance.prices[0].cashback, 300, 'sem informar, R$ 3');
  });

  test('Vigência retroativa: dias anteriores mantêm R$ 3; da data em diante vale o novo em cashback, caixa e resumos', () => {
    const players = [L('ana', 'Ana'), L('beto', 'Beto'), G('gil', 'Gil (Gol)')];
    const s = [
      pel('a', '2026-12-09T20:00:00', [L('ana', 'Ana'), L('beto', 'Beto'), G('gil', 'Gil (Gol)')], { payments: { ana: 'pix', beto: 'cash' } }),
      pel('b', '2026-12-16T20:00:00', [L('ana', 'Ana'), L('beto', 'Beto'), G('gil', 'Gil (Gol)')], { payments: { ana: 'pix' } }),
    ];
    const f = setPrices(fin(), { ...ok, from: '2026-12-16', cashback: '5' }, '2026-12-18T10:00:00').finance; // retroativo a 16/12
    const cyc = cycleList(f)[0].id;
    const ana = cycleCashback('ana', s, f, cyc);
    assert.deepEqual([ana.lineGames, ana.lineCents], [2, 300 + 500], '09/12 com R$ 3, 16/12 com R$ 5');
    assert.equal(cycleCashback('beto', s, f, cyc).lineCents, 300);
    assert.equal(cycleCashback('gil', s, f, cyc).total, 0, 'presença no gol não gera cashback');
    assert.deepEqual(statement('ana', s, f).entries.filter((e) => e.kind === 'game').map((e) => e.cents), [500, 300]);
    assert.equal(groupCashback(s, f, cyc).line, 1100);
    const t = cashbackTable(players, s, f);
    assert.deepEqual([t.totals.total, t.totals.games, t.totals.paidGames], [1100, 1100, 3]);
    // Fechamento: o dia novo usa R$ 5 no cashback e o operacional é o resto; o antigo segue R$ 3.
    assert.deepEqual([paymentSummary(s[1], f).cashbackRetained, paymentSummary(s[1], f).operational], [500, 1300]);
    assert.deepEqual([paymentSummary(s[0], f).cashbackRetained, paymentSummary(s[0], f).operational], [600, 3000]);
    const d = dayClosing(s[1], f);
    assert.deepEqual([d.cashback, d.leftover, d.prices.cashback], [500, 1800 - 24000 - 500, 500]);
    // Substituir na mesma data respeita os dias anteriores; R$ 0 zera o cashback só dali em diante.
    const z = setPrices(f, { ...ok, from: '2026-12-16', cashback: '0' }).finance;
    assert.equal(z.prices.length, 1);
    assert.deepEqual([cycleCashback('ana', s, z, cyc).lineCents, dayClosing(s[1], z).cashback, dayClosing(s[0], z).cashback], [300, 0, 600]);
  });

  test('Fallback: vigência antiga ou nuvem sem cashback vale R$ 3,00; valor estranho também', () => {
    const legacy = { prices: [{ id: 'old', from: '2026-12-01', peladaFee: 2000, field: { 60: 16000, 90: 20000, 120: 24000 } }] };
    assert.deepEqual([pricesOn(legacy, '2026-12-10').cashback, pricesOn(legacy, '2026-12-10').peladaFee], [300, 2000]);
    assert.equal(pricesOn(financeSettings({ finance: legacy }), '2026-12-10').cashback, 300);
    assert.equal(pricesOn({ prices: [{ id: 'x', from: '2026-12-01', cashback: -5 }] }, '2026-12-10').cashback, 300);
    assert.equal(pricesOn({}, '2026-12-10').cashback, 300, 'sem tabela');
    const s = [pel('a', '2026-12-09T20:00:00', [L('ana', 'Ana')], { payments: { ana: 'pix' } })];
    assert.equal(cycleCashback('ana', s, legacy, cycleList(legacy)[0].id).lineCents, 300);
    assert.equal(attendanceRecords(s)[0].cashbackCents, 300, 'sem finanças: R$ 3');
  });
});
