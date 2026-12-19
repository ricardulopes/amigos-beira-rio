// Tela de Caixa (RN-153/RN-155): verificações no código da interface — sem aviso de modo teste, aba "Cashback",
// tabela geral (goleiros em cima, linha embaixo) com coluna única de Presença, alternância de ordem e detalhe do
// atleta ao tocar numa linha. A ordenação e as seções são testadas no domínio (finance.test.js, cashbackTable).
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

  test('RN-155: tabela com coluna única Presença "X/Y · Z%", Aportes e Cashback; sem colunas Linha/Gol; busca mantida', async () => {
    const views = await readSource('../src/ui/views.js');
    const tv = fnBody(views, 'cashbackTableView');
    assert.ok(/cashbackTable\(app\.db\.players, app\.db\.sessions, f, app\.ui\.financeQuery, sort\)/.test(tv), 'a tabela vem do domínio, com busca e ordem');
    assert.ok(tv.indexOf("section('🧤 Goleiros', tb.goalkeepers") < tv.indexOf("section('Linha', tb.line"), 'goleiros vêm antes da linha');
    const head = tv.match(/<thead>([\s\S]*?)<\/thead>/)[1];
    assert.deepEqual([...head.matchAll(/>([^<>]+)<\/th>/g)].map((m) => m[1]), ['Atleta', 'Presença', 'Aportes', 'Cashback']);
    assert.ok(/\$\{r\.count\}<small>\/\$\{r\.total\}<\/small> <span class="pct">· \$\{r\.pct\}%<\/span>/.test(tv), 'presença no formato X/Y · Z%');
    assert.ok(!/r\.line\b|r\.gk\b/.test(tv), 'sem colunas separadas de linha e gol');
    assert.ok(/data-input="fsearch"/.test(tv), 'busca por atleta mantida');
    assert.ok(fnBody(views, 'statementTab').includes('return cashbackTableView(f)'), 'sem atleta escolhido, a aba mostra a tabela');
  });

  test('RN-155: alternância visível Por presença (padrão) × A–Z, só leitura', async () => {
    const views = await readSource('../src/ui/views.js');
    const tv = fnBody(views, 'cashbackTableView');
    assert.ok(/const sort = app\.ui\.cbSort === 'alpha' \? 'alpha' : 'presence';/.test(tv), 'padrão = presença');
    const btns = [...tv.matchAll(/data-act="cb-sort" data-v="(\w+)"/g)].map((m) => m[1]);
    assert.deepEqual(btns, ['presence', 'alpha'], 'só as duas ordens');
    const app = await readSource('../src/ui/app.js');
    const act = app.slice(app.indexOf("'cb-sort': (d) => {"), app.indexOf("'stmt-clear': () => {"));
    assert.ok(/app\.ui\.cbSort = d\.v === 'alpha' \? 'alpha' : 'presence';/.test(act) && /render\(\)/.test(act));
    const free = app.match(/const FREE_ACTIONS = new Set\(\[([\s\S]*?)\]\)/)[1];
    assert.ok(free.includes("'cb-sort'"), 'visitante também pode trocar a ordem');
  });

  test('Tocar num atleta abre o detalhe; "← Tabela" volta para a tabela', async () => {
    const views = await readSource('../src/ui/views.js');
    assert.ok(/<tr data-act="stmt-pick" data-id="\$\{esc\(r\.pid\)\}"[^>]*>/.test(fnBody(views, 'cashbackTableView')), 'linha da tabela sem ação de abrir o detalhe');
    assert.ok(/data-act="stmt-clear">← Tabela</.test(fnBody(views, 'statementTab')), 'detalhe sem botão de voltar à tabela');
    const app = await readSource('../src/ui/app.js');
    const pick = app.slice(app.indexOf("'stmt-pick': (d) => {"), app.indexOf("'stmt-clear': () => {"));
    assert.ok(/app\.ui\.stmtPid = d\.id;/.test(pick) && /app\.ui\.financeTab = 'cashback';/.test(pick), 'stmt-pick precisa abrir o detalhe na aba Cashback');
    const clear = app.slice(app.indexOf("'stmt-clear': () => {"), app.indexOf("'pix-open': () =>"));
    assert.ok(/app\.ui\.stmtPid = null;/.test(clear), 'stmt-clear precisa voltar para a tabela');
    assert.ok(/^app\.ui\.stmtPid = null;$/m.test(app), 'a aba abre na tabela, sem reabrir sozinha o último atleta');
  });
});

suite('Caixa do dia — formas de pagamento (RN-156)', () => {
  test('Botões de pagamento do atleta de linha: só Pix, Cartão e Dinheiro (sem "Isento")', async () => {
    const views = await readSource('../src/ui/views.js');
    const cash = fnBody(views, 'cashTab');
    assert.ok(cash, 'cashTab não encontrada');
    assert.ok(/\$\{CALL_PAYMENT_METHODS[^\n]*\n\s*\.map\(\(m\) => `<button class="chip[^`]*data-act="pay-set"/.test(cash), 'botões vêm da lista Pix/Cartão/Dinheiro');
    assert.ok(!/Object\.keys\(PAYMENT_METHODS\)/.test(cash), 'não lista todas as formas (que incluem Isento)');
    assert.ok(!/data-m="exempt"/.test(cash), 'nenhum botão de Isento');
    const call = fnBody(views, 'callPayButtons') || views.slice(views.indexOf('class="call-pay"') - 200, views.indexOf('class="call-pay"') + 400);
    assert.ok(/CALL_PAYMENT_METHODS\.map/.test(call), 'na chamada também só as três formas');
  });
});

suite('Cashback — colocação e corte do próximo campeonato (RN-158)', () => {
  test('Colocação à esquerda do nome, linha de corte na ordem por presença e legenda', async () => {
    const views = await readSource('../src/ui/views.js');
    const css = await readSource('../css/app.css');
    const tbl = fnBody(views, 'cashbackTableView');
    assert.ok(/<td class="who"><span class="rk">\$\{r\.position \? ordinal\(r\.position\) : '–'\}<\/span><span class="name">/.test(tbl),
      'colocação (1º, 2º…) antes do nome, vinda do domínio');
    assert.ok(/class="\$\{r\.qualified \? 'in' : 'out'\}"/.test(tbl), 'quem está abaixo do corte é marcado (também no A–Z)');
    assert.ok(/sort === 'presence' && i > 0 && rows\[i - 1\]\.qualified && !r\.qualified \? cutRow\(top\)/.test(tbl), 'linha de corte só na ordem por presença');
    assert.ok(/section\('🧤 Goleiros', tb\.goalkeepers, tb\.cut\.gk\)/.test(tbl) && /section\('Linha', tb\.line, tb\.cut\.line\)/.test(tbl));
    assert.ok(/Corte: top \$\{tb\.cut\.gk\} goleiros e top \$\{tb\.cut\.line\} linha por presença/.test(tbl), 'legenda curta da regra');
    assert.ok(!/position\s*[-+]|i \+ 1\b.*º/.test(tbl), 'a tela não calcula colocação');
    for (const sel of ['.tbl.cbt td .rk', '.tbl.cbt tr.out td', '.tbl.cbt tr.cut td', '.cb-legend']) assert.ok(css.includes(sel), `estilo ${sel}`);
  });
});

suite('Cashback — resumo do total (RN-179)', () => {
  test('Bloco de total acima da busca e da tabela, com subtotais vindos do domínio', async () => {
    const views = await readSource('../src/ui/views.js');
    const css = await readSource('../css/app.css');
    const tv = fnBody(views, 'cashbackTableView');
    const sv = fnBody(views, 'cashbackSummaryView');
    assert.ok(sv, 'cashbackSummaryView não encontrada');
    assert.ok(tv.indexOf('${cashbackSummaryView(tb)}') > 0, 'o resumo é exibido na aba Cashback');
    assert.ok(tv.indexOf('${cashbackSummaryView(tb)}') < tv.indexOf('data-input="fsearch"'), 'o resumo fica no topo, antes da busca e da tabela');
    assert.ok(tv.indexOf('${cashbackSummaryView(tb)}') < tv.indexOf('<table class="tbl cbt">'));
    for (const k of ['s.total', 's.line', 's.gk', 's.games', 's.contrib', 's.paidGames']) assert.ok(sv.includes(k), `usa ${k}`);
    for (const l of ['Total de cashback', "'Linha'", "'🧤 Goleiros'", 'Presenças pagas', "'Aportes'", 'Presença no gol não gera cashback']) assert.ok(sv.includes(l), `rótulo ${l}`);
    assert.ok(/const s = tb\.totals;/.test(sv), 'os totais vêm de cashbackTable (domínio)');
    assert.ok(!/reduce\(|\+=|\.cashbackCents/.test(sv), 'a tela não soma valores');
    assert.equal((sv.match(/formatMoney\(/g) || []).length, 2, 'valores sempre no formato R$ 0,00 (o cashback por presença varia por data, RN-181)');
    assert.ok(/\.cb-sum-rows dd \{[^}]*text-align: right;[^}]*white-space: nowrap/.test(css), 'valores alinhados à direita, sem quebra');
    assert.ok(/\.cb-sum-total b \{[^}]*white-space: nowrap/.test(css));
    assert.ok(!/cb-sum[^{]*\{[^}]*(#[0-9a-f]{3,6}\b(?![^;]*var))/i.test(css.match(/\/\* resumo do total de cashback[\s\S]*?\.cb-legend/)?.[0] || ''), 'só cores do tema (variáveis)');
  });
});

suite('Fechamento de caixa — duração do campo e valores com vigência (RN-180)', () => {
  test('Seletor 1h/1h30/2h no topo do card, antes da discriminação por forma, salvo na pelada', async () => {
    const views = await readSource('../src/ui/views.js');
    const app = await readSource('../src/ui/app.js');
    const cc = fnBody(views, 'cashClosing');
    assert.ok(/FIELD_DURATIONS\.map\(durBtn\)/.test(cc), 'botões vêm de FIELD_DURATIONS (domínio)');
    assert.ok(/data-act="field-dur" data-sid="\$\{esc\(s\.id\)\}" data-v="\$\{d\.minutes\}"/.test(cc), 'cada botão leva a pelada e a duração');
    const at = (x) => cc.indexOf(x);
    assert.ok(at('<h3>Fechamento de caixa</h3>') < at('${dur}') && at('${dur}') < at('<table class="cash-table">'), 'seletor no topo, antes de Pix/Cartão/Dinheiro');
    assert.ok(/'field-dur': \(d\) => exec\('Duração do campo', \(s\) => setFieldDuration\(s, Number\(d\.v\)\), \{ sid: d\.sid/.test(app), 'grava via exec() na própria pelada');
    assert.ok(!/FREE_ACTIONS = new Set\(\[[\s\S]*?'(field-dur|prices-edit|prices-save|prices-del)'[\s\S]*?\]\);/.test(app), 'ações protegidas pelo PIN');
  });

  test('Resultado do dia: recebido, campo, cashback e sobra vindos de dayClosing, com alerta de saldo insuficiente', async () => {
    const views = await readSource('../src/ui/views.js');
    const cc = fnBody(views, 'cashClosing');
    const dr = fnBody(views, 'dayResult');
    assert.ok(/const day = dayClosing\(s, f\);/.test(cc) && cc.includes('${dayResult(day)}'));
    assert.ok(/const r = cashReport\(s, f\);/.test(cc), 'o fechamento usa o valor vigente na data');
    for (const l of ['Recebido no dia', 'Pagamento do campo', 'Cashback do dia', 'Sobra / caixa operacional', 'Saldo insuficiente']) assert.ok(dr.includes(l), `rótulo ${l}`);
    for (const k of ['d.received', 'd.field', 'd.cashback', 'd.leftover', 'd.short']) assert.ok(dr.includes(k), `usa ${k}`);
    assert.ok(!/[-+*] *\d|\.reduce\(/.test(dr.replace(/-d\.(field|cashback|leftover)/g, '')), 'a tela não calcula o resultado');
    assert.ok(!/FINANCE_RULES\.lineFee/.test(views), 'nenhum texto usa o valor fixo antigo da pelada');
  });

  test('Ajustes: valores vigentes, histórico e reajuste com data de vigência (modal e ações)', async () => {
    const views = await readSource('../src/ui/views.js');
    const modals = await readSource('../src/ui/modals.js');
    const app = await readSource('../src/ui/app.js');
    const css = await readSource('../css/app.css');
    assert.ok(fnBody(views, 'financeSection').includes('${pricesBlock(f)}'));
    assert.ok(fnBody(views, 'financeSection').includes('data-act="prices-edit"'));
    const pb = fnBody(views, 'pricesBlock');
    assert.ok(/pricesOn\(f, new Date\(\)\.toISOString\(\)\)/.test(pb) && /priceHistory\(f\)/.test(pb));
    const pm = fnBody(modals, 'pricesModal');
    assert.ok(/type="date" data-input="m:from"/.test(pm), 'data de vigência obrigatória no formulário');
    assert.ok(/money\('peladaFee'/.test(pm) && /FIELD_DURATIONS\.map\(\(d\) => money\(`f\$\{d\.minutes\}`/.test(pm));
    assert.ok(/case 'prices':\n\s+return pricesModal\(m\);/.test(modals));
    assert.ok(/'prices-save': \(\) => \{[\s\S]*?setPrices\(financeSettings\(app\.db\.settings\), \{ from: m\.from/.test(app));
    assert.ok(/'prices-del': \(d\) => \{[\s\S]*?openModal\('confirm'/.test(app), 'excluir vigência pede confirmação');
    for (const sel of ['.seg.field-dur', '.cash-table.day-res tr.neg td', '.price-rows dd', '.price-grid']) assert.ok(css.includes(sel), `estilo ${sel}`);
    assert.ok(/\.price-grid \{[^}]*minmax\(0, 1fr\)/.test(css), 'grade sem estourar 360 px');
  });
});

suite('Reajustar valores — cashback por presença com vigência (RN-181)', () => {
  test('Campo "Cashback por presença" na janela, enviado ao domínio e sem R$ 3 fixo na interface', async () => {
    const views = await readSource('../src/ui/views.js');
    const modals = await readSource('../src/ui/modals.js');
    const app = await readSource('../src/ui/app.js');
    const pm = fnBody(modals, 'pricesModal');
    assert.ok(pm.indexOf("money('peladaFee'") < pm.indexOf("money('cashback', 'Cashback por presença')"), 'campo logo após o valor da pelada');
    assert.ok(/inclusive o cashback/.test(pm) && /Os dias anteriores mantêm os valores da época/.test(pm), 'texto explica a vigência do cashback');
    assert.ok(/cashback: brl\(cur\.cashback\)/.test(app), 'abre com o cashback vigente hoje');
    assert.ok(/setPrices\(financeSettings\(app\.db\.settings\), \{ [^}]*cashback: m\.cashback/.test(app), 'salva o cashback digitado');
    assert.ok(!/cashbackPerGame/.test(views + modals + app), 'a interface não usa mais o R$ 3 fixo');
    assert.ok(/formatMoney\(d\.prices\.cashback\)/.test(fnBody(views, 'dayResult')), 'resultado do dia mostra o cashback vigente');
    assert.ok(/formatMoney\(now\.cashback\)/.test(fnBody(views, 'pricesBlock')), 'Ajustes mostra o cashback vigente hoje');
  });
});
