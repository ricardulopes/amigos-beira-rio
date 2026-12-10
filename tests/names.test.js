// Nome do atleta propagado a todo o histórico pelo ID (RN-154). Dados fictícios de teste.
import { suite, test, assert } from './harness.js';
import { mkSession } from './helpers.js';
import {
  reconcileNames, namesReportSummary, registerResult, removePlayer, addLatePlayer, playerStats, historyRanking,
  financeSettings, addContribution, settleParty, closeCycle, cycleRanking, statement, cashbackTable, attendanceRecords,
} from '../src/domain/index.js';

/** Dá nomes aos atletas já no sorteio (como se fossem os nomes do dia). */
function setNames(s, names) {
  for (const [pid, name] of Object.entries(names)) {
    s.snapshot[pid].name = name;
    for (const d of s.draws) for (const t of d.teams) for (const x of [...t.line, ...(t.gkInfo || [])]) if (x.pid === pid) x.name = name;
  }
  return s;
}

/** Pelada encerrada de verdade (jogos, log, retirada e atrasado), com o Goleiro 1 chamado "Beto (Goleiro)". */
function playedSession() {
  let s = setNames(mkSession([5, 5, 5], { goalkeepers: 2 }), { G1: 'Beto (Goleiro)', T1P1: 'Zé' });
  s = registerResult(s, 'A').state;
  s = registerResult(s, 'B').state;
  s = addLatePlayer(s, { id: 'late', name: 'Atrasildo', stars: 2, type: 'line', positions: ['M'] }).state;
  s = removePlayer(s, 'T1P1', 'injury').state;
  s.status = 'finished';
  s.startedAt = '2026-11-29T09:00:00';
  s.createdAt = s.startedAt;
  s.payments = { T1P1: 'pix' };
  return s;
}

/** Cadastro atual: o mesmo atleta (mesmo ID) com o nome novo. */
const roster = (s, renames) => Object.values(s.snapshot).map((p) => ({ ...p, name: renames[p.id] ?? p.name }));

/** Todos os nomes ligados a um ID dentro de uma pelada (snapshot, jogos, sorteio, retiradas). */
function linkedNames(s, pid) {
  const out = [];
  const walk = (n) => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      if (n.pid === pid && typeof n.name === 'string') out.push(n.name);
      Object.values(n).forEach(walk);
    }
  };
  walk([s.games, s.draws, s.removed, s.log]);
  return [s.snapshot[pid].name, ...out];
}

const allText = (s) => JSON.stringify([s.log, s.games]);

suite('Nome do atleta em todo o histórico (RN-154)', () => {
  test('Nova alteração: nome novo em snapshot, jogos, sorteio, retiradas e textos; nada mais muda', () => {
    const s = playedSession();
    assert.ok(allText(s).includes('Beto (Goleiro)') && allText(s).includes('Zé'), 'cenário com os nomes antigos nos textos');
    const before = JSON.stringify(s);
    const players = roster(s, { G1: 'Beto (Gol)', T1P1: 'Zé Carlos' });
    const r = reconcileNames({ players, sessions: [s] });
    assert.ok(r.changed);
    assert.equal(JSON.stringify(s), before, 'não altera a pelada recebida');
    const n = r.sessions[0];
    assert.ok(linkedNames(n, 'G1').length > 2 && linkedNames(n, 'G1').every((x) => x === 'Beto (Gol)'), 'goleiro renomeado em todos os registros');
    assert.ok(linkedNames(n, 'T1P1').every((x) => x === 'Zé Carlos'), 'jogador renomeado, inclusive na retirada');
    assert.ok(!allText(n).includes('Beto (Goleiro)'), 'textos do log e dos jogos sem o nome antigo');
    assert.ok(!/(?<![\p{L}])Zé(?! Carlos)/u.test(allText(n)), 'nenhum "Zé" solto sobrou nos textos');
    // Histórico imutável no que importa: estrelas, tipo, posições, escalações, resultados e pagamentos iguais.
    const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'name' || k === 'text' || k === 'log' || k === 'moves' || k === 'explanation' ? undefined : v)));
    assert.deepEqual(strip(n), strip(s), 'só nomes e textos mudam');
    assert.deepEqual(Object.values(n.snapshot).map((p) => p.stars), Object.values(s.snapshot).map((p) => p.stars));
    assert.equal(n.log.length, s.log.length);
    // Estatísticas continuam no mesmo atleta, sem duplicar.
    const st = playerStats(n);
    assert.equal(Object.values(st).filter((x) => x.pid === 'G1').length, 1);
    assert.equal(st.G1?.name ?? Object.values(st).find((x) => x.pid === 'G1').name, 'Beto (Gol)');
    const rk = historyRanking([n], { type: 'gk', period: 'all' });
    assert.equal(rk.rows.filter((x) => x.pid === 'G1').length, 1);
    assert.equal(rk.rows.find((x) => x.pid === 'G1').name, 'Beto (Gol)');
  });

  test('Financeiro: presenças, cashback, aportes, acertos e ranking guardado seguem o atleta com o nome novo', () => {
    const s = playedSession();
    let f = financeSettings({});
    f = addContribution(f, { pid: 'G1', name: 'Beto (Goleiro)', amount: '30', at: '2026-11-30T10:00:00' }).finance;
    f = settleParty(f, { pid: 'G1', name: 'Beto (Goleiro)', periodKey: 'ciclo-1', cents: 3000 }, '2026-12-01T10:00:00').finance;
    f = closeCycle(f, { sessions: [s] }, '2026-12-05T10:00:00').finance;
    const beforeCash = statement('G1', [s], f).cashback.total;
    const beforeT1 = statement('T1P1', [s], f).cashback.total;
    const players = roster(s, { G1: 'Beto (Gol)', T1P1: 'Zé Carlos' });
    const r = reconcileNames({ players, sessions: [s], finance: f });
    assert.equal(r.finance.contributions[0].name, 'Beto (Gol)');
    assert.equal(r.finance.partySettlements[0].name, 'Beto (Gol)');
    const rows = r.finance.cycles[0].frozen.gk.rows.filter((x) => x.pid === 'G1');
    assert.deepEqual(rows.map((x) => x.name), ['Beto (Gol)'], 'ranking guardado com o nome novo, uma linha só');
    assert.deepEqual(cycleRanking(r.sessions, r.finance, 'ciclo-1', 'gk').rows.find((x) => x.pid === 'G1').count, 1, 'presença preservada');
    assert.equal(statement('G1', r.sessions, r.finance).cashback.total, beforeCash, 'aporte preservado');
    assert.equal(statement('T1P1', r.sessions, r.finance).cashback.total, beforeT1, 'cashback preservado');
    assert.ok(attendanceRecords(r.sessions, r.finance).filter((x) => x.pid === 'G1').every((x) => x.name === 'Beto (Gol)'));
    const t = cashbackTable(players, r.sessions, r.finance);
    assert.equal(t.goalkeepers.filter((x) => x.name.startsWith('Beto')).length, 1, 'sem duplicidade na tabela');
    assert.equal(f.contributions[0].name, 'Beto (Goleiro)', 'não altera o financeiro recebido');
  });

  test('Reconciliação retroativa: várias peladas antigas, relatório do que mudou e segunda execução sem mudanças', () => {
    const a = playedSession();
    const b = playedSession();
    b.id = 'outra';
    b.title = 'Pelada antiga 2';
    b.snapshot.G1.name = 'Beto gol'; // nome ainda mais antigo, de outra época
    const players = roster(a, { G1: 'Beto (Gol)' });
    const untouched = { ...reconcileNames({ players, sessions: [playedSession()] }).sessions[0], id: 'em-dia' };
    const r = reconcileNames({ players, sessions: [a, b, untouched] });
    assert.ok(r.sessions[2] === untouched, 'pelada sem nome antigo não é regravada');
    assert.equal(r.report.sessions.length, 2);
    assert.deepEqual(r.report.renamed.map((x) => [x.pid, x.to, x.from.sort()]), [['G1', 'Beto (Gol)', ['Beto (Goleiro)', 'Beto gol']]]);
    assert.ok(r.report.sessions.every((x) => x.fields > 0));
    assert.equal(linkedNames(r.sessions[1], 'G1').every((x) => x === 'Beto (Gol)'), true);
    assert.ok(/Beto \(Goleiro\) \/ Beto gol → Beto \(Gol\)|Beto gol \/ Beto \(Goleiro\) → Beto \(Gol\)/.test(namesReportSummary(r.report)));
    const again = reconcileNames({ players, sessions: r.sessions });
    assert.equal(again.changed, false, 'idempotente: rodar de novo não muda nada');
    assert.ok(/Nenhum nome antigo/.test(namesReportSummary(again.report)));
  });

  test('Texto ambíguo não é trocado e vai para o relatório; registros com ID mudam mesmo assim', () => {
    const s = playedSession();
    s.snapshot.T2P1.name = 'Zé Grande'; // "Zé" aparece dentro de outro nome da mesma pelada
    s.log.push({ n: 999, at: s.startedAt, type: 'note', text: 'Zé Grande trocou de colete com Zé.', data: {} });
    const players = roster(s, { T1P1: 'Zé Carlos' });
    const r = reconcileNames({ players, sessions: [s] });
    assert.ok(linkedNames(r.sessions[0], 'T1P1').every((x) => x === 'Zé Carlos'));
    assert.equal(r.sessions[0].log.at(-1).text, 'Zé Grande trocou de colete com Zé.', 'texto ambíguo fica como estava');
    assert.equal(r.report.skipped.length, 1);
    assert.ok(/Zé Grande/.test(r.report.skipped[0].reason));
    assert.equal(r.sessions[0].snapshot.T2P1.name, 'Zé Grande', 'o outro atleta não muda');
  });

  test('Nome inteiro: não troca dentro de outra palavra; atleta fora do cadastro mantém o último nome', () => {
    const s = setNames(mkSession([5, 5], { goalkeepers: 1 }), { T1P1: 'Ari' });
    s.log.push({ n: 50, at: '2026-11-29T09:00:00', type: 'note', text: 'Ari e Ariel chegaram; Mari não veio.', data: {} });
    const players = roster(s, { T1P1: 'Ari Souza' }).filter((p) => p.id !== 'T2P1');
    const r = reconcileNames({ players, sessions: [s] });
    assert.equal(r.sessions[0].log.at(-1).text, 'Ari Souza e Ariel chegaram; Mari não veio.');
    assert.equal(r.sessions[0].snapshot.T2P1.name, s.snapshot.T2P1.name, 'excluído do cadastro: nome preservado');
  });

  test('Registro de atleta só com nome (sem ID) é relatado, não alterado', () => {
    const s = playedSession();
    s.games[0].teamA.line.push({ name: 'Fulano', stars: 3, role: 'M' });
    const r = reconcileNames({ players: roster(s, {}), sessions: [s] });
    assert.equal(r.changed, false);
    assert.equal(r.report.unlinked.length, 1);
    assert.equal(r.report.unlinked[0].name, 'Fulano');
  });
});

// Ligação com a interface: código do app (o comportamento é testado acima, no domínio).
async function readSource(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
  const fs = await import('node:fs/promises');
  return fs.readFile(url, 'utf8');
}

suite('Nome do atleta — ligação com o app (RN-154)', () => {
  test('Salvar cadastro, importar lista/backup e desfazer propagam o nome; reconciliação exige PIN e confirmação', async () => {
    const app = await readSource('../src/ui/app.js');
    const commit = app.slice(app.indexOf('function commitPlayer('), app.indexOf('function propagateNames('));
    assert.ok(/oldName !== p\.name \? propagateNames\(\)/.test(commit) && commit.indexOf('propagateNames()') < commit.indexOf('save();'), 'renomear propaga antes de gravar');
    assert.ok((app.match(/propagateNames\(\);/g) || []).length >= 4, 'lista, backup, desfazer e reconciliação propagam');
    const free = app.match(/const FREE_ACTIONS = new Set\(\[([\s\S]*?)\]\)/)[1];
    assert.ok(!free.includes("'names-sync'"), 'reconciliação não é ação livre (PIN mestre)');
    const sync = app.slice(app.indexOf("'names-sync': () =>"), app.indexOf("'names-sync': () =>") + 900);
    assert.ok(/openModal\('confirm'/.test(sync) && /namesReportHtml/.test(sync), 'mostra o relatório e pede confirmação antes de gravar');
    const views = await readSource('../src/ui/views.js');
    assert.ok(/data-act="names-sync"/.test(views), 'botão em Ajustes');
  });
});
