// Aba Campeonato (apresentação): regulamento fixo, tabela, mata-mata, equipes e premiações (RN-159 a RN-168).
// Independente da pelada do dia, da chamada, do sorteio e do caixa. Toda regra vem de src/domain (championship.js);
// aqui só se monta HTML. As ações (data-act) ficam em app.js; tudo que altera dados pede o PIN mestre.
import { app, adminActive } from './state.js';
import { esc } from './dom.js';
import { header } from './views.js';
import { cloud } from '../cloud/sync.js';
import {
  CHAMP_RULES, TIEBREAK_CRITERIA, regulationOf, quickOf, regulationCustom, REG_LIMITS, standings, tiebreakNotes, tieKey, semifinals, semifinalNote, finalMatch,
  goalkeeperRanking, scorerRanking, teamName, championshipAthletes, PICK_KINDS, athleteOptions, athleteRef, teamLineup,
  bracketPlan, bracketWaiting, BRACKET_LABELS, teamParts, matchSummary, creditedGoals, assistRanking, honorableMention, goalsWithoutAuthor,
} from '../domain/index.js';

/** Campeonato aberto na tela: o escolhido neste aparelho ou o mais recente. */
export function currentChampionship() {
  const list = app.db.championships || [];
  return list.find((c) => c.id === app.ui.champId) || [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] || null;
}

const TABS = [
  ['tabela', '⚽ Tabela'],
  ['mata', '🏅 Mata-mata'],
  ['equipes', '👥 Times'],
  ['premios', '⭐ Prêmios'],
  ['regras', '📋 Regulamento'],
];

export function championshipView() {
  const admin = adminActive();
  const c = currentChampionship();
  const lock = `<button class="btn small admin-chip ${admin ? 'on' : ''}" data-act="admin-toggle" aria-label="${admin ? 'Bloquear modo administrador' : 'Entrar no modo administrador'}">${admin ? '🔓' : '🔒'}</button>`;
  if (!c) {
    return `${header('Campeonato', { right: lock })}
    <main class="page">
      <div class="card empty"><b>Nenhum campeonato cadastrado.</b><p class="small">O campeonato semestral é separado da pelada do dia, do caixa e do cashback.</p>
        ${admin ? '<button class="btn primary" data-act="champ-new">🏆 Criar campeonato</button>' : '<p class="muted small">Um administrador cria o campeonato.</p>'}</div>
      ${quickCard(null, true)}
      ${regulationBlock(null, false)}
    </main>`;
  }
  const tab = TABS.some(([k]) => k === app.ui.champTab) ? app.ui.champTab : 'tabela';
  const list = app.db.championships || [];
  const picker = list.length > 1
    ? `<div class="chips scroll-x">${[...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((x) => `<button class="chip ${x.id === c.id ? 'on' : ''}" data-act="champ-pick" data-id="${esc(x.id)}">${esc(x.title)}</button>`).join('')}</div>`
    : '';
  const body = { mata: knockoutTab, equipes: teamsTab, premios: awardsTab, regras: rulesTab }[tab] || tableTab;
  return `${header('Campeonato', { right: lock })}
  <main class="page champ">
    ${picker}
    <div class="champ-title"><h2>🏆 ${esc(c.title)}</h2>${podiumLine(c)}</div>
    ${cloud.champMissing ? '<p class="alert warn small">Nuvem do campeonato ainda não configurada: os dados ficam neste aparelho até o administrador rodar o supabase/schema.sql atualizado no Supabase.</p>' : ''}
    <div class="chips scroll-x champ-tabs">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="ctab" data-tab="${k}">${l}</button>`).join('')}</div>
    ${body(c, admin)}
    ${admin ? `<section class="card champ-admin"><h3>Administração do campeonato</h3>
      <div class="row-btns"><button class="btn small" data-act="champ-edit">✏️ Nome / excluir</button><button class="btn small" data-act="champ-new">➕ Novo campeonato</button></div>
      <p class="muted small">Os dados do campeonato ficam à parte: não mexem nas peladas, na chamada, no caixa nem no cashback.</p></section>` : ''}
  </main>`;
}

function podiumLine(c) {
  const f = finalMatch(c);
  if (!f.champion) return '';
  return `<p class="podium"><span class="pill chall fit">🏆 Campeã: ${esc(teamName(c, f.champion))}</span> <span class="pill fit">🥈 Vice: ${esc(teamName(c, f.runnerUp))}</span>${f.decidedBy === 'pênaltis' ? ' <span class="muted small">(nos pênaltis)</span>' : ''}</p>`;
}

// ------------------------------------------------------------------ regulamento

/** Bloco de consulta rápida para a hora do jogo (aberto por padrão no regulamento; recolhível na tabela). */
function quickCard(c, open = false) {
  return `<details class="card champ-quick" ${open ? 'open' : ''}>
    <summary><b>⚡ Consulta rápida do jogo</b></summary>
    <ul class="quick-list">${quickOf(c).map((q) => `<li><span class="qi" aria-hidden="true">${esc(q.icon || '•')}</span><div><b>${esc(q.title)}</b><span>${esc(q.text)}</span></div></li>`).join('')}</ul>
  </details>`;
}

/** Regulamento do campeonato (editado pelo administrador ou o padrão, RN-176) + critérios de desempate calculados pelo app. */
function regulationBlock(c, admin) {
  const custom = regulationCustom(c);
  return `<section class="card reg">
    <h3>Regulamento oficial — Campeonato da Pelada Beira Rio</h3>
    ${custom ? '<p class="muted small">✏️ Texto ajustado pelo administrador para este campeonato.</p>' : ''}
    ${admin && c ? '<button class="btn small wide" data-act="creg-edit">✏️ Editar regulamento</button>' : ''}
    ${regulationOf(c).map((s) => `<h4>${esc(s.title)}</h4>${s.items.length ? `<ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}`).join('')}
    <h4>Critérios de desempate (fase de grupos)</h4>
    <ol>${TIEBREAK_CRITERIA.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
    <p class="muted small">Pontos vêm primeiro (vitória ${CHAMP_RULES.points.win}, empate ${CHAMP_RULES.points.draw}, derrota ${CHAMP_RULES.points.loss}). Confronto direto só vale entre 2 times (o jogo entre eles); 3 ou mais empatados em tudo vão direto para o sorteio. Sorteio: feito no app ou no campo e registrado aqui. Estes critérios são os que o app usa no cálculo da tabela.</p>
  </section>`;
}

function rulesTab(c, admin) {
  return `${quickCard(c, true)}${regulationBlock(c, admin)}`;
}

// ------------------------------------------------------------------ tabela (fase de grupos)

/**
 * Identificação do time em blocos (RN-172, RN-177): linha 1 "Time N", linha 2 o nome do time escolhido pelo cabeça de
 * chave, linha 3 o 👑 cabeça de chave. Cada linha fica inteira em UMA linha: se não couber, a fonte diminui um pouco
 * (classe `fit`, src/ui/fit.js). Nada é cortado com reticências nem quebra no meio (ex.: "F.C." sozinho).
 */
function teamCell(c, tid) {
  const p = teamParts(c, tid);
  return `<span class="tnum fit">${esc(p.label)}</span>${p.nick ? `<span class="tnick fit">${esc(p.nick)}</span>` : ''}${p.seed ? `<small class="seedn fit">👑 ${esc(p.seed)}</small>` : ''}`;
}

/** Time embaixo do atleta nas tabelas de prêmios (RN-177): linha 1 "Time N", linha 2 o nome do time, cada uma inteira. */
function teamSub(c, tid, fallback = '') {
  if (!tid) return fallback ? `<span class="tsub fit">${esc(fallback)}</span>` : '';
  const p = teamParts(c, tid);
  return `<span class="tsub fit">${esc(p.label)}</span>${p.nick ? `<span class="tsub fit">${esc(p.nick)}</span>` : ''}`;
}

/** Nome do time dentro de frase ou título (RN-177): "Time 2 (Tudo Nosso Nada Deles F.C.)" inteiro, numa linha só. */
function teamIn(c, tid) {
  return `<span class="tin fit">${esc(teamName(c, tid))}</span>`;
}

/** Texto do domínio (notas, avisos) com os nomes de time protegidos como em teamIn: nunca quebram no meio. */
function namesIn(c, text) {
  const html = esc(text);
  const names = c.teams.map((t) => esc(teamName(c, t.id))).sort((a, b) => b.length - a.length);
  const re = new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  return html.replace(re, (n) => `<span class="tin fit">${n}</span>`);
}

/** Lances de um lado do jogo: gol a favor em verde "Autor (Assistência)", gol contra em vermelho "Autor (contra)". */
function eventsList(list) {
  if (!list?.length) return '';
  return `<span class="evs">${list.map((e) => `<span class="ev ${e.type === 'own' ? 'og' : 'g'}">${e.type === 'own' ? '🔴' : '⚽'} ${esc(e.text)}</span>`).join('')}</span>`;
}

function scoreText(h, a) {
  return Number.isInteger(h) && Number.isInteger(a) ? `${h} <i>x</i> ${a}` : '<span class="muted">– x –</span>';
}

/** Linha de partida: mandante à direita, placar no meio, visitante à esquerda; admin toca para lançar. */
function matchRow(c, { id, home, away, homeGoals, awayGoals, events, tag = '' }, admin, extra = '') {
  const sum = matchSummary({ events }); // resuminho dos lances embaixo de cada time (RN-173)
  const act = admin ? ` data-act="cscore" data-id="${esc(id)}" role="button" aria-label="Lançar placar ${esc(teamName(c, home))} x ${esc(teamName(c, away))}"` : '';
  return `<li class="match ${admin ? 'tap' : ''}"${act}>
    ${tag ? `<div class="mtag">${tag}</div>` : ''}
    <div class="mline"><span class="h">${teamCell(c, home)}${eventsList(sum.home)}</span><b class="score">${scoreText(homeGoals, awayGoals)}</b><span class="a">${teamCell(c, away)}${eventsList(sum.away)}</span></div>
    ${extra}
  </li>`;
}

function tableTab(c, admin) {
  const st = standings(c);
  const rows = st.rows.map((r) => `<tr class="${r.position <= 2 ? 'q' : ''}">
      <td class="num">${r.position}º${r.tied ? '=' : ''}</td><td class="tn">${teamCell(c, r.tid)}</td><td class="num"><b>${r.points}</b></td>
      <td class="num">${r.played}</td><td class="num">${r.wins}</td><td class="num">${r.draws}</td><td class="num">${r.losses}</td>
      <td class="num">${r.gf}</td><td class="num">${r.ga}</td><td class="num">${r.gd > 0 ? '+' : ''}${r.gd}</td></tr>`).join('');
  const notes = tiebreakNotes(c, st.notes);
  const draws = Object.entries(c.tieBreak || {}).filter(([key]) => st.notes.some((n) => n.criterion === 'sorteio' && tieKey(n.teams) === key));
  const pending = st.complete ? st.pendingDraws : [];
  // Ordem de jogo livre (RN-169): no modo "Organizar", cada jogo ganha ↑ ↓ e ⇄ (inverter lados) em vez do toque no placar.
  const reorder = admin && app.ui.champReorder;
  const ctl = (m, i) => `<div class="mctl"><span class="muted small">${i + 1}º jogo</span>
      <button class="btn small" data-act="cmove" data-id="${esc(m.id)}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir o jogo">↑</button>
      <button class="btn small" data-act="cmove" data-id="${esc(m.id)}" data-d="1" ${i === c.group.length - 1 ? 'disabled' : ''} aria-label="Descer o jogo">↓</button>
      <button class="btn small" data-act="cswap" data-id="${esc(m.id)}" aria-label="Inverter os lados">⇄ Lados</button></div>`;
  // RN-170: jogos 3 a 6 dependem da 1ª rodada (perdedores x perdedores, vencedores x vencedores, depois o que sobra).
  const waiting = bracketWaiting(c);
  const plan = bracketPlan(c);
  // Rótulo só quando o confronto daquela posição é mesmo o da regra (ordem mudada à mão não ganha rótulo errado).
  const fits = (i) => {
    const p = plan?.pairs[i - 2];
    const m = c.group[i];
    return !!p && ((m.home === p[0] && m.away === p[1]) || (m.home === p[1] && m.away === p[0]));
  };
  const kind = (i) => ((waiting || fits(i)) ? ['', '', ' · perdedores', ' · vencedores', '', ''][i] : '');
  const rounds = c.group.map((m, i) => {
    const head = i % 2 === 0 ? `<li class="mround">${i / 2 + 1}ª rodada</li>` : '';
    if (reorder) {
      return `${head}<li class="match"><div class="mline"><span class="h">${teamCell(c, m.home)}</span><b class="score">${scoreText(m.homeGoals, m.awayGoals)}</b><span class="a">${teamCell(c, m.away)}</span></div>${ctl(m, i)}</li>`;
    }
    if (waiting && i >= 2) {
      const [l, r] = BRACKET_LABELS[i - 2];
      return `${head}<li class="match wait"><div class="mtag">${i + 1}º jogo${kind(i)}</div><div class="mline"><span class="h">${l}</span><b class="score"><span class="muted">x</span></b><span class="a">${r}</span></div></li>`;
    }
    return `${head}${matchRow(c, { ...m, tag: `${i + 1}º jogo${kind(i)}` }, admin)}`;
  }).join('');
  const canDraw = admin && !c.group.some((m) => Number.isInteger(m.homeGoals));
  return `${quickCard(c, false)}
    <h3 class="section-title">Classificação <small>· ${st.playedCount}/${c.group.length} jogos</small></h3>
    <div class="tbl-wrap"><table class="tbl std">
      <thead><tr><th class="num">#</th><th>Time</th><th class="num">P</th><th class="num">J</th><th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">GP</th><th class="num">GC</th><th class="num">SG</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <p class="muted small">P pontos · J jogos · V/E/D vitórias, empates e derrotas · GP gols pró · GC gols contra · SG saldo. Os 2 primeiros em destaque; os 4 vão às semifinais (1º x 4º, 2º x 3º).</p>
    ${notes.length ? `<ul class="small champ-notes">${notes.map((n) => `<li>${namesIn(c, n)}</li>`).join('')}</ul>` : ''}
    ${pending.map((g) => drawAlert(c, g, admin)).join('')}
    ${draws.map(([key, d]) => `<p class="small">🎲 Sorteio ${d.method === 'app' ? 'feito no app' : 'registrado (feito no campo)'}: ${d.order.map((t, i) => `${i + 1}º ${teamIn(c, t)}`).join(', ')}.${admin ? ` <button class="btn small ghost" data-act="clots-clear" data-key="${esc(key)}">Apagar sorteio</button>` : ''}</p>`).join('')}
    ${!st.complete && st.pendingDraws.length ? '<p class="muted small">Times ainda empatados em todos os critérios: se continuar assim ao fim da fase, o desempate é por sorteio.</p>' : ''}
    <h3 class="section-title">Fase de grupos <small>· turno único</small></h3>
    ${canDraw && !reorder ? '<button class="btn primary wide" data-act="cfirst">🎲 Definir a 1ª rodada (ordem do sorteio)</button>' : ''}
    ${waiting ? '<p class="muted small">A 2ª rodada sai do resultado da 1ª: <b>perdedores x perdedores</b> e <b>vencedores x vencedores</b>. No empate, o time da esquerda conta como perdedor só para montar os jogos (pontos e gols não mudam).</p>' : ''}
    ${admin ? `<button class="btn small wide" data-act="creorder">${reorder ? '✓ Concluir a ordem dos jogos' : '↕ Organizar a ordem dos jogos'}</button>` : ''}
    <ul class="list matches">${rounds}</ul>
    ${admin ? `<p class="muted small">${reorder
    ? 'Use ↑ ↓ para mudar a ordem (ex.: a escolhida por sorteio) e ⇄ para trocar quem fica à esquerda. O placar já lançado acompanha os times.'
    : 'Toque numa partida para lançar, corrigir ou apagar o placar.'}</p>` : ''}`;
}

function drawAlert(c, tids, admin) {
  const names = tids.map((t) => teamIn(c, t)).join(', ');
  return `<div class="alert warn small">Empate em todos os critérios entre ${names}: o desempate é por <b>sorteio</b> (critério 5).
    ${admin ? `<div class="row-btns"><button class="btn small primary" data-act="clots-draw" data-key="${esc(tieKey(tids))}">🎲 Sortear no app</button><button class="btn small" data-act="clots-manual" data-key="${esc(tieKey(tids))}">✍️ Registrar sorteio do campo</button></div>` : '<br>Aguardando o administrador registrar o sorteio.'}</div>`;
}

// ------------------------------------------------------------------ mata-mata

function knockoutTab(c, admin) {
  const sf = semifinals(c);
  const f = finalMatch(c);
  if (!sf.ready) {
    return `${quickCard(c, false)}<div class="alert small">${esc(sf.reason)} As semifinais serão <b>1º x 4º</b> e <b>2º x 3º</b>.</div>
      <ul class="list matches"><li class="match"><div class="mtag">Semifinal</div><div class="mline"><span class="h">1º colocado</span><b class="score"><span class="muted">x</span></b><span class="a">4º colocado</span></div></li>
      <li class="match"><div class="mtag">Semifinal</div><div class="mline"><span class="h">2º colocado</span><b class="score"><span class="muted">x</span></b><span class="a">3º colocado</span></div></li>
      <li class="match"><div class="mtag">Final</div><div class="mline"><span class="h">Vencedor 1º x 4º</span><b class="score"><span class="muted">x</span></b><span class="a">Vencedor 2º x 3º</span></div></li></ul>`;
  }
  const leader = teamIn(c, sf.leader);
  const choice = admin
    ? `<div class="seg" role="radiogroup" aria-label="Escolha do 1º colocado">${[1, 2].map((v) => `<button class="${sf.leaderSlot === v ? 'on' : ''}" data-act="clead" data-v="${sf.leaderSlot === v ? '' : v}" role="radio" aria-checked="${sf.leaderSlot === v}">Jogar a ${v}ª partida</button>`).join('')}</div>`
    : '';
  const choiceText = sf.leaderSlot ? `<b>${leader}</b> (1º colocado) escolheu jogar a <b>${sf.leaderSlot}ª partida</b>.` : `<b>${leader}</b> (1º colocado) escolhe se joga a 1ª ou a 2ª partida das semifinais.`;
  const semis = sf.matches.map((m, i) => {
    const tag = `${sf.leaderSlot ? `${m.order}ª partida · ` : `Semifinal ${i + 1} · `}${m.label}`;
    const note = m.stale ? '<p class="alert warn small">A classificação mudou depois deste placar: lance o placar de novo.</p>' : m.played ? `<p class="small mnote">${namesIn(c, semifinalNote(c, m))}</p>` : `<p class="muted small mnote">Empate no tempo normal: avança ${teamIn(c, m.home)} (${m.homePos}º).</p>`;
    return matchRow(c, { ...m, tag: esc(tag) }, admin, note);
  }).join('');
  let finalHtml;
  if (!f.ready) finalHtml = `<li class="match"><div class="mtag">Final</div><div class="mline"><span class="h">Vencedor ${esc(sf.matches.find((m) => m.id === 'sf1').label)}</span><b class="score"><span class="muted">x</span></b><span class="a">Vencedor ${esc(sf.matches.find((m) => m.id === 'sf2').label)}</span></div><p class="muted small mnote">${esc(f.reason)}</p></li>`;
  else {
    const note = f.stale ? '<p class="alert warn small">As finalistas mudaram depois deste placar: lance o placar de novo.</p>'
      : f.needsPenalties ? '' : f.champion ? `<p class="small mnote">🏆 ${teamIn(c, f.champion)} campeã no tempo normal.</p>` : '<p class="muted small mnote">Empate no tempo normal: pênaltis (3 cobranças cada, depois alternadas).</p>';
    finalHtml = matchRow(c, { id: 'final', home: f.home, away: f.away, homeGoals: f.homeGoals, awayGoals: f.awayGoals, events: f.events, tag: 'Final' }, admin, note);
  }
  return `${quickCard(c, false)}
    <section class="card"><h3>Ordem das semifinais</h3><p class="small">${choiceText}</p>${choice}</section>
    <h3 class="section-title">Semifinais</h3>
    <ul class="list matches">${semis}</ul>
    <h3 class="section-title">Final</h3>
    <ul class="list matches">${finalHtml}</ul>
    ${f.needsPenalties ? penaltiesCard(c, f, admin) : ''}
    ${admin ? '<p class="muted small">Toque numa partida para lançar o placar do tempo normal.</p>' : ''}`;
}

function penaltiesCard(c, f, admin) {
  const p = f.penalties;
  const name = (side) => teamIn(c, side === 'home' ? f.home : f.away);
  const marks = (side) => {
    const ks = p.kicks.filter((k) => k.side === side);
    const slots = Math.max(CHAMP_RULES.initialPenalties, ks.length);
    let out = '';
    for (let i = 0; i < slots; i++) {
      const k = ks[i];
      out += `<i class="kick ${k ? (k.scored ? 'ok' : 'miss') : ''}" title="${k ? (k.scored ? 'Converteu' : 'Perdeu') : 'A cobrar'}">${k ? (k.scored ? '✓' : '✕') : ''}</i>`;
    }
    return out;
  };
  const row = (side) => `<div class="pen-row"><span class="pn">${name(side)}</span><span class="kicks">${marks(side)}</span><b>${p.goals[side]}</b></div>`;
  const order = p.first === 'home' ? ['home', 'away'] : ['away', 'home'];
  let controls = '';
  if (admin && !p.decided) {
    const first = p.kicks.length ? '' : `<p class="small">Quem cobra primeiro:</p><div class="seg">${['home', 'away'].map((s) => `<button class="${p.first === s ? 'on' : ''}" data-act="cpen-first" data-side="${s}">${name(s)}</button>`).join('')}</div>`;
    controls = `${first}<p class="pen-next">Vez de <b>${name(p.next)}</b></p>
      <div class="row-btns pen-btns"><button class="btn primary" data-act="cpen" data-v="1">⚽ Converteu</button><button class="btn danger-ghost" data-act="cpen" data-v="0">❌ Perdeu</button></div>`;
  } else if (!p.decided) controls = `<p class="pen-next">Vez de <b>${name(p.next)}</b></p>`;
  const result = p.decided ? `<p class="alert ok small">🏆 ${name(p.winner)} vence nos pênaltis por ${Math.max(p.goals.home, p.goals.away)} x ${Math.min(p.goals.home, p.goals.away)}.</p>` : '';
  return `<section class="card pens">
    <h3>🥅 Pênaltis <small class="muted">· ${p.phase === 'alternadas' ? 'cobranças alternadas' : `${CHAMP_RULES.initialPenalties} cobranças para cada`}</small></h3>
    ${order.map(row).join('')}
    ${result}${controls}
    ${admin && p.kicks.length ? '<button class="btn small ghost" data-act="cpen-undo">↩ Desfazer última cobrança</button>' : ''}
  </section>`;
}

// ------------------------------------------------------------------ equipes

function person(ref, empty) {
  if (!ref) return `<span class="muted">${empty}</span>`;
  return `${esc(ref.name)}${ref.pid ? '' : ' <span class="pill" title="Fora do cadastro de atletas">avulso</span>'}`;
}

function teamsTab(c, admin) {
  const cards = c.teams.map((t) => {
    // RN-160: o cabeça de chave joga pela equipe — na linha ou no gol, contado uma vez só.
    const lu = teamLineup(t, app.db.players);
    const where = lu.seedRole === 'gk' ? ' <span class="pill">no gol</span>' : lu.seedRole === 'line' ? ' <span class="pill">na linha</span>' : '';
    const crown = (p) => (t.seed && p === lu.line[0] && lu.seedRole === 'line' ? `👑 ${person(p)}` : person(p));
    return `<section class="card team-c">
      <div class="team-h"><h3><span class="tnum">${esc(teamParts(c, t.id).label)} <small class="muted">· ${lu.total} atleta(s)</small></span>${teamParts(c, t.id).nick ? `<span class="tnick fit">${esc(teamParts(c, t.id).nick)}</span>` : ''}</h3>${admin ? `<button class="btn small" data-act="cteam-edit" data-tid="${esc(t.id)}">✏️ Editar</button>` : ''}</div>
      <p class="small">👑 Cabeça de chave: <b>${person(t.seed, 'não informado')}</b>${where}</p>
      <p class="small">🧤 Goleiro titular: <b>${lu.seedRole === 'gk' ? `👑 ${person(lu.goalkeeper)}` : person(lu.goalkeeper, 'não informado')}</b></p>
      <p class="small"><b>Linha (${lu.line.length}):</b> ${lu.line.length ? lu.line.map(crown).join(', ') : '<span class="muted">nenhum atleta de linha</span>'}</p>
    </section>`;
  }).join('');
  return `${admin ? '<button class="btn wide" data-act="cteams-paste">📋 Colar / editar os 4 times em texto</button>' : ''}
    ${cards}
    <p class="muted small">Atletas digitados com o nome do cadastro ficam ligados a ele (o nome atualizado no cadastro vale aqui também). "Avulso" = fora do cadastro.</p>`;
}

// ------------------------------------------------------------------ premiações

function awardsTab(c, admin) {
  const gk = goalkeeperRanking(c);
  const gkRows = gk.map((r) => `<tr class="${r.position === 1 ? 'q' : ''}"><td class="num">${r.position}º</td><td>${esc(r.name)}${teamSub(c, r.tid, r.team)}</td><td class="num"><b>${r.conceded}</b></td><td class="num">${r.games}</td><td class="num">${r.average.toFixed(2).replace('.', ',')}</td></tr>`).join('');
  const sc = scorerRanking(c);
  // RN-173: artilharia e assistências saem dos lances lançados nos jogos (sem lançamento manual duplicado)
  const athleteRows = (list, key) => list.map((r) => `<tr class="${r.position === 1 ? 'q' : ''}"><td class="num">${r.position}º</td><td>${esc(r.name)}${teamSub(c, r.tid, r.team)}</td><td class="num"><b>${r[key]}</b></td></tr>`).join('');
  const scRows = athleteRows(sc, 'goals');
  const as = assistRanking(c);
  const top = honorableMention(c);
  const missing = goalsWithoutAuthor(c);
  const h = c.highlight;
  return `<section class="card">
      <h3>🧤 Goleiro menos vazado <small class="muted">· automático</small></h3>
      ${gk.length ? `<table class="tbl aw"><thead><tr><th class="num">#</th><th>Goleiro</th><th class="num">GS</th><th class="num">J</th><th class="num">Média</th></tr></thead><tbody>${gkRows}</tbody></table>` : '<p class="muted small">Aparece quando houver placares lançados.</p>'}
      <p class="muted small">GS = gols sofridos pela equipe nos placares (fase de grupos, semifinal e final, só tempo normal; pênaltis não contam). Empate em GS: fica à frente quem jogou mais partidas.</p>
    </section>
    <section class="card">
      <h3>⚽ Artilharia <small class="muted">· automática pelos jogos</small></h3>
      ${sc.length ? `<table class="tbl aw"><thead><tr><th class="num">#</th><th>Atleta</th><th class="num">Gols</th></tr></thead><tbody>${scRows}</tbody></table>` : '<p class="muted small">Nenhum gol lançado nos jogos ainda.</p>'}
      ${missing.length ? `<ul class="small champ-notes">${missing.map((w) => `<li>${namesIn(c, w)}</li>`).join('')}</ul>` : ''}
      <p class="muted small">Soma os gols lançados em cada jogo (toque no jogo → Lances do jogo). Gol contra não conta para a artilharia.</p>
    </section>
    <section class="card honor">
      <h3>🎖️ Menção honrosa <small class="muted">· maior assistente</small></h3>
      ${top.length ? `<p class="explain-big">${top.map((r) => `${esc(r.name)} <span class="muted small tin fit">(${esc(r.team)})</span>`).join(' · ')}</p><p class="small">${top[0].assists} assistência(s)${top.length > 1 ? ' — empatados' : ''}.</p>` : '<p class="muted small">Nenhuma assistência lançada ainda.</p>'}
      ${as.length ? `<table class="tbl aw"><thead><tr><th class="num">#</th><th>Atleta</th><th class="num">Assist.</th></tr></thead><tbody>${athleteRows(as, 'assists')}</tbody></table>` : ''}
      <p class="muted small">Automática pelas assistências lançadas nos jogos.</p>
    </section>
    <section class="card">
      <h3>🌟 Destaque <small class="muted">· votação dos cabeças de chave</small></h3>
      ${h ? `<p class="explain-big">${esc(h.name)}${h.tid ? ` <span class="muted small tin fit">(${esc(teamName(c, h.tid))})</span>` : ''}</p>
        ${h.votes ? `<p class="small"><b>Votos:</b> ${esc(h.votes)}</p>` : ''}${h.notes ? `<p class="small"><b>Observações:</b> ${esc(h.notes)}</p>` : ''}` : '<p class="muted small">Destaque ainda não lançado.</p>'}
      ${admin ? `<div class="row-btns"><button class="btn small" data-act="chl-edit">✏️ ${h ? 'Editar destaque' : 'Lançar destaque'}</button>${h ? '<button class="btn small danger-ghost" data-act="chl-clear">Apagar</button>' : ''}</div>` : ''}
    </section>`;
}

// ------------------------------------------------------------------ janelas

function shell(title, body, footer = '', cls = '') {
  return `<div class="modal-back" data-act="modal-close-bg">
    <div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header><h2>${esc(title)}</h2><button class="icon-btn" data-act="modal-close" aria-label="Fechar">✕</button></header>
      <div class="modal-body">${body}</div>
      ${footer ? `<footer>${footer}</footer>` : ''}
    </div></div>`;
}

const err = (m) => (m.error ? `<div class="alert error">${esc(m.error)}</div>` : '');

/** Nomes do cadastro para completar ao digitar (o atleta fica ligado pelo ID). */
function athletesList() {
  return `<datalist id="dl-atletas">${app.db.players.map((p) => `<option value="${esc(p.name)}"></option>`).join('')}</datalist>`;
}

export function championshipModal(m) {
  const c = currentChampionship();
  switch (m.type) {
    case 'champNew':
      return shell('Novo campeonato', `${err(m)}<label class="field"><span>Nome do campeonato</span><input id="m-ctitle" data-input="m:title" value="${esc(m.title || '')}" maxlength="60" autocomplete="off"></label>
        <p class="muted small">Começa com Time 1 a Time 4 (o nome de cada time é escolhido depois, ex.: Acquaforte F.C.) e as 6 partidas da fase de grupos. O regulamento vem do campeonato atual (com os ajustes feitos nele). Os campeonatos anteriores continuam guardados.</p>`,
      '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="champ-create">Criar</button>');
    case 'champEdit':
      return shell('Campeonato', `${err(m)}<label class="field"><span>Nome do campeonato</span><input id="m-ctitle" data-input="m:title" value="${esc(m.title || '')}" maxlength="60" autocomplete="off"></label>
        <button class="btn danger-ghost wide" data-act="champ-del">🗑 Excluir este campeonato</button>`,
      '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="champ-rename">Salvar nome</button>');
    case 'champRules':
      return shell('Editar regulamento', `${err(m)}
        <p class="muted small">Vale só para <b>${esc(c.title)}</b> (o próximo campeonato começa com este texto). É só o texto exibido: o cálculo de pontos, desempate, 2ª rodada, semifinais e pênaltis continua o mesmo no app.</p>
        <label class="field"><span>Regulamento <small>(1ª linha de cada bloco = título · uma regra por linha · linha em branco separa os blocos)</small></span>
          <textarea id="m-creg" class="roster-text" rows="16" data-input="m:regulation" maxlength="${REG_LIMITS.maxChars}" spellcheck="true">${esc(m.regulation || '')}</textarea></label>
        <label class="field"><span>Consulta rápida <small>(uma por linha: ícone opcional, "Título: texto")</small></span>
          <textarea id="m-cquick" class="roster-text" rows="8" data-input="m:quick" maxlength="${REG_LIMITS.maxChars}" spellcheck="true">${esc(m.quick || '')}</textarea></label>
        ${m.custom ? '<button class="btn danger-ghost wide" data-act="creg-reset">↺ Restaurar o padrão</button>' : ''}`,
      '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="creg-save">Salvar regulamento</button>', 'tall');
    case 'champTeam':
      return shell(`Editar ${teamParts(c, m.tid).label}`, `${err(m)}
        <div class="field"><span>Time</span><div class="team-num">${esc(teamParts(c, m.tid).label)}</div></div>
        <label class="field"><span>Nome do time <small>(escolhido pelo cabeça de chave · opcional)</small></span><input id="m-tnick" data-input="m:nick" value="${esc(m.nick || '')}" maxlength="${CHAMP_RULES.maxNameLength}" placeholder="ex.: Acquaforte F.C." autocomplete="off" autocapitalize="words"></label>
        ${singlePicker(m, 'seed', '👑 Cabeça de chave <small>(linha ou goleiro)</small>', 'm-tseed')}
        ${singlePicker(m, 'goalkeeper', '🧤 Goleiro titular <small>(só goleiros)</small>', 'm-tgk')}
        ${rosterPicker(m)}
        <p class="muted small">O cabeça de chave entra no topo do elenco automaticamente. O goleiro fica à parte.</p>`,
      '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="cteam-save">Salvar time</button>', 'tall');
    case 'champPaste':
      return shell('Colar os 4 times', `${err(m)}
        <p class="small">Um time por bloco, separados por linha em branco: 1ª linha = nome; <code>Cabeça: Nome</code> e <code>Goleiro: Nome</code> (ou marque com <code>(c)</code> e <code>(gol)</code>); depois o elenco.</p>
        <textarea id="m-cpaste" class="roster-text" rows="14" data-input="m:text" spellcheck="false" placeholder="Time Azul&#10;Cabeça: Danilo&#10;Goleiro: Jarbas&#10;Igor, Thiago, Japa&#10;&#10;Time Amarelo&#10;…">${esc(m.text || '')}</textarea>
        <p class="muted small">Substitui os 4 times. Placares, artilharia e destaque continuam ligados às posições (Time 1 a 4).</p>`,
      '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="cteams-apply">Aplicar times</button>', 'tall');
    case 'champScore':
      return scoreModal(c, m);
    case 'champFirst': {
      // RN-170: a ordem do sorteio define os 2 jogos da 1ª rodada e quem fica à esquerda em cada um.
      const slots = ['1º jogo · esquerda', '1º jogo · direita', '2º jogo · esquerda', '2º jogo · direita'];
      const rows = slots.map((s, i) => `<li><span class="muted small">${s}</span><b>${m.order[i] ? teamIn(c, m.order[i]) : '—'}</b></li>`).join('');
      const next = m.order.length < 4 ? slots[m.order.length] : '';
      return shell('1ª rodada (ordem do sorteio)', `${err(m)}
        ${next ? `<p class="small">Toque no time sorteado para: <b>${next}</b></p>` : '<p class="small">Pronto. Confira e registre.</p>'}
        <div class="chips wrap">${c.teams.filter((t) => !m.order.includes(t.id)).map((t) => `<button class="chip big" data-act="cfirst-pick" data-tid="${esc(t.id)}">${teamIn(c, t.id)}</button>`).join('')}</div>
        <ul class="first-slots">${rows}</ul>
        ${m.order.length ? '<button class="btn small ghost" data-act="cfirst-reset">Recomeçar</button>' : ''}
        <p class="muted small">Depois da 1ª rodada, o app monta sozinho: 3º jogo perdedores x perdedores, 4º vencedores x vencedores, 5º e 6º os confrontos que sobram. No empate, o time da esquerda conta como perdedor só para essa montagem.</p>`,
      `<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="cfirst-save" ${m.order.length === 4 ? '' : 'disabled'}>Registrar</button>`);
    }
    case 'champLots': {
      const picked = m.order.map((t, i) => `<li>${i + 1}º ${teamIn(c, t)}</li>`).join('');
      return shell('Registrar sorteio do campo', `${err(m)}<p class="small">Toque nos times na ordem sorteada (da melhor para a pior colocação).</p>
        <div class="chips wrap">${m.tids.filter((t) => !m.order.includes(t)).map((t) => `<button class="chip big" data-act="clots-pick" data-tid="${esc(t)}">${teamIn(c, t)}</button>`).join('') || '<span class="muted small">Ordem completa.</span>'}</div>
        ${picked ? `<ol class="lots">${picked}</ol><button class="btn small ghost" data-act="clots-reset">Recomeçar</button>` : ''}`,
      `<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="clots-save" ${m.order.length === m.tids.length ? '' : 'disabled'}>Registrar</button>`);
    }
    case 'champGoal': {
      const athletes = championshipAthletes(c).filter((p) => !m.tid || p.tid === m.tid);
      return shell('Lançar gol', `${err(m)}
        <div class="field"><span>Time</span><div class="chips wrap">${c.teams.map((t) => `<button class="chip ${m.tid === t.id ? 'on' : ''}" data-act="m-set" data-k="tid" data-v="${esc(t.id)}">${teamIn(c, t.id)}</button>`).join('')}</div></div>
        ${m.tid && athletes.length ? `<div class="field"><span>Atleta do elenco</span><div class="chips wrap pick-box">${athletes.map((p) => `<button class="chip ${m.name === p.name ? 'on' : ''}" data-act="m-set" data-k="name" data-v="${esc(p.name)}">${esc(p.name)}</button>`).join('')}</div></div>` : ''}
        <label class="field"><span>Ou digite o nome</span><input id="m-gname" data-input="m:name" value="${esc(m.name || '')}" list="dl-atletas" autocomplete="off"></label>
        ${athletesList()}
        <div class="field"><span>Gols</span><div class="stepper"><button data-act="cgoal-qty" data-d="-1" aria-label="Menos">−</button><b>${m.qty}</b><button data-act="cgoal-qty" data-d="1" aria-label="Mais">+</button></div></div>`,
      `<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="cgoal-save" ${m.tid ? '' : 'disabled'}>Lançar</button>`, 'tall');
    }
    case 'champHl':
      return shell('Destaque do campeonato', `${err(m)}
        <label class="field"><span>Atleta eleito</span><input id="m-hname" data-input="m:name" value="${esc(m.name || '')}" list="dl-atletas" autocomplete="off"></label>
        ${athletesList()}
        <div class="field"><span>Time (opcional)</span><div class="chips wrap">${c.teams.map((t) => `<button class="chip ${m.tid === t.id ? 'on' : ''}" data-act="m-set" data-k="tid" data-v="${m.tid === t.id ? '' : esc(t.id)}">${teamIn(c, t.id)}</button>`).join('')}</div></div>
        <label class="field"><span>Votos dos cabeças de chave</span><textarea id="m-hvotes" class="roster-text short" rows="3" data-input="m:votes" maxlength="300" placeholder="Ex.: Danilo → Igor; Thiago → Igor; …">${esc(m.votes || '')}</textarea></label>
        <label class="field"><span>Observações</span><textarea id="m-hnotes" class="roster-text short" rows="3" data-input="m:notes" maxlength="500">${esc(m.notes || '')}</textarea></label>`,
      '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="chl-save">Salvar destaque</button>', 'tall');
    default:
      return '';
  }
}

// ------------------------------------------------------------------ seletores de atletas da equipe

/** Atleta do cadastro com exatamente esse nome, só entre os do tipo permitido no campo (ou null). */
function exactPick(name, kind) {
  const pool = athleteOptions(app.db.players, '', { kind });
  const ref = athleteRef(name, pool.map((o) => ({ id: o.pid, name: o.name })));
  return ref?.pid ? pool.find((o) => o.pid === ref.pid) : null;
}

const optLabel = (o) => `${o.type === 'gk' ? '🧤 ' : ''}${esc(o.name)}`;

/**
 * Campo de um atleta só (cabeça de chave: todos; goleiro: só goleiros). A lista abaixo filtra enquanto digita; tocar
 * num nome escolhe. Nome fora do cadastro também é aceito (fica "avulso").
 */
/** O cabeça de chave escolhido joga no gol (goleiro no cadastro) ou na linha (de linha ou avulso)? RN-160. */
function seedRole(m) {
  const s = (m.seed || '').trim();
  if (!s) return null;
  return exactPick(s, 'gk') ? 'gk' : 'line';
}

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function singlePicker(m, field, label, id) {
  const kind = PICK_KINDS[field];
  if (field === 'goalkeeper' && seedRole(m) === 'gk') {
    // Cabeça de chave goleiro: ele mesmo é o goleiro titular (muda-se trocando o cabeça de chave).
    return `<div class="field pick"><span>${label}</span>
      <div class="pick-chosen"><b>✓ 👑 ${optLabel(exactPick(m.seed, 'gk'))}</b><span class="muted small">cabeça de chave</span></div>
      <p class="muted small">O cabeça de chave é goleiro: ele joga no gol deste time.</p></div>`;
  }
  const value = m[field] || '';
  // "Escolhido" só quando tocado na lista (ou já salvo assim): digitar "Ari" não trava antes de chegar a "Ariel".
  const chosen = m[`${field}Ok`] && value ? exactPick(value, kind) : null;
  const opts = chosen ? [] : athleteOptions(app.db.players, value, { kind });
  const none = kind === 'gk' ? 'Nenhum goleiro encontrado' : 'Nenhum atleta encontrado';
  return `<div class="field pick"><span>${label}</span>
    ${chosen
    ? `<div class="pick-chosen"><b>✓ ${optLabel(chosen)}</b><button class="btn small" data-act="ctp-clear" data-f="${field}">Trocar</button></div>`
    : `<input id="${id}" class="search" type="search" data-input="m:${field}" value="${esc(value)}" placeholder="Digite para buscar" autocomplete="off" autocapitalize="words" spellcheck="false">
      <div class="chips wrap pick-box sm">${opts.map((o) => `<button class="chip" data-act="ctp-pick" data-f="${field}" data-v="${esc(o.name)}">${optLabel(o)}</button>`).join('') || `<span class="muted small">${none}.</span>`}</div>
      ${value ? `<p class="muted small">Toque num nome da lista. Se não tocar, "${esc(value)}" fica como avulso (fora do cadastro).</p>` : ''}`}
  </div>`;
}

/** Elenco: busca entre os atletas de LINHA e vai adicionando; os já adicionados aparecem para conferir e tirar. */
function rosterPicker(m) {
  const list = m.rosterList || [];
  const q = m.rq || '';
  const role = seedRole(m);
  const opts = athleteOptions(app.db.players, q, { kind: 'line', exclude: [...list, m.seed, m.goalkeeper] });
  const free = q.trim() && !exactPick(q, 'line') && !list.some((n) => sameName(n, q)) && !sameName(m.seed, q);
  // Cabeça de chave de linha: fixo no topo da linha (contado uma vez; sai daqui trocando o cabeça de chave).
  const seedRow = role === 'line' ? `<li class="seed"><span class="pn">👑 ${esc(m.seed.trim())} <span class="pill">cabeça de chave</span></span></li>` : '';
  const added = list.map((n, i) => {
    if (role === 'line' && sameName(n, m.seed)) return '';
    const avulso = !exactPick(n, 'all');
    return `<li><span class="pn">${esc(n)}${avulso ? ' <span class="pill">avulso</span>' : ''}</span><button class="btn small danger-ghost" data-act="ctr-del" data-i="${i}" aria-label="Tirar ${esc(n)} do elenco">✕</button></li>`;
  }).join('');
  const count = list.filter((n) => !(role === 'line' && sameName(n, m.seed))).length + (role === 'line' ? 1 : 0);
  return `<div class="field pick"><span>Elenco — atletas de linha (${count})</span>
    ${seedRow || added ? `<ul class="pick-list">${seedRow}${added}</ul>` : '<p class="muted small">Nenhum atleta no elenco ainda.</p>'}
    ${role === 'gk' ? '<p class="muted small">O cabeça de chave é goleiro: está no gol, não na linha.</p>' : ''}
    <input id="m-trq" class="search" type="search" data-input="m:rq" value="${esc(q)}" placeholder="Buscar atleta de linha para adicionar" autocomplete="off" autocapitalize="words" spellcheck="false">
    <div class="chips wrap pick-box sm">${opts.map((o) => `<button class="chip" data-act="ctr-add" data-v="${esc(o.name)}">＋ ${esc(o.name)}</button>`).join('') || '<span class="muted small">Nenhum atleta de linha encontrado.</span>'}</div>
    ${free ? `<button class="btn small wide" data-act="ctr-free">➕ Adicionar "${esc(q.trim())}" como avulso</button>` : ''}
  </div>`;
}

/**
 * RN-174: o placar da janela é calculado pelos lances (sem +/− solto) e os dois lados têm exatamente o mesmo
 * tamanho (grade de 2 colunas iguais: número em caixa fixa em cima, nome do time embaixo).
 */
function scoreModal(c, m) {
  const cr = creditedGoals(m.events);
  const hint = m.id === 'final' ? 'Empate no tempo normal leva aos pênaltis.' : m.id.startsWith('sf') ? 'Empate no tempo normal: avança a equipe de melhor classificação.' : `Vitória ${CHAMP_RULES.points.win} pontos · empate ${CHAMP_RULES.points.draw} · derrota ${CHAMP_RULES.points.loss}.`;
  const legacy = m.played && (m.storedHg !== cr.home || m.storedAg !== cr.away)
    ? `<p class="alert warn small">Placar salvo antes: ${m.storedHg} x ${m.storedAg}. Ao salvar, vale o placar dos lances (${cr.home} x ${cr.away}). Lance os gols que faltam.</p>` : '';
  return shell(m.title, `${err(m)}
    <div class="sb" aria-label="Placar calculado pelos lances">
      <b class="sb-num" id="sb-home">${cr.home}</b><span class="sb-x" aria-hidden="true">x</span><b class="sb-num" id="sb-away">${cr.away}</b>
      <span class="sb-team">${teamCell(c, m.home)}</span><span></span><span class="sb-team">${teamCell(c, m.away)}</span>
    </div>
    <p class="muted small center">Placar do tempo normal, automático pelos lances abaixo. ${hint}</p>
    ${legacy}
    ${eventsEditor(c, m)}
    ${m.played ? '<button class="btn danger-ghost wide" data-act="cscore-clear">Apagar placar</button>' : ''}`,
  '<button class="btn" data-act="modal-close">Cancelar</button><button class="btn primary" data-act="cscore-save">Salvar placar</button>', 'tall');
}

/**
 * Lances do jogo (RN-173): por time, gol (autor + assistência opcional) e gol contra (só o autor, do próprio time).
 * O placar é sempre o que os lances dão (RN-174); "Desfazer" tira o último lance lançado.
 */
function eventsEditor(c, m) {
  const events = m.events || [];
  const block = (side) => {
    const tid = side === 'home' ? m.home : m.away;
    const items = events.map((e, i) => ({ e, i })).filter(({ e }) => e.side === side).map(({ e, i }) => {
      const text = e.type === 'own' ? `${e.scorer.name} (contra)` : e.assist ? `${e.scorer.name} (${e.assist.name})` : e.scorer.name;
      return `<li class="ev-row"><span class="ev ${e.type === 'own' ? 'og' : 'g'}">${e.type === 'own' ? '🔴' : '⚽'} ${esc(text)}</span><button class="btn small danger-ghost" data-act="cev-del" data-i="${i}" aria-label="Tirar o lance">✕</button></li>`;
    }).join('');
    return `<div class="ev-team"><b class="ev-tname">${teamIn(c, tid)}</b>
      ${items ? `<ul class="ev-list">${items}</ul>` : '<p class="muted small">Nenhum lance.</p>'}
      <div class="row-btns"><button class="btn small" data-act="cev-new" data-side="${side}" data-type="goal">⚽ Gol</button><button class="btn small danger-ghost" data-act="cev-new" data-side="${side}" data-type="own">🔴 Gol contra</button></div></div>`;
  };
  let form = '';
  if (m.evSide) {
    const tid = m.evSide === 'home' ? m.home : m.away;
    const pool = championshipAthletes(c).filter((p) => p.tid === tid);
    const own = m.evType === 'own';
    const chips = (k, list, cur) => list.map((p) => `<button class="chip ${cur === p.name ? 'on' : ''}" data-act="m-set" data-k="${k}" data-v="${esc(p.name)}">${esc(p.name)}</button>`).join('');
    form = `<div class="ev-form">
      <b>${own ? `🔴 Gol contra — jogador do ${teamIn(c, tid)}` : `⚽ Gol do ${teamIn(c, tid)}`}</b>
      ${own ? `<p class="muted small">Fica embaixo do ${teamIn(c, tid)}, em vermelho; o gol conta para o adversário. Sem assistência.</p>` : ''}
      <div class="field"><span>${own ? 'Quem fez o gol contra' : 'Autor do gol'}</span>
        ${pool.length ? `<div class="chips wrap pick-box sm">${chips('evScorer', pool, m.evScorer)}</div>` : ''}
        <input id="m-evscorer" class="search" data-input="m:evScorer" value="${esc(m.evScorer || '')}" placeholder="ou digite o nome" autocomplete="off" autocapitalize="words"></div>
      ${own ? '' : `<div class="field"><span>Assistência (opcional)</span>
        <div class="chips wrap pick-box sm"><button class="chip ${!m.evAssist ? 'on' : ''}" data-act="m-set" data-k="evAssist" data-v="">Sem assistência</button>${chips('evAssist', pool.filter((p) => p.name !== m.evScorer), m.evAssist)}</div>
        <input id="m-evassist" class="search" data-input="m:evAssist" value="${esc(m.evAssist || '')}" placeholder="ou digite o nome" autocomplete="off" autocapitalize="words"></div>`}
      <div class="row-btns"><button class="btn small" data-act="cev-cancel">Cancelar lance</button><button class="btn small primary" data-act="cev-add">Adicionar lance</button></div>
    </div>`;
  }
  return `<section class="ev-box"><div class="ev-head"><h3>Lances do jogo</h3>${events.length ? '<button class="btn small" data-act="cev-undo" aria-label="Desfazer o último lance">↩ Desfazer</button>' : ''}</div>
    ${block('home')}${block('away')}${form}
    <p class="muted small">Os gols lançados aqui alimentam a artilharia; as assistências, a menção honrosa.</p></section>`;
}
