// Retirada da rotação (sem motivo, RN-157) e reposição automática em cascata (PRD seção 11).
import { RuleError, transact, nowIso, allTeamsInOrder, refreshRoles, removeTeam, fillField, addLog, usesGkQueue, syncGoalkeepers, goalkeeperShiftTexts } from './session.js';

/** Onde o atleta estava quando saiu, para o texto da movimentação. */
function whereText(info) {
  if (info.teamId) return ` — ${info.teamLabel}${info.wasGk ? ', goleiro' : `, pos. ${info.position}`}`;
  return info.teamLabel === 'fila de goleiros' ? ' — fila de goleiros' : '';
}

/**
 * RN-157: texto de uma movimentação para exibir. Retiradas gravadas antes da RN-157 guardavam um motivo
 * ("Lesão", "Saída antecipada"…) no texto; ele nunca é mostrado: o texto é refeito só com nome e lugar.
 * O registro guardado não é alterado (histórico imutável); muda apenas o que aparece na tela.
 */
export function logText(entry) {
  if (!entry || entry.type !== 'remove') return entry?.text || '';
  const d = entry.data;
  if (d?.name) return `${d.name} saiu da rotação${whereText(d)}.`;
  return String(entry.text || '').replace(/ saiu da pelada \(.*\)(?=( — |\.$))/, ' saiu da rotação');
}

/**
 * Retira o jogador da rotação da pelada atual (RN-74, RN-75, RN-157) e repõe a vaga automaticamente (RN-76 a RN-78).
 * Não há motivo nem marcação de lesão: só sai da rotação. Não mexe no cadastro; na próxima pelada ele entra normalmente.
 */
export function removePlayer(state, pid) {
  return transact(state, (s) => {
    if (!s.active.includes(pid)) throw new RuleError('Jogador não está participando.');
    let fromTeam = null;
    let index = -1;
    let position = null;
    let role = null;
    let wasGk = false;
    for (const t of allTeamsInOrder(s)) {
      const i = t.line.findIndex((x) => x.pid === pid);
      if (i >= 0) {
        fromTeam = t;
        index = i;
        position = t.line.length - i; // numeração de baixo para cima
        role = t.line[i].role;
        t.line.splice(i, 1);
        break;
      }
      const g = t.gks.indexOf(pid);
      if (g >= 0) {
        fromTeam = t;
        wasGk = true;
        t.gks.splice(g, 1);
        break;
      }
    }
    const inGkQueue = !fromTeam && usesGkQueue(s) && s.gkQueue.includes(pid);
    if (inGkQueue) s.gkQueue = s.gkQueue.filter((g) => g !== pid);
    if (!fromTeam) s.bench = s.bench.filter((b) => b !== pid);
    s.active = s.active.filter((x) => x !== pid);
    const p = s.snapshot[pid];
    const info = {
      pid, name: p.name, stars: p.stars, at: nowIso(),
      teamId: fromTeam?.id || null, teamLabel: fromTeam?.label || (inGkQueue ? 'fila de goleiros' : 'reserva'), index, position, role, wasGk: wasGk || inGkQueue,
    };
    s.removed.push(info);
    const text = `${p.name} saiu da rotação${whereText(info)}.`;
    addLog(s, 'remove', text, info);
    let moves = [];
    if (fromTeam && wasGk && usesGkQueue(s)) {
      // RN-137: o próximo da fila de goleiros assume na hora. RN-178: sem ninguém esperando, sobe o goleiro do próximo
      // time que tem (esteira, como a de linha); só sem goleiro disponível o time fica aguardando goleiro.
      const next = s.gkQueue.shift();
      if (next) fromTeam.gks.push(next);
      const shift = next ? [] : syncGoalkeepers(s);
      if (next) moves = [`Goleiro ${s.snapshot[next].name} (que aguardava time) assumiu o gol do ${fromTeam.label}.`];
      else if (shift.length) moves = [...goalkeeperShiftTexts(s, shift), `O ${s.teams[shift.at(-1).from].label} ficou aguardando goleiro.`];
      else moves = [`Nenhum goleiro disponível: ${fromTeam.label} fica aguardando goleiro até chegar um.`];
      for (const m of moves) addLog(s, 'move', m);
    } else if (fromTeam) {
      refreshRoles(s, fromTeam);
      moves = wasGk ? cascadeGoalkeeper(s, fromTeam.id) : cascadeLine(s, fromTeam.id);
      for (const m of moves) addLog(s, 'move', m);
    }
    return { message: [text, ...moves].join(' '), summary: text, removal: info, moves };
  });
}

/**
 * Esteira de "subir a lista" para jogador de linha (RN-76, RN-77).
 * A vaga em `teamId` é suprida pela posição 1 (próximo a sair) da equipe seguinte na ordem
 * campo → PRO → RE → TRI…; quem entra ocupa a vaga de cima (mesma regra do rodízio, RN-45).
 * A vaga passa então para a equipe que cedeu, e assim por diante até a última da fila, que fica
 * com uma vaga a menos. Equipe em campo é reposta pelo PRO; equipe da fila, pela seguinte.
 * Se a vaga é na última equipe da fila (ou não há fila), ela fica aberta.
 * @returns {string[]} descrição das movimentações
 */
function cascadeLine(s, teamId) {
  const moves = [];
  let target = s.teams[teamId];
  for (const src of nextTeams(s, teamId)) {
    if (!src.line.length) continue;
    const item = src.line.pop(); // posição 1 da origem
    target.line.unshift(item); // vaga de cima do destino
    refreshRoles(s, target);
    refreshRoles(s, src);
    moves.push(`${s.snapshot[item.pid].name} (pos. 1 do ${src.label}) entrou no ${target.label} na pos. ${target.line.length}.`);
    target = src;
  }
  if (moves.length) moves.push(`A vaga ficou no ${target.label}, último da fila.`);
  else moves.push(`Sem fila depois do ${target.label}: a vaga fica aberta.`);
  cleanupEmpty(s, moves);
  return moves;
}

/**
 * Goleiro retirado: a mesma esteira, só entre equipes com goleiro (RN-78).
 * A próxima equipe na ordem que tem goleiro cede um; se ainda ficar com goleiro, a cascata para.
 */
function cascadeGoalkeeper(s, teamId) {
  const moves = [];
  if (!s.config.useGoalkeepers) return moves;
  let target = s.teams[teamId];
  if (target.gks.length) return moves; // ainda tem goleiro: nada a repor
  for (const src of nextTeams(s, teamId)) {
    if (!src.gks.length) continue;
    const g = src.gks.shift();
    target.gks.push(g);
    moves.push(`Goleiro ${s.snapshot[g].name} saiu do ${src.label} e foi para o ${target.label}.`);
    if (src.gks.length) return moves;
    target = src;
  }
  moves.push(moves.length ? `O ${target.label} ficou sem goleiro.` : `Nenhuma equipe seguinte tem goleiro: ${target.label} fica sem goleiro.`);
  cleanupEmpty(s, moves);
  return moves;
}

/** Equipes depois de `teamId` na esteira: campo → fila (PRO, RE…); da fila, só as seguintes. */
function nextTeams(s, teamId) {
  const ids = s.field.includes(teamId) ? [...s.queue] : s.queue.slice(s.queue.indexOf(teamId) + 1);
  return ids.map((id) => s.teams[id]);
}

/** Remove equipes que ficaram vazias; se o campo ficar com menos de dois, a próxima da fila entra (RN-75). */
function cleanupEmpty(s, moves) {
  for (const t of allTeamsInOrder(s)) {
    // Fila de goleiros (RN-135): time sem ninguém de linha é desfeito e o goleiro dele fica solto.
    if (t.line.length === 0 && usesGkQueue(s) && t.gks.length) s.gkQueue.push(...t.gks.splice(0));
    if (t.line.length === 0 && t.gks.length === 0) {
      removeTeam(s, t.id);
      moves.push(`${t.label} ficou vazio e foi desfeito.`);
    }
  }
  fillField(s);
}

/** RN-147: seleção múltipla na janela Retirar — tocar adiciona; tocar de novo remove. Devolve uma lista nova. */
export function togglePick(pids = [], pid) {
  return pids.includes(pid) ? pids.filter((x) => x !== pid) : [...pids, pid];
}

/**
 * RN-147: retirada em lote. Aplica a MESMA regra de removePlayer (reposição pela esteira, RN-76 a RN-78) em cadeia,
 * um atleta por vez, na ordem em que foram selecionados; cada um vê o estado já ajustado pelo anterior. Tudo ou nada:
 * se um falhar, nenhum é retirado.
 */
export function removePlayers(state, pids) {
  const list = [...new Set(pids || [])];
  if (!list.length) throw new RuleError('Selecione ao menos um jogador.');
  let s = state;
  const results = [];
  for (const pid of list) {
    const r = removePlayer(s, pid);
    results.push(r);
    s = r.state;
  }
  const moves = results.flatMap((r) => r.moves);
  const summary = results.length === 1 ? results[0].summary : `${results.length} jogadores saíram da rotação: ${results.map((r) => r.removal.name).join(', ')}.`;
  return {
    state: s,
    summary,
    moves: results.length === 1 ? moves : results.flatMap((r) => [r.summary, ...r.moves]),
    removals: results.map((r) => r.removal),
    message: results.map((r) => r.message).join(' '),
  };
}
