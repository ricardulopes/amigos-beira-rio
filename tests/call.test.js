// Nova pelada começa com a chamada zerada (RN-152).
import { suite, test, assert } from './harness.js';
import { mkPlayer } from './helpers.js';
import {
  newCall, currentCall, prepareDraw, createSession, startSession, finishSession, registerResult, redraw,
  planParticipation, lineLimitStatus, goalkeeperOrder,
} from '../src/domain/index.js';
import { mergeAppState, mergeRemote, emptyOutbox } from '../src/cloud/diff.js';

const line = Array.from({ length: 15 }, (_, i) => mkPlayer({ id: `L${i + 1}`, name: `Linha ${i + 1}` }));
const gks = [1, 2, 3].map((n) => mkPlayer({ id: `G${n}`, name: `Goleiro ${n}`, type: 'gk', positions: [] }));
const players = [...line, ...gks];
const settings = { linePerTeam: 5, groupName: 'ABR' };
const FINISH = '2026-12-01T22:00:00.000Z';

const mkDb = (over = {}) => ({ players, sessions: [], settings, setup: null, activeSessionId: null, ...over });

/** Chamada do dia totalmente preenchida. */
const filled = (over = {}) => ({
  ...newCall(settings, null),
  selected: players.map((p) => p.id),
  gkOrder: ['G3', 'G1', 'G2'],
  payments: { L1: 'pix', L2: 'cash' },
  title: 'Pelada de terça',
  scheduled: '20:00',
  ...over,
});

/** Sorteia e começa a pelada com a chamada do banco, como o app faz. */
function drawAndStart(db) {
  const call = currentCall(db);
  const p = prepareDraw({ players, selectedIds: call.selected, config: call.config, settings, gkOrder: call.gkOrder, seed: 7 });
  const s = startSession(createSession({ title: call.title, config: p.config, snapshots: p.snapshots, draw: p.draw, gkOrder: p.gkOrder, payments: call.payments }));
  return { ...db, sessions: [...db.sessions, s], activeSessionId: s.id, setup: { ...call, payments: {}, sessionId: s.id } };
}

function assertBlank(call, msg = '') {
  assert.deepEqual(call.selected, [], `${msg}: ninguém marcado`);
  assert.deepEqual(call.gkOrder, [], `${msg}: ordem de chegada dos goleiros vazia`);
  assert.deepEqual(call.payments, {}, `${msg}: sem pagamentos da chamada anterior`);
  assert.equal(call.title, '', `${msg}: sem título`);
  assert.equal(call.scheduled, '', `${msg}: sem horário`);
  assert.equal(call.sessionId, null, `${msg}: ainda não sorteada`);
  const plan = planParticipation(players, call.selected, call.config, call.gkOrder);
  assert.deepEqual([plan.lineCount, plan.gkCount, plan.total], [0, 0, 0], `${msg}: contadores zerados`);
  assert.equal(lineLimitStatus(players, call.selected).count, 0);
  assert.deepEqual(goalkeeperOrder(players, call.selected, call.gkOrder), []);
}

async function readSource(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
  return (await import('node:fs/promises')).readFile(url, 'utf8');
}

suite('Nova pelada começa com a chamada zerada (RN-152)', () => {
  test('Encerrar com linha e goleiros marcados: a nova pelada vem 100% vazia e o histórico fica intacto', () => {
    let db = drawAndStart(mkDb({ setup: filled() }));
    const id = db.activeSessionId;
    assert.equal(db.setup.selected.length, 18, 'antes: 15 de linha e 3 goleiros marcados');
    const played = registerResult(db.sessions[0], 'A').state;
    const done = finishSession(played, FINISH);
    const history = JSON.stringify(done);
    db = { ...db, sessions: [done], activeSessionId: null };

    // ao encerrar, o app grava newCall; e, mesmo se sobrasse a chamada antiga, ela não é reaproveitada
    assertBlank(newCall(settings, id), 'gravada ao encerrar');
    assertBlank(currentCall(db), 'chamada antiga que sobrou');
    assert.deepEqual(currentCall(db), newCall(settings, id), 'os dois caminhos dão a mesma chamada');

    // marcar a chamada nova não mexe na pelada encerrada
    db.setup = currentCall(db);
    db.setup.selected.push('L1', 'G1');
    assert.equal(JSON.stringify(db.sessions[0]), history, 'pelada encerrada não muda');
    assert.equal(Object.keys(db.sessions[0].snapshot).length, 18);
    assert.deepEqual(db.sessions[0].payments, { L1: 'pix', L2: 'cash' }, 'pagamentos do dia continuam na pelada');
  });

  test('Chamada antiga já salva (versão anterior, sem identificação) também é descartada', () => {
    const legacy = { selected: ['L1', 'G1'], gkOrder: ['G1'], title: 'Antiga', scheduled: '20:00', config: { linePerTeam: 6 } };
    const sessions = [
      { id: 'p2', status: 'finished', finishedAt: '2026-11-24T22:00:00.000Z' },
      { id: 'p1', status: 'finished', finishedAt: '2026-11-17T22:00:00.000Z' },
    ];
    const call = currentCall(mkDb({ setup: legacy, sessions }));
    assertBlank(call, 'sobra da versão anterior');
    assert.equal(call.after, 'p2', 'identificada pela última encerrada, seja qual for a ordem da lista');
    assert.equal(call.config.linePerTeam, 5, 'linha por time volta ao padrão de Ajustes');
    // sem nenhuma pelada encerrada ela não é sobra: é a primeira chamada do grupo
    assert.deepEqual(currentCall(mkDb({ setup: legacy })).selected, ['L1', 'G1']);
  });

  test('Chamada em andamento não se perde: sair da tela, voltar ou excluir pelada do histórico', () => {
    const old = { id: 'p1', status: 'finished', finishedAt: FINISH };
    const call = { ...newCall(settings, 'p1'), selected: ['L1', 'G2'], gkOrder: ['G2'] };
    assert.equal(currentCall(mkDb({ setup: call, sessions: [old] })), call, 'a mesma chamada, sem cópia');
    assert.equal(currentCall(mkDb({ setup: call, sessions: [] })), call, 'pelada anterior excluída do histórico');
  });

  test('Com pelada ativa a chamada é a dela; refazer e descartar o sorteio mantêm os marcados', () => {
    const db = drawAndStart(mkDb({ setup: filled() }));
    assert.equal(currentCall(db), db.setup, 'ao vivo: mantém');
    assert.equal(currentCall({ ...db, sessions: [] }).selected.length, 18, 'pelada ativa ainda não chegou da nuvem: mantém');
    const oldApp = currentCall({ ...db, setup: { selected: ['L1'], config: { linePerTeam: 5 } } });
    assert.deepEqual([oldApp.selected, oldApp.sessionId], [['L1'], db.activeSessionId], 'chamada antiga passa a ser desta pelada');

    const draft = { ...db.sessions[0], status: 'draft' };
    const p = prepareDraw({ players, selectedIds: db.setup.selected, config: db.setup.config, settings, gkOrder: db.setup.gkOrder, seed: 8 });
    const again = { ...db, sessions: [redraw(draft, p)] };
    assert.equal(currentCall(again).selected.length, 18, 'novo sorteio do mesmo dia');

    const discarded = { ...db, sessions: [], activeSessionId: null, setup: { ...db.setup, sessionId: null } };
    assert.equal(currentCall(discarded).selected.length, 18, 'descartar o sorteio não apaga a chamada');
    assert.deepEqual(currentCall(discarded).gkOrder, ['G3', 'G1', 'G2']);
  });

  test('O app usa a regra: encerrar zera, sortear liga a chamada à pelada e descartar a mantém', async () => {
    const app = await readSource('../src/ui/app.js');
    const between = (a, b) => app.slice(app.indexOf(a), app.indexOf(b, app.indexOf(a)));
    const finish = between("'finish-confirm': () => {", "'confirm-ok':");
    const reset = finish.indexOf('app.db.setup = newCall(app.db.settings, s.id)');
    assert.ok(reset > finish.indexOf('finishSession('), 'zera só depois de encerrar com sucesso');
    assert.ok(reset < finish.indexOf('save()'), 'e antes de gravar');
    const discard = between("'discard-draft': () =>", '  start: () => {');
    const release = discard.indexOf('{ ...setupState(), sessionId: null }');
    assert.ok(release > 0 && release < discard.indexOf('activeSessionId = null'), 'solta a chamada antes de desligar a pelada');
    const draw = between('function doDraw(', '// ---- ');
    const link = draw.indexOf('st.sessionId = app.db.activeSessionId');
    assert.ok(link > draw.indexOf('app.db.activeSessionId = s.id') && link < draw.indexOf('save()'));
    assert.ok(/app\.db\.setup = currentCall\(app\.db\)/.test(await readSource('../src/ui/state.js')));
  });
});

suite('Chamada zerada entre vários aparelhos (RN-152, RN-133)', () => {
  const state = (setup, over = {}) => ({ settings, setup, activeSessionId: null, ...over });
  const oldCall = { ...filled(), sessionId: 'p1' };

  test('Admin que estava sem sinal não traz de volta os marcados da pelada encerrada', () => {
    for (const base of [oldCall, filled(), { selected: ['L1', 'G1'], gkOrder: ['G1'] }]) {
      const fresh = newCall(settings, 'p1');
      const edited = { ...base, selected: [...base.selected, 'L99'] };
      assertBlank(mergeAppState(state(base), state(edited), state(fresh)).setup, 'A encerrou, B mexeu na antiga');
    }
  });

  test('Quem encerra zera na nuvem, mesmo que outro admin tenha mexido na chamada antiga', () => {
    const remote = { ...oldCall, selected: ['L1'], payments: { L1: 'pix' } };
    assertBlank(mergeAppState(state(oldCall), state(newCall(settings, 'p1')), state(remote)).setup, 'encerrou aqui');
  });

  test('A chamada em branco de um aparelho não apaga a que outro admin já começou (e vice-versa)', () => {
    const blank = newCall(settings, 'p1');
    const started = { ...newCall(settings, 'p1'), selected: ['L1', 'G2'], gkOrder: ['G2'] };
    assert.deepEqual(mergeAppState(state(oldCall), state(blank), state(started)).setup, started);
    assert.deepEqual(mergeAppState(state(oldCall), state(started), state(blank)).setup, started);
    assert.deepEqual(mergeAppState(state(null), state(blank), state(started)).setup, started, 'aparelho sem chamada salva');
  });

  test('Na mesma chamada, a mescla campo a campo continua valendo', () => {
    const base = newCall(settings, 'p1');
    const m = mergeAppState(state(base), state({ ...base, selected: ['L1'] }), state({ ...base, scheduled: '20:30' })).setup;
    assert.deepEqual([m.selected, m.scheduled], [['L1'], '20:30']);
  });

  test('Chamada antiga vinda da nuvem também é descartada ao abrir a nova pelada', () => {
    const done = { id: 'p1', status: 'finished', finishedAt: FINISH };
    const remote = { players, peladas: [{ id: 'p1', version: 3, state: done }], appState: state(oldCall) };
    const { db } = mergeRemote(mkDb(), remote, emptyOutbox(), {});
    assert.equal(db.setup.selected.length, 18, 'a nuvem ainda tinha a antiga');
    assertBlank(currentCall(db), 'vinda da nuvem');
    assert.deepEqual(db.sessions, [done], 'histórico intacto');
  });
});
