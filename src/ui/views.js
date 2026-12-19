// Telas (somente apresentação). Ações são disparadas por data-act e tratadas em app.js.
import { app, activeSession, setupState, adminActive, theme } from './state.js';
import { THEMES, otherTheme } from './theme.js';
import { esc, fmt, stars, roleBadge, positionsBadges, icon, posBadge, vestIcon, vestTag } from './dom.js';
import { cloud, adminUntil } from '../cloud/sync.js';
import {
  filterPlayers, ROLE_NAMES, logText, STAR_VALUES, LIMITS, planParticipation, toleranceInfo, defaultTitle as domainDefaultTitle,
  ADMIN_ACTIONS, PUBLIC_ACTIONS, STARS_ACTION, allTeamsInOrder, queueLabel, teamStats, isComplete, linePositions, playerStats, balanceSummary, gamesSummary, teamExitGroups, drawHint, advantageStatus,
  vestOf, vestName, incomingVest, outGallery, gameBoard, drawLineup, historyRanking, RANKING_PERIODS, RANKING_SORTS, RANKING_MIN_GAMES,
  financeSettings, cyclesAvailable, cycleRanking, cycleList, NEXT_CYCLE, statement, paymentSummary, formatMoney, PAYMENT_METHODS, FINANCE_RULES,
  CALL_PAYMENT_METHODS, lineLimitStatus, callPaymentOf, cashReport,
  groupCashback, closedCycleOf, reopenInfo, financeAthletes, cashbackTable, ordinal, FIELD_DURATIONS, dayClosing, pricesOn, priceHistory, usesGkQueue, goalkeeperPreview,
} from '../domain/index.js';

export const CLUB_NAME = 'Amigos Beira Rio';
const CREST = 'img/escudo-abr.png';

// ------------------------------------------------------------------ layout

export function header(title, { back = null, right = '' } = {}) {
  return `<header class="topbar">
    ${back ? `<button class="icon-btn" data-act="go" data-to="${back}" aria-label="Voltar">‹</button>` : `<img class="brand-logo" src="${CREST}" alt="Escudo ABR">`}
    <h1>${esc(title)}</h1>
    <div class="topbar-right">${right}${themeButton()}</div>
    ${cloudBar()}
  </header>`;
}

/** Botão de tema do cabeçalho (RN-151): mostra o modo para o qual o toque vai mudar. */
function themeButton() {
  const next = THEMES[otherTheme(theme.current())];
  const label = `Mudar para o Modo ${next.name}`;
  return `<button id="theme-btn" class="icon-btn theme-btn" data-act="theme-toggle" aria-label="${label}" title="${label}">${next.icon}</button>`;
}

/** Escolha explícita do tema em Ajustes (RN-151). */
function themePicker() {
  const option = ([key, t]) => {
    const on = theme.current() === key;
    return `<button type="button" id="theme-${key}" class="${on ? 'on' : ''}" data-act="theme-set" data-value="${key}" role="radio" aria-checked="${on}">${t.icon} Modo ${t.name}</button>`;
  };
  return `<div class="seg" role="radiogroup" aria-label="Tema do aplicativo">${Object.entries(THEMES).map(option).join('')}</div>`;
}

export function tabbar() {
  const s = activeSession();
  const r = app.ui.route;
  const tab = (to, ic, label, extra = '') =>
    `<a href="#${to}" class="tab ${label.length > 9 ? 'long' : ''} ${r === to || (to !== '/' && r.startsWith(to)) ? 'on' : ''}">${icon(ic)}<span>${label}</span>${extra}</a>`;
  return `<nav class="tabbar">
    ${tab('/', 'home', 'Início')}
    ${tab('/jogadores', 'users', 'Jogadores')}
    ${tab(s ? '/partida' : '/nova', 'ball', 'Pelada', s && s.status === 'live' ? '<i class="live-dot"></i>' : '')}
    ${tab('/caixa', 'coin', 'Caixa')}
    ${tab('/campeonato', 'trophy', 'Campeonato')}
    ${tab('/historico', 'clock', 'Histórico')}
    ${tab('/ajustes', 'gear', 'Ajustes')}
  </nav>`;
}

// ------------------------------------------------------------------ início

export function homeView() {
  const s = activeSession();
  const db = app.db;
  const lines = db.players.filter((p) => p.type === 'line').length;
  const gks = db.players.length - lines;
  const finished = db.sessions.filter((x) => x.status === 'finished');
  let current = '';
  if (s) {
    const field = s.field.map((id) => `${vestIcon(vestOf(s, id), 'sm')} ${esc(s.teams[id].label)}`).join(' <span>x</span> ');
    current = `<a class="card hero-card" href="#/partida">
      <div class="eyebrow">${s.status === 'live' ? '● AO VIVO' : 'SORTEIO PRONTO'}</div>
      <div class="hero-title">${esc(s.title)}</div>
      <div class="muted vest-match">${s.status === 'live' ? `Jogo ${s.games.length + 1}: ${field}` : `${Object.keys(s.teams).length} equipes sorteadas — toque para revisar e iniciar`}</div>
      <div class="hero-cta">${s.status === 'live' ? 'Abrir partida ›' : 'Ver sorteio ›'}</div>
    </a>`;
  }
  return `${header(CLUB_NAME)}
  <main class="page">
    <section class="welcome">
      <img class="crest" src="${CREST}" alt="Escudo da ABR — Amigos Beira Rio">
      <div class="club">
        <b>ABR<br>Amigos Beira Rio</b>
        <span class="since">DESDE 2008</span>
        <p>Cadastro, sorteio equilibrado, coletes e controle da pelada em tempo real.</p>
      </div>
    </section>
    ${current}
    <div class="grid2">
      <a class="tile" href="#/nova"><b>${s ? 'Novo sorteio' : 'Nova pelada'}</b><span>Selecionar presentes e sortear</span></a>
      <a class="tile" href="#/jogadores"><b>${db.players.length}</b><span>jogadores cadastrados (${lines} linha · ${gks} goleiros)</span></a>
      <a class="tile" href="#/historico"><b>${finished.length}</b><span>peladas no histórico</span></a>
      <a class="tile" href="#/ajustes"><b>Backup</b><span>Exportar / importar dados</span></a>
      <a class="tile" href="#/caixa" data-act="ftab" data-tab="ranking"><b>🏆 Ranking</b><span>Presenças, extrato e cashback</span></a>
      <button class="tile" data-act="pix-open"><b>💠 Pix</b><span>Chave e QR Code da tesouraria</span></button>
    </div>
    ${db.players.length === 0 ? `<div class="card empty"><b>Comece cadastrando os jogadores.</b><p>Cada jogador tem nome, estrelas (1 a 3) e posições. Goleiros ficam numa categoria separada.</p><button class="btn primary" data-act="player-new">Cadastrar primeiro jogador</button></div>` : ''}
  </main>`;
}

// ------------------------------------------------------------------ jogadores

export function playersView() {
  const f = app.ui.playerFilter;
  const list = filterPlayers(app.db.players, f);
  const chip = (key, val, text) => `<button class="chip ${f[key] === val ? 'on' : ''}" data-act="pfilter" data-key="${key}" data-value="${val}">${text}</button>`;
  const admin = adminActive();
  const lock = `<button class="btn small admin-chip ${admin ? 'on' : ''}" data-act="admin-toggle" aria-label="${admin ? 'Bloquear modo administrador' : 'Entrar no modo administrador'}">${admin ? '🔓' : '🔒'}</button>`;
  return `${header('Jogadores', { right: `${lock}<button class="btn small primary" data-act="player-new">+ Novo</button>` })}
  <main class="page">
    <input id="psearch" class="search" type="search" placeholder="Pesquisar pelo nome" value="${esc(f.query)}" data-input="psearch" autocomplete="off">
    <div class="filters">
      <div class="chips">${chip('type', '', 'Todos')}${chip('type', 'line', 'Linha')}${chip('type', 'gk', 'Goleiros')}</div>
      <div class="chips">${chip('position', 'D', 'Defesa')}${chip('position', 'M', 'Meio')}${chip('position', 'A', 'Ataque')}</div>
      <div class="chips stars-row">${chip('stars', '', 'Todas')}${STAR_VALUES.map((v) => chip('stars', String(v), `${fmt(v)}★`)).join('')}</div>
    </div>
    <div class="muted small">${list.length} de ${app.db.players.length} jogador(es)</div>
    <ul class="list">
      ${list.map((p) => `<li class="row" data-act="player-edit" data-id="${p.id}">
          <div class="avatar ${p.type === 'gk' ? 'gk' : ''}">${p.type === 'gk' ? '🧤' : esc(p.name[0])}</div>
          <div class="grow"><div class="name">${esc(p.name)}</div><div class="badges">${positionsBadges(p)}</div></div>
          ${stars(p.stars)}
        </li>`).join('') || '<li class="empty-row">Nenhum jogador encontrado.</li>'}
    </ul>
    ${admin ? '<button class="btn ghost wide" data-act="open-roster">⬆ Importar lista de atletas</button>' : ''}
    <p class="muted small center">${admin ? '🔓 Administrador: toque num jogador para editar.' : '👀 Toque num jogador para ver a ficha. Cadastro, estrelas e posições: só administradores 🔒.'}</p>
  </main>`;
}

// ------------------------------------------------------------------ nova pelada / seleção

export function setupView() {
  const st = setupState();
  const sel = new Set(st.selected.filter((id) => app.db.players.some((p) => p.id === id)));
  // RN-134: a lista de presença é só de linha; os goleiros têm a seção própria no topo (ordem de chegada).
  const players = filterPlayers(app.db.players, { query: app.ui.setupQuery }).filter((p) => p.type === 'line');
  const n = st.config.linePerTeam;
  const plan = planParticipation(app.db.players, st.selected.filter((id) => sel.has(id)), st.config, st.gkOrder || []);
  const { lineCount: nLine, teamCount, fullCount: full, remainder: rem } = plan;
  const gkSection = goalkeeperCallSection(plan.goalkeepers, teamCount);
  const lim = lineLimitStatus(app.db.players, st.selected); // RN-150: até 25 de linha
  const s = activeSession();
  const tol = app.db.settings.toleranceMin;
  const ti = toleranceInfo(st.scheduled, tol);
  const tolText = ti
    ? `Sorteio recomendado a partir de <b>${ti.drawAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b> (tolerância de ${tol} min)${ti.released ? ' — liberado' : ` — faltam ${ti.minutesLeft} min`}.`
    : '';
  const blocked = s && s.status === 'live';
  return `${header(s && s.status === 'draft' ? 'Refazer sorteio' : 'Nova pelada', { back: s ? '/partida' : '/' })}
  <main class="page with-cta">
    ${blocked ? `<div class="alert warn">Há uma pelada em andamento. Encerre-a na tela da partida antes de sortear uma nova.</div>` : ''}
    <section class="card">
      <label class="field"><span>Nome da pelada</span><input id="stitle" data-input="stitle" value="${esc(st.title)}" placeholder="${esc(defaultTitle())}"></label>
      <div class="field-row">
        <label class="field"><span>Horário combinado</span><input id="ssched" type="time" data-input="ssched" value="${esc(st.scheduled)}"></label>
        <div class="field"><span>Linha por time</span>
          <div class="stepper">
            <button data-act="setup-n" data-d="-1" ${n <= LIMITS.linePerTeam.min ? 'disabled' : ''} aria-label="Menos">−</button>
            <b>${n}</b>
            <button data-act="setup-n" data-d="1" ${n >= LIMITS.linePerTeam.max ? 'disabled' : ''} aria-label="Mais">+</button>
          </div>
        </div>
      </div>
      ${tolText ? `<p class="muted small">${tolText}</p>` : ''}
    </section>

    ${gkSection}

    <h2 class="section-title">Jogadores de linha</h2>
    <div id="setup-sum" data-patch><section class="counters">
      <div><b>${nLine}</b><span>linha</span></div>
      <div><b>${teamCount}</b><span>equipes</span></div>
      <div><b>${full}</b><span>completas</span></div>
      <div><b>${rem || 0}</b><span>em formação</span></div>
    </section>
    <p class="plan-text">${nLine ? `${full} equipe(s) completa(s) de ${n}${rem ? ` + 1 em formação com ${rem}` : ''}.` : 'Marque os jogadores de linha presentes.'}</p>
    ${lim.over ? `<div class="alert warn">${lim.count} de linha marcados: o limite é ${lim.limit}. Desmarque ${lim.count - lim.limit} para poder sortear.</div>`
      : lim.full ? `<p class="limit-note">Limite de ${lim.limit} de linha atingido. Para marcar outro, desmarque alguém.</p>` : ''}</div>

    <div class="list-head call-search">
      <input id="ssearch" class="search" type="search" placeholder="Buscar presente" value="${esc(app.ui.setupQuery)}" data-input="ssearch" autocomplete="off">
      <button class="btn small ghost" data-act="setup-all">Todos</button>
      <button class="btn small ghost" data-act="setup-none">Limpar</button>
    </div>
    <div class="call-split">
      <div class="call-main">
        <ul class="list check-list">
          ${players.map((p) => `<li class="row ${sel.has(p.id) ? 'checked has-pay' : lim.full ? 'locked' : ''}" id="srow-${esc(p.id)}" data-patch data-act="setup-toggle" data-id="${p.id}">
              <span class="check" role="checkbox" aria-checked="${sel.has(p.id)}"></span>
              <div class="grow"><div class="name">${esc(p.name)}</div><div class="badges">${positionsBadges(p)}</div></div>
              ${stars(p.stars)}
              ${sel.has(p.id) ? callPayButtons(p.id, st, s) : ''}
            </li>`).join('') || `<li class="empty-row">Nenhum jogador. <button class="btn small" data-act="player-new" data-select="1">Cadastrar</button></li>`}
        </ul>
        <button class="btn ghost wide" data-act="player-new" data-select="1">+ Cadastrar jogador e marcar presença</button>
      </div>
      ${selectedSidePanel(st.selected.filter((id) => sel.has(id)), lim)}
    </div>
  </main>
  <div class="cta-bar" id="setup-cta" data-patch><button class="btn primary big wide" data-act="do-draw" ${!nLine || blocked || lim.over ? 'disabled' : ''}>SORTEAR ${teamCount ? `${teamCount} EQUIPES` : ''}</button></div>`;
}

/**
 * Painel lateral da chamada: contador e mini lista dos jogadores de linha marcados, na ordem em que foram marcados.
 * Tocar num nome usa a mesma ação do checkbox (setup-toggle), então lista e painel nunca divergem.
 */
function selectedSidePanel(selectedIds, lim) {
  const byId = new Map(app.db.players.map((p) => [p.id, p]));
  const marked = selectedIds.map((id) => byId.get(id)).filter((p) => p && p.type === 'line');
  const items = marked.map((p) => `<li><button class="side-pick" data-act="setup-toggle" data-id="${esc(p.id)}"
      title="Desmarcar ${esc(p.name)}" aria-label="Desmarcar ${esc(p.name)}">${esc(p.name)}</button></li>`).join('');
  return `<aside class="call-side" id="setup-side" data-patch data-keep-scroll aria-label="Jogadores selecionados">
      <div class="side-count ${lim.over ? 'over' : lim.full ? 'full' : ''}">Selecionados: <b>${lim.count}/${lim.limit}</b></div>
      ${items ? `<ul class="side-list">${items}</ul>` : '<p class="side-empty">Ninguém marcado.</p>'}
      ${items ? '<p class="side-hint">Toque no nome para desmarcar.</p>' : ''}
    </aside>`;
}

/** RN-139: Pix / Cartão / Dinheiro na frente de cada atleta de linha marcado. Nada marcado = pendente. */
function callPayButtons(pid, st, s) {
  const { method } = callPaymentOf(st.payments, s, pid);
  const short = { pix: 'Pix', card: 'Cartão', cash: 'Dinheiro' };
  return `<div class="call-pay" role="group" aria-label="Pagamento">${CALL_PAYMENT_METHODS.map((m) => `<button class="pay-btn ${method === m ? 'on' : ''}" data-act="call-pay" data-pid="${esc(pid)}" data-m="${m}" aria-pressed="${method === m}">${short[m]}</button>`).join('')}${
    method === 'exempt' ? '<span class="pill">Isento</span>' : method ? '' : '<span class="pay-pending">pendente</span>'}</div>`;
}

/**
 * RN-134: "Ordem de chegada dos goleiros" no topo da chamada. Toque em quem chegou (entra no fim da ordem),
 * ▲ ▼ ajustam e ✕ desmarca. Cada um mostra para qual time vai (goalkeeperPreview).
 */
function goalkeeperCallSection(marked, teamCount) {
  const ids = new Set(marked.map((p) => p.id));
  const byId = new Map(marked.map((p) => [p.id, p]));
  const preview = goalkeeperPreview(marked.map((p) => p.id), teamCount);
  const rows = preview.map((x, i) => `<li class="prow">
      <span class="ord pos">${x.position}º</span>
      <div class="grow gk-who"><div class="pname">🧤 ${esc(byId.get(x.pid).name)}</div>
        <div class="muted small">${!teamCount ? 'marque a linha para ver o time' : x.team ? `vai para o Time ${x.team}` : 'aguarda time (todos com goleiro)'}</div></div>
      <button class="mini" data-act="gk-order" data-pid="${esc(x.pid)}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Chegou antes">▲</button>
      <button class="mini" data-act="gk-order" data-pid="${esc(x.pid)}" data-d="1" ${i === preview.length - 1 ? 'disabled' : ''} aria-label="Chegou depois">▼</button>
      <button class="mini" data-act="gk-del" data-pid="${esc(x.pid)}" aria-label="Desmarcar">✕</button></li>`).join('');
  const rest = app.db.players.filter((p) => p.type === 'gk' && !ids.has(p.id));
  return `<section class="card gk-order" id="gk-call" data-patch>
      <h3 class="small">🧤 Ordem de chegada dos goleiros</h3>
      ${rows ? `<ul class="plist editable">${rows}</ul>` : '<p class="muted small">Nenhum goleiro marcado ainda. Toque em quem for chegando.</p>'}
      <div class="chips">${rest.map((p) => `<button class="chip" data-act="gk-add" data-pid="${esc(p.id)}">+ 🧤 ${esc(p.name)}</button>`).join('')
        || '<span class="muted small">Todos os goleiros cadastrados já estão marcados.</span>'}</div>
      <p class="muted small">O 1º vai para o Time 1, o 2º para o Time 2, e assim por diante (inclusive times da fila). Goleiros não entram no sorteio de linha.</p>
    </section>`;
}

export function defaultTitle() {
  return domainDefaultTitle(app.db.settings.groupName);
}

// ------------------------------------------------------------------ componentes de equipe

/** Linhas dos jogadores de linha: topo (posição N) em cima, base (posição 1) embaixo; invertido ao contrário. */
function positionedRows(s, team, render) {
  const rows = linePositions(team).map((x) => render(s.snapshot[x.pid], x)); // posição 1 primeiro
  return app.ui.inverted ? rows : rows.reverse();
}

function playerRow(p, x, highlight) {
  return `<li class="prow">
    ${posBadge(x.position, highlight)}
    <span class="pname">${esc(p.name)}</span>
    ${roleBadge(x.role)}
    ${stars(p.stars, 'sm')}
  </li>`;
}

const PERM_PILLS = {
  defending: '<span class="pill perm">🛡 defende</span>',
  challenger: '<span class="pill chall">desafiante*</span>',
  none: '<span class="pill">sem vantagem</span>',
};

function permPill(s, team) {
  return PERM_PILLS[advantageStatus(s, team.id)] || '';
}

export function teamCard(s, team, { compact = false, dense = false, showOrder = true, actions = '' } = {}) {
  const st = teamStats(s, team);
  const tag = queueLabel(s, team.id);
  const n = s.config.linePerTeam;
  const rows = positionedRows(s, team, (p, x) => playerRow(p, x, showOrder));
  const gks = team.gks.map((g) => `<li class="prow gkrow"><span class="ord">🧤</span><span class="pname">${esc(s.snapshot[g].name)}</span><span class="role role-G">GOL</span>${stars(s.snapshot[g].stars, 'sm')}</li>`).join('');
  // RN-135: todo time (em campo ou na fila) mostra o goleiro dele, ou que está aguardando goleiro.
  const noGk = (usesGkQueue(s) || s.config.useGoalkeepers) && !team.gks.length
    ? `<li class="prow gkrow missing"><span class="ord">🧤</span><span class="pname">${usesGkQueue(s) ? 'aguardando goleiro' : 'sem goleiro'}</span></li>` : '';
  const perm = permPill(s, team);
  if (dense) {
    const letter = { D: 'D', M: 'M', A: 'A' };
    const drows = positionedRows(
      s,
      team,
      (p, x) =>
        `<li class="prow">${posBadge(x.position)}<span class="rl role-${x.role}" title="${ROLE_NAMES[x.role] || ''}">${letter[x.role] || '?'}</span><span class="pname">${esc(p.name)}</span><span class="nst">${fmt(p.stars)}</span></li>`,
    );
    const dg = team.gks.map((g) => `<li class="prow gkrow"><span class="ord">🧤</span><span class="rl role-G">G</span><span class="pname">${esc(s.snapshot[g].name)}</span><span class="nst">${fmt(s.snapshot[g].stars)}</span></li>`).join('');
    const v = vestOf(s, team.id);
    return `<article class="team dense onfield ${v ? `v-${v}` : ''} ${st.complete ? '' : 'incomplete'}">
      <span class="vest-caption">Colete ${esc(vestName(v))}</span>
      <header>${vestIcon(v, 'lg')}<b class="tname">${esc(team.label)}</b><span class="tsum">${fmt(st.sum)}★</span></header>
      <div class="tmeta">${perm}<span class="${st.complete ? 'ok' : 'warn'}">${st.size}/${n}</span><span>${st.counts.D}-${st.counts.M}-${st.counts.A}</span></div>
      <ul class="plist">${dg}${noGk}${drows.join('')}</ul>
    </article>`;
  }
  // Colete: equipes em campo mostram a cor; a PRO mostra o colete dupla-face até o resultado definir a cor.
  const v = vestOf(s, team.id);
  const inc = incomingVest(s, team.id);
  const vest = v ? vestTag(v) : inc ? vestTag(inc.vest, inc.text) : '';
  return `<article class="team ${tag === 'EM JOGO' ? 'onfield' : ''} ${v ? `v-${v}` : ''} ${st.complete ? '' : 'incomplete'}">
    <header>
      <span class="qtag q-${tag.replace('º', '')}">${tag}</span>
      <b class="tname">${esc(team.label)}</b>
      ${vest}
      ${team.note ? `<small class="muted">${esc(team.note)}</small>` : ''}
      <span class="tsum">${fmt(st.sum)}★</span>
    </header>
    <div class="tmeta">
      <span class="${st.complete ? 'ok' : 'warn'}">${st.size}/${n}${st.complete ? ' completo' : ' em formação'}</span>
      <span>Média ${fmt(st.avg.toFixed(2))}</span>
      <span title="Defesa-Meio-Ataque">${st.counts.D}-${st.counts.M}-${st.counts.A}</span>
      ${perm}
    </div>
    ${compact ? '' : `<ul class="plist">${gks}${noGk}${rows.join('')}</ul>`}
    ${compact ? `<div class="mini-names">${linePositions(team).map((x) => `<b>${x.position}</b> ${esc(s.snapshot[x.pid].name)}`).join(' · ')}${team.gks.length ? ` · 🧤 ${team.gks.map((g) => esc(s.snapshot[g].name)).join(', ')}` : usesGkQueue(s) ? ' · 🧤 <i>aguardando goleiro</i>' : ''}</div>` : ''}
    ${!compact && showOrder && app.ui.showExits ? exitSummary(s, team) : ''}
    ${actions}
  </article>`;
}

/** RN-135: goleiros que sobraram (todos os times já têm goleiro), em ordem. */
function gkQueueLine(s) {
  if (!usesGkQueue(s) || !s.gkQueue.length) return '';
  const list = s.gkQueue.map((g, i) => `<b>${i + 1}º</b> ${esc(s.snapshot[g].name)}`).join(' · ');
  return `<p class="small gk-queue">🧤 Goleiros aguardando time: ${list} <button class="link" data-act="open-gk">ajustar</button></p>`;
}

function exitSummary(s, team) {
  const groups = teamExitGroups(s, team);
  if (!groups.length) return '';
  return `<div class="exits">${groups
    .map((g) => `<span>${g.k === 1 ? 'Sai a pos. 1' : `Saem pos. 1–${g.k}`}: <b>${fmt(g.sum)}★</b> <small>(${g.roles.map((r) => (r ? r : '?')).join('/')})</small></span>`)
    .join('')}</div>`;
}

// ------------------------------------------------------------------ resultado do sorteio (rascunho)

export function draftView(s) {
  const teams = allTeamsInOrder(s);
  const sum = balanceSummary(s);
  const noGk = sum.withoutGk;
  return `${header('Resultado do sorteio', { back: '/', right: `<button class="btn small ghost" data-act="toggle-invert" title="Inverter visualização da ordem" aria-label="Inverter visualização da ordem" aria-pressed="${app.ui.inverted}">⇅</button>` })}
  <main class="page with-cta">
    <section class="card summary">
      <div class="sum-grid">
        <div><b>${sum.teamCount}</b><span>equipes</span></div>
        <div><b>${fmt(sum.fullRange)}★</b><span>dif. entre completos</span></div>
        <div><b>${fmt(sum.median)}</b><span>mediana do grupo</span></div>
        <div><b>${sum.outOfFormation}</b><span>fora da formação</span></div>
      </div>
      ${sum.forming ? `<p class="small forming-line">Em formação (${esc(sum.forming.label)}, ${sum.forming.size} atleta(s)): <b>${fmt(sum.forming.sum)}★</b> · alvo <b>${fmt(sum.forming.target)}★</b>
        <span class="muted">= ${fmt(sum.forming.mTime)}★ dos completos − ${sum.forming.missing} vaga(s) × ${fmt(sum.forming.mAthlete.toFixed(2))}★ de média</span></p>` : ''}
      ${noGk.length ? `<div class="alert warn small">Sem goleiro: ${noGk.map(esc).join(', ')}.</div>` : ''}
      ${gkQueueLine(s)}
      ${s.bench.length ? `<div class="alert small">Goleiros fora do sorteio: ${s.bench.map((g) => esc(s.snapshot[g].name)).join(', ')}.</div>` : ''}
      <p class="muted small">Posições numeradas de baixo para cima: a <span class="ord pos e1">1</span> é a base e sai primeiro se o time perder; quem chega ocupa a próxima posição livre acima. As duas primeiras equipes começam — a 1ª de colete <b>Amarelo</b> e a 2ª de <b>Azul</b>; as demais formam a fila.</p>
    </section>
    <div class="actions-row scroll-x">
      <button class="btn" data-act="redraw">🎲 Novo sorteio</button>
      <button class="btn" data-act="go" data-to="/nova">⚙️ Participantes / config.</button>
      <button class="btn" data-act="open-order">↕ Editar ordem</button>
      <button class="btn" data-act="open-swap">⇄ Trocar jogadores</button>
      <button class="btn" data-act="open-gk">🧤 Goleiros</button>
      <button class="btn" data-act="open-transfer">Simular transferência</button>
      <button class="btn" data-act="open-late">+ Atrasado</button>
      <button class="btn" data-act="share">Compartilhar</button>
      <button class="btn" data-act="go-caixa">💰 Pagamentos</button>
      <button class="btn danger-ghost" data-act="discard-draft">Descartar</button>
    </div>
    ${teams.map((t) => teamCard(s, t)).join('')}
  </main>
  <div class="cta-bar"><button class="btn primary big wide" data-act="start" ${s.field.length < 2 ? 'disabled' : ''}>▶ INICIAR PELADA</button></div>`;
}

// ------------------------------------------------------------------ partida em andamento

export function liveView(s) {
  const [a, b] = s.field.map((id) => s.teams[id]);
  const queue = s.queue.map((id) => s.teams[id]);
  const last = s.games[s.games.length - 1];
  return `${header(s.title, { back: '/', right: `<button class="btn small ghost" data-act="toggle-invert" title="Inverter visualização da ordem">⇅</button>` })}
  <main class="page live">
    <div class="game-head"><span class="live-pill">● Jogo ${s.games.length + 1}</span><span class="muted small">${s.games.length} jogo(s) registrados · ${s.active.length} participantes</span></div>
    ${outGalleryBlock(s)}
    ${a && b ? `<div class="result-bar sticky-result">
        <button class="btn win v-${vestOf(s, a.id)}" data-act="result" data-r="A">Vitória<br><b>${vestIcon(vestOf(s, a.id), 'sm')}${esc(a.label)}</b></button>
        <button class="btn draw" data-act="result" data-r="draw">Empate</button>
        <button class="btn win v-${vestOf(s, b.id)}" data-act="result" data-r="B">Vitória<br><b>${vestIcon(vestOf(s, b.id), 'sm')}${esc(b.label)}</b></button>
      </div>
      <section class="field">
      <div class="vs">
        ${teamCard(s, a, { dense: true })}
        ${teamCard(s, b, { dense: true })}
      </div>
      ${gkQueueLine(s)}
      <p class="muted tiny">${esc(drawHint(s))}</p>
    </section>` : `<div class="alert warn">É preciso ter duas equipes para jogar. Adicione atrasados ou faça transferências.</div>`}
    <div class="quick">
      <button class="qbtn" data-act="open-late"><span>➕</span>Atrasado</button>
      <button class="qbtn rm" data-act="open-remove" aria-label="Retirar da rotação"><span class="x-red" aria-hidden="true">✕</span>Retirar</button>
      <button class="qbtn" data-act="open-transfer"><span>⇆</span>Transferir</button>
      <button class="qbtn" data-act="open-order"><span>↕</span>Ordem</button>
      <button class="qbtn" data-act="undo"><span>↶</span>Desfazer</button>
      <button class="qbtn" data-act="share"><span>📤</span>Compartilhar</button>
      <button class="qbtn" data-act="open-log"><span>📋</span>Registro</button>
      <button class="qbtn" data-act="open-more"><span>⋯</span>Mais</button>
    </div>
    <h2 class="section-title">Fila <small>(${queue.filter((t) => isComplete(s, t)).length} completo(s) aguardando)</small></h2>
    ${queue.length ? queue.map((t, i) => teamCard(s, t, { compact: i > 2 && !app.ui.expandQueue })).join('') : '<p class="muted">Nenhuma equipe aguardando.</p>'}
    ${queue.length > 3 ? `<button class="btn ghost wide" data-act="toggle-queue">${app.ui.expandQueue ? 'Recolher fila' : 'Expandir toda a fila'}</button>` : ''}
    ${last ? `<h2 class="section-title">Último jogo</h2><div class="card small">${gameLine(last)}</div>` : ''}
    <button class="btn danger-ghost wide" data-act="finish">Encerrar pelada</button>
  </main>`;
}

/** Miniatura de um time num jogo (RN-141/RN-144). Perdeu: X vermelho; empate: X turquesa; venceu: limpo. */
function miniCard(m) {
  const rows = (app.ui.inverted ? m.line.slice().reverse() : m.line)
    .map((x) => `<li><span class="rl role-${x.role}">${esc(x.role || '?')}</span><span class="mn">${esc(x.name)}</span><span class="ms">${fmt(x.stars)}</span></li>`).join('');
  const gk = m.gks.map((x) => `<li class="mgk"><span class="rl role-G">G</span><span class="mn">${esc(x.name)}</span><span class="ms">${fmt(x.stars)}</span></li>`).join('');
  return `<article class="mini k-${m.kind} ${m.vest ? `v-${m.vest}` : ''}" aria-label="${esc(`Jogo ${m.game}: ${m.label}${m.outcome ? ` — ${m.outcome}` : ''}`)}">
      <header><b>${esc(m.label)}</b><span class="msum">${m.vest ? vestIcon(m.vest, 'sm') : ''}${fmt(m.sum)}★</span></header>
      <ul>${gk}${rows}</ul>
      ${m.outcome ? `<span class="mtag">${esc(m.outcome)}</span>` : ''}
      ${m.kind === 'win' || m.kind === 'drawStay' ? '' : '<span class="mx" aria-hidden="true"></span>'}
    </article>`;
}

/** RN-141: miniaturas dos times que saíram (derrota = X vermelho, empate = X turquesa), 4 por linha. */
const GALLERY_RECENT = 8;
function outGalleryBlock(s) {
  const all = outGallery(s);
  if (!all.length) return '';
  const showAll = app.ui.galleryAll || all.length <= GALLERY_RECENT;
  const list = showAll ? all : all.slice(-GALLERY_RECENT);
  return `<section class="outs-wrap" aria-label="Times que saíram">
    <div class="outs">${list.map((m) => miniCard(m)).join('')}</div>
    ${all.length > GALLERY_RECENT ? `<button class="link small" data-act="toggle-gallery">${showAll ? `Mostrar só os ${GALLERY_RECENT} últimos` : `Ver todos os ${all.length} times que saíram`}</button>` : ''}
  </section>`;
}

/** RN-144: aba Jogos do histórico — um quadrante por jogo com os dois times (2 quadrantes = 4 miniaturas por linha). */
function gameBoardHtml(s) {
  const board = gameBoard(s);
  if (!board.length) return '';
  return `<div class="board">${board.map((g) => `<section class="quad" aria-label="${esc(`Jogo ${g.n}: ${g.title}`)}">
      <header><b>Jogo ${g.n}</b><span>${esc(g.title)}</span>${g.note ? `<small>${esc(g.note)}</small>` : ''}</header>
      <div class="quad-teams">${g.teams.map((m) => miniCard(m)).join('')}</div>
    </section>`).join('')}</div>`;
}

export function gameLine(g) {
  const r = g.result === 'draw' ? 'Empate' : `Vitória ${g.result === 'A' ? g.teamA.label : g.teamB.label}`;
  const v = (t) => (t.vest ? vestIcon(t.vest, 'sm') : '');
  return `<div class="gline"><b>Jogo ${g.n}</b> · ${v(g.teamA)}${esc(g.teamA.label)} x ${v(g.teamB)}${esc(g.teamB.label)} — <b>${esc(r)}</b>${g.toss ? ' (par ou ímpar)' : ''}
    <div class="muted small">${esc(g.explanation)}</div>
    ${g.moves?.length ? `<ul class="moves">${g.moves.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}</div>`;
}

// ------------------------------------------------------------------ histórico

export function historyView() {
  const list = app.db.sessions.filter((s) => s.status !== 'draft').slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const view = app.ui.histView || 'list';
  const t = (k, l) => `<button class="chip ${view === k ? 'on' : ''}" data-act="hist-view" data-v="${k}">${l}</button>`;
  return `${header('Histórico')}
  <main class="page">
    <div class="chips">${t('list', '📅 Peladas')}${t('ranking', '🏅 Ranking')}</div>
    ${view === 'ranking' ? rankingSection() : `${list.length ? '' : '<div class="card empty">Nenhuma pelada registrada ainda.</div>'}
    <ul class="list">
      ${list.map((s) => `<li class="row" data-act="go" data-to="/historico/${s.id}">
        <div class="grow"><div class="name">${esc(s.title)} ${s.status === 'live' ? '<span class="pill live">ao vivo</span>' : ''}</div>
        <div class="muted small">${new Date(s.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${s.games.length} jogos · ${Object.keys(s.snapshot).length} participantes</div></div>
        <span class="chev">›</span></li>`).join('')}
    </ul>`}
  </main>`;
}

/** RN-143: ranking acumulado (linha e goleiros), com período e ordenação. Só leitura. */
function rankingSection() {
  const ui = { type: app.ui.rkType || 'line', period: app.ui.rkPeriod || 'all', sort: app.ui.rkSort || 'points' };
  const rk = historyRanking(app.db.sessions, ui);
  const chip = (act, key, cur, label) => `<button class="chip ${cur === key ? 'on' : ''}" data-act="${act}" data-v="${key}">${label}</button>`;
  const gk = ui.type === 'gk';
  const rows = rk.rows.map((x, i) => `<tr class="${ui.sort === 'pct' && x.games < RANKING_MIN_GAMES ? 'few' : ''}">
      <td class="pos">${i + 1}º</td>
      <td class="who"><span class="rn">${esc(x.name)}</span>${x.stars != null ? `<span class="rs">${fmt(x.stars)}★</span>` : ''}</td>
      <td>${x.presences}</td><td>${x.games}</td>
      <td class="ved">${x.wins}-${x.draws}-${x.losses}</td>
      <td><b>${x.points}</b></td><td>${x.pct}%</td>
      <td>${gk ? x.unbeaten : x.bestStreak}</td>
    </tr>`).join('');
  return `<div class="seg"><button class="${gk ? '' : 'on'}" data-act="rk-type" data-v="line">Linha</button><button class="${gk ? 'on' : ''}" data-act="rk-type" data-v="gk">🧤 Goleiros</button></div>
    <div class="chips scroll-x">${Object.entries(RANKING_PERIODS).map(([k, l]) => chip('rk-period', k, ui.period, l)).join('')}</div>
    <div class="chips scroll-x"><span class="muted small">Ordenar:</span>${Object.entries(RANKING_SORTS).map(([k, l]) => chip('rk-sort', k, ui.sort, l)).join('')}</div>
    <p class="muted small">${rk.peladas} pelada(s) · ${rk.games} jogo(s) no período.</p>
    ${rk.rows.length ? `<div class="rk-wrap"><table class="rk-table">
      <thead><tr><th>#</th><th class="who">Atleta</th><th title="Presenças">Pr</th><th title="Jogos">J</th><th title="Vitórias-Empates-Derrotas">V-E-D</th><th title="Pontos">Pts</th><th title="Aproveitamento">%</th><th title="${gk ? 'Jogos sem perder' : 'Maior sequência de vitórias'}">${gk ? 'SP' : 'Seq'}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>` : '<div class="card empty">Nenhum jogo registrado neste período.</div>'}
    <p class="muted small">Pr = presenças · J = jogos · Pts: vitória 3, empate 1, derrota 0 · % = pontos ÷ (3 × jogos) · ${gk ? 'SP = jogos sem perder' : 'Seq = maior sequência de vitórias'}.
      ${ui.sort === 'pct' ? `No aproveitamento, quem tem menos de ${RANKING_MIN_GAMES} jogos fica abaixo dos demais.` : ''} Estrelas: referência do cadastro na pelada mais recente. O app não registra gols.</p>`;
}

export function historyDetailView(id) {
  const s = app.db.sessions.find((x) => x.id === id);
  if (!s) return `${header('Histórico', { back: '/historico' })}<main class="page"><p>Pelada não encontrada.</p></main>`;
  const tab = app.ui.historyTab;
  const t = (k, l) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="htab" data-tab="${k}">${l}</button>`;
  let body = '';
  if (tab === 'games') {
    const gs = gamesSummary(s);
    body = `<p class="muted small">${gs.games} jogos · ${gs.wins} vitórias · ${gs.draws} empates</p>` + (gameBoardHtml(s) || '<p class="muted">Nenhum jogo registrado.</p>');
  } else if (tab === 'draw') {
    // RN-142: mostra o sorteio que valeu (o último), com o retrato congelado e recuperação pelos jogos.
    const d = drawLineup(s);
    const nm = (x) => (x.name ? esc(x.name) : '<span class="muted">(sem registro)</span>');
    body = d
      ? d.teams.map((t) => `<div class="card small"><b>${esc(t.label)}</b>${t.gks.length ? ` · 🧤 ${t.gks.map(nm).join(', ')}` : ''}<ul class="plist">${t.line
        .map((x) => `<li class="prow">${posBadge(x.position)}<span class="pname">${nm(x)}</span> ${roleBadge(x.role)} ${x.stars == null ? '' : stars(x.stars, 'sm')}</li>`)
        .join('')}</ul></div>`).join('') +
        `<p class="muted small">${d.total > 1 ? `Sorteio que valeu: o ${d.total}º (os ${d.total - 1} anteriores foram refeitos antes do início).` : 'Sorteio realizado antes do início.'}</p>`
      : '<p class="muted">Sem sorteio registrado.</p>';
  } else if (tab === 'log') {
    body = `<ol class="log">${s.log.map((l) => `<li><time>${new Date(l.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time> ${esc(logText(l))}</li>`).join('')}</ol>`;
  } else if (tab === 'players') {
    const st = playerStats(s);
    body = `<table class="tbl"><thead><tr><th>Jogador</th><th>J</th><th>V</th><th>E</th><th>D</th></tr></thead><tbody>${st
      .map((x) => `<tr><td>${esc(x.name)}</td><td>${x.games}</td><td>${x.wins}</td><td>${x.draws}</td><td>${x.losses}</td></tr>`)
      .join('')}</tbody></table>`;
  } else if (tab === 'people') {
    const ps = Object.values(s.snapshot).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const late = Object.fromEntries(s.arrivals.map((a) => [a.pid, a.order]));
    body = `<p class="muted small">Dados como estavam no momento da pelada (alterações posteriores no cadastro não afetam este registro).</p>
    <p class="small">Configuração: ${s.config.linePerTeam} na linha · ${usesGkQueue(s) ? 'goleiros pela fila de chegada' : `${s.config.useGoalkeepers ? 'com goleiros' : 'sem goleiros'}${s.config.requireGkForComplete ? ' · goleiro obrigatório' : ''}`}</p>
    <ul class="list">${ps.map((p) => `<li class="row"><div class="grow"><div class="name">${esc(p.name)}</div><div class="badges">${positionsBadges(p)}
      ${late[p.id] ? `<span class="pill">${late[p.id]}º atrasado</span>` : ''}</div></div>${stars(p.stars)}</li>`).join('')}</ul>`;
  }
  return `${header(s.title, { back: '/historico' })}
  <main class="page">
    <p class="muted small">${new Date(s.createdAt).toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' })}${s.startedAt ? ` · início às ${new Date(s.startedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}${s.finishedAt ? ` · encerrada às ${new Date(s.finishedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>
    <div class="chips scroll-x">${t('games', 'Jogos')}${t('draw', 'Sorteio')}${t('log', 'Movimentações')}${t('players', 'Desempenho')}${t('people', 'Participantes')}</div>
    ${body}
    ${s.status === 'finished' ? `<button class="btn danger-ghost wide" data-act="delete-session" data-id="${s.id}">Excluir do histórico</button>` : ''}
  </main>`;
}

// ------------------------------------------------------------------ caixa: ranking, extrato, Pix, pagamentos, aportes (RN-118 a RN-127)

const dateShort = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

export function financeView() {
  const admin = adminActive();
  const f = financeSettings(app.db.settings);
  let tab = app.ui.financeTab || 'ranking';
  if (tab === 'extrato') tab = 'cashback'; // nome antigo da aba (RN-153)
  if (!admin && (tab === 'caixa' || tab === 'aportes')) tab = 'ranking';
  const t = (k, l) => `<button class="chip ${tab === k ? 'on' : ''}" data-act="ftab" data-tab="${k}">${l}</button>`;
  const lock = `<button class="btn small admin-chip ${admin ? 'on' : ''}" data-act="admin-toggle" aria-label="${admin ? 'Bloquear modo administrador' : 'Entrar no modo administrador'}">${admin ? '🔓' : '🔒'}</button>`;
  const body = { cashback: statementTab, pix: pixTab, caixa: cashTab, aportes: contributionsTab }[tab] || rankingTab;
  // RN-153: o 1º ciclo oficial já vale; não há mais aviso de modo teste nesta tela.
  return `${header('Caixa e ranking', { right: lock })}
  <main class="page">
    <div class="chips scroll-x">${t('ranking', '🏆 Ranking')}${t('cashback', '💲 Cashback')}${t('pix', '💠 Pix')}${admin ? t('caixa', '💰 Caixa do dia') + t('aportes', '➕ Aportes') : ''}</div>
    ${body(f, admin)}
  </main>`;
}

/** "desde 05/01/27 · encerrado em 20/11/26" (ou "em andamento"). */
function cyclePeriod(c) {
  if (c.pending) return 'peladas feitas depois do último encerramento; entram no próximo ciclo quando ele for iniciado';
  const from = c.start ? `desde ${dateShort(c.start)}` : 'desde o início';
  return `${from} · ${c.end ? `encerrado em ${dateShort(c.end)}` : 'em andamento'}`;
}

function rankingTab(f) {
  const cycles = cyclesAvailable(app.db.sessions, f);
  // Padrão: o ciclo aberto; na folga, o último encerrado (o do sorteio do campeonato).
  const cyc = cycles.find((x) => x.id === app.ui.rankCycle) || cycles.find((x) => x.open) || cycles.find((x) => !x.pending);
  const type = app.ui.rankType === 'gk' ? 'gk' : 'line';
  const r = cycleRanking(app.db.sessions, f, cyc.id, type);
  const seg = `<div class="seg"><button class="${type === 'line' ? 'on' : ''}" data-act="frank" data-v="line">Ranking de Linha</button><button class="${type === 'gk' ? 'on' : ''}" data-act="frank" data-v="gk">🧤 Goleiros</button></div>`;
  const semChips = cycles.length > 1
    ? `<div class="chips scroll-x">${cycles.map((x) => `<button class="chip ${x.id === cyc.id ? 'on' : ''}" data-act="fsem" data-v="${esc(x.id)}">${x.pending ? '⏳ Próximo' : esc(x.label)}${x.open ? ' ●' : ''}</button>`).join('')}</div>`
    : '';
  const rows = [];
  r.rows.forEach((x, i) => {
    if (i === r.top) rows.push(`<tr class="cut"><td colspan="4">✂ Linha de corte — Top ${r.top} com vaga prioritária no campeonato</td></tr>`);
    rows.push(`<tr class="${x.qualified ? 'q' : ''}" data-act="stmt-pick" data-id="${esc(x.pid)}"><td class="num">${x.position}º</td><td>${esc(x.name)}</td><td class="num">${x.count}</td><td class="num">${x.pct}%</td></tr>`);
  });
  return `${seg}${semChips}
    <p class="small rank-head"><b>${esc(cyc.pending ? 'Próximo ciclo' : cyc.label)}</b> · ${cyclePeriod(cyc)}.<br><b>${r.total}</b> jogo(s) realizados · <b>Top ${r.top}</b> ${type === 'gk' ? 'goleiros' : 'de linha'} com vaga prioritária.</p>
    ${!cycles.some((x) => x.open) ? `<p class="alert warn small">${cyc.pending
    ? 'Estas peladas foram feitas na folga e entram no próximo ciclo quando um administrador iniciá-lo.'
    : 'Ciclo encerrado: este ranking está fechado para o sorteio do campeonato. Um administrador inicia o próximo ciclo em Ajustes → Financeiro e Pix.'}</p>` : ''}
    ${r.frozen ? `<p class="small muted">🔒 Ranking guardado no encerramento (${dateShort(r.cycle.frozen.at)}): não muda mais.</p>` : ''}
    ${r.rows.length
    ? `<table class="tbl rank"><thead><tr><th class="num">#</th><th>Atleta</th><th class="num">Jogos</th><th class="num">%</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
    : '<div class="card empty">Nenhuma presença neste ciclo ainda. Contam as peladas iniciadas no app.</div>'}
    ${r.cutTie ? `<p class="alert warn small">Empate na linha de corte: o ${r.top}º e o ${r.top + 1}º têm o mesmo número de jogos (ordem alfabética só para exibir).</p>` : ''}
    <p class="muted small">% = presenças ÷ jogos realizados no ciclo. O ranking recomeça quando um administrador inicia um novo ciclo; os ciclos encerrados continuam aqui para consulta. Toque num atleta para ver o extrato.</p>`;
}

/** Situação da festa num período + botão do admin para registrar/desfazer o acerto (RN-131). */
function partyLine(pid, c, admin) {
  const done = c.settlement;
  const state = done
    ? `✅ Acerto registrado em ${dateShort(done.at)}${done.note ? ` · ${esc(done.note)}` : ''}`
    : c.partyPaid ? 'quitada com o cashback' : `faltava ${formatMoney(c.partyRemaining)}`;
  const btn = !admin ? ''
    : done ? `<button class="btn small ghost" data-act="party-unsettle" data-id="${esc(done.id)}">Desfazer acerto</button>`
      : `<button class="btn small" data-act="party-settle" data-pid="${esc(pid)}" data-key="${esc(c.periodKey)}" data-cents="${c.total}" data-label="${esc(c.sinceLabel)}">Registrar acerto</button>`;
  return `<li><div>Desde ${esc(c.sinceLabel)}: cashback <b>${formatMoney(c.total)}</b> — ${state}</div>${btn}</li>`;
}

/** RN-179: resumo do total de cashback do período (todos os atletas, nunca só os da busca), acima da tabela. */
function cashbackSummaryView(tb) {
  const s = tb.totals;
  const line = (label, cents, cls = '') => `<div class="${cls}"><dt>${label}</dt><dd>${formatMoney(cents)}</dd></div>`;
  return `<section class="card cb-sum" aria-label="Resumo do cashback">
      <div class="cb-sum-total"><span>Total de cashback</span><b>${formatMoney(s.total)}</b></div>
      <dl class="cb-sum-rows">
        ${line('Linha', s.line)}${line('🧤 Goleiros', s.gk)}
        ${line(`Presenças pagas <small>${s.paidGames}</small>`, s.games, 'cb-sep')}${line('Aportes', s.contrib)}
      </dl>
      <p class="muted small">Desde ${esc(tb.cashbackSince)} · ${s.athletes} atleta(s) com saldo. Presença no gol não gera cashback.</p>
    </section>`;
}

/** RN-153: tabela geral de cashback (goleiros em cima, linha embaixo); toque numa linha abre o detalhe do atleta. */
function cashbackTableView(f) {
  const sort = app.ui.cbSort === 'alpha' ? 'alpha' : 'presence';
  const tb = cashbackTable(app.db.players, app.db.sessions, f, app.ui.financeQuery, sort);
  const money = (c) => formatMoney(c).replace('R$ ', '');
  // RN-158: colocação por presença à esquerda do nome; quem está abaixo do corte fica esmaecido.
  const row = (r) => `<tr data-act="stmt-pick" data-id="${esc(r.pid)}" class="${r.qualified ? 'in' : 'out'}">
      <td class="who"><span class="rk">${r.position ? ordinal(r.position) : '–'}</span><span class="name">${esc(r.name)}</span>${r.removed ? '<small class="muted"> (fora do cadastro)</small>' : ''}</td>
      <td class="num pres">${r.count}<small>/${r.total}</small> <span class="pct">· ${r.pct}%</span></td>
      <td class="num">${r.contribCents ? money(r.contribCents) : '<span class="muted">—</span>'}</td>
      <td class="num cb">${money(r.cashbackCents)}</td></tr>`;
  // RN-158: na ordem por presença, uma linha de corte separa os classificados (top 4 no gol, top 32 na linha) dos demais.
  const cutRow = (top) => `<tr class="cut" aria-hidden="true"><td colspan="4"><span>Corte · top ${top}</span></td></tr>`;
  const body = (rows, top) => rows.map((r, i) => (sort === 'presence' && i > 0 && rows[i - 1].qualified && !r.qualified ? cutRow(top) : '') + row(r)).join('');
  const section = (title, rows, top) => `<tr class="sec"><th colspan="4" scope="colgroup">${title} (${rows.length})</th></tr>${body(rows, top)
    || '<tr><td colspan="4" class="muted small">Ninguém encontrado.</td></tr>'}`;
  const empty = !tb.goalkeepers.length && !tb.line.length;
  // RN-155: só duas ordens — Presença (padrão) e A–Z.
  const seg = `<div class="seg cb-sort" role="group" aria-label="Ordenar tabela">
      <button class="${sort === 'presence' ? 'on' : ''}" data-act="cb-sort" data-v="presence" aria-pressed="${sort === 'presence'}">Por presença</button>
      <button class="${sort === 'alpha' ? 'on' : ''}" data-act="cb-sort" data-v="alpha" aria-pressed="${sort === 'alpha'}">A–Z</button>
    </div>`;
  return `<p class="small"><b>${esc(tb.cycle.label)}</b> · ${cyclePeriod(tb.cycle)} · <b>${tb.cycle.total}</b> jogo(s) realizados. Toque num atleta para ver o detalhe.</p>
    ${cashbackSummaryView(tb)}
    <input id="fsearch" class="search" type="search" placeholder="Pesquisar atleta" value="${esc(app.ui.financeQuery || '')}" data-input="fsearch" autocomplete="off">
    ${seg}
    <p class="cb-legend small"><span class="cut-mark" aria-hidden="true"></span>Corte: top ${tb.cut.gk} goleiros e top ${tb.cut.line} linha por presença. Empate: ordem alfabética; abaixo do corte, em cinza.</p>
    ${empty ? '<div class="card empty">Nenhum atleta encontrado.</div>' : `<table class="tbl cbt">
      <thead><tr><th>Atleta</th><th class="num">Presença</th><th class="num">Aportes</th><th class="num">Cashback</th></tr></thead>
      <tbody>${section('🧤 Goleiros', tb.goalkeepers, tb.cut.gk)}${section('Linha', tb.line, tb.cut.line)}</tbody>
    </table>`}
    <p class="muted small">Presença = presenças ÷ jogos realizados no ciclo. Valores em R$. Cashback = ${formatMoney(pricesOn(f, new Date().toISOString()).cashback)} por presença paga na linha hoje (cada pelada usa o valor vigente na sua data) + aportes; presença no gol não gera cashback.</p>`;
}

function statementTab(f) {
  const pid = app.ui.stmtPid;
  const athletes = financeAthletes(app.db.players, app.db.sessions, f);
  const known = new Map(athletes.map((x) => [x.id, x.name]));
  if (!pid || !known.has(pid)) return cashbackTableView(f);
  const admin = adminActive();
  const st = statement(pid, app.db.sessions, f);
  const c = st.cashback;
  const sem = st.cycle;
  const pay = (m) => (m ? PAYMENT_METHODS[m] : '<span class="warn-text">pendente</span>');
  const entries = st.entries.map((e) => e.kind === 'game'
    ? `<li><span class="muted">${dateShort(e.date)}</span> ${esc(e.title)} · ${e.type === 'gk' ? '🧤 gol' : 'linha'} · ${pay(e.payment)}<b class="amt">${e.cents ? `+${formatMoney(e.cents)}` : e.type === 'line' ? '<span class="muted small">sem cashback</span>' : '—'}</b></li>`
    : `<li><span class="muted">${dateShort(e.date)}</span> ${esc(e.title)}<b class="amt">+${formatMoney(e.cents)}</b></li>`).join('');
  return `<div class="card stmt">
      <div class="stmt-name"><b>${esc(known.get(pid))}</b><button class="btn small ghost" data-act="stmt-clear">← Tabela</button></div>
      <div class="counters c3">
        <div><b>${sem.line}<small>/${sem.total}</small></b><span>jogos de linha · ${sem.linePct}%</span></div>
        <div><b>${sem.gk}</b><span>jogos no gol</span></div>
        <div><b>${formatMoney(c.total).replace('R$ ', '')}</b><span>cashback (R$)</span></div>
      </div>
      <p class="small"><b>${esc(sem.label)}</b> · ${cyclePeriod(sem)} · ${sem.total} jogo(s) realizados.</p>
      <p class="small">Cashback desde ${esc(c.sinceLabel)}: ${c.lineGames} presença(s) paga(s) = <b>${formatMoney(c.lineCents)}</b>${c.contribCents ? ` + aportes <b>${formatMoney(c.contribCents)}</b>` : ''}.${c.uncredited ? ` <span class="warn-text">${c.uncredited} presença(s) sem pagamento quitado não gera(m) cashback.</span>` : ''}</p>
      <div class="party ${c.partyPaid ? 'paid' : ''}">🎉 Festa de fim de ano (${formatMoney(c.partyFee)}): ${c.partyPaid ? '<b>quitada com o cashback!</b>' : `falta <b>${formatMoney(c.partyRemaining)}</b>`}${c.settlement ? ` · ✅ acerto registrado em ${dateShort(c.settlement.at)}` : ''}</div>
      ${admin && (c.total || c.settlement) ? `<ul class="plain small party-hist">${partyLine(pid, c, admin)}</ul>` : ''}
      ${st.pending ? `<p class="alert warn small">${st.pending} pelada(s) sem pagamento registrado (sem cashback até quitar).</p>` : ''}
      ${st.previousCashbacks.length ? `<h3 class="small">Períodos anteriores (já zerados)</h3><ul class="plain small party-hist">${st.previousCashbacks.map((p) => partyLine(pid, p, admin)).join('')}</ul>` : ''}
      ${st.waiting ? `<p class="alert small">${st.waiting} lançamento(s) depois do encerramento do ciclo: entram no próximo ciclo quando ele for iniciado.</p>` : ''}
      <button class="btn primary wide" data-act="pix-open">💠 Pagar com Pix</button>
    </div>
    <h2 class="section-title">Lançamentos desde ${esc(c.sinceLabel)}</h2>
    ${entries ? `<ul class="plain small stmt-list">${entries}</ul>` : '<p class="muted">Nenhum lançamento neste período.</p>'}
    <p class="muted small">Linha: ${formatMoney(pricesOn(f, new Date().toISOString()).peladaFee)} por pelada hoje (o restante operacional + ${formatMoney(pricesOn(f, new Date().toISOString()).cashback)} de cashback, creditado quando a pelada é paga por Pix, Cartão ou Dinheiro). Goleiro: isento, cashback por aportes livres. O cashback só zera quando a tesouraria inicia um ciclo novo marcando "zerar cashback".</p>`;
}

/** Bloco do Pix da tesouraria (aba e janela rápida). */
export function pixBlock(f) {
  if (!f.pixKey && !f.pixCopyPaste && !f.qrImage) return '<div class="card empty">A tesouraria ainda não cadastrou o Pix. Um administrador configura em Ajustes → Financeiro e Pix.</div>';
  return `<div class="card pix-card">
    ${f.qrImage ? `<img class="pix-qr" src="${esc(f.qrImage)}" alt="QR Code Pix da tesouraria">` : ''}
    ${f.pixName ? `<p class="center"><b>${esc(f.pixName)}</b></p>` : ''}
    ${f.pixKey ? `<div class="field"><span>Chave Pix</span><div class="copy-row"><code>${esc(f.pixKey)}</code><button class="btn small" data-act="pix-copy" data-k="key">Copiar</button></div></div>` : ''}
    ${f.pixCopyPaste ? `<div class="field"><span>Pix Copia e Cola</span><div class="copy-row"><code class="cc">${esc(f.pixCopyPaste)}</code><button class="btn small primary" data-act="pix-copy" data-k="cc">Copiar</button></div></div>` : ''}
    <p class="muted small">Pelada (linha): ${formatMoney(pricesOn(f, new Date().toISOString()).peladaFee)} hoje. Goleiros são isentos; aportes de cashback são livres.</p>
  </div>`;
}

function pixTab(f, admin) {
  return `${pixBlock(f)}${admin ? '<button class="btn wide" data-act="pix-edit">⚙️ Configurar Pix e QR Code</button>' : ''}`;
}

function cashTab() {
  const list = app.db.sessions.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!list.length) return '<div class="card empty">Nenhuma pelada ainda. Faça o sorteio; os pagamentos do dia aparecem aqui.</div>';
  const s = list.find((x) => x.id === app.ui.paySid) || activeSession() || list[0];
  const f = financeSettings(app.db.settings);
  const p = paymentSummary(s, f);
  const chips = list.slice(0, 8).map((x) => `<button class="chip ${x.id === s.id ? 'on' : ''}" data-act="fpay-pick" data-id="${esc(x.id)}">${dateShort(x.createdAt)}${x.status === 'live' ? ' ●' : ''}</button>`).join('');
  const row = (r) => (r.type === 'gk'
    ? `<li class="pay-row"><span class="name">🧤 ${esc(r.name)}</span><span class="pill">Isento (goleiro)</span><button class="btn small" data-act="contrib-new" data-pid="${esc(r.pid)}">+ Aporte</button></li>`
    : `<li class="pay-row ${r.method ? '' : 'pending'}"><span class="name">${esc(r.name)}</span><div class="pay-chips">${CALL_PAYMENT_METHODS // RN-156: só Pix, Cartão e Dinheiro
      .map((m) => `<button class="chip ${r.method === m ? 'on' : ''}" data-act="pay-set" data-sid="${esc(s.id)}" data-pid="${esc(r.pid)}" data-m="${r.method === m ? '' : m}">${PAYMENT_METHODS[m]}</button>`).join('')}${
      r.method === 'exempt' ? '<span class="pill">Isento (registro antigo)</span>' : ''}</div></li>`);
  const closed = closedCycleOf(s, f);
  return `<div class="chips scroll-x">${chips}</div>
    <p class="small"><b>${esc(s.title)}</b>${s.status === 'draft' ? ' · <span class="warn-text">sorteio ainda não iniciado (a presença conta quando a pelada começa)</span>' : ''}</p>
    ${closed ? `<p class="alert warn small">🔒 Pelada do ciclo "${esc(closed.label)}", já encerrado. Mudar um pagamento aqui altera o cashback desse período e pede confirmação.</p>` : ''}
    ${cashClosing(s, f)}
    <ul class="list pay-list">${p.rows.map(row).join('')}</ul>
    <p class="muted small">Toque de novo na forma marcada para voltar a "pendente". Só a pelada paga (Pix, Cartão ou Dinheiro) soma ${formatMoney(p.perGame)} ao cashback (valor vigente nesta data); pendente não soma. Goleiros são isentos.</p>`;
}

/** RN-140: fechamento de caixa do dia — por forma, pendentes e soma geral conferida com o esperado. */
export function cashClosing(s, f = financeSettings(app.db.settings)) {
  const r = cashReport(s, f);
  const day = dayClosing(s, f);
  // RN-180: duração do campo no topo do card (1h, 1h30, 2h; padrão 2h), salva na própria pelada.
  const durBtn = (d) => `<button class="${day.duration === d.minutes ? 'on' : ''}" data-act="field-dur" data-sid="${esc(s.id)}" data-v="${d.minutes}"
    aria-pressed="${day.duration === d.minutes}">${d.label}</button>`;
  const dur = `<div class="seg field-dur" role="group" aria-label="Duração do campo">${FIELD_DURATIONS.map(durBtn).join('')}</div>`;
  const rows = r.methods.map((m) => `<tr><td>${esc(m.label)}</td><td class="num">${m.count}</td><td class="num">${formatMoney(m.cents)}</td></tr>`).join('');
  const check = r.balanced
    ? `<p class="cash-ok small">✅ Caixa fechado: ${formatMoney(r.total)} recebidos = ${formatMoney(r.expected)} esperados.</p>`
    : `<p class="cash-diff small">Faltam <b>${formatMoney(r.difference)}</b> para fechar (${r.pending.length} pendente(s) × ${formatMoney(r.fee)}).</p>`;
  return `<section class="card cash-report">
      <h3>Fechamento de caixa</h3>
      <p class="small field-dur-label">Duração do campo</p>
      ${dur}
      <table class="cash-table">
        <thead><tr><th>Forma</th><th class="num">Atletas</th><th class="num">Valor</th></tr></thead>
        <tbody>${rows}<tr class="pend"><td>Pendentes</td><td class="num">${r.pending.length}</td><td class="num">${formatMoney(r.pendingCents)}</td></tr></tbody>
        <tfoot><tr><td>Soma geral</td><td class="num">${r.methods.reduce((a, m) => a + m.count, 0)}</td><td class="num">${formatMoney(r.total)}</td></tr></tfoot>
      </table>
      <p class="small">Esperado: <b>${formatMoney(r.expected)}</b> (${r.lineCount - r.exemptLine} de linha × ${formatMoney(r.fee)})${r.exemptLine ? ` · ${r.exemptLine} de linha isento(s)` : ''}${r.goalkeepers ? ` · ${r.goalkeepers} goleiro(s) isento(s)` : ''}.</p>
      ${check}
      ${r.pending.length ? `<p class="small"><b>Em aberto:</b> ${r.pending.map((x) => esc(x.name)).join(', ')}.</p>` : ''}
      ${dayResult(day)}
    </section>`;
}

/** RN-180: resultado do dia — recebido, campo, cashback e sobra (negativa fica destacada). */
function dayResult(d) {
  const row = (label, cents, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num">${formatMoney(cents)}</td></tr>`;
  return `<h4 class="day-res-title">Resultado do dia</h4>
      <table class="cash-table day-res">
        <tbody>${row('Recebido no dia <small>Pix + Cartão + Dinheiro</small>', d.received)}${
  row(`Pagamento do campo <small>${d.durationLabel}</small>`, -d.field)}${
  row(`Cashback do dia <small>${d.paid} × ${formatMoney(d.prices.cashback)}</small>`, -d.cashback)}</tbody>
        <tfoot>${row('Sobra / caixa operacional', d.leftover, d.short ? 'neg' : '')}</tfoot>
      </table>
      ${d.short
    ? `<p class="cash-diff small">⚠️ Saldo insuficiente: faltam <b>${formatMoney(-d.leftover)}</b> para cobrir campo + cashback.</p>`
    : '<p class="muted small">Sobra para reserva, confraternização e churrasco.</p>'}
      <p class="muted small">Valores vigentes nesta data: pelada ${formatMoney(d.prices.peladaFee)}, cashback ${formatMoney(d.prices.cashback)} por presença, campo ${formatMoney(d.field)} (${d.durationLabel}). Presença no gol não gera cashback.</p>`;
}

function contributionsTab(f) {
  const cycles = cycleList(f);
  const cyc = cycles.find((c) => c.open) || cycles[cycles.length - 1];
  const g = groupCashback(app.db.sessions, f, cyc.id);
  const since = cycles.find((c) => c.period === cyc.period)?.label || cyc.label;
  // Na folga, os aportes novos aguardam o próximo ciclo: aparecem na lista para conferência e exclusão.
  const waiting = cyc.open ? [] : groupCashback(app.db.sessions, f, NEXT_CYCLE).contributions;
  const list = [...waiting, ...g.contributions].sort((a, b) => b.at.localeCompare(a.at));
  return `<section class="counters c3">
      <div><b>${formatMoney(g.line).replace('R$ ', '')}</b><span>cashback linha (R$)</span></div>
      <div><b>${formatMoney(g.contrib).replace('R$ ', '')}</b><span>aportes (R$)</span></div>
      <div><b>${formatMoney(g.total).replace('R$ ', '')}</b><span>total (R$)</span></div>
    </section>
    <p class="muted small">Período de cashback desde ${esc(since)}.${waiting.length ? ` ${waiting.length} aporte(s) feito(s) depois do encerramento entram no próximo ciclo.` : ''}</p>
    <button class="btn primary wide" data-act="contrib-new">➕ Lançar aporte livre</button>
    <h2 class="section-title">Aportes do período</h2>
    ${list.length ? `<ul class="list">${list.map((c) => `<li class="row"><div class="grow"><div class="name">${esc(c.name)} · ${formatMoney(c.cents)}</div><div class="muted small">${dateShort(c.at)}${c.note ? ` · ${esc(c.note)}` : ''}</div></div><button class="btn small danger-ghost" data-act="contrib-del" data-id="${esc(c.id)}" aria-label="Excluir aporte">✕</button></li>`).join('')}</ul>` : '<p class="muted">Nenhum aporte lançado neste período.</p>'}
    <p class="muted small">Aportes livres (ex.: R$ 30, R$ 50) somam ao cashback do atleta — usado principalmente pelos goleiros, isentos da taxa de jogo.</p>`;
}

/** RN-180: valores vigentes hoje (pelada e campo por duração) e o histórico de vigências. */
function pricesBlock(f) {
  const now = pricesOn(f, new Date().toISOString());
  const hist = priceHistory(f).reverse();
  const fromTxt = (p) => (p.from ? p.from.split('-').reverse().join('/') : 'o início');
  const del = (p) => (adminActive() ? `<button class="btn small danger-ghost" data-act="prices-del" data-id="${esc(p.id)}" aria-label="Excluir vigência">✕</button>` : '');
  const line = (p) => `Pelada ${formatMoney(p.peladaFee)} · cashback ${formatMoney(p.cashback)} · campo ${FIELD_DURATIONS.map((d) => `${d.label} ${formatMoney(p.field[d.minutes])}`).join(' · ')}`;
  return `<div class="price-box">
      <p class="small"><b>💲 Valores vigentes hoje</b> (desde ${fromTxt(now)})</p>
      <dl class="price-rows">
        <div><dt>Pelada (linha)</dt><dd>${formatMoney(now.peladaFee)}</dd></div>
        <div><dt>Cashback por presença</dt><dd>${formatMoney(now.cashback)}</dd></div>
        ${FIELD_DURATIONS.map((d) => `<div><dt>Campo ${d.label}</dt><dd>${formatMoney(now.field[d.minutes])}</dd></div>`).join('')}
      </dl>
      ${hist.length ? `<details class="price-hist"><summary class="small">Vigências (${hist.length})</summary><ul class="plain small">${hist.map((p) => `<li><div><b>A partir de ${fromTxt(p)}</b><br>${line(p)}</div>${del(p)}</li>`).join('')}</ul></details>` : ''}
      <p class="muted small">Cada reajuste vale da data de vigência em diante; os dias anteriores mantêm os valores da época (inclusive o cashback por presença paga).</p>
    </div>`;
}

function financeSection() {
  const f = financeSettings(app.db.settings);
  const mode = f.mode === 'test'
    ? '🧪 Modo teste ligado: presenças, pagamentos e aportes estão sendo registrados para conferência.'
    : `✅ Ciclo oficial${f.cycleStart ? ` desde ${dateShort(f.cycleStart)}` : ''}.`;
  const cycles = cycleList(f);
  const open = cycles.find((c) => c.open);
  const last = cycles[cycles.length - 1];
  const reopen = reopenInfo(f, app.db.sessions);
  const cycleInfo = open
    ? `🟢 Ciclo aberto: <b>${esc(open.label)}</b> · ${cyclePeriod(open)}.`
    : `⏸ Nenhum ciclo aberto. Último: <b>${esc(last.label)}</b> (${cyclePeriod(last)}). Peladas da folga entram no próximo ciclo.`;
  return `<p class="small">${mode}</p>
    <p class="small">${cycleInfo}</p>
    <p class="muted small">Pix: ${f.pixKey || f.pixCopyPaste ? 'configurado' : 'não configurado'}${f.qrImage ? ' · com QR Code' : ''}.</p>
    ${pricesBlock(f)}
    ${adminActive()
    ? `${open
      ? '<button class="btn wide" data-act="cycle-close">🏁 Encerrar ciclo/semestre atual</button>'
      : '<button class="btn primary wide" data-act="cycle-start">▶️ Iniciar novo ciclo/semestre</button>'}
       ${reopen && !reopen.blocked ? `<button class="btn wide" data-act="cycle-reopen">↩️ Reabrir último ciclo encerrado (${esc(reopen.target.label)})</button>` : ''}
       <button class="btn wide" data-act="prices-edit">💲 Reajustar valores (pelada e campo)</button>
       <button class="btn wide" data-act="pix-edit">⚙️ Configurar Pix e QR Code</button>
       ${f.mode === 'official'
    ? '<button class="btn danger-ghost wide" data-act="reset-open">⚠️ Apagar todo o histórico (recomeçar do zero)</button>'
    : '<button class="btn danger-ghost wide" data-act="reset-open">🧹 Zerar lançamentos de teste</button>'}`
    : '<p class="muted small">Só administradores encerram/iniciam ciclos, configuram o Pix e zeram os lançamentos.</p>'}`;
}

// ------------------------------------------------------------------ ajustes

export function settingsView() {
  const st = app.db.settings;
  const used = (() => {
    try {
      return Math.round((localStorage.getItem('pelada.db') || '').length / 1024);
    } catch {
      return 0;
    }
  })();
  return `${header('Ajustes')}
  <main class="page">
    <section class="card">
      <h3>Aparência</h3>
      ${themePicker()}
      <p class="muted small">Vale só neste aparelho e só muda quando você tocar aqui ou no botão do cabeçalho.</p>
    </section>
    <section class="card">
      <h3>Padrões</h3>
      <label class="field"><span>Nome do grupo</span><input data-change="set-group" value="${esc(st.groupName)}"></label>
      <div class="field-row">
        <label class="field"><span>Tolerância (min)</span><input type="number" min="0" max="120" inputmode="numeric" data-change="set-tol" value="${st.toleranceMin}"></label>
        <label class="field"><span>Linha por time</span><input type="number" min="${LIMITS.linePerTeam.min}" max="${LIMITS.linePerTeam.max}" inputmode="numeric" data-change="set-n" value="${st.linePerTeam}"></label>
      </div>
    </section>
    <section class="card">
      <h3>Banco na nuvem</h3>
      ${cloudSection()}
    </section>
    <section class="card">
      <h3>Financeiro e Pix</h3>
      ${financeSection()}
    </section>
    <section class="card">
      <h3>Modo administrador</h3>
      ${adminSection()}
    </section>
    <section class="card">
      <h3>Backup e restauração</h3>
      <p class="muted small">${app.db.players.length} jogadores · ${app.db.sessions.length} peladas · ~${used} KB armazenados neste aparelho.</p>
      <button class="btn wide" data-act="export">⬇ Exportar backup (.json)</button>
      <button class="btn wide" data-act="share-backup">📤 Enviar backup</button>
      <label class="btn wide file-btn">⬆ Importar backup<input type="file" accept="application/json,.json" data-change="import"></label>
    </section>
    <section class="card">
      <h3>Sobre</h3>
      <p class="small">Regras de rodízio e empate centralizadas no motor de domínio. <a href="tests/index.html" target="_blank" rel="noopener">Executar testes automatizados</a>.</p>
      <button class="btn danger-ghost wide" data-act="wipe">Limpar dados deste aparelho</button>
    </section>
  </main>`;
}

function adminSection() {
  const active = adminActive();
  const until = active ? new Date(adminUntil()).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const status = active ? `🔓 Administrador neste aparelho até ${until}.` : '👀 Você está como visitante: vê tudo em tempo real, sem alterar nada.';
  return `<p class="small">${status}</p>
    <p class="muted small">O PIN mestre é único para os administradores da ABR e fica guardado no servidor. Ele libera: ${Object.values(ADMIN_ACTIONS).join('; ')}.
    Sem PIN: ${Object.values(PUBLIC_ACTIONS).join('; ')}.</p>
    <p class="muted small">🔐 <b>Estrelas (nível dos atletas)</b> têm trava própria: para ${esc(STARS_ACTION)} é preciso a <b>senha master de estrelas</b>, diferente do PIN mestre e conferida no servidor a cada alteração.</p>
    <button class="btn wide" data-act="admin-toggle">${active ? 'Sair do modo administrador' : 'Entrar com o PIN mestre'}</button>
    ${active ? '<button class="btn wide" data-act="pin-change">Alterar PIN mestre</button><button class="btn wide" data-act="stars-pin-change">🔐 Alterar senha master de estrelas</button><button class="btn wide" data-act="open-roster">⬆ Importar lista de atletas</button><button class="btn wide" data-act="names-sync">🔁 Atualizar nomes no histórico</button><p class="muted small">Ao mudar o nome de um atleta, o nome novo já vale em todo o histórico. Este botão confere tudo e corrige nomes antigos que ficaram de antes (mostra o que vai mudar antes de gravar).</p>' : ''}`;
}

function cloudSection() {
  const c = cloud;
  const when = (iso) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');
  const line = !c.online
    ? '📴 Sem internet: mostrando a última cópia baixada.'
    : c.connected
      ? `☁️ Conectado ao banco unificado${c.realtime ? ' · atualização em tempo real ligada' : ''}.`
      : c.error
        ? '⚠️ Sem dados da nuvem: usando a cópia deste aparelho.'
        : '⏳ Conectando à nuvem…';
  return `<p class="small">${line}</p>
    <p class="muted small">Última sincronização: ${when(c.lastSync)} · Alterações aguardando envio: ${c.pending}</p>
    ${c.error ? `<p class="alert error small">${esc(c.error)}</p>` : ''}
    ${c.needLogin ? '<p class="alert warn small">Há alterações deste aparelho esperando para subir: entre com o PIN mestre para enviá-las.</p>' : ''}
    <button class="btn wide" data-act="cloud-sync">🔄 Sincronizar agora</button>`;
}

/**
 * Aviso da nuvem (sem sinal, pendências, PIN). Selo FLUTUANTE preso ao cabeçalho: não ocupa espaço na página, então
 * aparecer/sumir nunca empurra o conteúdo. Fica sempre no DOM (vazio quando não há aviso) como região data-patch,
 * para ser atualizado sozinho sem redesenhar a tela.
 */
export function cloudBar() {
  const c = cloud;
  const pill = (cls, text, act = '') => `<div id="cloud-bar" class="cloud-bar ${cls}" data-patch role="status"${act}>${text}</div>`;
  if (!c.online) return pill('off', `📴 Sem internet${c.pending ? ` · ${c.pending} alteração(ões) aguardando sinal` : ' · dados da última sincronização'}`);
  if (c.needLogin) return pill('warn', '⚠️ Alterações esperando envio: toque para entrar com o PIN mestre', ' data-act="admin-toggle"');
  if (c.pending) return pill('sending', '⏳ Salvando…');
  return '<div id="cloud-bar" class="cloud-bar" data-patch hidden></div>';
}

export { ROLE_NAMES };
