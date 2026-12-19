// Financeiro, presenças e cashback (RN-118 a RN-127). Regras puras: sem DOM, sem armazenamento.
//
// Onde os dados ficam (sem tabela nova no banco):
// - presença: quem está no `snapshot` de uma pelada iniciada (ao vivo ou encerrada) esteve presente;
//   o tipo (linha/goleiro) é o do snapshot daquela pelada (o mesmo atleta pode ter os dois históricos);
// - pagamento do dia: `session.payments[pid]` = 'pix' | 'card' | 'cash' | 'exempt' (sem registro = pendente);
//   antes do sorteio, o que foi marcado na chamada fica em `setup.payments` e passa para a pelada no sorteio;
// - aportes livres, chave Pix, QR Code e modo teste: `settings.finance` (ajustes do grupo na nuvem).
// Valores em centavos (inteiros) para não haver erro de arredondamento.
import { RuleError, clone, validate } from './session.js';
import { newId } from './players.js';

export const FINANCE_RULES = {
  lineFee: 1800, // R$ 18 por pelada (linha)
  operational: 1500, // R$ 15 operacional
  cashbackPerGame: 300, // R$ 3 retidos para o cashback anual
  partyFee: 30000, // festa de fim de ano: R$ 300
  topLine: 32, // vaga prioritária no campeonato (linha)
  topGk: 4, // vaga prioritária no campeonato (goleiros)
  maxContribution: 1000000, // R$ 10.000 por aporte (proteção contra digitação errada)
};

export const PAYMENT_METHODS = { pix: 'Pix', card: 'Cartão', cash: 'Dinheiro', exempt: 'Isento' };
/** Formas que quitam a pelada (RN-120): só elas geram os R$ 3 de cashback. Pendente e Isento não geram. */
const PAID = new Set(['pix', 'card', 'cash']);
export const isPaid = (method) => PAID.has(method);

const COUNTED = new Set(['live', 'finished']);

// ---------------------------------------------------------------- dinheiro

/** 123456 → "R$ 1.234,56". */
export function formatMoney(cents) {
  const c = Math.round(Number(cents) || 0);
  const abs = Math.abs(c);
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${c < 0 ? '−' : ''}R$ ${int},${String(abs % 100).padStart(2, '0')}`;
}

/** "30", "30,50", "R$ 1.234,56", "30.5" → centavos. Lança RuleError se inválido. */
export function parseMoney(text) {
  let t = String(text ?? '').replace(/R\$|\s/gi, '');
  if (!t) throw new RuleError('Informe o valor.');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/\.\d{3}$/.test(t) || (t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new RuleError('Valor inválido. Use, por exemplo, 30 ou 30,50.');
  const cents = Math.round(Number(t) * 100);
  if (cents <= 0) throw new RuleError('O valor precisa ser maior que zero.');
  if (cents > FINANCE_RULES.maxContribution) throw new RuleError(`Valor acima do limite de ${formatMoney(FINANCE_RULES.maxContribution)} por lançamento.`);
  return cents;
}

// ---------------------------------------------------------------- configuração (settings.finance)

/**
 * Configuração financeira com os padrões preenchidos. RN-153 (decisão do dono, 2026-12-10): o modo teste acabou e o
 * 1º ciclo oficial já vale, mantendo as peladas registradas. `mode` é sempre 'official', mesmo que a nuvem ainda
 * guarde 'test'; assim o "zerar" passa a exigir APAGAR TUDO (RN-132).
 */
export function financeSettings(settings = {}) {
  const f = settings?.finance || {};
  return {
    mode: 'official',
    pixKey: f.pixKey || '',
    pixName: f.pixName || '',
    pixCopyPaste: f.pixCopyPaste || '',
    qrImage: f.qrImage || '',
    contributions: Array.isArray(f.contributions) ? f.contributions : [],
    cycleStart: f.cycleStart || null,
    cycles: Array.isArray(f.cycles) ? f.cycles : [],
    partySettlements: Array.isArray(f.partySettlements) ? f.partySettlements : [],
    prices: Array.isArray(f.prices) ? f.prices : [], // RN-180: tabela de valores com vigência
  };
}

/** RN-125: chave Pix, nome do recebedor e "Copia e Cola" da tesouraria (configurados pelo admin). */
export function setPixConfig(finance, { pixKey = '', pixName = '', pixCopyPaste = '' }) {
  const key = String(pixKey).trim();
  const name = String(pixName).trim();
  const cc = String(pixCopyPaste).replace(/\s+/g, '').trim();
  if (key.length > 77) throw new RuleError('A chave Pix tem no máximo 77 caracteres.');
  if (name.length > 60) throw new RuleError('O nome do recebedor tem no máximo 60 caracteres.');
  if (cc.length > 512) throw new RuleError('O código "Copia e Cola" está longo demais (máximo 512 caracteres).');
  if (cc && !/^000201/.test(cc)) throw new RuleError('O "Copia e Cola" do Pix começa com 000201. Copie o código inteiro do app do banco.');
  return { ...finance, pixKey: key, pixName: name, pixCopyPaste: cc };
}

export const QR_MAX_CHARS = 400000;

/** Imagem do QR Code (data URL já reduzida pela interface). Vazio remove. */
export function setPixQr(finance, dataUrl) {
  const v = String(dataUrl || '');
  if (v && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new RuleError('Imagem do QR Code inválida. Use PNG ou JPG.');
  if (v.length > QR_MAX_CHARS) throw new RuleError('A imagem do QR Code ficou grande demais. Use um recorte só do QR Code.');
  return { ...finance, qrImage: v };
}

// ---------------------------------------------------------------- ciclos (RN-121, RN-128)

const dateOf = (s) => s.startedAt || s.createdAt;
const ms = (iso) => Date.parse(iso);

/** 1º semestre = janeiro a junho; 2º = julho a dezembro (só para sugerir o nome do ciclo). */
export function semesterOf(iso) {
  const d = new Date(iso);
  return { year: d.getFullYear(), half: d.getMonth() < 6 ? 1 : 2 };
}

export function semesterLabel({ year, half }) {
  return `${half}º semestre de ${year}`;
}

export const FIRST_CYCLE_ID = 'ciclo-1';
/** Chave das peladas/aportes feitos depois de um encerramento, antes de o admin iniciar o ciclo seguinte. */
export const NEXT_CYCLE = 'proximo';
const NEXT_LABEL = 'Próximo ciclo (ainda não iniciado)';
const MAX_LABEL = 40;

const plainCycle = ({ id, label, start, end, resetCashback, frozen }) => ({
  id, label, start: start || null, end: end || null, resetCashback: !!resetCashback, ...(end && frozen ? { frozen } : {}),
});

/**
 * RN-128: ciclos (semestres) abertos e encerrados manualmente pelo admin, em ordem.
 * Sem nenhum ciclo gravado existe o "1º ciclo", aberto, desde o início do ciclo oficial (cycleStart).
 * `period` agrupa os ciclos que somam o mesmo cashback: um ciclo com `resetCashback` começa período novo.
 */
export function cycleList(finance = {}) {
  const saved = Array.isArray(finance.cycles) && finance.cycles.length ? finance.cycles : null;
  const list = saved
    ? saved.map(plainCycle).sort((a, b) => (a.start || '').localeCompare(b.start || ''))
    : [{ id: FIRST_CYCLE_ID, label: finance.cycleStart ? semesterLabel(semesterOf(finance.cycleStart)) : '1º ciclo', start: finance.cycleStart || null, end: null, resetCashback: true }];
  let period = 0;
  return list.map((c, i) => {
    if (i > 0 && c.resetCashback) period++;
    return { ...c, index: i, period, open: !c.end };
  });
}

/**
 * Ciclo a que pertence uma data: o primeiro ainda aberto ou encerrado depois dela. Depois do último
 * encerramento (folga), devolve null — a pelada conta no próximo ciclo quando ele for iniciado.
 */
export function cycleOfDate(cycles, iso) {
  return cycles.find((c) => !c.end || ms(iso) < ms(c.end)) || null;
}

const cycleKey = (cycles, iso) => cycleOfDate(cycles, iso)?.id || NEXT_CYCLE;

/** Ciclo aberto agora (null na folga entre o encerramento e o novo início). */
export function currentCycle(finance) {
  return cycleList(finance).find((c) => c.open) || null;
}

/** Peladas que contam presença: iniciadas (ao vivo ou encerradas), em ordem de data. */
export function countedPeladas(sessions = []) {
  return sessions.filter((s) => s && COUNTED.has(s.status) && s.snapshot).sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
}

/** Situação de pagamento padrão: goleiro é isento (RN-119); linha sem registro está pendente. */
export function paymentOf(s, pid) {
  const m = s.payments?.[pid];
  if (m) return m;
  return s.snapshot?.[pid]?.type === 'gk' ? 'exempt' : null;
}

/** RN-118: uma presença por atleta por pelada iniciada, com o tipo do snapshot daquela pelada e o ciclo. */
export function attendanceRecords(sessions = [], finance = {}) {
  const cycles = cycleList(finance);
  const out = [];
  for (const s of countedPeladas(sessions)) {
    const date = dateOf(s);
    const cycleId = cycleKey(cycles, date);
    const perGame = pricesOn(finance, date).cashback; // RN-181: cashback vigente na data da pelada
    for (const p of Object.values(s.snapshot)) {
      const type = p.type === 'gk' ? 'gk' : 'line';
      const payment = paymentOf(s, p.id);
      // RN-120: R$ 3 só na presença de linha quitada (Pix, Cartão ou Dinheiro).
      const credited = type === 'line' && isPaid(payment);
      out.push({ sid: s.id, title: s.title, date, cycleId, pid: p.id, name: p.name, type, payment, credited, cashbackCents: credited ? perGame : 0 });
    }
  }
  return out;
}

/** Ciclos para consulta do ranking, do mais recente ao mais antigo (com o "próximo ciclo" se houver pelada na folga). */
export function cyclesAvailable(sessions = [], finance = {}) {
  const cycles = cycleList(finance);
  const out = cycles.slice().reverse();
  if (countedPeladas(sessions).some((s) => !cycleOfDate(cycles, dateOf(s)))) {
    out.unshift({ id: NEXT_CYCLE, label: NEXT_LABEL, start: null, end: null, open: false, pending: true });
  }
  return out;
}

/**
 * RN-121/RN-122/RN-128: ranking de presença de um ciclo por tipo ('line' ou 'gk').
 * Total de jogos = peladas iniciadas no ciclo. Ordem: mais presenças; empate, ordem alfabética.
 * Os `top` primeiros (32 na linha, 4 no gol) têm vaga prioritária no campeonato.
 */
/** Contagem de presenças de um ciclo calculada a partir das peladas (sem posições). */
function liveCounts(sessions, cycles, cycleId, type) {
  const peladas = countedPeladas(sessions).filter((s) => cycleKey(cycles, dateOf(s)) === cycleId);
  const counts = new Map();
  for (const s of peladas) {
    for (const p of Object.values(s.snapshot)) {
      if ((p.type === 'gk' ? 'gk' : 'line') !== type) continue;
      const c = counts.get(p.id) || { pid: p.id, name: p.name, count: 0 };
      c.count++;
      c.name = p.name; // nome mais recente
      counts.set(p.id, c);
    }
  }
  return { total: peladas.length, rows: [...counts.values()] };
}

export function cycleRanking(sessions, finance, cycleId, type = 'line') {
  const cycles = cycleList(finance);
  const cycle = cycles.find((c) => c.id === cycleId) || { id: NEXT_CYCLE, label: NEXT_LABEL, start: null, end: null, open: false, pending: true };
  const top = type === 'gk' ? FINANCE_RULES.topGk : FINANCE_RULES.topLine;
  // RN-129: ciclo encerrado usa o ranking guardado no encerramento (blindado contra exclusões depois).
  const saved = !cycle.open && cycle.frozen?.[type];
  const base = saved ? { total: saved.total, rows: saved.rows.map((r) => ({ ...r })) } : liveCounts(sessions, cycles, cycle.id, type);
  const total = base.total;
  const rows = base.rows
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'))
    .map((r, i) => ({ ...r, position: i + 1, pct: total ? Math.round((r.count / total) * 100) : 0, qualified: i < top }));
  const cutTie = rows.length > top && rows[top - 1].count === rows[top].count;
  return { cycle, type, total, top, rows, cutTie, frozen: !!saved };
}

/**
 * RN-129: ciclo encerrado a que a pelada pertence (null se o ciclo dela está aberto, se é da folga ou
 * se ela ainda é rascunho). Pelada de ciclo encerrado não pode ser excluída; mexer no pagamento pede confirmação.
 */
export function closedCycleOf(session, finance) {
  if (!session || !COUNTED.has(session.status)) return null;
  const c = cycleOfDate(cycleList(finance), dateOf(session));
  return c && c.end ? c : null;
}

/** Lança RuleError se a pelada pertence a um ciclo encerrado (exclusão bloqueada). */
export function assertSessionDeletable(session, finance) {
  const c = closedCycleOf(session, finance);
  if (c) throw new RuleError(`Esta pelada faz parte do ciclo "${c.label}", já encerrado. Para excluí-la, reabra o ciclo primeiro (Ajustes → Financeiro e Pix).`);
}

// ---------------------------------------------------------------- abrir e encerrar ciclos (RN-128)

/** Nome sugerido para o próximo ciclo: o semestre de daqui a um mês (o início costuma vir depois da folga). */
export function suggestCycleLabel(now = new Date().toISOString()) {
  return semesterLabel(semesterOf(new Date(ms(now) + 30 * 86400000).toISOString()));
}

function cleanLabel(label, cycles, exceptId) {
  const name = String(label ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw new RuleError('Dê um nome ao ciclo (ex.: 1º semestre de 2027).');
  if (name.length > MAX_LABEL) throw new RuleError(`O nome do ciclo tem no máximo ${MAX_LABEL} caracteres.`);
  if (cycles.some((c) => c.id !== exceptId && c.label.toLowerCase() === name.toLowerCase())) throw new RuleError('Já existe um ciclo com esse nome.');
  return name;
}

/**
 * Encerra o ciclo aberto (o ranking dele fica guardado para conferência). Pode renomeá-lo ao encerrar.
 * Peladas feitas depois disso contam no próximo ciclo, quando o admin iniciá-lo.
 */
export function closeCycle(finance, { label, sessions } = {}, now = new Date().toISOString()) {
  const cycles = cycleList(finance);
  const cur = cycles.find((c) => c.open);
  if (!cur) throw new RuleError('Não há ciclo aberto para encerrar.');
  if (cur.start && ms(now) <= ms(cur.start)) throw new RuleError('A data de encerramento precisa ser depois do início do ciclo.');
  const name = label == null || label === '' ? cur.label : cleanLabel(label, cycles, cur.id);
  let list = cycles.map(plainCycle).map((c) => (c.id === cur.id ? { ...c, label: name, end: now } : c));
  if (Array.isArray(sessions)) {
    // RN-129: guarda o ranking do encerramento (linha e gol) para o sorteio do campeonato.
    const closed = cycleList({ ...finance, cycles: list });
    const frozen = { at: now, line: liveCounts(sessions, closed, cur.id, 'line'), gk: liveCounts(sessions, closed, cur.id, 'gk') };
    list = list.map((c) => (c.id === cur.id ? { ...c, frozen } : c));
  }
  return { finance: { ...finance, cycles: list }, message: `${name} encerrado. O ranking dele ficou guardado para consulta.` };
}

/**
 * RN-130: o que "reabrir o último ciclo encerrado" faria. Na folga reabre o último encerrado; se um ciclo
 * novo já foi iniciado, só é possível enquanto ele estiver vazio (sem pelada nem aporte) — ele é desfeito.
 * Devolve null quando não há o que reabrir; `blocked` explica por que não dá.
 */
export function reopenInfo(finance, sessions = []) {
  const cycles = cycleList(finance);
  const open = cycles.find((c) => c.open);
  const closed = cycles.filter((c) => c.end);
  if (!closed.length) return null;
  const target = closed[closed.length - 1];
  if (!open) return { target, drop: null };
  if (open.index !== cycles.length - 1 || open.index !== target.index + 1) return null;
  // "Vazio" = nada lançado depois do início dele (o que é da folga volta para o ciclo reaberto).
  const after = (iso) => !open.start || ms(iso) >= ms(open.start);
  const used = countedPeladas(sessions).some((s) => after(dateOf(s)))
    || (finance.contributions || []).some((c) => after(c.at));
  return { target, drop: open, blocked: used ? `O ciclo "${open.label}" já tem peladas ou aportes; não dá mais para reabrir o anterior.` : '' };
}

/** RN-130: reabre o último ciclo encerrado (por engano). O ranking guardado é descartado e volta a ser calculado. */
export function reopenCycle(finance, sessions = []) {
  const info = reopenInfo(finance, sessions);
  if (!info) throw new RuleError('Não há ciclo encerrado para reabrir.');
  if (info.blocked) throw new RuleError(info.blocked);
  const list = cycleList(finance)
    .filter((c) => c.id !== info.drop?.id)
    .map(plainCycle)
    .map(({ frozen, ...c }) => (c.id === info.target.id ? { ...c, end: null } : { ...c, ...(frozen ? { frozen } : {}) }));
  return {
    finance: { ...finance, cycles: list },
    message: `${info.target.label} reaberto.${info.drop ? ` O ciclo "${info.drop.label}" (vazio) foi desfeito.` : ''} Peladas e aportes feitos depois do encerramento voltam a contar nele.`,
  };
}

/** Inicia um ciclo novo a partir de agora. `resetCashback` começa um período de cashback novo (novo ano da festa). */
export function startCycle(finance, { label, resetCashback = false } = {}, now = new Date().toISOString()) {
  const cycles = cycleList(finance);
  if (cycles.some((c) => c.open)) throw new RuleError('Encerre o ciclo atual antes de iniciar um novo.');
  const name = cleanLabel(label, cycles);
  const last = cycles[cycles.length - 1];
  if (ms(now) < ms(last.end)) throw new RuleError('O novo ciclo precisa começar depois do encerramento do anterior.');
  const c = { id: newId('cy'), label: name, start: now, end: null, resetCashback: !!resetCashback };
  return {
    finance: { ...finance, cycles: [...cycles.map(plainCycle), c] },
    message: `${name} iniciado.${resetCashback ? ' Cashback zerado para o novo período.' : ' O cashback continua acumulando.'}`,
  };
}

// ---------------------------------------------------------------- cashback e extrato

/** Ciclos que somam o mesmo cashback que `cycleId` (do último "zerar cashback" até o próximo). */
function periodIds(cycles, cycleId) {
  const c = cycles.find((x) => x.id === cycleId);
  return c ? new Set(cycles.filter((x) => x.period === c.period).map((x) => x.id)) : new Set([NEXT_CYCLE]);
}

/**
 * RN-120/RN-123/RN-128: cashback do período = R$ 3 por presença como linha + aportes livres (goleiros e
 * quem quiser). Abate a festa de R$ 300. Só zera quando o admin inicia um ciclo marcando "zerar cashback".
 */
export function cycleCashback(pid, sessions, finance, cycleId) {
  const cycles = cycleList(finance);
  const ids = periodIds(cycles, cycleId);
  const recs = attendanceRecords(sessions, finance).filter((r) => r.pid === pid && ids.has(r.cycleId));
  const lineRecs = recs.filter((r) => r.type === 'line');
  const lineGames = lineRecs.filter((r) => r.credited).length; // RN-120: só presenças quitadas
  const uncredited = lineRecs.length - lineGames;
  const gkGames = recs.length - lineRecs.length;
  const lineCents = lineRecs.reduce((t, r) => t + r.cashbackCents, 0); // RN-181: valor vigente em cada pelada
  const contributions = (finance?.contributions || []).filter((c) => c.pid === pid && ids.has(cycleKey(cycles, c.at)));
  const contribCents = contributions.reduce((t, c) => t + c.cents, 0);
  const total = lineCents + contribCents;
  const first = cycles.find((c) => ids.has(c.id));
  const periodKey = first?.id || NEXT_CYCLE;
  return {
    since: first?.start || null, sinceLabel: first?.label || NEXT_LABEL, periodKey,
    lineGames, uncredited, gkGames, lineCents, contribCents, total, contributions,
    settlement: (finance?.partySettlements || []).find((x) => x.pid === pid && x.period === periodKey) || null,
    partyFee: FINANCE_RULES.partyFee,
    partyRemaining: Math.max(0, FINANCE_RULES.partyFee - total),
    partyPaid: total >= FINANCE_RULES.partyFee,
  };
}

/**
 * RN-124: extrato do atleta — frequência do ciclo aberto (na folga, a do ciclo encerrado, para o
 * acerto), cashback do período, festa e lançamentos. `waiting` = lançamentos que irão para o próximo ciclo.
 */
export function statement(pid, sessions, finance) {
  const cycles = cycleList(finance);
  const cycle = cycles.find((c) => c.open) || cycles[cycles.length - 1];
  const recs = attendanceRecords(sessions, finance).filter((r) => r.pid === pid);
  const total = countedPeladas(sessions).filter((s) => cycleKey(cycles, dateOf(s)) === cycle.id).length;
  const inCycle = recs.filter((r) => r.cycleId === cycle.id);
  const line = inCycle.filter((r) => r.type === 'line').length;
  const gk = inCycle.length - line;
  const cash = cycleCashback(pid, sessions, finance, cycle.id);
  const ids = periodIds(cycles, cycle.id);
  const entries = [
    ...recs.filter((r) => ids.has(r.cycleId)).map((r) => ({
      date: r.date, kind: 'game', type: r.type, title: r.title, payment: r.payment, credited: r.credited,
      cents: r.cashbackCents,
    })),
    ...cash.contributions.map((c) => ({ date: c.at, kind: 'contribution', title: c.note || 'Aporte livre', cents: c.cents, id: c.id })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const waiting = recs.filter((r) => r.cycleId === NEXT_CYCLE).length
    + (finance?.contributions || []).filter((c) => c.pid === pid && cycleKey(cycles, c.at) === NEXT_CYCLE).length;
  const name = recs.length ? recs[recs.length - 1].name : (finance?.contributions || []).find((c) => c.pid === pid)?.name || '';
  // RN-131: todos os períodos de cashback anteriores (já zerados), do mais recente ao mais antigo, para o acerto.
  const previous = [];
  for (let p = cycle.period - 1; p >= 0; p--) {
    const first = cycles.find((c) => c.period === p);
    if (first) previous.push(cycleCashback(pid, sessions, finance, first.id));
  }
  return {
    pid, name, cycle: { ...cycle, total, line, gk, linePct: total ? Math.round((line / total) * 100) : 0, gkPct: total ? Math.round((gk / total) * 100) : 0 },
    cashback: cash, entries, waiting,
    previousCashbacks: previous,
    pending: recs.filter((r) => r.type === 'line' && !r.payment).length,
  };
}

/** Total de cashback do grupo no período do ciclo (linha quitada + aportes) e os aportes desse período. */
export function groupCashback(sessions, finance, cycleId) {
  const cycles = cycleList(finance);
  const ids = periodIds(cycles, cycleId);
  const line = attendanceRecords(sessions, finance).filter((r) => ids.has(r.cycleId) && r.credited).reduce((t, r) => t + r.cashbackCents, 0);
  const contributions = (finance?.contributions || []).filter((c) => ids.has(cycleKey(cycles, c.at)));
  const contrib = contributions.reduce((t, c) => t + c.cents, 0);
  return { line, contrib, total: line + contrib, contributions };
}

// ---------------------------------------------------------------- acerto da festa (RN-131)

/**
 * Registra que a festa do período foi acertada com o atleta (cashback usado/diferença paga). Fica guardado
 * para a tesouraria conferir depois; não altera o cashback. Um registro por atleta por período.
 */
export function settleParty(finance, { pid, name = '', periodKey, cents = 0, note = '' }, now = new Date().toISOString()) {
  if (!pid || !periodKey) throw new RuleError('Escolha o atleta e o período.');
  const list = finance.partySettlements || [];
  if (list.some((x) => x.pid === pid && x.period === periodKey)) throw new RuleError('O acerto da festa deste período já foi registrado.');
  const n = String(note || '').trim();
  if (n.length > 80) throw new RuleError('A observação tem no máximo 80 caracteres.');
  const s = { id: newId('fx'), pid, name: String(name || '').trim(), period: periodKey, cents: Math.max(0, Math.round(Number(cents) || 0)), note: n, at: now };
  return { finance: { ...finance, partySettlements: [...list, s] }, message: `Acerto da festa de ${s.name || 'o atleta'} registrado.` };
}

export function unsettleParty(finance, id) {
  const list = finance.partySettlements || [];
  if (!list.some((x) => x.id === id)) throw new RuleError('Registro de acerto não encontrado.');
  return { ...finance, partySettlements: list.filter((x) => x.id !== id) };
}

/**
 * Atletas com extrato: cadastro atual + quem aparece em peladas, aportes ou acertos (inclusive excluídos
 * do cadastro, para o dinheiro deles continuar conferível). Nome do cadastro tem prioridade.
 */
export function financeAthletes(players = [], sessions = [], finance = {}) {
  const known = new Map(players.map((p) => [p.id, p.name]));
  const add = (pid, name) => {
    if (pid && !known.has(pid)) known.set(pid, name || '(atleta excluído)');
  };
  for (const r of attendanceRecords(sessions, finance).reverse()) add(r.pid, r.name);
  for (const c of finance.contributions || []) add(c.pid, c.name);
  for (const x of finance.partySettlements || []) add(x.pid, x.name);
  return [...known].map(([id, name]) => ({ id, name, removed: !players.some((p) => p.id === id) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** RN-155: presença no formato "X/Y · Z%" (percentual arredondado; sem jogos realizados = 0%). */
export function presenceText(count, total) {
  return `${count}/${total} · ${total ? Math.round((count / total) * 100) : 0}%`;
}

export const CASHBACK_SORTS = ['presence', 'alpha'];

/** RN-158: ordem da colocação por presença — mais presenças; empate, ordem alfabética (igual ao ranking oficial). */
function presenceOrder(a, b) {
  return b.count - a.count || a.name.localeCompare(b.name, 'pt-BR');
}

/** RN-158: colocação ordinal ("1º", "2º"…). */
export function ordinal(n) {
  return `${n}º`;
}

/**
 * RN-153/RN-155: tabela geral de cashback — Goleiros em cima e Linha embaixo, cada atleta (entrada do cadastro) uma
 * única vez, na seção do seu tipo no cadastro (fora do cadastro: o tipo da última presença; sem presença: linha).
 * Colunas: Presença (presenças do ciclo ÷ jogos realizados, "X/Y · Z%"), Aportes e Cashback do período.
 * RN-158: cada seção tem a colocação por presença (`position`: mais presenças; empate, ordem alfabética, o mesmo
 * critério do ranking oficial, RN-121/RN-122 — cashback e aportes não contam) e o corte do próximo campeonato
 * (`qualified`: top 4 no gol, top 32 na linha, exatamente). Quem não tem presença no ciclo fica sem colocação. A colocação é calculada antes da busca e da ordem A–Z.
 * Ordem `sort`: 'presence' (padrão: pela colocação) ou 'alpha' (A–Z). `query` filtra pelo nome.
 */
export function cashbackTable(players = [], sessions = [], finance = {}, query = '', sort = 'presence') {
  const cycles = cycleList(finance);
  const cycle = cycles.find((c) => c.open) || cycles[cycles.length - 1];
  const total = countedPeladas(sessions).filter((s) => cycleKey(cycles, dateOf(s)) === cycle.id).length;
  const records = attendanceRecords(sessions, finance);
  const inCycle = records.filter((r) => r.cycleId === cycle.id);
  const typeOf = new Map(players.map((p) => [p.id, p.type === 'gk' ? 'gk' : 'line']));
  for (const r of records) if (!players.some((p) => p.id === r.pid)) typeOf.set(r.pid, r.type); // última presença
  const q = String(query || '').trim().toLocaleLowerCase('pt-BR');
  const goalkeepers = [];
  const line = [];
  for (const a of financeAthletes(players, sessions, finance)) {
    const count = inCycle.filter((r) => r.pid === a.id).length;
    const cash = cycleCashback(a.id, sessions, finance, cycle.id);
    const section = typeOf.get(a.id) === 'gk' ? 'gk' : 'line';
    const row = {
      pid: a.id, name: a.name, removed: a.removed, section, count, total,
      pct: total ? Math.round((count / total) * 100) : 0, presence: presenceText(count, total),
      contribCents: cash.contribCents, cashbackCents: cash.total, lineCents: cash.lineCents, paidGames: cash.lineGames,
    };
    (section === 'gk' ? goalkeepers : line).push(row);
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
  const cut = { gk: FINANCE_RULES.topGk, line: FINANCE_RULES.topLine };
  const ranked = (rows, top) => {
    // Sem presença no ciclo não entra na classificação (como no ranking oficial): sem colocação e fora do corte.
    rows.sort(presenceOrder).forEach((r, i) => Object.assign(r, r.count ? { position: i + 1, qualified: i < top } : { position: null, qualified: false }));
    const shown = q ? rows.filter((r) => r.name.toLocaleLowerCase('pt-BR').includes(q)) : rows;
    return sort === 'alpha' ? shown.slice().sort(byName) : shown;
  };
  const cutTie = (rows, top) => rows.length > top && rows[top].count > 0 && rows[top - 1].count === rows[top].count;
  const totals = cashbackTotals(goalkeepers, line); // RN-179: sempre de todos, antes da busca
  const gk = ranked(goalkeepers, cut.gk);
  const ln = ranked(line, cut.line);
  return {
    cycle: { ...cycle, total }, sort: sort === 'alpha' ? 'alpha' : 'presence', goalkeepers: gk, line: ln,
    totals, cashbackSince: cycles.find((c) => c.period === cycle.period)?.label || cycle.label,
    cut, cutTie: { gk: cutTie(goalkeepers, cut.gk), line: cutTie(line, cut.line) },
  };
}

/**
 * RN-179: resumo do total de cashback do período — soma de todos os atletas da tabela (nunca só os da busca).
 * Por seção: Linha e Goleiros (cada atleta na seção do cadastro). Por origem: presenças pagas na linha
 * (`paidGames` × R$ 3) e aportes. Presença no gol não gera cashback; o goleiro só soma aportes.
 */
export function cashbackTotals(goalkeepers = [], line = []) {
  const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
  const all = [...goalkeepers, ...line];
  return {
    total: sum(all, 'cashbackCents'), line: sum(line, 'cashbackCents'), gk: sum(goalkeepers, 'cashbackCents'),
    games: sum(all, 'lineCents'), paidGames: sum(all, 'paidGames'), contrib: sum(all, 'contribCents'),
    athletes: all.filter((r) => r.cashbackCents > 0).length,
  };
}

// ---------------------------------------------------------------- pagamentos do dia (RN-119)

/** Lista de pagamentos de uma pelada e totais do caixa do dia. */
export function paymentSummary(s, finance = {}) {
  const { peladaFee: fee, cashback: perGame } = sessionPrices(s, finance); // RN-180/RN-181: valores vigentes na data da pelada
  const rows = Object.values(s.snapshot || {})
    .map((p) => {
      const type = p.type === 'gk' ? 'gk' : 'line';
      const method = paymentOf(s, p.id);
      return { pid: p.id, name: p.name, type, method, due: type === 'line' && method !== 'exempt' ? fee : 0 };
    })
    .sort((a, b) => (a.type === b.type ? 0 : a.type === 'line' ? -1 : 1) || (a.method ? 1 : 0) - (b.method ? 1 : 0) || a.name.localeCompare(b.name, 'pt-BR'));
  const line = rows.filter((r) => r.type === 'line');
  const count = (m) => line.filter((r) => r.method === m).length;
  const paid = count('pix') + count('card') + count('cash');
  return {
    rows,
    pix: count('pix'),
    card: count('card'),
    cash: count('cash'),
    exempt: count('exempt') + rows.filter((r) => r.type === 'gk').length,
    pending: line.filter((r) => !r.method).length,
    paid,
    fee,
    collected: paid * fee,
    perGame,
    operational: paid * (fee - perGame),
    cashbackRetained: paid * perGame,
    expected: line.filter((r) => r.method !== 'exempt').length * fee,
  };
}

/**
 * Registra (ou limpa, com method = null) o pagamento de um participante da pelada. Comando puro:
 * devolve uma cópia validada. Goleiro é sempre isento da taxa de jogo (RN-119).
 */
export function setPayment(state, pid, method) {
  const p = state.snapshot?.[pid];
  if (!p) throw new RuleError('Este atleta não participou desta pelada.');
  if (method !== null && !PAYMENT_METHODS[method]) throw new RuleError('Forma de pagamento inválida.');
  if (p.type === 'gk' && method && method !== 'exempt') throw new RuleError('Goleiro é isento da taxa de jogo. Use "Aporte" para o cashback dele.');
  // RN-156: atleta de linha só registra Pix, Cartão ou Dinheiro (o "Isento" de linha saiu); "Isento" antigo continua lido.
  if (p.type !== 'gk' && method && !CALL_PAYMENT_METHODS.includes(method)) throw new RuleError('Para atleta de linha, registre Pix, Cartão ou Dinheiro.');
  const s = clone(state);
  s.payments = { ...(s.payments || {}) };
  if (method) s.payments[pid] = method;
  else delete s.payments[pid];
  validate(s);
  return { state: s, message: `${p.name}: ${method ? PAYMENT_METHODS[method] : 'pendente'}.` };
}

// ---------------------------------------------------------------- aportes livres (RN-120)

export function addContribution(finance, { pid, name, amount, note = '', at = new Date().toISOString(), id }) {
  if (!pid) throw new RuleError('Escolha o atleta.');
  const cents = typeof amount === 'number' ? amount : parseMoney(amount);
  if (!Number.isInteger(cents) || cents <= 0 || cents > FINANCE_RULES.maxContribution) throw new RuleError('Valor inválido.');
  const n = String(note || '').trim();
  if (n.length > 80) throw new RuleError('A observação tem no máximo 80 caracteres.');
  const c = { id: id || newId('c'), pid, name: String(name || '').trim(), cents, note: n, at };
  return { finance: { ...finance, contributions: [...(finance.contributions || []), c] }, message: `Aporte de ${formatMoney(cents)} para ${c.name || 'o atleta'} registrado.` };
}

export function removeContribution(finance, id) {
  const list = finance.contributions || [];
  if (!list.some((c) => c.id === id)) throw new RuleError('Aporte não encontrado.');
  return { ...finance, contributions: list.filter((c) => c.id !== id) };
}

// ---------------------------------------------------------------- reset dos testes (RN-127)

/** O que o "zerar" apagaria: peladas (histórico e presenças) e aportes. Cadastro e Pix ficam. */
export function resetPreview(sessions = [], finance = {}) {
  return {
    peladas: sessions.length,
    started: countedPeladas(sessions).length,
    contributions: (finance.contributions || []).length,
    live: sessions.some((s) => s.status === 'live'),
    draft: sessions.some((s) => s.status === 'draft'),
    official: finance.mode === 'official',
  };
}

/** RN-127/RN-132: palavra exigida para zerar. No ciclo oficial ela é mais forte (apaga o histórico de verdade). */
export function resetWord(finance = {}) {
  return finance.mode === 'official' ? 'APAGAR TUDO' : 'ZERAR';
}

/**
 * RN-127/RN-132: apaga peladas, presenças, pagamentos, aportes e acertos para começar o ciclo oficial do zero.
 * Mantém o cadastro de atletas e a configuração do Pix. Recusa com pelada em andamento ou sorteio em
 * rascunho, e sem a palavra de confirmação correta.
 */
export function resetCycle({ sessions = [], finance = {}, confirm }, now = new Date().toISOString()) {
  const word = resetWord(finance);
  if (String(confirm ?? '').trim().toUpperCase() !== word) throw new RuleError(`Digite ${word} para confirmar.`);
  if (sessions.some((s) => s.status === 'live')) throw new RuleError('Encerre a pelada em andamento antes de zerar os lançamentos.');
  if (sessions.some((s) => s.status === 'draft')) throw new RuleError('Há um sorteio em rascunho. Inicie ou descarte o rascunho antes de zerar.');
  return {
    sessions: [],
    finance: { ...finance, contributions: [], partySettlements: [], mode: 'official', cycleStart: now, cycles: [] },
    removed: resetPreview(sessions, finance),
  };
}

// ---------------------------------------------------------------- pagamento na chamada (RN-139)

/** Formas de pagamento do atleta de linha (RN-139/RN-156): as mesmas na chamada e na aba Caixa. Não há mais "Isento" de linha. */
export const CALL_PAYMENT_METHODS = ['pix', 'card', 'cash'];

/**
 * Marca/desmarca a forma de pagamento de um atleta de linha na chamada, antes do sorteio (RN-139).
 * Tocar de novo na forma já marcada volta para pendente. Devolve um mapa novo (não altera o recebido).
 */
export function toggleCallPayment(payments = {}, pid, method) {
  if (!CALL_PAYMENT_METHODS.includes(method)) throw new RuleError('Forma de pagamento inválida.');
  const out = { ...payments };
  if (out[pid] === method) delete out[pid];
  else out[pid] = method;
  return out;
}

/** Mantém só os pagamentos da chamada de quem continua marcado (desmarcou → volta a pendente). */
export function keepCallPayments(payments = {}, selectedIds = []) {
  const sel = new Set(selectedIds);
  return Object.fromEntries(Object.entries(payments).filter(([pid, m]) => sel.has(pid) && CALL_PAYMENT_METHODS.includes(m)));
}

/**
 * Pagamentos que a pelada recebe no sorteio: os já registrados nela (refazer sorteio) e os da chamada,
 * só de atletas de LINHA presentes no snapshot (goleiro é isento, RN-119).
 */
export function drawPayments(snapshot = {}, callPayments = {}, sessionPayments = {}) {
  const out = {};
  for (const [pid, m] of Object.entries({ ...callPayments, ...sessionPayments })) {
    const p = snapshot[pid];
    if (!p || !PAYMENT_METHODS[m]) continue;
    if (p.type === 'gk' && m !== 'exempt') continue;
    out[pid] = m;
  }
  return out;
}

// ---------------------------------------------------------------- fechamento de caixa (RN-140)

/**
 * Relatório de fechamento de caixa do dia: por forma (quantidade e valor), pendentes (lista) e soma geral,
 * conferida com o esperado dos atletas de linha presentes (isentos não entram no esperado).
 */
export function cashReport(s, finance = {}) {
  const sum = paymentSummary(s, finance);
  const fee = sum.fee;
  const line = sum.rows.filter((r) => r.type === 'line');
  const methods = CALL_PAYMENT_METHODS.map((m) => {
    const count = line.filter((r) => r.method === m).length;
    return { method: m, label: PAYMENT_METHODS[m], count, cents: count * fee };
  });
  const pending = line.filter((r) => !r.method).map((r) => ({ pid: r.pid, name: r.name }));
  const total = methods.reduce((a, m) => a + m.cents, 0);
  const expected = sum.expected;
  return {
    methods,
    pending,
    fee,
    pendingCents: pending.length * fee,
    lineCount: line.length,
    exemptLine: line.filter((r) => r.method === 'exempt').length,
    goalkeepers: sum.rows.filter((r) => r.type === 'gk').length,
    total,
    expected,
    difference: expected - total,
    balanced: total === expected,
  };
}

/**
 * Onde fica o pagamento de um atleta mostrado na chamada (RN-139): se ele já está na pelada em rascunho ou
 * ao vivo, é o pagamento da própria pelada (`sid`); senão, o da chamada (vai para a pelada no sorteio).
 * Pelada encerrada não é editada pela chamada (use a aba Caixa), para não misturar com a próxima.
 */
export function callPaymentOf(callPayments = {}, session, pid) {
  if (session && (session.status === 'draft' || session.status === 'live') && session.snapshot?.[pid]) {
    return { sid: session.id, method: paymentOf(session, pid) };
  }
  return { sid: null, method: callPayments[pid] || null };
}

// ---------------------------------------------------------------- campo, valores com vigência e resultado do dia (RN-180)

/** Durações do aluguel do campo, em minutos: exatamente 1h, 1h30 e 2h (padrão 2h). */
export const FIELD_DURATIONS = [{ minutes: 60, label: '1h' }, { minutes: 90, label: '1h30' }, { minutes: 120, label: '2h' }];
export const DEFAULT_FIELD_DURATION = 120;

/** Valores iniciais (antes de qualquer reajuste): pelada R$ 18; cashback R$ 3 por presença paga (RN-181); campo 1h R$ 160, 1h30 R$ 200, 2h R$ 240. */
export const DEFAULT_PRICES = Object.freeze({ id: 'default', from: null, peladaFee: FINANCE_RULES.lineFee, cashback: FINANCE_RULES.cashbackPerGame, field: Object.freeze({ 60: 16000, 90: 20000, 120: 24000 }) });

const MAX_PRICE = 1000000; // R$ 10.000: proteção contra digitação errada
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Dia local "AAAA-MM-DD" de uma data ISO (ou do próprio "AAAA-MM-DD"). */
export function dayKey(iso) {
  if (DAY_RE.test(String(iso || ''))) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const validDuration = (m) => FIELD_DURATIONS.some((d) => d.minutes === m);
export const durationLabel = (m) => FIELD_DURATIONS.find((d) => d.minutes === m)?.label || '';

/** Uma faixa de valores completa: campos ausentes ou inválidos (dado antigo/corrompido) caem no padrão. */
function normalizePrices(p) {
  // RN-181: vigência antiga sem cashback (ou inválido) vale R$ 3; a pelada nunca fica menor que o cashback.
  const cashback = Number.isInteger(p?.cashback) && p.cashback >= 0 && p.cashback <= MAX_PRICE ? p.cashback : DEFAULT_PRICES.cashback;
  const fee = Number.isInteger(p?.peladaFee) && p.peladaFee >= cashback ? p.peladaFee : Math.max(DEFAULT_PRICES.peladaFee, cashback);
  const field = {};
  for (const { minutes } of FIELD_DURATIONS) {
    const v = p?.field?.[minutes];
    field[minutes] = Number.isInteger(v) && v >= 0 ? v : DEFAULT_PRICES.field[minutes];
  }
  return { id: p?.id || 'default', from: p?.from || null, at: p?.at || null, peladaFee: fee, cashback, field };
}

/** Faixas de vigência válidas, da mais antiga para a mais nova (a última de cada dia vale). */
export function priceHistory(finance = {}) {
  return (Array.isArray(finance?.prices) ? finance.prices : [])
    .filter((p) => p && DAY_RE.test(p.from || ''))
    .map(normalizePrices)
    .sort((a, b) => a.from.localeCompare(b.from) || String(a.at || '').localeCompare(String(b.at || '')));
}

/**
 * RN-180: valores vigentes num dia — a última faixa com "a partir de" até esse dia. Sem faixa anterior (ou sem
 * data), valem os valores iniciais: assim dias antigos nunca mudam quando um reajuste começa depois deles.
 */
export function pricesOn(finance, iso) {
  const day = dayKey(iso);
  let cur = normalizePrices(DEFAULT_PRICES);
  if (!day) return cur;
  for (const p of priceHistory(finance)) if (p.from <= day) cur = p;
  return cur;
}

/** Valores que valem para uma pelada (pela data em que ela começou; rascunho, pela data de criação). */
export function sessionPrices(s, finance = {}) {
  return pricesOn(finance, s ? dateOf(s) : null);
}

/** Duração do campo da pelada; sem escolha salva (peladas antigas) vale o padrão de 2h. */
export function fieldDurationOf(s) {
  return validDuration(s?.fieldDuration) ? s.fieldDuration : DEFAULT_FIELD_DURATION;
}

/** Comando puro: grava a duração do campo na pelada (só ela muda; outros dias ficam como estão). */
export function setFieldDuration(state, minutes) {
  const m = Number(minutes);
  if (!validDuration(m)) throw new RuleError('Duração inválida. Escolha 1h, 1h30 ou 2h.');
  const s = clone(state);
  s.fieldDuration = m;
  validate(s);
  return { state: s, message: `Campo: ${durationLabel(m)}.` };
}

/** Lê um valor em R$ obrigatório e positivo (ou ≥ mínimo) para a tabela. */
function priceCents(text, label, min = 1) {
  let cents;
  try {
    const zero = min === 0 && typeof text !== 'number' && /^0+(?:[.,]0{0,2})?$/.test(String(text ?? '').replace(/R\$|\s/gi, ''));
    cents = typeof text === 'number' ? text : zero ? 0 : parseMoney(text);
  } catch {
    throw new RuleError(`${label}: valor inválido.`);
  }
  if (!Number.isInteger(cents) || cents < min || cents > MAX_PRICE) throw new RuleError(`${label}: valor inválido.`);
  return cents;
}

/**
 * RN-180/RN-181: reajuste com data de vigência ("a partir de") do valor da pelada, do cashback por presença paga e do
 * campo. Vale daquele dia em diante; dias anteriores mantêm os valores da época. Mesma data já cadastrada → substitui
 * aquela faixa. Cashback pode ser R$ 0 (nunca negativo); a pelada não pode ser menor que ele (o operacional é o resto).
 */
export function setPrices(finance, { from, peladaFee, cashback = DEFAULT_PRICES.cashback, field = {} } = {}, now = new Date().toISOString()) {
  const day = String(from || '').trim();
  if (!DAY_RE.test(day) || dayKey(`${day}T12:00:00`) !== day) throw new RuleError('Informe a data de vigência (a partir de).');
  const cb = priceCents(cashback, 'Cashback por presença', 0); // RN-181: R$ 0 permitido; negativo não
  const fee = priceCents(peladaFee, 'Valor da pelada');
  if (fee < cb) throw new RuleError('O valor da pelada não pode ser menor que o cashback por presença.');
  const f = {};
  for (const d of FIELD_DURATIONS) f[d.minutes] = priceCents(field[d.minutes], `Campo ${d.label}`);
  const list = Array.isArray(finance?.prices) ? finance.prices : [];
  const same = list.find((p) => p.from === day);
  const entry = { id: same?.id || newId('pr'), from: day, peladaFee: fee, cashback: cb, field: f, at: now };
  const prices = same ? list.map((p) => (p.from === day ? entry : p)) : [...list, entry];
  return { finance: { ...finance, prices }, message: `Valores a partir de ${day.split('-').reverse().join('/')} salvos.` };
}

/** Remove uma faixa de vigência (correção de lançamento): os dias dela voltam para a faixa anterior. */
export function removePrices(finance, id) {
  const list = Array.isArray(finance?.prices) ? finance.prices : [];
  if (!list.some((p) => p.id === id)) throw new RuleError('Vigência não encontrada.');
  return { ...finance, prices: list.filter((p) => p.id !== id) };
}

/** Peladas registradas a partir de um dia (para avisar quantas um reajuste retroativo alcança). */
export function peladasFrom(sessions = [], from) {
  const day = String(from || '');
  return DAY_RE.test(day) ? sessions.filter((s) => dayKey(dateOf(s)) >= day).length : 0;
}

/**
 * RN-180: resultado do dia — recebido (Pix + Cartão + Dinheiro), pagamento do campo pela duração escolhida, cashback
 * do dia (R$ 3 por presença paga na linha; gol não gera) e a sobra para o caixa operacional (pode ficar negativa).
 */
export function dayClosing(s, finance = {}) {
  const prices = sessionPrices(s, finance);
  const duration = fieldDurationOf(s);
  const sum = paymentSummary(s, finance);
  const received = sum.collected;
  const field = prices.field[duration];
  const cashback = sum.cashbackRetained; // RN-181: cashback vigente na data
  const leftover = received - field - cashback;
  return {
    duration, durationLabel: durationLabel(duration), saved: validDuration(s?.fieldDuration),
    prices, paid: sum.paid, received, field, cashback, leftover, short: leftover < 0,
  };
}
