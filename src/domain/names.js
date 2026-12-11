// Propagação do nome do cadastro para todo o histórico (RN-154). Regras puras: sem DOM, sem armazenamento.
//
// O atleta é identificado pelo ID; o nome é só rótulo. Quando o nome muda no cadastro, ele passa a valer em todo
// lugar onde o atleta aparece: peladas (inclusive encerradas), escalações dos jogos, sorteios, retiradas, aportes,
// acertos da festa e ranking guardado. Estrelas, tipo e posições do snapshot continuam os do dia (histórico).
// Textos prontos (log de movimentações e explicações dos jogos) não têm ID: o nome antigo é trocado só quando a
// troca não é ambígua; quando é, o texto fica como está e o caso entra no relatório.
import { clone } from './session.js';

const isObj = (x) => x !== null && typeof x === 'object';
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Nome inteiro, sem colar em letra ou número antes/depois ("Marcos" não casa dentro de "João Marcos" nem de "Marcosa"). */
const wordRe = (name, flags = 'gu') => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(name)}(?![\\p{L}\\p{N}])`, flags);

/** Objetos com `pid` e `name` (escalações, sorteios, retiradas, aportes, acertos, ranking guardado). */
function walkLinked(node, fn) {
  if (Array.isArray(node)) node.forEach((x) => walkLinked(x, fn));
  else if (isObj(node)) {
    if (typeof node.pid === 'string' && typeof node.name === 'string') fn(node);
    for (const v of Object.values(node)) if (isObj(v)) walkLinked(v, fn);
  }
}

/** Objetos com cara de atleta (nome + estrelas) mas sem ID: não dá para saber de quem são. */
function walkUnlinked(node, path, out) {
  if (Array.isArray(node)) node.forEach((x, i) => walkUnlinked(x, `${path}[${i}]`, out));
  else if (isObj(node)) {
    if (typeof node.name === 'string' && 'stars' in node && typeof node.pid !== 'string' && typeof node.id !== 'string') out.push({ path, name: node.name });
    for (const [k, v] of Object.entries(node)) if (isObj(v)) walkUnlinked(v, `${path}.${k}`, out);
  }
}

/** Troca os nomes em todos os textos de `node` (recursivo), menos nos campos `name` (já tratados pelo ID). */
function replaceTexts(node, pairs) {
  let count = 0;
  const fix = (text) => {
    let t = text;
    pairs.forEach((p, i) => {
      t = t.replace(wordRe(p.from), () => {
        count++;
        return `\u0000${i}\u0000`;
      });
    });
    return t.replace(/\u0000(\d+)\u0000/g, (_, i) => pairs[Number(i)].to);
  };
  const walk = (n) => {
    if (Array.isArray(n)) n.forEach((v, i) => (typeof v === 'string' ? (n[i] = fix(v)) : walk(v)));
    else if (isObj(n)) {
      for (const [k, v] of Object.entries(n)) {
        if (k === 'name' || k === 'pid' || k === 'id') continue;
        if (typeof v === 'string') n[k] = fix(v);
        else if (isObj(v)) walk(v);
      }
    }
  };
  walk(node);
  return count;
}

/**
 * Pares nome antigo → nome atual que podem ser trocados nos textos de uma pelada. Fica de fora (e vai para
 * `skipped`) quando o nome antigo aparece dentro de outro nome da mesma pelada ou é de mais de um atleta.
 */
function textPairs(olds, owners) {
  const pairs = [];
  const skipped = [];
  for (const [pid, { from, to }] of olds) {
    for (const old of from) {
      const sameOld = [...olds].some(([other, o]) => other !== pid && o.from.has(old));
      // Nomes de OUTROS atletas que contêm o nome antigo ("Zé" dentro de "Zé Grande"); o nome novo do próprio
      // atleta pode conter o antigo ("JP" → "JP (Gol)") sem problema.
      const inside = [...owners].find(([n, ids]) => n !== old && [...ids].some((x) => x !== pid) && wordRe(old, 'u').test(n))?.[0];
      if (sameOld) skipped.push({ pid, from: old, to, reason: 'o nome antigo era de mais de um atleta nesta pelada' });
      else if (inside) skipped.push({ pid, from: old, to, reason: `o nome antigo aparece dentro de "${inside}"` });
      else pairs.push({ pid, from: old, to });
    }
  }
  // Nome mais longo primeiro: "Marcos gol" é trocado antes de um eventual "Marcos".
  pairs.sort((a, b) => b.from.length - a.from.length);
  return { pairs, skipped };
}

/**
 * RN-154: aplica o nome atual do cadastro a todos os registros ligados pelo ID do atleta e relata o que mudou.
 * Não altera os objetos recebidos. Atletas fora do cadastro ficam com o último nome conhecido.
 * @returns {{ sessions, finance, changed: boolean, report }}
 */
export function reconcileNames({ players = [], sessions = [], finance = null, championships = [] } = {}) {
  const current = new Map(players.map((p) => [p.id, p.name]));
  const renamed = new Map(); // pid → { to, from: Set }
  const note = (pid, from) => {
    const r = renamed.get(pid) || { pid, to: current.get(pid), from: new Set() };
    r.from.add(from);
    renamed.set(pid, r);
  };
  const report = { sessions: [], skipped: [], unlinked: [], finance: { fields: 0 }, championships: { fields: 0 } };

  const outSessions = sessions.map((orig) => {
    const olds = new Map(); // pid → { from:Set, to }
    const addOld = (pid, name) => {
      const to = current.get(pid);
      if (to === undefined || name === to) return;
      const o = olds.get(pid) || { from: new Set(), to };
      o.from.add(name);
      olds.set(pid, o);
    };
    for (const p of Object.values(orig.snapshot || {})) if (p && typeof p.id === 'string') addOld(p.id, p.name);
    walkLinked([orig.games, orig.draws, orig.removed, orig.arrivals, orig.log], (o) => addOld(o.pid, o.name));
    const unlinked = [];
    walkUnlinked({ games: orig.games, draws: orig.draws, removed: orig.removed }, 'pelada', unlinked);
    if (unlinked.length) report.unlinked.push(...unlinked.map((u) => ({ sid: orig.id, title: orig.title, ...u })));
    if (!olds.size) return orig;

    const s = clone(orig);
    let fields = 0;
    for (const p of Object.values(s.snapshot || {})) {
      const to = current.get(p?.id);
      if (to !== undefined && p.name !== to) {
        note(p.id, p.name);
        p.name = to;
        fields++;
      }
    }
    walkLinked([s.games, s.draws, s.removed, s.arrivals, s.log], (o) => {
      const to = current.get(o.pid);
      if (to !== undefined && o.name !== to) {
        note(o.pid, o.name);
        o.name = to;
        fields++;
      }
    });
    // Nomes que existem nesta pelada (antigos e atuais), para não trocar um nome dentro de outro.
    const owners = new Map(); // nome → atletas que o usam (antes e depois)
    const own = (name, id) => name && owners.set(name, (owners.get(name) || new Set()).add(id));
    for (const p of Object.values(orig.snapshot || {})) own(p?.name, p?.id);
    for (const p of Object.values(s.snapshot || {})) own(p?.name, p?.id);
    const { pairs, skipped } = textPairs(olds, owners);
    const texts = pairs.length ? replaceTexts(s.log, pairs) + replaceTexts(s.games, pairs) : 0;
    report.skipped.push(...skipped.map((x) => ({ sid: s.id, title: s.title, ...x })));
    report.sessions.push({ id: s.id, title: s.title, date: s.startedAt || s.createdAt, fields, texts });
    return s;
  });

  let outFinance = finance;
  if (isObj(finance)) {
    const f = clone(finance);
    walkLinked([f.contributions, f.partySettlements, (f.cycles || []).map((c) => c.frozen)], (o) => {
      const to = current.get(o.pid);
      if (to !== undefined && o.name !== to) {
        note(o.pid, o.name);
        o.name = to;
        report.finance.fields++;
      }
    });
    if (report.finance.fields) outFinance = f;
  }

  // Campeonatos (RN-159 a RN-168): equipes, artilharia e destaque guardam o atleta com pid + name.
  const outChamps = championships.map((orig) => {
    let n = 0;
    walkLinked(orig, (o) => {
      const to = current.get(o.pid);
      if (to !== undefined && o.name !== to) n++;
    });
    if (!n) return orig;
    const c = clone(orig);
    walkLinked(c, (o) => {
      const to = current.get(o.pid);
      if (to !== undefined && o.name !== to) {
        note(o.pid, o.name);
        o.name = to;
      }
    });
    report.championships.fields += n;
    return c;
  });

  report.renamed = [...renamed.values()].map((r) => ({ pid: r.pid, to: r.to, from: [...r.from] }))
    .sort((a, b) => a.to.localeCompare(b.to, 'pt-BR'));
  const changed = report.sessions.length > 0 || report.finance.fields > 0 || report.championships.fields > 0;
  return { sessions: outSessions, finance: outFinance, championships: outChamps, changed, report };
}

/** Resumo do relatório em pt-BR (uma linha), para avisos na tela. */
export function namesReportSummary(report) {
  const fields = report.sessions.reduce((t, s) => t + s.fields, 0) + report.finance.fields + (report.championships?.fields || 0);
  const texts = report.sessions.reduce((t, s) => t + s.texts, 0);
  if (!fields) return 'Nenhum nome antigo encontrado: o histórico já usa os nomes do cadastro.';
  const who = report.renamed.map((r) => `${r.from.join(' / ')} → ${r.to}`).join('; ');
  return `${who}. ${report.sessions.length} pelada(s) atualizada(s): ${fields} registro(s) ligados ao atleta e ${texts} texto(s) de histórico${report.finance.fields ? `, incluindo ${report.finance.fields} no financeiro` : ''}${report.championships?.fields ? `${report.finance.fields ? ' e' : ', incluindo'} ${report.championships.fields} no campeonato` : ''}.`;
}
