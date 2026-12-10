// Tela de Caixa (RN-153): verificações no código da interface — sem aviso de modo teste, aba "Cashback",
// tabela geral (goleiros em cima, linha embaixo) e detalhe do atleta ao tocar numa linha.
// A ordenação e a regra do atleta híbrido são testadas no domínio (finance.test.js, cashbackTable).
import { suite, test, assert } from './harness.js';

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

const fnBody = (code, name) => {
  const i = code.indexOf(`function ${name}(`);
  if (i < 0) return '';
  const next = code.indexOf('\nfunction ', i + 10);
  const nextExp = code.indexOf('\nexport function ', i + 10);
  const end = [next, nextExp].filter((x) => x > 0).sort((a, b) => a - b)[0] ?? code.length;
  return code.slice(i, end);
};

suite('Caixa — aba Cashback (RN-153)', () => {
  test('Sem aviso de modo teste na tela de Caixa', async () => {
    const views = await readSource('../src/ui/views.js');
    const fv = fnBody(views, 'financeView');
    assert.ok(fv, 'financeView não encontrada');
    assert.ok(!/Modo teste|mode === 'test'|serão zerados antes do ciclo oficial/.test(fv), 'o aviso de modo teste voltou para a tela de Caixa');
  });

  test('A aba se chama "Cashback" (não mais "Extrato") e o nome antigo ainda abre a aba', async () => {
    const views = await readSource('../src/ui/views.js');
    const fv = fnBody(views, 'financeView');
    assert.ok(/t\('cashback', '[^']*Cashback'\)/.test(fv), 'aba Cashback não encontrada');
    assert.ok(!/Extrato'\)/.test(fv), 'o rótulo "Extrato" ainda aparece nas abas');
    assert.ok(/cashback: statementTab/.test(fv));
    assert.ok(/tab === 'extrato'\) tab = 'cashback'/.test(fv), 'links antigos para "extrato" devem abrir a aba Cashback');
  });

  test('Tabela geral: goleiros antes da linha, colunas Linha/Gol/Aportes/Cashback e busca mantida', async () => {
    const views = await readSource('../src/ui/views.js');
    const tv = fnBody(views, 'cashbackTableView');
    assert.ok(/cashbackTable\(app\.db\.players, app\.db\.sessions, f, app\.ui\.financeQuery\)/.test(tv), 'a tabela vem do domínio, com o filtro da busca');
    assert.ok(tv.indexOf("section('🧤 Goleiros', tb.goalkeepers)") < tv.indexOf("section('Linha', tb.line)"), 'goleiros vêm antes da linha');
    for (const h of ['Atleta', 'Linha', 'Gol', 'Aportes', 'Cashback']) assert.ok(tv.includes(`>${h}</th>`), `coluna ${h} ausente`);
    assert.ok(/data-input="fsearch"/.test(tv), 'busca por atleta mantida');
    assert.ok(fnBody(views, 'statementTab').includes('return cashbackTableView(f)'), 'sem atleta escolhido, a aba mostra a tabela');
  });

  test('Tocar num atleta abre o detalhe; "← Tabela" volta para a tabela', async () => {
    const views = await readSource('../src/ui/views.js');
    assert.ok(/<tr data-act="stmt-pick" data-id="\$\{esc\(r\.pid\)\}">/.test(fnBody(views, 'cashbackTableView')), 'linha da tabela sem ação de abrir o detalhe');
    assert.ok(/data-act="stmt-clear">← Tabela</.test(fnBody(views, 'statementTab')), 'detalhe sem botão de voltar à tabela');
    const app = await readSource('../src/ui/app.js');
    const pick = app.slice(app.indexOf("'stmt-pick': (d) => {"), app.indexOf("'stmt-clear': () => {"));
    assert.ok(/app\.ui\.stmtPid = d\.id;/.test(pick) && /app\.ui\.financeTab = 'cashback';/.test(pick), 'stmt-pick precisa abrir o detalhe na aba Cashback');
    const clear = app.slice(app.indexOf("'stmt-clear': () => {"), app.indexOf("'pix-open': () =>"));
    assert.ok(/app\.ui\.stmtPid = null;/.test(clear), 'stmt-clear precisa voltar para a tabela');
    assert.ok(/^app\.ui\.stmtPid = null;$/m.test(app), 'a aba abre na tabela, sem reabrir sozinha o último atleta');
  });
});
