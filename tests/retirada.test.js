// Retirada da rotação sem lesão (RN-157): sai só da rotação, o próximo sobe, nada de "Lesão" gravado ou exibido.
import { suite, test, assert } from './harness.js';
import { mkSession, pids } from './helpers.js';
import { removePlayer, removePlayers, logText, shareText, validate, linePositions } from '../src/domain/index.js';
import * as domain from '../src/domain/index.js';

const isBrowser = typeof document !== 'undefined';
async function readSource(rel) {
  const url = new URL(rel, import.meta.url);
  if (isBrowser) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Não foi possível ler ${rel} (${res.status})`);
    return res.text();
  }
  const fs = await import('node:fs/promises');
  return fs.readFile(url, 'utf8');
}
const MOTIVOS = /Lesão|lesão|Saída antecipada|Desistência|Outro motivo/;
const byPos = (s, tid) => linePositions(s.teams[tid]).map((x) => x.pid);

suite('Retirada da rotação sem lesão (RN-157) — domínio', () => {
  test('Tira da rotação e sobe o próximo: pos. 1 do PRO entra no time que perdeu o atleta', () => {
    const s0 = mkSession([5, 5, 5]);
    const r = removePlayer(s0, 'T1P2');
    const s = r.state;
    assert.ok(!s.active.includes('T1P2'), 'fora da rotação');
    assert.ok(byPos(s, 't1').includes(byPos(s0, 't3')[0]), 'o próximo (pos. 1 do PRO) subiu');
    assert.equal(s.teams.t1.line.length, 5, 'time em campo continua completo');
    assert.equal(s.teams.t3.line.length, 4, 'a vaga terminou no último da fila');
    assert.deepEqual(s.field, ['t1', 't2']);
    validate(s);
  });

  test('Nada de motivo/lesão no registro, no texto, no log nem no WhatsApp', () => {
    const r = removePlayers(mkSession([5, 5, 5, 5]), ['T1P2', 'T3P1']);
    const s = r.state;
    for (const x of s.removed) assert.ok(!('reason' in x) && !('note' in x), 'registro sem motivo');
    const logs = s.log.filter((l) => l.type === 'remove');
    assert.equal(logs.length, 2);
    for (const l of logs) {
      assert.ok(/saiu da rotação/.test(l.text), l.text);
      assert.ok(!MOTIVOS.test(l.text), l.text);
      assert.ok(!('reason' in l.data), 'dados do log sem motivo');
    }
    assert.ok(!MOTIVOS.test(r.message) && !MOTIVOS.test(r.summary));
    assert.ok(!MOTIVOS.test(JSON.stringify(s)), 'nenhuma marcação de lesão em todo o estado');
    assert.ok(!MOTIVOS.test(shareText(s)), 'nem no texto do WhatsApp');
  });

  test('Argumentos de motivo antigos são ignorados', () => {
    const s = removePlayer(mkSession([5, 5, 5]), 'T1P2', 'injury', 'tornozelo').state;
    assert.ok(!MOTIVOS.test(JSON.stringify(s)) && !/tornozelo/.test(JSON.stringify(s)));
  });

  test('Registros antigos com "Lesão" aparecem sem o motivo (o guardado não muda)', () => {
    const old = { type: 'remove', text: 'Japa saiu da pelada (Lesão: tornozelo) — Time 1, pos. 4.',
      data: { pid: 'J', name: 'Japa', reason: 'injury', note: 'tornozelo', teamId: 't1', teamLabel: 'Time 1', position: 4, wasGk: false } };
    assert.equal(logText(old), 'Japa saiu da rotação — Time 1, pos. 4.');
    assert.equal(old.text, 'Japa saiu da pelada (Lesão: tornozelo) — Time 1, pos. 4.', 'histórico guardado intacto');
    assert.equal(logText({ type: 'remove', text: 'Zé saiu da pelada (Saída antecipada).' }), 'Zé saiu da rotação.');
    assert.equal(logText({ type: 'remove', text: 'Zé saiu da pelada (Lesão) — fila de goleiros.' }), 'Zé saiu da rotação — fila de goleiros.');
    const gk = { type: 'remove', text: 'x', data: { name: 'Jarbas', teamId: 't2', teamLabel: 'Time 2', wasGk: true } };
    assert.equal(logText(gk), 'Jarbas saiu da rotação — Time 2, goleiro.');
    assert.equal(logText({ type: 'move', text: 'Fulano entrou no Time 1.' }), 'Fulano entrou no Time 1.', 'outros tipos não mudam');
  });

  test('Na pelada seguinte o atleta entra na chamada e no sorteio normalmente, sem status', () => {
    removePlayer(mkSession([5, 5, 5]), 'T1P2');
    const next = mkSession([5, 5, 5]);
    assert.ok(next.active.includes('T1P2') && pids(next, 't1').includes('T1P2'));
    assert.deepEqual(next.removed, []);
    assert.ok(!('REMOVAL_REASONS' in domain), 'não existe mais lista de motivos de retirada');
  });
});

suite('Retirada da rotação sem lesão (RN-157) — interface', () => {
  test('Botão Retirar usa X vermelho (sem ambulância) e a janela não pede motivo', async () => {
    const views = await readSource('../src/ui/views.js');
    const modals = await readSource('../src/ui/modals.js');
    const app = await readSource('../src/ui/app.js');
    const css = await readSource('../css/app.css');
    assert.ok(!views.includes('🚑'), 'ambulância removida');
    assert.ok(/data-act="open-remove"[^>]*><span class="x-red"[^>]*>✕<\/span>Retirar/.test(views), 'X vermelho no botão Retirar');
    assert.ok(/\.qbtn \.x-red \{ color: var\(--danger-fg\)/.test(css), 'X na cor de perigo (claro)');
    assert.ok(/data-theme="dark"\] \.qbtn \.x-red \{ color: #FF5A52/.test(css), 'X vermelho vivo no escuro');
    const i = modals.indexOf('function removeModal(');
    const rm = modals.slice(i, modals.indexOf('\nfunction ', i + 10));
    assert.ok(rm.length > 0 && !/Motivo|m:note|reason/.test(rm), 'janela sem motivo nem observação');
    assert.ok(!/REMOVAL_REASONS|Lesão/.test(views + modals + app), 'nenhuma marcação de lesão na interface');
    assert.ok(/removePlayers\(s, m\.pids\)/.test(app), 'retirada sem motivo');
  });

  test('Histórico mostra as movimentações via logText e não exibe pill de retirada', async () => {
    const views = await readSource('../src/ui/views.js');
    const modals = await readSource('../src/ui/modals.js');
    assert.ok(!/esc\(l\.text\)/.test(views + modals), 'texto bruto do log não é exibido');
    assert.ok(/esc\(logText\(l\)\)/.test(views) && /esc\(logText\(l\)\)/.test(modals));
    assert.ok(!/s\.removed/.test(views), 'aba Pessoas não marca quem saiu');
  });
});
