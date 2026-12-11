// Campeonato semestral da Pelada Beira Rio (RN-159 a RN-168). Regras puras: sem DOM, sem armazenamento.
//
// Independente da pelada do dia: não usa chamada, sorteio, rodízio, caixa nem cashback. Um campeonato tem
// 4 equipes (cada uma com seu cabeça de chave), fase de grupos em turno único, semifinais (1º x 4º e 2º x 3º)
// e final com pênaltis. Os comandos seguem o padrão do motor: recebem o campeonato, trabalham numa cópia e
// devolvem { state, message?, warnings? }; erro de regra lança RuleError com mensagem em pt-BR.
import { RuleError, clone, nowIso } from './session.js';
import { newId, normalizeName, nameKey } from './players.js';

// ------------------------------------------------------------------ regulamento (RN-159)

export const CHAMP_RULES = {
  teams: 4,
  halves: 2,
  halfMinutes: 10,
  yellowsForRed: 2,
  foulsPerHalf: 5,
  points: { win: 3, draw: 1, loss: 0 },
  initialPenalties: 3,
  maxGoals: 99,
  maxNameLength: 60, // nome do time (2ª linha, abaixo do "Time N"); nomes longos quebram linha, sem reticências
};

/** Critérios de desempate da fase de grupos, nesta ordem (RN-162). */
export const TIEBREAK_CRITERIA = ['Maior número de vitórias', 'Maior saldo de gols', 'Maior número de gols pró', 'Confronto direto', 'Sorteio'];

/** Consulta rápida para a hora dos jogos. */
export const CHAMP_QUICK = [
  { icon: '⏱', title: 'Duração', text: `${CHAMP_RULES.halves} tempos de ${CHAMP_RULES.halfMinutes} min, sem intervalo: só pausa para hidratação e troca de lado.` },
  { icon: '🟨', title: 'Cartões', text: `${CHAMP_RULES.yellowsForRed} amarelos no mesmo jogador = vermelho. Expulso sai da partida e a equipe joga com 1 a menos até o fim. Sem suspensão para a próxima partida.` },
  { icon: '🚫', title: 'Faltas', text: `Limite de ${CHAMP_RULES.foulsPerHalf} faltas por tempo. A partir da ${CHAMP_RULES.foulsPerHalf + 1}ª falta no tempo, a equipe infratora sofre tiro livre direto.` },
  { icon: '🏆', title: 'Pontos', text: `Vitória ${CHAMP_RULES.points.win} · Empate ${CHAMP_RULES.points.draw} · Derrota ${CHAMP_RULES.points.loss}.` },
  { icon: '🔀', title: '2ª rodada', text: 'Perdedores x perdedores e vencedores x vencedores da 1ª. Empate: o time da esquerda conta como perdedor (só para montar os jogos).' },
  { icon: '⚖️', title: 'Empate na semifinal', text: 'Avança a equipe de melhor campanha na fase de grupos (o 1º ou o 2º colocado).' },
  { icon: '🥅', title: 'Empate na final', text: `Pênaltis: ${CHAMP_RULES.initialPenalties} cobranças para cada equipe; persistindo o empate, cobranças alternadas até uma equipe vencer.` },
];

/** Regulamento oficial completo (texto fixo, exibido na aba Campeonato). */
export const CHAMP_REGULATION = [
  {
    title: '1. Participantes',
    items: [
      `${CHAMP_RULES.teams} equipes, cada uma formada a partir de um cabeça de chave.`,
      'Cada equipe tem um goleiro titular e o seu elenco de atletas de linha.',
    ],
  },
  {
    title: '2. Duração das partidas',
    items: [
      `${CHAMP_RULES.halves} tempos de ${CHAMP_RULES.halfMinutes} minutos cada.`,
      'Não há intervalo entre os tempos: apenas uma pausa para hidratação e mudança de lado.',
    ],
  },
  {
    title: '3. Cartões',
    items: [
      `${CHAMP_RULES.yellowsForRed} cartões amarelos para o mesmo jogador resultam em 1 cartão vermelho.`,
      'O cartão vermelho expulsa o jogador da partida: a equipe joga com 1 a menos pelo restante do jogo.',
      'Não há suspensão: o jogador expulso pode atuar normalmente na partida seguinte.',
    ],
  },
  {
    title: '4. Faltas',
    items: [
      `Limite de ${CHAMP_RULES.foulsPerHalf} faltas por equipe em cada tempo.`,
      `A partir da ${CHAMP_RULES.foulsPerHalf + 1}ª falta no mesmo tempo, a equipe infratora sofre tiro livre direto.`,
    ],
  },
  {
    title: '5. Fase de grupos',
    items: [
      'Turno único: todas as equipes se enfrentam uma vez (6 partidas).',
      '1ª rodada: os 2 jogos e quem fica à esquerda saem do sorteio.',
      '2ª rodada: perdedores x perdedores (3º jogo) e vencedores x vencedores (4º jogo). No empate, o time da esquerda conta como perdedor só para montar a rodada — pontos e gols não mudam.',
      '3ª rodada: os 2 confrontos que faltam.',
      `Pontuação: vitória = ${CHAMP_RULES.points.win} pontos, empate = ${CHAMP_RULES.points.draw} ponto, derrota = ${CHAMP_RULES.points.loss}.`,
      `Empate em pontos, nesta ordem: ${TIEBREAK_CRITERIA.map((c, i) => `${i + 1}) ${c.toLowerCase()}`).join('; ')}.`,
    ],
  },
  {
    title: '6. Semifinais',
    items: [
      '1º colocado x 4º colocado e 2º colocado x 3º colocado.',
      'Empate no tempo normal: avança a equipe de melhor classificação na fase de grupos (1º ou 2º).',
      'O 1º colocado geral escolhe se a sua semifinal será a 1ª ou a 2ª partida.',
    ],
  },
  {
    title: '7. Final',
    items: [
      'Os vencedores das semifinais decidem o título.',
      `Empate no tempo normal: pênaltis, com ${CHAMP_RULES.initialPenalties} cobranças para cada equipe.`,
      `Persistindo o empate após as ${CHAMP_RULES.initialPenalties} cobranças, cobranças alternadas até que uma equipe vença.`,
    ],
  },
  {
    title: '8. Premiações',
    items: [
      'Campeão e vice-campeão.',
      'Goleiro menos vazado: calculado pelos gols sofridos pela equipe nos placares (tempo normal; pênaltis não contam).',
      'Artilharia: automática, pelos gols lançados em cada jogo (gol contra não conta).',
      'Menção honrosa: maior assistente, pelas assistências lançadas nos jogos.',
      'Destaque: eleito por votação dos cabeças de chave.',
    ],
  },
];

// ------------------------------------------------------------------ criação

const TEAM_IDS = ['t1', 't2', 't3', 't4'];

/** Turno único com 4 equipes: 3 rodadas de 2 jogos (RN-161). */
export const GROUP_FIXTURES = [
  { id: 'g1', round: 1, home: 't1', away: 't4' },
  { id: 'g2', round: 1, home: 't2', away: 't3' },
  { id: 'g3', round: 2, home: 't1', away: 't3' },
  { id: 'g4', round: 2, home: 't4', away: 't2' },
  { id: 'g5', round: 3, home: 't1', away: 't2' },
  { id: 'g6', round: 3, home: 't3', away: 't4' },
];

/** "Campeonato 2027/1" — semestre da data (jan–jun = 1, jul–dez = 2). */
export function defaultChampionshipTitle(date = new Date()) {
  const d = new Date(date);
  return `Campeonato ${d.getFullYear()}/${d.getMonth() < 6 ? 1 : 2}`;
}

const emptyTeam = (id, i) => ({ id, name: `Time ${i + 1}`, nick: '', seed: null, goalkeeper: null, roster: [] });
const emptyScore = () => ({ home: null, away: null, homeGoals: null, awayGoals: null });

export function createChampionship({ title, id, now, from } = {}) {
  const at = now || nowIso();
  const t = normalizeName(title) || defaultChampionshipTitle(at);
  if (t.length > 60) throw new RuleError('Nome do campeonato muito longo (máx. 60 caracteres).');
  return {
    id: id || newId('c'),
    title: t,
    createdAt: at,
    updatedAt: at,
    teams: TEAM_IDS.map(emptyTeam),
    group: GROUP_FIXTURES.map((f) => ({ ...f, homeGoals: null, awayGoals: null })),
    tieBreak: {},
    leaderSlot: null,
    leaderTid: null,
    knockout: { sf1: emptyScore(), sf2: emptyScore(), final: { ...emptyScore(), penalties: { first: 'home', kicks: [] } } },
    scorers: [],
    highlight: null,
    // Campeonato novo herda o regulamento editado do anterior (RN-176).
    regulation: validSections(from?.regulation) ? clone(from.regulation) : null,
    quick: validQuick(from?.quick) ? clone(from.quick) : null,
  };
}

/** Confere a estrutura (backup importado, dados vindos da nuvem). Lança Error se estiver quebrada. */
export function validateChampionship(c) {
  if (!c || typeof c.id !== 'string') throw new Error('Campeonato sem id.');
  if (!Array.isArray(c.teams) || c.teams.length !== CHAMP_RULES.teams) throw new Error('O campeonato precisa de 4 equipes.');
  const ids = new Set(c.teams.map((t) => t.id));
  if (ids.size !== CHAMP_RULES.teams) throw new Error('Equipes repetidas no campeonato.');
  if (!Array.isArray(c.group) || c.group.length !== GROUP_FIXTURES.length) throw new Error('Fase de grupos incompleta.');
  for (const m of c.group) if (!ids.has(m.home) || !ids.has(m.away)) throw new Error('Partida com equipe inexistente.');
  if (!c.knockout?.sf1 || !c.knockout?.sf2 || !c.knockout?.final) throw new Error('Mata-mata incompleto.');
  return true;
}

/** Executa `fn` numa cópia e carimba a alteração (comandos nunca mutam o campeonato recebido). */
function edit(c, fn) {
  const s = clone(c);
  const extra = fn(s) || {};
  s.updatedAt = nowIso();
  validateChampionship(s);
  return { state: s, ...extra };
}

export function renameChampionship(c, title) {
  const t = normalizeName(title);
  if (!t) throw new RuleError('Informe o nome do campeonato.');
  if (t.length > 60) throw new RuleError('Nome do campeonato muito longo (máx. 60 caracteres).');
  return edit(c, (s) => {
    s.title = t;
    return { message: 'Nome do campeonato atualizado.' };
  });
}

// ------------------------------------------------------------------ regulamento editável (RN-176)
//
// O texto do regulamento e da consulta rápida pode ser ajustado pelo administrador em cada campeonato. É só texto:
// os cálculos do app (pontos, desempate, 2ª rodada, semifinais, pênaltis) continuam pelas regras do motor.
// `c.regulation`/`c.quick` nulos = texto padrão (CHAMP_REGULATION/CHAMP_QUICK).

export const REG_LIMITS = { maxChars: 8000, maxLine: 400, maxSections: 30, maxQuick: 20 };

const cleanLines = (text) => String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim());

const validSections = (v) => Array.isArray(v) && v.length > 0
  && v.every((s) => s && typeof s.title === 'string' && Array.isArray(s.items) && s.items.every((i) => typeof i === 'string'));
const validQuick = (v) => Array.isArray(v) && v.length > 0
  && v.every((q) => q && typeof q.title === 'string' && typeof q.text === 'string' && typeof (q.icon ?? '') === 'string');

/** Seções do regulamento deste campeonato (editadas ou o texto padrão). */
export const regulationOf = (c) => (validSections(c?.regulation) ? c.regulation : CHAMP_REGULATION);
/** Itens da consulta rápida deste campeonato (editados ou o texto padrão). */
export const quickOf = (c) => (validQuick(c?.quick) ? c.quick : CHAMP_QUICK);
/** true quando o regulamento ou a consulta rápida foram alterados em relação ao padrão. */
export const regulationCustom = (c) => validSections(c?.regulation) || validQuick(c?.quick);

/** Texto para edição: 1ª linha de cada bloco = título; uma regra por linha; linha em branco separa os blocos. */
export const regulationText = (sections) => sections.map((s) => [s.title, ...s.items].join('\n')).join('\n\n');
/** Texto para edição da consulta rápida: uma linha por item, "ícone Título: texto". */
export const quickText = (list) => list.map((q) => `${q.icon ? `${q.icon} ` : ''}${q.title}: ${q.text}`).join('\n');

function checkSize(text, what) {
  if (String(text ?? '').length > REG_LIMITS.maxChars) throw new RuleError(`${what} muito longo (máx. ${REG_LIMITS.maxChars} caracteres).`);
}

function checkLine(line, what) {
  if (line.length > REG_LIMITS.maxLine) throw new RuleError(`${what}: linha muito longa (máx. ${REG_LIMITS.maxLine} caracteres): "${line.slice(0, 40)}…"`);
}

/** Lê o texto do regulamento em blocos { title, items }. Lança RuleError se estiver vazio ou grande demais. */
export function parseRegulationText(text) {
  checkSize(text, 'Regulamento');
  const sections = [];
  let cur = null;
  for (const line of cleanLines(text)) {
    if (!line) {
      cur = null;
      continue;
    }
    checkLine(line, 'Regulamento');
    const item = line.replace(/^[-•*]\s*/, '');
    if (!cur) {
      cur = { title: item, items: [] };
      sections.push(cur);
    } else cur.items.push(item);
  }
  if (!sections.length) throw new RuleError('O regulamento não pode ficar vazio. Para voltar ao texto original, use "Restaurar o padrão".');
  if (sections.length > REG_LIMITS.maxSections) throw new RuleError(`Regulamento com blocos demais (máx. ${REG_LIMITS.maxSections}).`);
  return sections;
}

/** Lê a consulta rápida: "⏱ Duração: texto" por linha (o ícone é opcional). */
export function parseQuickText(text) {
  checkSize(text, 'Consulta rápida');
  const list = [];
  for (const line of cleanLines(text)) {
    if (!line) continue;
    checkLine(line, 'Consulta rápida');
    const i = line.indexOf(':');
    if (i <= 0 || !line.slice(i + 1).trim()) throw new RuleError(`Consulta rápida: use "Título: texto" em cada linha ("${line.slice(0, 40)}").`);
    let head = line.slice(0, i).trim();
    let icon = '';
    const m = head.match(/^([^\p{L}\p{N}\s]+)\s+(.+)$/u);
    if (m) [, icon, head] = m;
    list.push({ icon, title: head, text: line.slice(i + 1).trim() });
  }
  if (!list.length) throw new RuleError('A consulta rápida não pode ficar vazia. Para voltar ao texto original, use "Restaurar o padrão".');
  if (list.length > REG_LIMITS.maxQuick) throw new RuleError(`Consulta rápida com itens demais (máx. ${REG_LIMITS.maxQuick}).`);
  return list;
}

/** Grava o regulamento e a consulta rápida editados. Texto igual ao padrão volta a seguir o padrão (null). */
export function setRegulation(c, { regulation, quick }) {
  const reg = parseRegulationText(regulation);
  const q = parseQuickText(quick);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return edit(c, (s) => {
    s.regulation = same(reg, parseRegulationText(regulationText(CHAMP_REGULATION))) ? null : reg;
    s.quick = same(q, parseQuickText(quickText(CHAMP_QUICK))) ? null : q;
    return { message: 'Regulamento atualizado.' };
  });
}

/** Volta o regulamento e a consulta rápida ao texto padrão. */
export function resetRegulation(c) {
  return edit(c, (s) => {
    s.regulation = null;
    s.quick = null;
    return { message: 'Regulamento restaurado para o padrão.' };
  });
}

// ------------------------------------------------------------------ equipes e elencos (RN-160)

export const teamOf = (c, tid) => c.teams.find((t) => t.id === tid) || null;
/** "Time 1".."Time 4": fixo, pela posição do time (t1..t4); não é editável (RN-172). */
export const teamLabel = (t) => `Time ${Number(String(t?.id || '').replace(/\D/g, '')) || '?'}`;

/**
 * Nome escolhido pelo cabeça de chave a partir de um nome antigo (antes do campo próprio): "Time 4 (Acquaforte F.C.)"
 * → "Acquaforte F.C."; "Equipe 2" ou "Time 3" → "" (sem nome); qualquer outro texto é o próprio nome.
 */
export function nickFromName(name) {
  const n = normalizeName(name);
  const m = n.match(/^(?:time|equipe)\s*\d+\s*(?:\((.*)\))?$/i);
  return m ? normalizeName(m[1] || '') : n;
}

/** Nome do time (campo próprio `nick`); times salvos antes do campo têm o nome tirado de `name`. */
export const teamNick = (t) => (t && typeof t.nick === 'string' ? t.nick : nickFromName(t?.name));
/** Nome completo para mensagens e listas: "Time 4 (Acquaforte F.C.)" ou só "Time 4". */
const fullName = (t) => (teamNick(t) ? `${teamLabel(t)} (${teamNick(t)})` : teamLabel(t));
export const teamName = (c, tid) => {
  const t = teamOf(c, tid);
  return t ? fullName(t) : '—';
};
/** As 3 linhas de identificação do time na tela: "Time N", nome do time e cabeça de chave (RN-172). */
export function teamParts(c, tid) {
  const t = teamOf(c, tid);
  return { label: t ? teamLabel(t) : '—', nick: t ? teamNick(t) : '', seed: t?.seed?.name || '' };
}
/** Nome do cabeça de chave do time (para mostrar junto ao time na tabela e nos jogos), ou ''. */
export const teamSeedName = (c, tid) => teamOf(c, tid)?.seed?.name || '';

/** Atleta ligado ao cadastro pelo nome (ignorando acentos e maiúsculas); fora do cadastro fica só com o nome. */
export function athleteRef(name, players = []) {
  const n = normalizeName(String(name ?? '').replace(/^[\s\-–•*·]*(\d+\s*[.)º°-]\s*)?/, ''));
  if (!n) return null;
  const p = players.find((x) => nameKey(x.name) === nameKey(n));
  return p ? { pid: p.id, name: p.name } : { pid: null, name: n };
}

/** Quem pode ser escolhido em cada campo da equipe: cabeça de chave = todos; goleiro = só goleiros; elenco = só linha. */
export const PICK_KINDS = { seed: 'all', goalkeeper: 'gk', roster: 'line' };

/**
 * Atletas do cadastro para escolher na equipe, filtrados pelo texto digitado (ignora acentos e maiúsculas; acha em
 * qualquer parte do nome). Quem começa com o texto vem primeiro; depois, ordem alfabética.
 * @param {'all'|'gk'|'line'} kind  @param {string[]} exclude nomes já escolhidos (não aparecem de novo)
 * @returns {{pid, name, type}[]}
 */
export function athleteOptions(players = [], query = '', { kind = 'all', exclude = [], limit = 0 } = {}) {
  const q = nameKey(query);
  const out = new Set(exclude.filter(Boolean).map(nameKey));
  const list = players
    .filter((p) => kind === 'all' || (kind === 'gk' ? p.type === 'gk' : p.type === 'line'))
    .filter((p) => !out.has(nameKey(p.name)) && (!q || nameKey(p.name).includes(q)))
    .sort((a, b) => (q ? Number(nameKey(b.name).startsWith(q)) - Number(nameKey(a.name).startsWith(q)) : 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map((p) => ({ pid: p.id, name: p.name, type: p.type }));
  return limit ? list.slice(0, limit) : list;
}

const sameAthlete = (a, b) => !!a && !!b && (a.pid && b.pid ? a.pid === b.pid : nameKey(a.name) === nameKey(b.name));

/** Lista de nomes separados por linha, vírgula ou ponto e vírgula (aceita numeração e marcadores). */
export function parseNameList(text, players = []) {
  const out = [];
  for (const piece of String(text ?? '').split(/[\n,;]+/)) {
    const ref = athleteRef(piece, players);
    if (ref && !out.some((x) => sameAthlete(x, ref))) out.push(ref);
  }
  return out;
}

/** Nome do time (opcional; o "Time N" já identifica): até 24 caracteres e sem repetir o de outro time. */
function checkTeamNick(c, tid, nick) {
  const n = normalizeName(nick);
  if (n.length > CHAMP_RULES.maxNameLength) throw new RuleError(`Nome do time muito longo (máx. ${CHAMP_RULES.maxNameLength} caracteres).`);
  if (n && c.teams.some((t) => t.id !== tid && nameKey(teamNick(t)) === nameKey(n))) throw new RuleError(`Já existe um time chamado "${n}".`);
  return n;
}

/** Atletas que aparecem em mais de uma equipe (elenco, cabeça de chave ou goleiro). */
function duplicateWarnings(teams) {
  const seen = [];
  const warn = [];
  for (const t of teams) {
    const people = [t.seed, t.goalkeeper, ...t.roster].filter(Boolean);
    const unique = people.filter((p, i) => people.findIndex((q) => sameAthlete(p, q)) === i);
    for (const p of unique) {
      const other = seen.find((x) => sameAthlete(x.p, p) && x.tid !== t.id);
      if (other) warn.push(`${p.name} aparece em ${other.name} e em ${fullName(t)}.`);
      else seen.push({ p, tid: t.id, name: fullName(t) });
    }
  }
  return warn;
}

/** O atleta é goleiro no cadastro (ligado pelo ID)? Avulso conta como linha. */
const isGoalkeeper = (ref, players = []) => !!ref?.pid && players.some((p) => p.id === ref.pid && p.type === 'gk');

/**
 * Monta a equipe. O cabeça de chave também joga (RN-160): se for goleiro no cadastro, ele É o goleiro titular; se for
 * de linha (ou avulso), entra no topo da linha do elenco. Nunca aparece duas vezes. `notes` recebe avisos.
 */
function buildTeam(id, { nick, seed, goalkeeper, roster }, players = [], notes = []) {
  const label = teamLabel({ id });
  const name = nick ? `${label} (${nick})` : label; // nome completo guardado também (backup, versões antigas)
  const seedGk = isGoalkeeper(seed, players);
  if (seedGk && goalkeeper && !sameAthlete(goalkeeper, seed)) {
    notes.push(`${name}: ${seed.name} é cabeça de chave e goleiro, então fica no gol; ${goalkeeper.name} saiu do gol.`);
  }
  const gk = seedGk ? seed : goalkeeper || null;
  let list = (roster || []).filter((p) => !sameAthlete(p, gk) && !sameAthlete(p, seed));
  if (seed && !seedGk) list = [seed, ...list];
  return { id, name, nick: nick || '', seed: seed || null, goalkeeper: gk, roster: list };
}

/**
 * Como a equipe joga: cabeça de chave na linha ou no gol, atletas de linha e total (sem contar ninguém duas vezes).
 * Corrige equipes salvas antes desta regra (cabeça de chave goleiro guardado na linha).
 * @returns {{ seedRole: 'line'|'gk'|null, goalkeeper, line: object[], total: number }}
 */
export function teamLineup(team, players = []) {
  const seed = team.seed || null;
  const seedGk = !!seed && (sameAthlete(seed, team.goalkeeper) || isGoalkeeper(seed, players));
  const goalkeeper = seedGk ? seed : team.goalkeeper || null;
  let line = (team.roster || []).filter((p) => !sameAthlete(p, goalkeeper) && !sameAthlete(p, seed));
  if (seed && !seedGk) line = [seed, ...line];
  return { seedRole: seed ? (seedGk ? 'gk' : 'line') : null, goalkeeper, line, total: line.length + (goalkeeper ? 1 : 0) };
}

/**
 * Edita um time. `data`: { nick, seed, goalkeeper, roster } em texto (roster: um nome por linha ou vírgula). O "Time N"
 * é fixo; `nick` é o nome escolhido pelo cabeça de chave (opcional). Aceita `name` antigo ("Time 4 (X)" → nick "X").
 * Nomes do cadastro ficam ligados pelo ID (RN-154); os demais ficam só com o nome digitado.
 */
export function setTeam(c, tid, data, players = []) {
  if (!teamOf(c, tid)) throw new RuleError('Time não encontrado.');
  const nick = checkTeamNick(c, tid, data.nick !== undefined ? data.nick : nickFromName(data.name));
  return edit(c, (s) => {
    const i = s.teams.findIndex((t) => t.id === tid);
    const notes = [];
    s.teams[i] = buildTeam(tid, {
      nick,
      seed: athleteRef(data.seed, players),
      goalkeeper: athleteRef(data.goalkeeper, players),
      roster: parseNameList(data.roster, players),
    }, players, notes);
    const warnings = [...notes, ...duplicateWarnings(s.teams)];
    return { message: `${fullName(s.teams[i])} atualizado.`, warnings };
  });
}

const SEED_RE = /^(cabe[cç]a(\s+de\s+chave)?|capit[aã]o|cc)\s*[:=-]\s*/i;
const GK_RE = /^(goleiro|gol|gk)\s*[:=-]\s*/i;
const TEAM_RE = /^(time|equipe)\b\s*[:=-]?\s*/i;
const SEED_MARK = /\s*\((c|cabe[cç]a|capit[aã]o)\)\s*$/i;
const GK_MARK = /\s*\((g|gol|goleiro)\)\s*$/i;

/**
 * Lê as 4 equipes coladas como texto (ex.: do WhatsApp). Cada equipe é um bloco separado por linha em branco
 * (ou começando por "Time"/"Equipe"): 1ª linha = nome; "Cabeça: X" e "Goleiro: X" (ou os nomes marcados com
 * "(c)" e "(gol)"); o resto é o elenco (um por linha ou separado por vírgulas).
 */
export function parseTeamsText(text, players = []) {
  const blocks = [];
  let cur = null;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      cur = null;
      continue;
    }
    if (!cur || (TEAM_RE.test(line) && (cur.rest.length || cur.seed || cur.goalkeeper))) {
      cur = { title: line, seed: null, goalkeeper: null, rest: [] };
      blocks.push(cur);
      continue;
    }
    if (SEED_RE.test(line)) cur.seed = line.replace(SEED_RE, '');
    else if (GK_RE.test(line)) cur.goalkeeper = line.replace(GK_RE, '');
    else {
      for (const piece of line.split(/[,;]+/)) {
        const p = piece.trim();
        if (SEED_MARK.test(p)) {
          cur.seed = p.replace(SEED_MARK, '');
          cur.rest.push(cur.seed);
        } else if (GK_MARK.test(p)) {
          // "Jarbas (Gol)" pode ser o NOME do cadastro (atleta híbrido): aí fica inteiro; senão, "(gol)" é só a marca.
          cur.goalkeeper = athleteRef(p, players)?.pid ? p : p.replace(GK_MARK, '');
        }
        else if (p) cur.rest.push(p);
      }
    }
  }
  if (blocks.length !== CHAMP_RULES.teams) {
    throw new RuleError(`Encontrei ${blocks.length} equipe(s); cole as ${CHAMP_RULES.teams} equipes, separadas por uma linha em branco.`);
  }
  const notes = [];
  const teams = blocks.map((b, i) => {
    // 1ª linha do bloco: "Time 4 (Acquaforte F.C.)", "Time 4", "Time: Azul" ou só o nome → nome do time (o "Time N" é fixo)
    const nick = nickFromName(b.title.includes(':') && TEAM_RE.test(b.title) ? b.title.replace(TEAM_RE, '') : b.title);
    return buildTeam(TEAM_IDS[i], {
      nick,
      seed: athleteRef(b.seed, players),
      goalkeeper: athleteRef(b.goalkeeper, players),
      roster: parseNameList(b.rest.join('\n'), players),
    }, players, notes);
  });
  const keys = teams.map((t) => nameKey(t.nick)).filter(Boolean);
  if (new Set(keys).size !== keys.length) throw new RuleError('Há times com o mesmo nome.');
  for (const t of teams) {
    if (t.nick.length > CHAMP_RULES.maxNameLength) throw new RuleError(`Nome do time "${t.nick}" muito longo (máx. ${CHAMP_RULES.maxNameLength} caracteres).`);
  }
  const warnings = [...notes, ...duplicateWarnings(teams)];
  for (const t of teams) {
    if (!t.seed) warnings.push(`${fullName(t)}: cabeça de chave não informado.`);
    if (!t.goalkeeper) warnings.push(`${fullName(t)}: goleiro titular não informado.`);
  }
  const unknown = teams.flatMap((t) => [t.seed, t.goalkeeper, ...t.roster]).filter((p) => p && !p.pid);
  const names = [...new Set(unknown.map((p) => p.name))];
  if (names.length) warnings.push(`Fora do cadastro (ficam só com o nome): ${names.join(', ')}.`);
  return { teams, warnings };
}

/** Substitui as 4 equipes pelas coladas em texto (placares e lançamentos continuam ligados às posições t1..t4). */
export function applyTeamsText(c, text, players = []) {
  const { teams, warnings } = parseTeamsText(text, players);
  return edit(c, (s) => {
    s.teams = teams;
    return { message: '4 times carregados.', warnings };
  });
}

/** Texto das equipes no mesmo formato aceito por parseTeamsText (para editar e colar de volta). */
export function teamsText(c) {
  return c.teams.map((t) => [
    fullName(t),
    `Cabeça: ${t.seed?.name || ''}`,
    `Goleiro: ${t.goalkeeper?.name || ''}`,
    ...t.roster.filter((p) => !sameAthlete(p, t.seed)).map((p) => p.name),
  ].join('\n')).join('\n\n');
}

// ------------------------------------------------------------------ placares

function checkGoals(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > CHAMP_RULES.maxGoals) throw new RuleError(`Placar inválido: use números inteiros de 0 a ${CHAMP_RULES.maxGoals}.`);
  return n;
}

const played = (m) => m && Number.isInteger(m.homeGoals) && Number.isInteger(m.awayGoals);

// ------------------------------------------------------------------ lances do jogo (RN-173)
//
// Cada lance: { id, side, type, scorer, assist }. `side` é o lado (home = esquerda, away = direita) do TIME DO JOGADOR
// que fez o lance. type 'goal' = gol a favor (conta para o próprio lado; assistência opcional, do mesmo time);
// type 'own' = gol contra (o jogador é do lado `side`, mas o gol conta para o adversário; nunca tem assistência).

const otherSide = (side) => (side === 'home' ? 'away' : 'home');

/** Confere e normaliza um lance. `who` pode vir como texto (nome) ou { pid, name }. */
export function makeEvent({ id, side, type, scorer, assist } = {}, players = []) {
  if (side !== 'home' && side !== 'away') throw new RuleError('Escolha o time do lance.');
  if (type !== 'goal' && type !== 'own') throw new RuleError('Escolha gol ou gol contra.');
  const ref = (who) => (typeof who === 'string' ? athleteRef(who, players) : who?.name ? { pid: who.pid || null, name: normalizeName(who.name) } : null);
  const s = ref(scorer);
  if (!s) throw new RuleError(type === 'own' ? 'Informe quem fez o gol contra.' : 'Informe o autor do gol.');
  const a = type === 'goal' ? ref(assist) : null; // gol contra não tem assistência
  if (a && sameAthlete(a, s)) throw new RuleError('A assistência precisa ser de outro jogador.');
  return { id: id || newId('e'), side, type, scorer: s, assist: a || null };
}

/** Gols que os lances dão a cada lado (gol a favor → próprio lado; gol contra → adversário). */
export function creditedGoals(events = []) {
  const out = { home: 0, away: 0 };
  for (const e of events || []) out[e.type === 'own' ? otherSide(e.side) : e.side]++;
  return out;
}

/** Os lances não podem passar do placar (o placar pode ter gols ainda sem autor lançado). */
function checkEventsFit(events, hg, ag) {
  if (hg === null) return [];
  const list = (events || []).map((e) => makeEvent(e));
  const cr = creditedGoals(list);
  if (cr.home > hg || cr.away > ag) {
    throw new RuleError(`Há mais gols nos lances (${cr.home} x ${cr.away}) do que no placar (${hg} x ${ag}). Ajuste o placar ou tire um lance.`);
  }
  return list;
}

/**
 * Placar automático (RN-174): grava os lances de um jogo (g1…g6, sf1, sf2 ou final) e o placar passa a ser
 * exatamente o que os lances dão (gol a favor → próprio lado; gol contra → adversário). Sem lance = 0 x 0.
 */
export function setMatchEvents(c, matchId, events = []) {
  const list = (events || []).map((e) => makeEvent(e));
  const cr = creditedGoals(list);
  if (matchId === 'final') return setFinalScore(c, cr.home, cr.away, list);
  if (matchId === 'sf1' || matchId === 'sf2') return setSemifinalScore(c, matchId, cr.home, cr.away, list);
  return setGroupScore(c, matchId, cr.home, cr.away, list);
}

/** Inverte os lados dos lances (quando os lados do jogo são invertidos). */
const flipEvents = (events) => (events || []).map((e) => ({ ...e, side: otherSide(e.side) }));

/**
 * Resumo dos lances de um jogo, por lado (cada lance aparece embaixo do time do jogador): gol a favor
 * "Autor (Assistência)" e gol contra "Autor (contra)".
 * @returns {{ home: {id, type, text}[], away: {id, type, text}[] }}
 */
export function matchSummary(m) {
  const out = { home: [], away: [] };
  for (const e of m?.events || []) {
    const text = e.type === 'own' ? `${e.scorer.name} (contra)` : e.assist ? `${e.scorer.name} (${e.assist.name})` : e.scorer.name;
    out[e.side].push({ id: e.id, type: e.type, text });
  }
  return out;
}

/** Lança, corrige ou apaga (null, null) o placar de uma partida da fase de grupos (RN-161), com os lances (RN-173). */
export function setGroupScore(c, matchId, homeGoals, awayGoals, events) {
  const hg = checkGoals(homeGoals);
  const ag = checkGoals(awayGoals);
  if ((hg === null) !== (ag === null)) throw new RuleError('Informe os gols das duas equipes (ou apague o placar inteiro).');
  const pos = c.group.findIndex((m) => m.id === matchId);
  if (pos < 0) throw new RuleError('Partida não encontrada.');
  if (hg !== null && pos >= 2 && !firstRoundDone(c)) {
    throw new RuleError('Lance antes os 2 jogos da 1ª rodada: os jogos seguintes dependem deles (perdedores x perdedores e vencedores x vencedores).');
  }
  const evs = checkEventsFit(events === undefined ? c.group[pos].events : events, hg, ag);
  return edit(c, (s) => {
    const m = s.group.find((x) => x.id === matchId);
    m.homeGoals = hg;
    m.awayGoals = ag;
    m.events = evs;
    const who = `${teamName(s, m.home)} x ${teamName(s, m.away)}`;
    const arranged = pos < 2 && arrangeAfterFirstRound(s);
    const msg = hg === null ? `Placar apagado: ${who}.` : `Placar lançado: ${teamName(s, m.home)} ${hg} x ${ag} ${teamName(s, m.away)}.`;
    return { message: arranged ? `${msg} 2ª rodada montada: ${arranged}.` : msg };
  });
}

// ------------------------------------------------------------------ dinâmica do sorteio (RN-170)

/** Os 2 primeiros jogos da ordem formam uma 1ª rodada de verdade (as 4 equipes, cada uma uma vez)? */
const isRealFirstRound = (c) => new Set([c.group[0].home, c.group[0].away, c.group[1].home, c.group[1].away]).size === 4;
/** 1ª rodada completa: a partir daí os jogos seguintes estão definidos. Ordem manual que não forma rodada = sem dinâmica. */
const firstRoundDone = (c) => !isRealFirstRound(c) || (played(c.group[0]) && played(c.group[1]));

/**
 * Vencedor e perdedor de um jogo da 1ª rodada SÓ PARA MONTAR A 2ª RODADA (RN-170). No empate, o time da esquerda conta
 * como perdedor e o da direita como vencedor. Pontos, vitórias, empates, derrotas e gols não mudam (vêm do placar).
 */
function bracketSides(m) {
  if (m.homeGoals > m.awayGoals) return { winner: m.home, loser: m.away, draw: false };
  return { winner: m.away, loser: m.home, draw: m.homeGoals === m.awayGoals };
}

/**
 * Confrontos depois da 1ª rodada (jogos 1 e 2 da ordem): 3º = Perdedor 1 x Perdedor 2; 4º = Vencedor 1 x Vencedor 2;
 * 5º = Vencedor 1 x Perdedor 2; 6º = Perdedor 1 x Vencedor 2 (sempre "do 1º jogo" à esquerda). Null até os dois
 * jogos da 1ª rodada terem placar.
 * @returns {{ w1, l1, w2, l2, draws: string[], pairs: [string, string][] } | null}
 */
export function bracketPlan(c) {
  if (!isRealFirstRound(c) || !played(c.group[0]) || !played(c.group[1])) return null;
  const a = bracketSides(c.group[0]);
  const b = bracketSides(c.group[1]);
  return {
    w1: a.winner, l1: a.loser, w2: b.winner, l2: b.loser,
    draws: [a.draw && c.group[0].id, b.draw && c.group[1].id].filter(Boolean),
    pairs: [[a.loser, b.loser], [a.winner, b.winner], [a.winner, b.loser], [a.loser, b.winner]],
  };
}

/** Os jogos 3 a 6 ainda dependem do resultado da 1ª rodada (mostrar Vencedor/Perdedor no lugar dos nomes). */
export const bracketWaiting = (c) => isRealFirstRound(c) && !(played(c.group[0]) && played(c.group[1]));

/** Rótulos dos jogos 3 a 6 enquanto a 1ª rodada não termina. */
export const BRACKET_LABELS = [
  ['Perdedor do 1º jogo', 'Perdedor do 2º jogo'],
  ['Vencedor do 1º jogo', 'Vencedor do 2º jogo'],
  ['Vencedor do 1º jogo', 'Perdedor do 2º jogo'],
  ['Perdedor do 1º jogo', 'Vencedor do 2º jogo'],
];

/**
 * Põe os jogos 3 a 6 na ordem e nos lados da dinâmica (muta `s`). Só mexe se nenhum deles tiver placar (depois disso,
 * vale o que o administrador ajustar à mão). Devolve o texto dos jogos montados, ou '' se nada mudou.
 */
function arrangeAfterFirstRound(s) {
  const plan = bracketPlan(s);
  if (!plan || s.group.slice(2).some(played)) return '';
  const rest = s.group.slice(2);
  const next = plan.pairs.map(([home, away]) => {
    const m = rest.find((x) => (x.home === home && x.away === away) || (x.home === away && x.away === home));
    m.home = home;
    m.away = away;
    return m;
  });
  s.group = [s.group[0], s.group[1], ...next];
  renumberRounds(s);
  return `${teamName(s, next[0].home)} x ${teamName(s, next[0].away)} (perdedores) e ${teamName(s, next[1].home)} x ${teamName(s, next[1].away)} (vencedores)`;
}

/**
 * 1ª rodada pela ordem do sorteio (RN-170): `order` = [esquerda do 1º jogo, direita do 1º, esquerda do 2º, direita do 2º].
 * Só antes de qualquer placar da fase de grupos. Os outros 4 confrontos ficam à espera do resultado da 1ª rodada.
 */
export function setFirstRound(c, order) {
  const ids = c.teams.map((t) => t.id);
  if (!Array.isArray(order) || order.length !== 4 || new Set(order).size !== 4 || !order.every((t) => ids.includes(t))) {
    throw new RuleError('Escolha as 4 equipes, cada uma uma vez: esquerda e direita do 1º jogo, depois do 2º.');
  }
  if (c.group.some(played)) throw new RuleError('A 1ª rodada só pode ser definida antes do primeiro placar. Apague os placares para refazer.');
  return edit(c, (s) => {
    const pick = (home, away) => {
      const m = s.group.find((x) => (x.home === home && x.away === away) || (x.home === away && x.away === home));
      m.home = home;
      m.away = away;
      return m;
    };
    const first = [pick(order[0], order[1]), pick(order[2], order[3])];
    s.group = [...first, ...s.group.filter((m) => !first.includes(m))];
    renumberRounds(s);
    return { message: `1ª rodada: ${teamName(s, order[0])} x ${teamName(s, order[1])} e ${teamName(s, order[2])} x ${teamName(s, order[3])}.` };
  });
}

// ------------------------------------------------------------------ ordem dos jogos (RN-169)

/** Renumera as rodadas pela posição na ordem de jogo: jogos 1–2 = 1ª rodada, 3–4 = 2ª, 5–6 = 3ª. */
function renumberRounds(s) {
  s.group.forEach((m, i) => {
    m.round = Math.floor(i / 2) + 1;
  });
}

/**
 * Sobe (delta −1) ou desce (+1) um jogo da fase de grupos na ordem de jogo. Os confrontos continuam os 6 do turno
 * único; só muda a ordem em que são jogados (pode ser qualquer uma, inclusive a escolhida por sorteio).
 */
export function moveGroupMatch(c, matchId, delta) {
  const i = c.group.findIndex((m) => m.id === matchId);
  if (i < 0) throw new RuleError('Partida não encontrada.');
  const j = i + Number(delta);
  if (!Number.isInteger(j) || j < 0 || j >= c.group.length) throw new RuleError(j < 0 ? 'Este já é o 1º jogo.' : 'Este já é o último jogo.');
  return edit(c, (s) => {
    [s.group[i], s.group[j]] = [s.group[j], s.group[i]];
    renumberRounds(s);
    const m = s.group[j];
    return { message: `${teamName(s, m.home)} x ${teamName(s, m.away)} agora é o ${j + 1}º jogo.` };
  });
}

/** Inverte os lados (esquerda ↔ direita) de um jogo; o placar já lançado acompanha as equipes (classificação igual). */
export function swapGroupSides(c, matchId) {
  if (!c.group.some((m) => m.id === matchId)) throw new RuleError('Partida não encontrada.');
  return edit(c, (s) => {
    const m = s.group.find((x) => x.id === matchId);
    [m.home, m.away] = [m.away, m.home];
    [m.homeGoals, m.awayGoals] = [m.awayGoals, m.homeGoals];
    m.events = flipEvents(m.events); // cada lance continua com o time do jogador
    return { message: `Lados invertidos: ${teamName(s, m.home)} x ${teamName(s, m.away)}.` };
  });
}

// ------------------------------------------------------------------ classificação e desempate (RN-161, RN-162)

function teamStatsOf(c) {
  const st = Object.fromEntries(c.teams.map((t) => [t.id, { tid: t.id, played: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0, gd: 0, points: 0 }]));
  for (const m of c.group) {
    if (!played(m)) continue;
    const add = (tid, f, a) => {
      const x = st[tid];
      x.played++;
      x.gf += f;
      x.ga += a;
      x.gd = x.gf - x.ga;
      if (f > a) {
        x.wins++;
        x.points += CHAMP_RULES.points.win;
      } else if (f === a) {
        x.draws++;
        x.points += CHAMP_RULES.points.draw;
      } else {
        x.losses++;
        x.points += CHAMP_RULES.points.loss;
      }
    };
    add(m.home, m.homeGoals, m.awayGoals);
    add(m.away, m.awayGoals, m.homeGoals);
  }
  return st;
}

/** Chave do grupo empatado (ids em ordem), usada para guardar o resultado do sorteio. */
export const tieKey = (tids) => [...tids].sort().join('|');

/** Separa `tids` em grupos pelo valor de `fn` (maior primeiro). */
function groupDesc(tids, fn) {
  const vals = [...new Set(tids.map(fn))].sort((a, b) => b - a);
  return vals.map((v) => tids.filter((t) => fn(t) === v));
}

/** Pontos de cada equipe só nos jogos entre as equipes de `tids` (confronto direto). */
function headToHeadPoints(c, tids) {
  const set = new Set(tids);
  const pts = Object.fromEntries(tids.map((t) => [t, 0]));
  for (const m of c.group) {
    if (!played(m) || !set.has(m.home) || !set.has(m.away)) continue;
    if (m.homeGoals > m.awayGoals) pts[m.home] += CHAMP_RULES.points.win;
    else if (m.homeGoals < m.awayGoals) pts[m.away] += CHAMP_RULES.points.win;
    else {
      pts[m.home] += CHAMP_RULES.points.draw;
      pts[m.away] += CHAMP_RULES.points.draw;
    }
  }
  return pts;
}

/**
 * Ordena equipes empatadas em pontos pelos critérios, nesta ordem (RN-162): vitórias, saldo, gols pró,
 * confronto direto (só quando sobram 2 equipes; 3 ou mais empatadas em tudo vão direto para o sorteio)
 * e sorteio registrado. Devolve blocos: bloco com mais de uma equipe = empate ainda sem decisão.
 */
function orderTied(c, st, tids, notes, pending, step = 0) {
  if (tids.length === 1) return [tids];
  const global = [['wins', 'vitórias'], ['gd', 'saldo de gols'], ['gf', 'gols pró']];
  for (let i = step; i < global.length; i++) {
    const [k, label] = global[i];
    const groups = groupDesc(tids, (t) => st[t][k]);
    if (groups.length > 1) {
      notes.push({ teams: tids, criterion: label });
      return groups.flatMap((g) => orderTied(c, st, g, notes, pending, i + 1));
    }
  }
  return headToHead(c, tids, notes, pending);
}

/**
 * Confronto direto só entre 2 equipes (o jogo entre elas). Com 3 ou mais empatadas em tudo, vai direto para o
 * sorteio (decisão do dono, 2026-12-11: mais simples de explicar numa pelada).
 */
function headToHead(c, tids, notes, pending) {
  if (tids.length === 1) return [tids];
  if (tids.length === 2) {
    const pts = headToHeadPoints(c, tids);
    const groups = groupDesc(tids, (t) => pts[t]);
    if (groups.length > 1) {
      notes.push({ teams: tids, criterion: 'confronto direto' });
      return groups;
    }
  }
  const lots = c.tieBreak?.[tieKey(tids)];
  if (lots && Array.isArray(lots.order) && lots.order.length === tids.length && tids.every((t) => lots.order.includes(t))) {
    notes.push({ teams: tids, criterion: 'sorteio' });
    return lots.order.map((t) => [t]);
  }
  pending.push(tids);
  return [tids];
}

/**
 * Classificação da fase de grupos (RN-161, RN-162).
 * @returns {{ rows, complete, playedCount, pendingDraws: string[][], notes, resolved }}
 *   rows: { tid, name, position, tied, played, wins, draws, losses, gf, ga, gd, points }
 *   resolved: fase completa e sem empate pendente (as semifinais já podem ser definidas).
 */
export function standings(c) {
  const st = teamStatsOf(c);
  const notes = [];
  const pending = [];
  const byPoints = groupDesc(c.teams.map((t) => t.id), (t) => st[t].points);
  const blocks = byPoints.flatMap((g) => orderTied(c, st, g, notes, pending));
  const rows = [];
  for (const block of blocks) {
    const position = rows.length + 1;
    for (const tid of block) rows.push({ ...st[tid], name: teamName(c, tid), position, tied: block.length > 1 });
  }
  const playedCount = c.group.filter(played).length;
  const complete = playedCount === c.group.length;
  return { rows, complete, playedCount, pendingDraws: pending, notes, resolved: complete && !pending.length };
}

/** Frases de explicação do desempate ("Equipe A à frente de Equipe B por saldo de gols"). */
export function tiebreakNotes(c, notes) {
  return notes.map((n) => `${n.teams.map((t) => teamName(c, t)).join(', ')}: desempate por ${n.criterion}.`);
}

/**
 * Registra o resultado do sorteio de um empate que os critérios 1 a 4 não resolveram (RN-162, critério 5).
 * `order`: ids das equipes empatadas, da melhor para a pior. `method`: 'app' (sorteado no app) ou 'manual'.
 */
export function setTieDraw(c, order, method = 'manual') {
  const st = standings(c);
  if (!st.complete) throw new RuleError('O sorteio só vale com todas as partidas da fase de grupos lançadas.');
  const tids = [...new Set(order)];
  const key = tieKey(tids);
  const target = st.pendingDraws.find((g) => tieKey(g) === key) || (c.tieBreak?.[key] ? tids : null);
  if (!target || tids.length !== order.length) throw new RuleError('Essas equipes não estão empatadas a ponto de precisar de sorteio.');
  return edit(c, (s) => {
    s.tieBreak = { ...(s.tieBreak || {}), [key]: { order: tids, method: method === 'app' ? 'app' : 'manual', at: nowIso() } };
    return { message: `Sorteio registrado: ${tids.map((t, i) => `${i + 1}º ${teamName(s, t)}`).join(', ')}.` };
  });
}

/** Sorteia no app a ordem de um empate pendente (aleatoriedade via createRng, para testes reprodutíveis). */
export function drawTie(c, tids, rng) {
  const order = [...tids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return setTieDraw(c, order, 'app');
}

export function clearTieDraw(c, key) {
  if (!c.tieBreak?.[key]) throw new RuleError('Não há sorteio registrado para esse empate.');
  return edit(c, (s) => {
    delete s.tieBreak[key];
    return { message: 'Sorteio apagado. O empate volta a ficar pendente.' };
  });
}

// ------------------------------------------------------------------ semifinais (RN-163, RN-164)

/** Escolha do 1º colocado geral: jogar a 1ª (1) ou a 2ª (2) partida das semifinais; null = ainda não escolheu. */
export function setLeaderSlot(c, slot) {
  const v = slot === null || slot === '' ? null : Number(slot);
  if (v !== null && v !== 1 && v !== 2) throw new RuleError('Escolha a 1ª ou a 2ª partida.');
  const st = standings(c);
  if (v !== null && !st.resolved) throw new RuleError('A escolha é do 1º colocado: termine a fase de grupos (e o sorteio, se houver) antes.');
  return edit(c, (s) => {
    s.leaderSlot = v;
    // A escolha fica presa a quem a fez: se a classificação mudar e o 1º for outro, ela deixa de valer.
    s.leaderTid = v ? st.rows[0].tid : null;
    return { message: v ? `${teamName(s, st.rows[0].tid)} joga a ${v}ª partida das semifinais.` : 'Escolha da ordem das semifinais apagada.' };
  });
}

function scoreOf(stored, home, away) {
  const stale = played(stored) && (stored.home !== home || stored.away !== away);
  const ok = played(stored) && !stale;
  return { homeGoals: ok ? stored.homeGoals : null, awayGoals: ok ? stored.awayGoals : null, played: ok, stale, events: ok ? stored.events || [] : [] };
}

/**
 * Semifinais: SF1 = 1º x 4º, SF2 = 2º x 3º (o mais bem classificado como mandante). Empate no tempo normal →
 * avança o mais bem classificado. Placar lançado com outras equipes (a classificação mudou depois) fica `stale`
 * e não vale até ser relançado.
 */
export function semifinals(c) {
  const st = standings(c);
  if (!st.resolved) {
    const reason = !st.complete
      ? `Faltam ${c.group.length - st.playedCount} partida(s) da fase de grupos.`
      : 'Há empate na classificação que precisa ser decidido por sorteio.';
    return { ready: false, reason, leaderSlot: c.leaderSlot ?? null, matches: [] };
  }
  const pos = (n) => st.rows[n - 1].tid;
  const defs = [
    { id: 'sf1', label: '1º x 4º', home: pos(1), away: pos(4), homePos: 1, awayPos: 4 },
    { id: 'sf2', label: '2º x 3º', home: pos(2), away: pos(3), homePos: 2, awayPos: 3 },
  ];
  const slot = c.leaderSlot && (!c.leaderTid || c.leaderTid === pos(1)) ? c.leaderSlot : null;
  const matches = defs.map((d) => {
    const sc = scoreOf(c.knockout[d.id], d.home, d.away);
    let winner = null;
    let decidedBy = null;
    if (sc.played) {
      if (sc.homeGoals !== sc.awayGoals) {
        winner = sc.homeGoals > sc.awayGoals ? d.home : d.away;
        decidedBy = 'placar';
      } else {
        winner = d.home; // empate: avança o de melhor campanha (1º ou 2º)
        decidedBy = 'vantagem';
      }
    }
    const order = slot ? (d.id === 'sf1' ? slot : 3 - slot) : null;
    return { ...d, ...sc, order, winner, loser: winner ? (winner === d.home ? d.away : d.home) : null, decidedBy };
  });
  if (slot) matches.sort((a, b) => a.order - b.order);
  return { ready: true, reason: '', leaderSlot: slot, leader: pos(1), matches };
}

/** Texto do que decidiu uma semifinal. */
export function semifinalNote(c, m) {
  if (!m.played) return '';
  if (m.decidedBy === 'vantagem') return `Empate: avança ${teamName(c, m.winner)}, ${m.homePos}º colocado na fase de grupos.`;
  return `${teamName(c, m.winner)} venceu e vai à final.`;
}

export function setSemifinalScore(c, id, homeGoals, awayGoals, events) {
  if (id !== 'sf1' && id !== 'sf2') throw new RuleError('Semifinal não encontrada.');
  const sf = semifinals(c);
  if (!sf.ready) throw new RuleError(`As semifinais ainda não estão definidas. ${sf.reason}`);
  const m = sf.matches.find((x) => x.id === id);
  const hg = checkGoals(homeGoals);
  const ag = checkGoals(awayGoals);
  if ((hg === null) !== (ag === null)) throw new RuleError('Informe os gols das duas equipes (ou apague o placar inteiro).');
  const evs = checkEventsFit(events === undefined ? m.events : events, hg, ag);
  return edit(c, (s) => {
    s.knockout[id] = { home: m.home, away: m.away, homeGoals: hg, awayGoals: ag, events: evs };
    if (hg === null) return { message: `Placar da semifinal ${m.label} apagado.` };
    const res = semifinals(s).matches.find((x) => x.id === id);
    return { message: `Semifinal: ${teamName(s, m.home)} ${hg} x ${ag} ${teamName(s, m.away)}. ${semifinalNote(s, res)}` };
  });
}

// ------------------------------------------------------------------ final e pênaltis (RN-165)

/**
 * Situação da disputa de pênaltis. `pen`: { first: 'home'|'away', kicks: [{ side, scored }] }.
 * 3 cobranças para cada lado (acaba antes se um lado não puder mais alcançar o outro); empate depois disso →
 * cobranças alternadas, decididas quando, com o mesmo número de cobranças, um lado converte e o outro não.
 */
export function penaltyStatus(pen) {
  const first = pen?.first === 'away' ? 'away' : 'home';
  const second = first === 'home' ? 'away' : 'home';
  const kicks = Array.isArray(pen?.kicks) ? pen.kicks : [];
  const taken = { home: 0, away: 0 };
  const goals = { home: 0, away: 0 };
  let winner = null;
  const N = CHAMP_RULES.initialPenalties;
  for (const k of kicks) {
    taken[k.side]++;
    if (k.scored) goals[k.side]++;
    winner = decide();
    if (winner) break;
  }
  function decide() {
    if (taken.home <= N && taken.away <= N) {
      const left = { home: N - taken.home, away: N - taken.away };
      if (goals.home > goals.away + left.away) return 'home';
      if (goals.away > goals.home + left.home) return 'away';
      return null;
    }
    // alternadas: só decide com o mesmo número de cobranças
    if (taken.home === taken.away && goals.home !== goals.away) return goals.home > goals.away ? 'home' : 'away';
    return null;
  }
  const next = winner ? null : taken[first] <= taken[second] ? first : second;
  const sudden = taken.home > N || taken.away > N || (taken.home === N && taken.away === N && !winner);
  return { first, kicks: kicks.slice(), taken, goals, next, decided: !!winner, winner, phase: sudden ? 'alternadas' : 'iniciais' };
}

/**
 * A final: vencedores das semifinais (o da semifinal 1º x 4º como mandante). Empate no tempo normal → pênaltis.
 * @returns {{ ready, reason, home, away, played, stale, homeGoals, awayGoals, needsPenalties, penalties, champion, runnerUp, decidedBy }}
 */
export function finalMatch(c) {
  const sf = semifinals(c);
  const byId = Object.fromEntries(sf.matches.map((m) => [m.id, m]));
  if (!sf.ready || !byId.sf1?.winner || !byId.sf2?.winner) {
    return { ready: false, reason: sf.ready ? 'Aguardando os placares das semifinais.' : sf.reason, played: false, champion: null, runnerUp: null };
  }
  const home = byId.sf1.winner;
  const away = byId.sf2.winner;
  const stored = c.knockout.final;
  const sc = scoreOf(stored, home, away);
  const needsPenalties = sc.played && sc.homeGoals === sc.awayGoals;
  const penalties = needsPenalties ? penaltyStatus(stored.penalties) : null;
  let champion = null;
  let decidedBy = null;
  if (sc.played && !needsPenalties) {
    champion = sc.homeGoals > sc.awayGoals ? home : away;
    decidedBy = 'placar';
  } else if (penalties?.decided) {
    champion = penalties.winner === 'home' ? home : away;
    decidedBy = 'pênaltis';
  }
  return {
    ready: true, reason: '', home, away, ...sc, needsPenalties, penalties,
    champion, runnerUp: champion ? (champion === home ? away : home) : null, decidedBy,
  };
}

export function setFinalScore(c, homeGoals, awayGoals, events) {
  const f = finalMatch(c);
  if (!f.ready) throw new RuleError(`A final ainda não está definida. ${f.reason}`);
  const hg = checkGoals(homeGoals);
  const ag = checkGoals(awayGoals);
  if ((hg === null) !== (ag === null)) throw new RuleError('Informe os gols das duas equipes (ou apague o placar inteiro).');
  const evs = checkEventsFit(events === undefined ? f.events : events, hg, ag);
  return edit(c, (s) => {
    const prev = s.knockout.final;
    const keepPens = hg !== null && hg === ag && prev.home === f.home && prev.away === f.away && prev.homeGoals === prev.awayGoals && played(prev);
    s.knockout.final = {
      home: f.home, away: f.away, homeGoals: hg, awayGoals: ag, events: evs,
      penalties: keepPens ? prev.penalties : { first: prev.penalties?.first === 'away' ? 'away' : 'home', kicks: [] },
    };
    if (hg === null) return { message: 'Placar da final apagado.' };
    if (hg === ag) return { message: `Final empatada em ${hg} x ${ag}: decisão por pênaltis.` };
    return { message: `${teamName(s, hg > ag ? f.home : f.away)} é campeã!` };
  });
}

function penaltyEdit(c, fn) {
  const f = finalMatch(c);
  if (!f.needsPenalties) throw new RuleError('Os pênaltis só acontecem com a final empatada no tempo normal.');
  return edit(c, (s) => fn(s, s.knockout.final.penalties || (s.knockout.final.penalties = { first: 'home', kicks: [] }), f));
}

/** Quem cobra primeiro (só antes da primeira cobrança). */
export function setPenaltyFirst(c, side) {
  if (side !== 'home' && side !== 'away') throw new RuleError('Escolha a equipe que cobra primeiro.');
  return penaltyEdit(c, (s, pen, f) => {
    if (pen.kicks.length) throw new RuleError('As cobranças já começaram: desfaça-as para trocar quem cobra primeiro.');
    pen.first = side;
    return { message: `${teamName(s, side === 'home' ? f.home : f.away)} cobra primeiro.` };
  });
}

/** Registra a próxima cobrança (de quem é a vez): convertida ou perdida. */
export function addPenaltyKick(c, scored) {
  return penaltyEdit(c, (s, pen, f) => {
    const st = penaltyStatus(pen);
    if (st.decided) throw new RuleError('A disputa de pênaltis já terminou.');
    pen.kicks.push({ side: st.next, scored: !!scored });
    const after = penaltyStatus(pen);
    const who = teamName(s, st.next === 'home' ? f.home : f.away);
    const champ = after.decided ? ` ${teamName(s, after.winner === 'home' ? f.home : f.away)} é campeã nos pênaltis (${after.goals.home} x ${after.goals.away})!` : '';
    return { message: `${who}: ${scored ? 'converteu' : 'perdeu'}.${champ}` };
  });
}

export function undoPenaltyKick(c) {
  return penaltyEdit(c, (s, pen) => {
    if (!pen.kicks.length) throw new RuleError('Nenhuma cobrança para desfazer.');
    pen.kicks.pop();
    return { message: 'Última cobrança desfeita.' };
  });
}

/** Campeão e vice (null enquanto a final não terminou). */
export function podium(c) {
  const f = finalMatch(c);
  return { champion: f.champion || null, runnerUp: f.runnerUp || null, decidedBy: f.decidedBy || null };
}

// ------------------------------------------------------------------ goleiro menos vazado (RN-166)

/** Todas as partidas com placar válido: fase de grupos, semifinais e final (tempo normal). */
export function playedMatches(c) {
  const out = c.group.filter(played).map((m) => ({ ...m, stage: 'Fase de grupos' }));
  for (const m of semifinals(c).matches) if (m.played) out.push({ ...m, stage: 'Semifinal' });
  const f = finalMatch(c);
  if (f.ready && f.played) out.push({ id: 'final', home: f.home, away: f.away, homeGoals: f.homeGoals, awayGoals: f.awayGoals, events: f.events, stage: 'Final' });
  return out;
}

/** Todos os lances dos jogos com placar, com o id do time do jogador (para artilharia e assistências). */
function allEvents(c) {
  return playedMatches(c).flatMap((m) => (m.events || []).map((e) => ({ ...e, tid: e.side === 'home' ? m.home : m.away, match: m })));
}

/** Jogos com gols ainda sem autor lançado (o placar tem mais gols do que os lances). */
export function goalsWithoutAuthor(c) {
  return playedMatches(c).map((m) => {
    const cr = creditedGoals(m.events);
    return { match: m, home: m.homeGoals - cr.home, away: m.awayGoals - cr.away };
  }).filter((x) => x.home > 0 || x.away > 0)
    .map((x) => `${teamName(c, x.match.home)} ${x.match.homeGoals} x ${x.match.awayGoals} ${teamName(c, x.match.away)}: ${x.home + x.away} gol(s) sem autor lançado.`);
}

/**
 * Ranking automático do goleiro menos vazado: gols sofridos pela equipe do goleiro titular nos placares lançados
 * (tempo normal; pênaltis não contam). Ordem: menos gols sofridos; empate → mais jogos disputados; persistindo,
 * mesma colocação. Equipe sem jogo ainda não entra.
 */
export function goalkeeperRanking(c) {
  const acc = Object.fromEntries(c.teams.map((t) => [t.id, { conceded: 0, games: 0 }]));
  for (const m of playedMatches(c)) {
    acc[m.home].conceded += m.awayGoals;
    acc[m.home].games++;
    acc[m.away].conceded += m.homeGoals;
    acc[m.away].games++;
  }
  const rows = c.teams
    .filter((t) => acc[t.id].games > 0)
    .map((t) => ({
      tid: t.id, team: fullName(t), goalkeeper: t.goalkeeper, name: t.goalkeeper?.name || `Goleiro do ${fullName(t)} (não informado)`,
      conceded: acc[t.id].conceded, games: acc[t.id].games, average: Math.round((acc[t.id].conceded / acc[t.id].games) * 100) / 100,
    }))
    .sort((a, b) => a.conceded - b.conceded || b.games - a.games || a.name.localeCompare(b.name, 'pt-BR'));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.position = prev && prev.conceded === r.conceded && prev.games === r.games ? prev.position : i + 1;
  });
  return rows;
}

// ------------------------------------------------------------------ artilharia (RN-167)

/**
 * Lança gols (manual) para um atleta de uma equipe. `who`: { pid?, name } ou texto. `delta` pode ser negativo
 * (correção); chegando a 0, o atleta sai da lista. Sem assistências.
 */
export function addGoals(c, tid, who, delta = 1, players = []) {
  if (!teamOf(c, tid)) throw new RuleError('Escolha o time do atleta.');
  const ref = typeof who === 'string' ? athleteRef(who, players) : who?.name ? { pid: who.pid || null, name: normalizeName(who.name) } : null;
  if (!ref) throw new RuleError('Informe o atleta que fez o gol.');
  const d = Number(delta);
  if (!Number.isInteger(d) || d === 0 || Math.abs(d) > CHAMP_RULES.maxGoals) throw new RuleError('Quantidade de gols inválida.');
  return edit(c, (s) => {
    s.scorers = s.scorers || [];
    let e = s.scorers.find((x) => x.tid === tid && sameAthlete(x, ref));
    if (!e) {
      if (d < 0) throw new RuleError(`${ref.name} não tem gols lançados.`);
      e = { id: newId('g'), pid: ref.pid, name: ref.name, tid, goals: 0 };
      s.scorers.push(e);
    }
    if (e.goals + d < 0) throw new RuleError(`${e.name} tem só ${e.goals} gol(s) lançado(s).`);
    e.goals += d;
    if (e.goals === 0) s.scorers = s.scorers.filter((x) => x !== e);
    const total = e.goals;
    return { message: d > 0 ? `⚽ ${ref.name} (${teamName(s, tid)}): ${total} gol(s).` : `Gol retirado de ${ref.name}: agora ${total}.`, warnings: scorerWarnings(s) };
  });
}

export function removeScorer(c, id) {
  if (!(c.scorers || []).some((x) => x.id === id)) throw new RuleError('Lançamento não encontrado.');
  return edit(c, (s) => {
    const e = s.scorers.find((x) => x.id === id);
    s.scorers = s.scorers.filter((x) => x.id !== id);
    return { message: `${e.name} retirado da artilharia.` };
  });
}

/** Soma por atleta+time e ordena (mais primeiro; empate na mesma colocação, ordem alfabética só para exibir). */
function rankAthletes(c, entries, key) {
  const rows = [];
  for (const e of entries) {
    let r = rows.find((x) => x.tid === e.tid && sameAthlete(x, e));
    if (!r) {
      r = { id: e.id || `a:${e.tid}:${e.pid || nameKey(e.name)}`, pid: e.pid || null, name: e.name, tid: e.tid, team: teamName(c, e.tid), [key]: 0 };
      rows.push(r);
    }
    r[key] += e.n;
  }
  const out = rows.filter((r) => r[key] > 0).sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'pt-BR'));
  out.forEach((r, i) => {
    r.position = i && out[i - 1][key] === r[key] ? out[i - 1].position : i + 1;
  });
  return out;
}

/**
 * Artilharia AUTOMÁTICA (RN-173): soma os gols a favor lançados nos jogos (gol contra não conta). Lançamentos manuais
 * feitos antes desta regra (c.scorers) continuam somando, para não perder nada.
 */
export function scorerRanking(c) {
  const fromGames = allEvents(c).filter((e) => e.type === 'goal').map((e) => ({ ...e.scorer, tid: e.tid, n: 1 }));
  const manual = (c.scorers || []).map((x) => ({ id: x.id, pid: x.pid, name: x.name, tid: x.tid, n: x.goals }));
  return rankAthletes(c, [...fromGames, ...manual], 'goals');
}

/** Assistências lançadas nos jogos, por atleta (RN-173). */
export function assistRanking(c) {
  return rankAthletes(c, allEvents(c).filter((e) => e.type === 'goal' && e.assist).map((e) => ({ ...e.assist, tid: e.tid, n: 1 })), 'assists');
}

/** Menção honrosa: o(s) maior(es) assistente(s) do campeonato (empate: todos os da 1ª colocação). */
export function honorableMention(c) {
  return assistRanking(c).filter((r) => r.position === 1);
}

/** Avisos: gols lançados para uma equipe acima do total de gols dela nos placares. */
export function scorerWarnings(c) {
  const scored = Object.fromEntries(c.teams.map((t) => [t.id, 0]));
  for (const m of playedMatches(c)) {
    scored[m.home] += m.homeGoals;
    scored[m.away] += m.awayGoals;
  }
  const out = [];
  for (const t of c.teams) {
    const launched = (c.scorers || []).filter((x) => x.tid === t.id).reduce((a, x) => a + x.goals, 0);
    if (launched > scored[t.id]) out.push(`${fullName(t)}: ${launched} gol(s) lançado(s) na artilharia, mas ${scored[t.id]} nos placares.`);
  }
  return out;
}

// ------------------------------------------------------------------ destaque (RN-168)

/** Destaque eleito pelos cabeças de chave (manual): atleta, equipe, votos e observações. `data` null apaga. */
export function setHighlight(c, data, players = []) {
  if (data === null) {
    return edit(c, (s) => {
      s.highlight = null;
      return { message: 'Destaque apagado.' };
    });
  }
  const ref = athleteRef(data?.name, players);
  if (!ref) throw new RuleError('Informe o atleta eleito destaque.');
  const tid = data.tid || null;
  if (tid && !teamOf(c, tid)) throw new RuleError('Time não encontrado.');
  const votes = String(data.votes ?? '').trim();
  const notes = String(data.notes ?? '').trim();
  if (votes.length > 300 || notes.length > 500) throw new RuleError('Texto muito longo nos votos ou nas observações.');
  return edit(c, (s) => {
    s.highlight = { pid: ref.pid, name: ref.name, tid, votes, notes, at: nowIso() };
    return { message: `🌟 Destaque: ${ref.name}.` };
  });
}

/** Atletas de todas as equipes (para escolher artilheiro e destaque), sem repetir. */
export function championshipAthletes(c) {
  const out = [];
  for (const t of c.teams) {
    for (const p of [t.goalkeeper, ...t.roster].filter(Boolean)) {
      if (!out.some((x) => sameAthlete(x, p) && x.tid === t.id)) out.push({ ...p, tid: t.id, team: fullName(t) });
    }
  }
  return out;
}
