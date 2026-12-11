// Campeonato semestral (RN-159 a RN-168): pontuação, desempate, semifinais, final/pênaltis e premiações.
// Dados de teste (equipes e atletas fictícios), sem passar pela interface.
import { suite, test, assert } from './harness.js';
import {
  CHAMP_RULES, TIEBREAK_CRITERIA, CHAMP_QUICK, CHAMP_REGULATION, createChampionship, setTeam, parseTeamsText, applyTeamsText, teamsText,
  GROUP_FIXTURES, setGroupScore, standings, tieKey, setTieDraw, drawTie, clearTieDraw, setLeaderSlot, semifinals, setSemifinalScore,
  finalMatch, setFinalScore, setPenaltyFirst, addPenaltyKick, undoPenaltyKick, penaltyStatus, podium,
  goalkeeperRanking, addGoals, removeScorer, scorerRanking, scorerWarnings, setHighlight, reconcileNames, createRng, RuleError,
  regulationOf, quickOf, regulationCustom, regulationText, quickText, parseRegulationText, parseQuickText, setRegulation, resetRegulation,
} from '../src/domain/index.js';

const order = (c) => standings(c).rows.map((r) => r.tid);

/** Campeonato com os placares dados: { g1: [casa, fora], ... }. */
/**
 * Placar pelo lado ORIGINAL do confronto (GROUP_FIXTURES): a 2ª rodada pode inverter os lados (RN-170), então o
 * placar segue as equipes, não a posição. Ex.: fx(c, 'g6', 0, 1) = t3 0 x 1 t4, esteja quem estiver à esquerda.
 */
function fx(c, id, h, a) {
  const m = c.group.find((x) => x.id === id);
  const orig = GROUP_FIXTURES.find((x) => x.id === id);
  return m.home === orig.home ? setGroupScore(c, id, h, a) : setGroupScore(c, id, a, h);
}

function withScores(scores, c = createChampionship({ title: 'Teste', id: 'c1', now: '2027-03-01T10:00:00Z' })) {
  let s = c;
  for (const [id, [h, a]] of Object.entries(scores)) s = fx(s, id, h, a).state;
  return s;
}

// t1 e t2 com 6 pontos: t1 tem saldo melhor (+1 x 0) mas menos gols pró, e perdeu o confronto direto.
const BY_GD = { g1: [1, 0], g2: [3, 2], g3: [1, 0], g4: [2, 0], g5: [0, 1], g6: [1, 0] };
// t1 e t2 com 6 pontos e saldo +1: t1 fez mais gols (7 x 3), apesar de perder o confronto direto.
const BY_GF = { g1: [3, 2], g2: [1, 0], g3: [3, 2], g4: [1, 0], g5: [1, 2], g6: [0, 0] };
// t1 e t2 iguais em pontos, vitórias, saldo e gols pró: t2 venceu o confronto direto.
const BY_H2H = { g1: [2, 0], g2: [2, 0], g3: [1, 0], g4: [1, 0], g5: [0, 1], g6: [1, 1] };
// Todos com 4 pontos e saldo 0; t4 com mais gols pró; t1, t2 e t3 decididos pelos jogos entre eles.
const BY_H2H3 = { g1: [1, 2], g2: [1, 0], g3: [0, 0], g4: [1, 1], g5: [1, 0], g6: [2, 1] };
const ALL_DRAWS = { g1: [0, 0], g2: [0, 0], g3: [0, 0], g4: [0, 0], g5: [0, 0], g6: [0, 0] };

suite('Campeonato — regulamento e pontuação (RN-159 a RN-161)', () => {
  test('Regulamento fixo: 4 equipes, 2 tempos de 10 min, 2 amarelos = vermelho sem suspensão, 6ª falta = tiro livre direto', () => {
    assert.equal(CHAMP_RULES.teams, 4);
    assert.equal(CHAMP_RULES.halves, 2);
    assert.equal(CHAMP_RULES.halfMinutes, 10);
    assert.equal(CHAMP_RULES.yellowsForRed, 2);
    assert.equal(CHAMP_RULES.foulsPerHalf, 5);
    const all = JSON.stringify([CHAMP_QUICK, CHAMP_REGULATION]);
    for (const re of [/sem suspensão|Não há suspensão/i, /6ª falta/, /tiro livre direto/, /sem intervalo|Não há intervalo/i, /hidratação/, /1 a menos/]) assert.ok(re.test(all), `regulamento sem ${re}`);
  });

  test('Turno único: 6 partidas e cada equipe enfrenta as outras 3 uma vez', () => {
    const c = createChampionship();
    assert.equal(c.group.length, 6);
    const pairs = new Set(c.group.map((m) => [m.home, m.away].sort().join('-')));
    assert.equal(pairs.size, 6);
    for (const t of c.teams) assert.equal(c.group.filter((m) => m.home === t.id || m.away === t.id).length, 3);
  });

  test('Vitória = 3, empate = 1, derrota = 0; gols pró, contra e saldo', () => {
    const c = withScores({ g1: [2, 0], g2: [1, 1] });
    const r = Object.fromEntries(standings(c).rows.map((x) => [x.tid, x]));
    assert.deepEqual([r.t1.points, r.t2.points, r.t3.points, r.t4.points], [3, 1, 1, 0]);
    assert.deepEqual([r.t1.wins, r.t1.gf, r.t1.ga, r.t1.gd], [1, 2, 0, 2]);
    assert.deepEqual([r.t4.losses, r.t4.gd], [1, -2]);
    assert.deepEqual([r.t2.draws, r.t3.draws], [1, 1]);
    assert.equal(standings(c).complete, false);
  });

  test('Placar editável e apagável; placar inválido ou pela metade é recusado', () => {
    let c = withScores({ g1: [2, 0] });
    c = setGroupScore(c, 'g1', 0, 3).state;
    assert.equal(standings(c).rows[0].tid, 't4');
    c = setGroupScore(c, 'g1', null, null).state;
    assert.equal(standings(c).playedCount, 0);
    assert.throws(() => setGroupScore(c, 'g1', -1, 0), /inválido/);
    assert.throws(() => setGroupScore(c, 'g1', 1.5, 0), /inválido/);
    assert.throws(() => setGroupScore(c, 'g1', 1, null), /duas equipes/);
  });

  test('Comandos não alteram o campeonato recebido', () => {
    const c = createChampionship({ id: 'x' });
    const before = JSON.stringify(c);
    setGroupScore(c, 'g1', 1, 0);
    addGoals(c, 't1', 'Fulano', 1);
    setHighlight(c, { name: 'Fulano' });
    assert.equal(JSON.stringify(c), before);
  });
});

suite('Campeonato — critérios de desempate na ordem (RN-162)', () => {
  test('Ordem oficial: vitórias, saldo, gols pró, confronto direto, sorteio', () => {
    assert.deepEqual(TIEBREAK_CRITERIA, ['Maior número de vitórias', 'Maior saldo de gols', 'Maior número de gols pró', 'Confronto direto', 'Sorteio']);
  });

  test('Saldo de gols vem antes de gols pró e do confronto direto', () => {
    const c = withScores(BY_GD);
    assert.deepEqual(order(c), ['t1', 't2', 't4', 't3']);
    const st = standings(c);
    assert.ok(st.notes.some((n) => n.criterion === 'saldo de gols' && n.teams.includes('t1') && n.teams.includes('t2')));
    assert.ok(st.resolved);
  });

  test('Gols pró vem antes do confronto direto', () => {
    const c = withScores(BY_GF);
    assert.deepEqual(order(c).slice(0, 2), ['t1', 't2']);
    assert.ok(standings(c).notes.some((n) => n.criterion === 'gols pró'));
  });

  test('Confronto direto decide quando vitórias, saldo e gols pró empatam', () => {
    const c = withScores(BY_H2H);
    assert.deepEqual(order(c), ['t2', 't1', 't4', 't3']);
    assert.ok(standings(c).notes.some((n) => n.criterion === 'confronto direto'));
  });

  test('3 equipes empatadas em tudo: sem confronto direto, vão direto para o sorteio', () => {
    // t1 venceu t2 e empatou com t3; t2 venceu t3 — mesmo assim não há mini-tabela: é sorteio (decisão do dono).
    const c = withScores(BY_H2H3);
    const st = standings(c);
    assert.ok(st.rows.every((r) => r.points === 4 && r.gd === 0));
    assert.equal(st.rows[0].tid, 't4', 't4 à frente por gols pró');
    assert.ok(st.notes.some((n) => n.criterion === 'gols pró'));
    assert.ok(!st.notes.some((n) => n.criterion === 'confronto direto'));
    assert.deepEqual(st.pendingDraws.map(tieKey), ['t1|t2|t3']);
    assert.equal(st.resolved, false);
    const drawn = setTieDraw(c, ['t3', 't2', 't1']).state;
    assert.deepEqual(order(drawn), ['t4', 't3', 't2', 't1']);
  });

  test('Com 2 equipes empatadas em tudo, o confronto direto continua valendo', () => {
    const c = withScores(BY_H2H); // t1 e t2 iguais em tudo: decide o jogo entre elas
    assert.deepEqual(order(c).slice(0, 2), ['t2', 't1']);
    assert.ok(standings(c).notes.some((n) => n.criterion === 'confronto direto' && n.teams.length === 2));
  });

  test('Empate total: sorteio pendente, classificação não resolvida e semifinais bloqueadas', () => {
    const c = withScores(ALL_DRAWS);
    const st = standings(c);
    assert.ok(st.complete);
    assert.equal(st.resolved, false);
    assert.deepEqual(st.pendingDraws.map((g) => tieKey(g)), ['t1|t2|t3|t4']);
    assert.ok(st.rows.every((r) => r.tied && r.position === 1));
    assert.equal(semifinals(c).ready, false);
    assert.ok(/sorteio/.test(semifinals(c).reason));
  });

  test('Sorteio registrado manualmente define a ordem do empate', () => {
    const c = setTieDraw(withScores(ALL_DRAWS), ['t3', 't1', 't4', 't2'], 'manual').state;
    assert.deepEqual(order(c), ['t3', 't1', 't4', 't2']);
    assert.ok(standings(c).resolved);
    assert.equal(c.tieBreak['t1|t2|t3|t4'].method, 'manual');
    assert.ok(standings(c).notes.some((n) => n.criterion === 'sorteio'));
  });

  test('Sorteio no app é reprodutível pela semente e pode ser apagado', () => {
    const base = withScores(ALL_DRAWS);
    const a = drawTie(base, ['t1', 't2', 't3', 't4'], createRng(7)).state;
    const b = drawTie(base, ['t1', 't2', 't3', 't4'], createRng(7)).state;
    assert.deepEqual(order(a), order(b));
    assert.deepEqual([...order(a)].sort(), ['t1', 't2', 't3', 't4']);
    assert.equal(a.tieBreak['t1|t2|t3|t4'].method, 'app');
    const cleared = clearTieDraw(a, 't1|t2|t3|t4').state;
    assert.equal(standings(cleared).resolved, false);
  });

  test('Sorteio só com a fase completa e só para equipes realmente empatadas', () => {
    assert.throws(() => setTieDraw(withScores({ g1: [0, 0] }), ['t1', 't4']), /todas as partidas/);
    assert.throws(() => setTieDraw(withScores(BY_GD), ['t1', 't2']), /não estão empatadas/);
  });

  test('Sorteio antigo deixa de valer se um placar muda e o empate deixa de existir', () => {
    let c = setTieDraw(withScores(ALL_DRAWS), ['t4', 't3', 't2', 't1']).state;
    c = setGroupScore(c, 'g1', 1, 0).state; // t1 vence t4
    assert.equal(order(c)[0], 't1');
    assert.deepEqual(standings(c).pendingDraws.map(tieKey), ['t2|t3'], 't2 e t3 seguem empatados: novo sorteio só entre eles');
  });
});

suite('Campeonato — semifinais: confrontos, vantagem e ordem (RN-163, RN-164)', () => {
  test('1º x 4º e 2º x 3º, com o mais bem classificado como mandante', () => {
    const sf = semifinals(withScores(BY_GD)); // ordem t1, t2, t4, t3
    assert.ok(sf.ready);
    const [a, b] = sf.matches;
    assert.deepEqual([a.id, a.home, a.away, a.homePos, a.awayPos], ['sf1', 't1', 't3', 1, 4]);
    assert.deepEqual([b.id, b.home, b.away, b.homePos, b.awayPos], ['sf2', 't2', 't4', 2, 3]);
  });

  test('Fase incompleta: semifinais ainda não definidas', () => {
    const sf = semifinals(withScores({ g1: [1, 0] }));
    assert.equal(sf.ready, false);
    assert.ok(/Faltam 5/.test(sf.reason));
    assert.throws(() => setSemifinalScore(withScores({ g1: [1, 0] }), 'sf1', 1, 0), /ainda não estão definidas/);
  });

  test('Empate no tempo normal: avança o 1º (ou o 2º) colocado', () => {
    let c = withScores(BY_GD);
    c = setSemifinalScore(c, 'sf1', 2, 2).state;
    c = setSemifinalScore(c, 'sf2', 0, 0).state;
    const [a, b] = semifinals(c).matches;
    assert.deepEqual([a.winner, a.decidedBy], ['t1', 'vantagem']);
    assert.deepEqual([b.winner, b.decidedBy], ['t2', 'vantagem']);
  });

  test('Vitória no tempo normal: avança quem venceu, mesmo o 3º ou o 4º', () => {
    let c = withScores(BY_GD);
    c = setSemifinalScore(c, 'sf1', 0, 1).state;
    c = setSemifinalScore(c, 'sf2', 1, 3).state;
    const [a, b] = semifinals(c).matches;
    assert.deepEqual([a.winner, a.loser, a.decidedBy], ['t3', 't1', 'placar']);
    assert.deepEqual([b.winner, b.decidedBy], ['t4', 'placar']);
    const f = finalMatch(c);
    assert.deepEqual([f.home, f.away], ['t3', 't4']);
  });

  test('Escolha do 1º colocado: jogar a 1ª ou a 2ª partida das semifinais', () => {
    const c = withScores(BY_GD);
    assert.equal(semifinals(c).leaderSlot, null);
    const second = setLeaderSlot(c, 2).state;
    const sf2 = semifinals(second);
    assert.equal(sf2.leaderSlot, 2);
    assert.deepEqual(sf2.matches.map((m) => [m.id, m.order]), [['sf2', 1], ['sf1', 2]]);
    const first = setLeaderSlot(c, 1).state;
    assert.deepEqual(semifinals(first).matches.map((m) => [m.id, m.order]), [['sf1', 1], ['sf2', 2]]);
    assert.equal(setLeaderSlot(first, null).state.leaderSlot, null);
    assert.throws(() => setLeaderSlot(c, 3), /1ª ou a 2ª/);
    assert.throws(() => setLeaderSlot(withScores({ g1: [1, 0] }), 1), /fase de grupos/);
  });

  test('A escolha vale só para quem a fez: mudou o 1º colocado, volta a ficar em aberto', () => {
    let c = setLeaderSlot(withScores(BY_GD), 2).state; // 1º = t1
    assert.equal(c.leaderTid, 't1');
    c = fx(c, 'g6', 0, 1).state; // novo 1º = t4
    const sf = semifinals(c);
    assert.equal(sf.leader, 't4');
    assert.equal(sf.leaderSlot, null);
  });

  test('Placar da semifinal lançado com outras equipes deixa de valer se a classificação mudar', () => {
    let c = setSemifinalScore(withScores(BY_GD), 'sf1', 3, 0).state; // t1 x t3
    c = fx(c, 'g6', 0, 1).state; // t4 vence t3: nova ordem t4, t1, t2, t3
    assert.deepEqual(order(c), ['t4', 't1', 't2', 't3']);
    const m = semifinals(c).matches.find((x) => x.id === 'sf1');
    assert.deepEqual([m.home, m.away, m.stale, m.played, m.winner], ['t4', 't3', true, false, null]);
  });
});

suite('Campeonato — final e pênaltis (RN-165)', () => {
  const finalist = () => {
    let c = withScores(BY_GD);
    c = setSemifinalScore(c, 'sf1', 1, 1).state; // t1 avança
    c = setSemifinalScore(c, 'sf2', 0, 2).state; // t4 avança
    return c;
  };
  const kicks = (c, list) => list.reduce((s, k) => addPenaltyKick(s, k).state, c);

  test('Final entre os vencedores das semifinais; vitória no tempo normal dá o título', () => {
    const c = setFinalScore(finalist(), 2, 1).state;
    const f = finalMatch(c);
    assert.deepEqual([f.home, f.away], ['t1', 't4']);
    assert.deepEqual(podium(c), { champion: 't1', runnerUp: 't4', decidedBy: 'placar' });
    assert.throws(() => addPenaltyKick(c, true), /final empatada/);
  });

  test('Empate: 3 cobranças para cada lado, alternadas, começando pela equipe escolhida', () => {
    let c = setFinalScore(finalist(), 1, 1).state;
    assert.ok(finalMatch(c).needsPenalties);
    assert.equal(podium(c).champion, null);
    assert.equal(finalMatch(c).penalties.next, 'home');
    c = setPenaltyFirst(c, 'away').state;
    assert.equal(finalMatch(c).penalties.next, 'away');
    c = addPenaltyKick(c, true).state;
    assert.equal(finalMatch(c).penalties.next, 'home');
    assert.throws(() => setPenaltyFirst(c, 'home'), /já começaram/);
  });

  test('Decisão antecipada quando um lado não alcança mais o outro nas 3 cobranças', () => {
    // casa: ✓ ✓ | fora: ✗ ✗ → 2 x 0 com 1 cobrança restante para a fora: acabou
    const c = kicks(setFinalScore(finalist(), 0, 0).state, [true, false, true, false]);
    const p = finalMatch(c).penalties;
    assert.ok(p.decided);
    assert.deepEqual([p.goals.home, p.goals.away, p.winner, p.phase], [2, 0, 'home', 'iniciais']);
    assert.deepEqual(podium(c), { champion: 't1', runnerUp: 't4', decidedBy: 'pênaltis' });
    assert.throws(() => addPenaltyKick(c, true), /já terminou/);
  });

  test('3 x 3 após as 3 cobranças: alternadas até um lado converter e o outro não', () => {
    let c = kicks(setFinalScore(finalist(), 2, 2).state, [true, true, true, true, true, true]);
    let p = finalMatch(c).penalties;
    assert.deepEqual([p.decided, p.phase, p.next], [false, 'alternadas', 'home']);
    c = kicks(c, [true, true]); // 4 x 4: segue
    assert.equal(finalMatch(c).penalties.decided, false);
    c = addPenaltyKick(c, false).state; // casa perde a 5ª
    p = finalMatch(c).penalties;
    assert.deepEqual([p.decided, p.next], [false, 'away'], 'a fora ainda cobra a sua');
    c = addPenaltyKick(c, true).state;
    p = finalMatch(c).penalties;
    assert.deepEqual([p.decided, p.winner, p.goals.home, p.goals.away], [true, 'away', 4, 5]);
    assert.equal(podium(c).champion, 't4');
    c = undoPenaltyKick(c).state;
    assert.equal(finalMatch(c).penalties.decided, false);
  });

  test('Status dos pênaltis puro: empate nas 3 iniciais não decide; nas alternadas só decide com cobranças iguais', () => {
    const k = (list) => ({ first: 'home', kicks: list.map(([side, scored]) => ({ side, scored })) });
    assert.equal(penaltyStatus(k([['home', true], ['away', true], ['home', false], ['away', false], ['home', true], ['away', true]])).decided, false);
    assert.equal(penaltyStatus(k([['home', true], ['away', true], ['home', true], ['away', true], ['home', true], ['away', true], ['home', true]])).decided, false);
    const late = penaltyStatus(k([['home', false], ['away', false], ['home', false], ['away', false], ['home', false], ['away', false], ['home', true]]));
    assert.deepEqual([late.decided, late.next], [false, 'away']);
  });

  test('Mudar o placar da final para vitória descarta os pênaltis; empate de novo recomeça a disputa', () => {
    let c = kicks(setFinalScore(finalist(), 1, 1).state, [true, false]);
    c = setFinalScore(c, 1, 1).state;
    assert.equal(finalMatch(c).penalties.kicks.length, 2, 'mesmo empate: mantém as cobranças');
    c = setFinalScore(c, 2, 1).state;
    assert.equal(c.knockout.final.penalties.kicks.length, 0);
    assert.equal(podium(c).decidedBy, 'placar');
  });
});

suite('Campeonato — goleiro menos vazado automático (RN-166)', () => {
  test('Gols sofridos pelos placares (grupos, semifinais e final; pênaltis não contam)', () => {
    let c = createChampionship({ id: 'gk' });
    ['A', 'B', 'C', 'D'].forEach((x, i) => {
      c = setTeam(c, `t${i + 1}`, { name: `Equipe ${x}`, seed: `Cabeça ${x}`, goalkeeper: `Goleiro ${x}`, roster: '' }).state;
    });
    c = withScores(BY_GD, c);
    let r = goalkeeperRanking(c);
    assert.deepEqual(r.map((x) => [x.tid, x.conceded, x.games]), [['t1', 1, 3], ['t4', 2, 3], ['t2', 4, 3], ['t3', 4, 3]]);
    assert.equal(r[0].name, 'Goleiro A');
    assert.deepEqual([r[2].position, r[3].position], [3, 3], 'mesmos gols e jogos: mesma colocação');
    c = setSemifinalScore(c, 'sf1', 1, 1).state; // t1 x t3
    c = setSemifinalScore(c, 'sf2', 0, 2).state; // t2 x t4
    c = setFinalScore(c, 1, 1).state; // t1 x t4
    c = [true, false, true, false].reduce((s, k) => addPenaltyKick(s, k).state, c);
    r = goalkeeperRanking(c);
    assert.deepEqual(r.map((x) => [x.tid, x.conceded, x.games, x.position]), [['t1', 3, 5, 1], ['t4', 3, 5, 1], ['t3', 5, 4, 3], ['t2', 6, 4, 4]]);
    assert.equal(r[0].average, 0.6);
  });

  test('Empate em gols sofridos: mais jogos disputados fica à frente; sem jogo não entra', () => {
    const c = withScores({ g1: [0, 0], g2: [0, 0], g3: [0, 1] });
    const r = goalkeeperRanking(c);
    assert.equal(r.length, 4);
    assert.deepEqual(r.slice(0, 2).map((x) => [x.tid, x.conceded, x.games]), [['t3', 0, 2], ['t2', 0, 1]]);
    assert.equal(goalkeeperRanking(createChampionship()).length, 0);
  });
});

suite('Campeonato — artilharia e destaque manuais (RN-167, RN-168)', () => {
  const players = [{ id: 'p1', name: 'Igor' }, { id: 'p2', name: 'Thiago' }];

  test('Lança e corrige gols por atleta/equipe; ranking com colocação compartilhada', () => {
    let c = createChampionship({ id: 'art' });
    c = addGoals(c, 't1', 'igor', 1, players).state;
    c = addGoals(c, 't1', 'Igor', 2, players).state;
    c = addGoals(c, 't2', 'Thiago', 1, players).state;
    c = addGoals(c, 't3', 'Visitante', 1, players).state;
    let r = scorerRanking(c);
    assert.deepEqual(r.map((x) => [x.name, x.goals, x.position, x.pid]), [['Igor', 3, 1, 'p1'], ['Thiago', 1, 2, 'p2'], ['Visitante', 1, 2, null]]);
    c = addGoals(c, 't1', { pid: 'p1', name: 'Igor' }, -1).state;
    assert.equal(scorerRanking(c)[0].goals, 2);
    assert.throws(() => addGoals(c, 't2', 'Thiago', -2, players), /só 1 gol/);
    c = addGoals(c, 't2', 'Thiago', -1, players).state;
    assert.ok(!scorerRanking(c).some((x) => x.name === 'Thiago'), 'chegou a 0: sai da lista');
    const id = c.scorers.find((x) => x.name === 'Visitante').id;
    c = removeScorer(c, id).state;
    assert.equal(scorerRanking(c).length, 1);
    assert.throws(() => addGoals(c, 't9', 'Igor', 1), /time/);
    assert.throws(() => addGoals(c, 't1', '  ', 1), /atleta/);
    assert.ok(!('assists' in c.scorers[0]), 'sem assistências');
  });

  test('Aviso quando a artilharia passa dos gols da equipe nos placares', () => {
    let c = withScores({ g1: [1, 0] });
    c = addGoals(c, 't1', 'Igor', 1, players).state;
    assert.deepEqual(scorerWarnings(c), []);
    const res = addGoals(c, 't1', 'Igor', 1, players);
    assert.ok(res.warnings.some((w) => /2 gol\(s\) lançado\(s\).*1 nos placares/.test(w)));
  });

  test('Destaque eleito pelos cabeças de chave: atleta, equipe, votos e observações; pode ser apagado', () => {
    let c = createChampionship({ id: 'd' });
    c = setHighlight(c, { name: 'thiago', tid: 't2', votes: '3 de 4 votos', notes: 'Decisivo na final' }, players).state;
    assert.deepEqual([c.highlight.pid, c.highlight.name, c.highlight.tid, c.highlight.votes, c.highlight.notes], ['p2', 'Thiago', 't2', '3 de 4 votos', 'Decisivo na final']);
    assert.throws(() => setHighlight(c, { name: '' }), /Informe o atleta/);
    assert.throws(() => setHighlight(c, { name: 'X', tid: 't7' }), /Time não encontrado/);
    c = setHighlight(c, null).state;
    assert.equal(c.highlight, null);
  });
});

suite('Campeonato — equipes, cabeças de chave e elencos (RN-160)', () => {
  const players = [{ id: 'p1', name: 'Danilo' }, { id: 'p2', name: 'Jarbas' }, { id: 'p3', name: 'Igor' }, { id: 'p4', name: 'Júlio' }];
  const TEXT = `Time Azul
Cabeça: danilo
Goleiro: Jarbas
1. Igor
2. Fulano

Time Amarelo
Cabeça de chave: Thiago
Goleiro: Paulão
Ricardo, Japa

Equipe Verde
Julio (c)
Fabio (gol)
Kaká

Time Branco
Capitão: Tuquinha
Johnin (g)`;

  test('Cola as 4 equipes: nome, cabeça de chave no topo do elenco, goleiro à parte, ligados ao cadastro', () => {
    const { teams, warnings } = parseTeamsText(TEXT, players);
    assert.deepEqual(teams.map((t) => t.nick), ['Time Azul', 'Time Amarelo', 'Equipe Verde', 'Time Branco']);
    assert.deepEqual(teams.map((t) => t.name), ['Time 1 (Time Azul)', 'Time 2 (Time Amarelo)', 'Time 3 (Equipe Verde)', 'Time 4 (Time Branco)']);
    assert.deepEqual([teams[0].seed, teams[0].goalkeeper], [{ pid: 'p1', name: 'Danilo' }, { pid: 'p2', name: 'Jarbas' }]);
    assert.deepEqual(teams[0].roster.map((p) => p.name), ['Danilo', 'Igor', 'Fulano']);
    assert.equal(teams[0].roster[2].pid, null);
    assert.deepEqual([teams[2].seed.name, teams[2].goalkeeper.name, teams[2].roster.map((p) => p.name)], ['Júlio', 'Fabio', ['Júlio', 'Kaká']]);
    assert.deepEqual([teams[3].seed.name, teams[3].goalkeeper.name], ['Tuquinha', 'Johnin']);
    assert.ok(warnings.some((w) => /Fora do cadastro/.test(w) && /Fulano/.test(w)));
  });

  test('Exige exatamente 4 equipes e nomes diferentes', () => {
    assert.throws(() => parseTeamsText('A\nx\n\nB\ny\n\nC\nz', players), /Encontrei 3/);
    assert.throws(() => parseTeamsText('A\n\nA\n\nB\n\nC', players), /mesmo nome/);
  });

  test('Texto exportado volta igual ao ser colado de novo', () => {
    const c = applyTeamsText(createChampionship(), TEXT, players).state;
    const again = applyTeamsText(createChampionship(), teamsText(c), players).state;
    assert.deepEqual(again.teams, c.teams);
  });

  test('Edição de uma equipe: nome obrigatório e único; aviso de atleta em duas equipes', () => {
    let c = createChampionship();
    c = setTeam(c, 't1', { name: 'Azul', seed: 'Danilo', goalkeeper: 'Jarbas', roster: 'Igor\nJúlio' }, players).state;
    assert.deepEqual(c.teams[0].roster.map((p) => p.pid), ['p1', 'p3', 'p4']);
    assert.throws(() => setTeam(c, 't2', { name: 'azul' }, players), /Já existe/);
    assert.equal(setTeam(c, 't2', { name: ' ' }, players).state.teams[1].nick, '', 'nome do time é opcional (o Time N já identifica)');
    const res = setTeam(c, 't2', { name: 'Amarelo', seed: 'Igor' }, players);
    assert.ok(res.warnings.some((w) => /Igor aparece em Time 1 \(Azul\) e em Time 2 \(Amarelo\)/.test(w)));
  });

  test('Nome atualizado no cadastro vale também no campeonato (RN-154)', () => {
    let c = setTeam(createChampionship(), 't1', { name: 'Azul', seed: 'Danilo', goalkeeper: 'Jarbas', roster: '' }, players).state;
    c = addGoals(c, 't1', 'Danilo', 2, players).state;
    c = setHighlight(c, { name: 'Danilo', tid: 't1' }, players).state;
    const renamed = [{ id: 'p1', name: 'Danilo Jr' }, ...players.slice(1)];
    const r = reconcileNames({ players: renamed, sessions: [], championships: [c] });
    const out = r.championships[0];
    assert.ok(r.changed);
    assert.deepEqual([out.teams[0].seed.name, out.teams[0].roster[0].name, out.scorers[0].name, out.highlight.name], ['Danilo Jr', 'Danilo Jr', 'Danilo Jr', 'Danilo Jr']);
    assert.equal(c.teams[0].seed.name, 'Danilo', 'original intacto');
    assert.equal(r.report.championships.fields, 4);
  });

  test('Erro de regra é RuleError (mensagem amigável)', () => {
    try {
      setGroupScore(createChampionship(), 'g1', 'x', 1);
      assert.ok(false);
    } catch (e) {
      assert.ok(e instanceof RuleError);
    }
  });
});

suite('Campeonato — persistência isolada (local e nuvem)', () => {
  test('Mudança no campeonato não mexe em peladas nem nas configurações (caixa/cashback)', async () => {
    const { diffDb, addToOutbox, emptyOutbox, outboxSize, isEmptyDiff } = await import('../src/cloud/diff.js');
    const c = createChampionship({ id: 'c1' });
    const prev = { players: [], sessions: [], settings: { finance: { contributions: [] } }, setup: null, activeSessionId: null, championships: [c] };
    const next = { ...prev, championships: [setGroupScore(c, 'g1', 1, 0).state, createChampionship({ id: 'c2' })] };
    const d = diffDb(prev, next);
    assert.deepEqual(d.champs.sort(), ['c1', 'c2']);
    assert.deepEqual([d.peladas, d.players, d.appState], [[], [], false]);
    assert.equal(isEmptyDiff(d), false);
    const ob = addToOutbox(emptyOutbox(), d, {}, null, { c1: 4 });
    assert.deepEqual(ob.champs, { c1: 4, c2: 0 });
    assert.equal(ob.appState, false);
    assert.equal(outboxSize(ob), 2);
    const del = diffDb(next, { ...next, championships: [] });
    assert.deepEqual(del.champsDeleted.sort(), ['c1', 'c2']);
  });

  test('Nuvem sem a tabela de campeonatos: os campeonatos locais ficam; com a tabela, valem os da nuvem menos os pendentes', async () => {
    const { mergeRemote, emptyOutbox } = await import('../src/cloud/diff.js');
    const local = { players: [], sessions: [], settings: {}, championships: [createChampionship({ id: 'loc' })] };
    const keep = mergeRemote(local, { players: [] }, emptyOutbox(), {}, {});
    assert.deepEqual(keep.db.championships.map((c) => c.id), ['loc']);
    const remote = { championships: [{ id: 'nuv', version: 3, state: createChampionship({ id: 'nuv' }) }] };
    const ob = { ...emptyOutbox(), champs: { loc: 0 } };
    const res = mergeRemote(local, remote, ob, {}, {});
    assert.deepEqual(res.db.championships.map((c) => c.id).sort(), ['loc', 'nuv']);
    assert.deepEqual(res.champVersions, { nuv: 3 });
  });

  test('Banco local: campeonatos guardados à parte, backup antigo sem campeonatos não apaga os atuais', async () => {
    const { createStore, SCHEMA } = await import('../src/storage/storage.js');
    const store = createStore(null);
    assert.ok(SCHEMA >= 3);
    const c = createChampionship({ id: 'keep' });
    const current = { schema: SCHEMA, players: [], sessions: [], settings: {}, activeSessionId: null, championships: [c] };
    store.save(current);
    assert.deepEqual(store.load().championships.map((x) => x.id), ['keep']);
    const oldBackup = JSON.stringify({ data: { schema: 2, players: [], sessions: [], settings: {} } });
    assert.deepEqual(store.importData(oldBackup, current).championships.map((x) => x.id), ['keep']);
    const newBackup = store.exportData({ ...current, championships: [] });
    assert.deepEqual(store.importData(newBackup, current).championships, []);
    store.save({ ...current, championships: [{ id: 'quebrado' }] });
    assert.deepEqual(store.load().championships, [], 'campeonato com estrutura inválida é ignorado');
  });

  test('SQL: tabela própria só leitura e gravação só por funções admin_* que conferem o token', async () => {
    const isBrowser = typeof document !== 'undefined';
    const url = new URL('../supabase/schema.sql', import.meta.url);
    const sql = isBrowser ? await (await fetch(url, { cache: 'no-store' })).text() : await (await import('node:fs/promises')).readFile(url, 'utf8');
    assert.ok(/create table if not exists public\.campeonatos/.test(sql));
    assert.ok(/alter table public\.campeonatos enable row level security/.test(sql));
    for (const fn of ['admin_save_campeonato', 'admin_delete_campeonato']) {
      const body = sql.match(new RegExp(`create or replace function public\\.${fn}\\([\\s\\S]*?end \\$\\$;`))?.[0] || '';
      assert.ok(/perform _require_admin\(p_token\)/.test(body), `${fn} confere o acesso de administrador`);
      assert.ok(new RegExp(`grant execute on function public\\.${fn}\\(`).test(sql), `${fn} liberada ao app`);
    }
  });
});

suite('Campeonato — tela ligada às ações (nenhum botão sem funcionamento)', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };

  test('Todo data-act da aba Campeonato tem ação em app.js; aba no menu e rota própria', async () => {
    const ui = await read('../src/ui/championship.js');
    const app = await read('../src/ui/app.js');
    const acts = [...new Set([...ui.matchAll(/data-act="([a-z0-9-]+)"/g)].map((m) => m[1]))];
    assert.ok(acts.length > 15);
    const known = (a) => new RegExp(`(^|[\\s{,])'?${a.replace(/-/g, '\\-')}'?\\s*:`, 'm').test(app);
    for (const a of acts) assert.ok(known(a), `botão "${a}" sem ação em app.js`);
    assert.ok(/if \(r === '\/campeonato'\) return championshipView\(\);/.test(app));
    const views = await read('../src/ui/views.js');
    assert.ok(/tab\('\/campeonato', 'trophy', 'Campeonato'\)/.test(views));
  });

  test('Alterações do campeonato não passam pelo exec() da pelada nem pelas configurações do caixa', async () => {
    const app = await read('../src/ui/app.js');
    const body = app.match(/const champActions = \{([\s\S]*?)\n\};/)?.[1] || '';
    assert.ok(body.length > 0);
    assert.ok(!/\bexec\(|settings\.finance|updateFinance|setupState\(/.test(body), 'campeonato isolado da pelada e do caixa');
  });
});

suite('Campeonato — escolher atletas do cadastro na equipe (busca ao digitar)', () => {
  const PL = [
    { id: 'l1', name: 'Renato', type: 'line' }, { id: 'l2', name: 'Ricardo', type: 'line' }, { id: 'l3', name: 'André', type: 'line' },
    { id: 'l4', name: 'João Marcos', type: 'line' }, { id: 'l5', name: 'Ari', type: 'line' }, { id: 'l6', name: 'Ariel', type: 'line' },
    { id: 'g1', name: 'Reinaldo', type: 'gk' }, { id: 'g2', name: 'Jarbas', type: 'gk' }, { id: 'g3', name: 'Paulão', type: 'gk' },
  ];
  const names = (list) => list.map((o) => o.name);

  test('Cabeça de chave: lista completa (linha e goleiros), reduzida ao digitar', async () => {
    const d = await import('../src/domain/index.js');
    assert.equal(d.PICK_KINDS.seed, 'all');
    assert.equal(d.athleteOptions(PL, '', { kind: 'all' }).length, PL.length, 'sem texto: todos os atletas');
    // "Re": começa com Re primeiro (Reinaldo, Renato), depois quem tem "re" no meio (André); goleiro incluído
    assert.deepEqual(names(d.athleteOptions(PL, 'Re', { kind: 'all' })), ['Reinaldo', 'Renato', 'André']);
    assert.deepEqual(names(d.athleteOptions(PL, 'ren', { kind: 'all' })), ['Renato']);
    assert.ok(d.athleteOptions(PL, 'jarb', { kind: 'all' }).some((o) => o.type === 'gk'), 'goleiro também pode ser cabeça de chave');
  });

  test('Busca ignora acentos e maiúsculas e acha em qualquer parte do nome', async () => {
    const d = await import('../src/domain/index.js');
    assert.deepEqual(names(d.athleteOptions(PL, 'joao', { kind: 'all' })), ['João Marcos']);
    assert.deepEqual(names(d.athleteOptions(PL, 'MARC', { kind: 'all' })), ['João Marcos']);
    assert.deepEqual(names(d.athleteOptions(PL, 'paulao', { kind: 'all' })), ['Paulão']);
    assert.deepEqual(d.athleteOptions(PL, 'xyz', { kind: 'all' }), []);
  });

  test('Goleiro titular: só goleiros do cadastro', async () => {
    const d = await import('../src/domain/index.js');
    assert.equal(d.PICK_KINDS.goalkeeper, 'gk');
    assert.deepEqual(names(d.athleteOptions(PL, '', { kind: 'gk' })), ['Jarbas', 'Paulão', 'Reinaldo']);
    assert.deepEqual(names(d.athleteOptions(PL, 're', { kind: 'gk' })), ['Reinaldo'], 'Renato e André (linha) ficam de fora');
  });

  test('Elenco: só atletas de linha, sem repetir quem já foi adicionado (nem cabeça de chave/goleiro)', async () => {
    const d = await import('../src/domain/index.js');
    assert.equal(d.PICK_KINDS.roster, 'line');
    assert.ok(d.athleteOptions(PL, '', { kind: 'line' }).every((o) => o.type === 'line'));
    // adição progressiva: a cada atleta escolhido, ele some das opções
    let added = [];
    assert.deepEqual(names(d.athleteOptions(PL, 'ar', { kind: 'line', exclude: added })), ['Ari', 'Ariel', 'João Marcos', 'Ricardo']);
    added = ['Ari'];
    assert.deepEqual(names(d.athleteOptions(PL, 'ar', { kind: 'line', exclude: added })), ['Ariel', 'João Marcos', 'Ricardo']);
    added = ['Ari', 'ariel'];
    assert.deepEqual(names(d.athleteOptions(PL, 'ar', { kind: 'line', exclude: [...added, 'Ricardo', 'João Marcos'] })), []);
    // a equipe salva com a lista escolhida fica ligada ao cadastro (compatível com o formato já salvo)
    const c = d.setTeam(d.createChampionship(), 't1', { name: 'Azul', seed: 'Reinaldo', goalkeeper: 'Jarbas', roster: ['Ari', 'Ariel', 'Fulano'].join('\n') }, PL).state;
    // Reinaldo é goleiro: como cabeça de chave, vai para o gol (RN-160) e o Jarbas sai do gol
    assert.deepEqual(c.teams[0].roster.map((p) => [p.name, p.pid]), [['Ari', 'l5'], ['Ariel', 'l6'], ['Fulano', null]]);
    assert.deepEqual(c.teams[0].goalkeeper, { pid: 'g1', name: 'Reinaldo' });
  });

  test('Janela da equipe usa os seletores: todos no cabeça de chave, goleiros no goleiro, linha no elenco', async () => {
    const read = async (rel) => {
      const url = new URL(rel, import.meta.url);
      if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
      return (await import('node:fs/promises')).readFile(url, 'utf8');
    };
    const ui = await read('../src/ui/championship.js');
    const modal = ui.match(/case 'champTeam':([\s\S]*?)case 'champPaste'/)?.[1] || '';
    assert.ok(/singlePicker\(m, 'seed'/.test(modal) && /singlePicker\(m, 'goalkeeper'/.test(modal) && /rosterPicker\(m\)/.test(modal));
    assert.ok(!/<textarea/.test(modal), 'elenco não é mais texto livre');
    assert.ok(/athleteOptions\(app\.db\.players, q, \{ kind: 'line', exclude: \[\.\.\.list, m\.seed, m\.goalkeeper\] \}\)/.test(ui));
    const app = await read('../src/ui/app.js');
    assert.ok(/app\.ui\.modal\.type === 'champTeam' && \['seed', 'goalkeeper', 'rq'\]\.includes\(field\)/.test(app), 'filtra enquanto digita');
    assert.ok(/roster: m\.rosterList\.join\('\\n'\)/.test(app), 'salva a lista escolhida no formato de sempre');
  });
});

suite('schema.sql reexecutável sem recriar atletas', () => {
  test('A lista oficial só entra com o cadastro vazio (rodar de novo não recria atletas renomeados)', async () => {
    const url = new URL('../supabase/schema.sql', import.meta.url);
    const sql = typeof document !== 'undefined' ? await (await fetch(url, { cache: 'no-store' })).text() : await (await import('node:fs/promises')).readFile(url, 'utf8');
    const block = sql.match(/do \$\$\s*begin\s*if exists \(select 1 from public\.players\) then\s*return;\s*end if;\s*insert into public\.players \(name, stars, type, positions\) values[\s\S]*?on conflict \(name\) do nothing;\s*end \$\$;/);
    assert.ok(block, 'inserção da lista oficial protegida por "cadastro vazio"');
    assert.equal([...sql.matchAll(/insert into public\.players/g)].length, 1, 'nenhuma outra inserção de atletas no arquivo');
  });
});

suite('Campeonato — cabeça de chave joga na linha ou no gol (RN-160)', () => {
  const PL = [
    { id: 'l1', name: 'Renato', type: 'line' }, { id: 'l2', name: 'João', type: 'line' }, { id: 'l3', name: 'Marcelo', type: 'line' },
    { id: 'g1', name: 'João Marcos (Gol)', type: 'gk' }, { id: 'g2', name: 'Jarbas (Gol)', type: 'gk' },
  ];

  test('Cabeça de chave de linha entra no topo da linha, uma vez só; total = linha + goleiro', async () => {
    const d = await import('../src/domain/index.js');
    const c = d.setTeam(d.createChampionship(), 't1', { name: 'Azul', seed: 'Renato', goalkeeper: 'João Marcos (Gol)', roster: 'João\nRenato\nMarcelo' }, PL).state;
    const t = c.teams[0];
    assert.deepEqual(t.roster.map((p) => p.name), ['Renato', 'João', 'Marcelo'], 'sem repetir o Renato');
    assert.equal(t.goalkeeper.name, 'João Marcos (Gol)');
    const lu = d.teamLineup(t, PL);
    assert.deepEqual([lu.seedRole, lu.line.length, lu.total], ['line', 3, 4]);
  });

  test('Cabeça de chave goleiro vira o goleiro titular e não entra na linha', async () => {
    const d = await import('../src/domain/index.js');
    const res = d.setTeam(d.createChampionship(), 't1', { name: 'Azul', seed: 'Jarbas (Gol)', goalkeeper: '', roster: 'João\nMarcelo' }, PL);
    const t = res.state.teams[0];
    assert.deepEqual(t.goalkeeper, { pid: 'g2', name: 'Jarbas (Gol)' });
    assert.deepEqual(t.roster.map((p) => p.name), ['João', 'Marcelo']);
    const lu = d.teamLineup(t, PL);
    assert.deepEqual([lu.seedRole, lu.line.length, lu.total], ['gk', 2, 3], 'conta o cabeça de chave uma vez, no gol');
    assert.ok(!res.warnings.some((w) => /saiu do gol/.test(w)));
  });

  test('Cabeça de chave goleiro com outro goleiro informado: ele fica no gol e o app avisa', async () => {
    const d = await import('../src/domain/index.js');
    const res = d.setTeam(d.createChampionship(), 't1', { name: 'Azul', seed: 'Jarbas (Gol)', goalkeeper: 'João Marcos (Gol)', roster: 'João' }, PL);
    assert.equal(res.state.teams[0].goalkeeper.name, 'Jarbas (Gol)');
    assert.ok(res.warnings.some((w) => /Jarbas \(Gol\) é cabeça de chave e goleiro.*João Marcos \(Gol\) saiu do gol/.test(w)));
  });

  test('Colar as equipes: cabeça de chave goleiro também vai para o gol', async () => {
    const d = await import('../src/domain/index.js');
    const text = 'A\nCabeça: Jarbas (Gol)\nJoão\n\nB\nCabeça: Renato\nGoleiro: João Marcos (Gol)\nMarcelo\n\nC\nx\n\nD\ny';
    const { teams } = d.parseTeamsText(text, PL);
    assert.deepEqual([teams[0].goalkeeper.name, teams[0].roster.map((p) => p.name)], ['Jarbas (Gol)', ['João']]);
    assert.deepEqual(teams[1].roster.map((p) => p.name), ['Renato', 'Marcelo']);
  });

  test('Equipe salva antes da regra (goleiro cabeça de chave guardado na linha) é mostrada certa', async () => {
    const d = await import('../src/domain/index.js');
    const old = { id: 't1', name: 'Azul', seed: { pid: 'g2', name: 'Jarbas (Gol)' }, goalkeeper: null, roster: [{ pid: 'g2', name: 'Jarbas (Gol)' }, { pid: 'l2', name: 'João' }] };
    const lu = d.teamLineup(old, PL);
    assert.deepEqual([lu.seedRole, lu.goalkeeper.name, lu.line.map((p) => p.name), lu.total], ['gk', 'Jarbas (Gol)', ['João'], 2]);
  });
});

suite('Campeonato — ordem livre dos jogos (RN-169)', () => {
  test('Sobe/desce jogos em qualquer ordem; rodadas renumeradas; classificação não muda', async () => {
    const d = await import('../src/domain/index.js');
    let c = d.setGroupScore(d.createChampionship(), 'g1', 2, 1).state;
    const before = JSON.stringify(d.standings(c).rows);
    c = d.moveGroupMatch(c, 'g6', -1).state;
    for (let i = 0; i < 4; i++) c = d.moveGroupMatch(c, 'g6', -1).state;
    assert.deepEqual(c.group.map((m) => m.id), ['g6', 'g1', 'g2', 'g3', 'g4', 'g5']);
    assert.deepEqual(c.group.map((m) => m.round), [1, 1, 2, 2, 3, 3]);
    assert.equal(JSON.stringify(d.standings(c).rows), before);
    assert.throws(() => d.moveGroupMatch(c, 'g6', -1), /1º jogo/);
    assert.throws(() => d.moveGroupMatch(c, 'g5', 1), /último jogo/);
    c = d.moveGroupMatch(c, 'g1', 1).state;
    assert.deepEqual(c.group.map((m) => m.id).slice(0, 3), ['g6', 'g2', 'g1']);
  });

  test('Inverter os lados troca esquerda e direita e o placar acompanha as equipes', async () => {
    const d = await import('../src/domain/index.js');
    let c = d.setGroupScore(d.createChampionship(), 'g1', 3, 1).state; // t1 3 x 1 t4
    const before = JSON.stringify(d.standings(c).rows);
    c = d.swapGroupSides(c, 'g1').state;
    const m = c.group.find((x) => x.id === 'g1');
    assert.deepEqual([m.home, m.away, m.homeGoals, m.awayGoals], ['t4', 't1', 1, 3]);
    assert.equal(JSON.stringify(d.standings(c).rows), before);
    assert.equal(d.goalkeeperRanking(c).find((r) => r.tid === 't1').conceded, 1);
  });

  test('A ordem escolhida fica guardada (banco local e nuvem enxergam a mudança)', async () => {
    const d = await import('../src/domain/index.js');
    const { createStore, SCHEMA } = await import('../src/storage/storage.js');
    const { diffDb } = await import('../src/cloud/diff.js');
    const c0 = d.createChampionship({ id: 'ord' });
    const c1 = d.swapGroupSides(d.moveGroupMatch(d.moveGroupMatch(c0, 'g3', -1).state, 'g3', -1).state, 'g3').state;
    const store = createStore(null);
    store.save({ schema: SCHEMA, players: [], sessions: [], settings: {}, activeSessionId: null, championships: [c1] });
    const back = store.load().championships[0];
    assert.deepEqual(back.group.map((m) => [m.id, m.home, m.away]).slice(0, 2), [['g3', 't3', 't1'], ['g1', 't1', 't4']]);
    assert.deepEqual(diffDb({ championships: [c0] }, { championships: [c1] }).champs, ['ord']);
  });
});

suite('Campeonato — nomes com "(Gol)" no texto colado', () => {
  test('"Jarbas (Gol)" do cadastro fica inteiro; "(gol)" em nome fora do cadastro é só a marca de goleiro', async () => {
    const d = await import('../src/domain/index.js');
    const PL = [{ id: 'g2', name: 'Jarbas (Gol)', type: 'gk' }, { id: 'l1', name: 'Renato', type: 'line' }];
    const { teams } = d.parseTeamsText('A\nCabeça: Renato\nJarbas (Gol)\n\nB\nFulano (gol)\n\nC\nx\n\nD\ny', PL);
    assert.deepEqual(teams[0].goalkeeper, { pid: 'g2', name: 'Jarbas (Gol)' });
    assert.deepEqual(teams[1].goalkeeper, { pid: null, name: 'Fulano' });
  });
});

suite('Campeonato — dinâmica do sorteio: 1ª rodada, perdedores e vencedores (RN-170)', () => {
  const ids = (c) => c.group.map((m) => `${m.home}x${m.away}`);
  const first = async () => {
    const d = await import('../src/domain/index.js');
    return { d, c: d.setFirstRound(d.createChampionship(), ['t3', 't2', 't4', 't1']).state };
  };

  test('1ª rodada na ordem e nos lados do sorteio (Time 3 x Time 2, Time 4 x Time 1), sem voltar à ordem numérica', async () => {
    const { d, c } = await first();
    assert.deepEqual(ids(c).slice(0, 2), ['t3xt2', 't4xt1']);
    assert.deepEqual(c.group.map((m) => m.round), [1, 1, 2, 2, 3, 3]);
    assert.equal(d.bracketPlan(c), null, 'sem placar, a 2ª rodada ainda não existe');
    const after = d.setGroupScore(c, c.group[0].id, 1, 0).state;
    assert.deepEqual(ids(after).slice(0, 2), ['t3xt2', 't4xt1'], 'lançar placar não reordena a 1ª rodada');
    assert.throws(() => d.setFirstRound(after, ['t1', 't2', 't3', 't4']), /antes do primeiro placar/);
    assert.throws(() => d.setFirstRound(c, ['t1', 't1', 't3', 't4']), /4 equipes/);
  });

  test('Exemplo do dono: vitória do 3 e empate 4 x 1 → 3º jogo Time 2 x Time 4; 4º Time 3 x Time 1', async () => {
    const { d, c: c0 } = await first();
    let c = d.setGroupScore(c0, c0.group[0].id, 2, 0).state; // Time 3 2 x 0 Time 2
    const res = d.setGroupScore(c, c.group[1].id, 1, 1); // Time 4 1 x 1 Time 1 (empate: Time 4, da esquerda, é "perdedor")
    c = res.state;
    assert.deepEqual(ids(c), ['t3xt2', 't4xt1', 't2xt4', 't3xt1', 't3xt4', 't2xt1']);
    assert.ok(/Time 2 x Time 4 \(perdedores\)/.test(res.message));
    const p = d.bracketPlan(c);
    assert.deepEqual([p.l1, p.l2, p.w1, p.w2], ['t2', 't4', 't3', 't1']);
    // "perdedor para a chave" não mexe em pontos, vitórias, empates, derrotas nem gols
    const r = Object.fromEntries(d.standings(c).rows.map((x) => [x.tid, x]));
    assert.deepEqual([r.t4.points, r.t4.draws, r.t4.losses, r.t4.gd], [1, 1, 0, 0]);
    assert.deepEqual([r.t1.points, r.t1.draws, r.t1.wins], [1, 1, 0]);
    assert.deepEqual([r.t3.points, r.t2.points, r.t2.gd], [3, 0, -2]);
  });

  test('Empate duplo: os dois da esquerda fazem o jogo dos perdedores; os da direita, o dos vencedores', async () => {
    const { d, c: c0 } = await first();
    let c = d.setGroupScore(c0, c0.group[0].id, 0, 0).state;
    c = d.setGroupScore(c, c.group[1].id, 2, 2).state;
    assert.deepEqual(ids(c).slice(2, 4), ['t3xt4', 't2xt1']);
    assert.ok(d.standings(c).rows.every((x) => x.points === 1 && x.draws === 1));
  });

  test('Vitória nos dois jogos: perdedores x perdedores e vencedores x vencedores; 3ª rodada com o que sobra', async () => {
    const { d, c: c0 } = await first();
    let c = d.setGroupScore(c0, c0.group[0].id, 0, 1).state; // Time 2 vence
    c = d.setGroupScore(c, c.group[1].id, 3, 0).state; // Time 4 vence
    assert.deepEqual(ids(c), ['t3xt2', 't4xt1', 't3xt1', 't2xt4', 't2xt1', 't3xt4']);
    const pairs = new Set(c.group.map((m) => [m.home, m.away].sort().join('-')));
    assert.equal(pairs.size, 6, 'continua o turno único: 6 confrontos diferentes');
  });

  test('Jogos 3 a 6 esperam a 1ª rodada; corrigir a 1ª rodada remonta enquanto a 2ª não tem placar', async () => {
    const { d, c: c0 } = await first();
    let c = d.setGroupScore(c0, c0.group[0].id, 2, 0).state;
    assert.throws(() => d.setGroupScore(c, c.group[2].id, 1, 0), /1ª rodada/);
    c = d.setGroupScore(c, c.group[1].id, 1, 1).state;
    assert.deepEqual(ids(c).slice(2, 4), ['t2xt4', 't3xt1']);
    c = d.setGroupScore(c, c.group[1].id, 0, 2).state; // corrigido: Time 1 venceu → Time 4 perdedor de verdade
    assert.deepEqual(ids(c).slice(2, 4), ['t2xt4', 't3xt1']);
    c = d.setGroupScore(c, c.group[1].id, 3, 0).state; // agora Time 4 venceu
    assert.deepEqual(ids(c).slice(2, 4), ['t2xt1', 't3xt4']);
    c = d.setGroupScore(c, c.group[2].id, 1, 0).state; // 2ª rodada começou
    const locked = ids(c);
    c = d.setGroupScore(c, c.group[1].id, 0, 0).state;
    assert.deepEqual(ids(c), locked, 'com placar na 2ª rodada, nada é remontado sozinho');
  });

  test('Ordem manual que não forma uma 1ª rodada desliga a dinâmica (sem travar placares)', async () => {
    const d = await import('../src/domain/index.js');
    let c = d.moveGroupMatch(d.createChampionship(), 'g3', -1).state; // 1º e 2º jogos com a Equipe 1 nos dois
    assert.equal(d.bracketPlan(c), null);
    c = d.setGroupScore(c, 'g4', 1, 0).state;
    assert.equal(d.standings(c).playedCount, 1);
  });
});

suite('Campeonato — "Time N", cabeça de chave junto ao time e nomes sem reticências', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };

  test('Campeonato novo começa com Time 1 a Time 4; nome criativo vai entre parênteses no mesmo campo', async () => {
    const d = await import('../src/domain/index.js');
    let c = d.createChampionship();
    assert.deepEqual(c.teams.map((t) => d.teamName(c, t.id)), ['Time 1', 'Time 2', 'Time 3', 'Time 4']);
    c = d.setTeam(c, 't4', { name: 'Time 4 (Acquaforça)', seed: 'Renato' }, [{ id: 'l1', name: 'Renato', type: 'line' }]).state;
    assert.equal(d.teamName(c, 't4'), 'Time 4 (Acquaforça)');
    assert.equal(c.teams[3].name, 'Time 4 (Acquaforça)', 'sem campo extra: tudo no nome');
    assert.equal(d.teamSeedName(c, 't4'), 'Renato');
    assert.equal(d.teamSeedName(c, 't1'), '');
  });

  test('"Equipe N" salvo antes aparece como "Time N" (e o nome criativo é mantido)', async () => {
    const d = await import('../src/domain/index.js');
    const c = d.createChampionship();
    c.teams.forEach((t) => delete t.nick); // salvo antes do campo próprio do nome do time
    c.teams[0].name = 'Equipe 1';
    c.teams[3].name = 'Equipe 4 (Acquaforça)';
    c.teams[2].name = 'Equipe Verde';
    assert.deepEqual([d.teamName(c, 't1'), d.teamName(c, 't4'), d.teamName(c, 't3')], ['Time 1', 'Time 4 (Acquaforça)', 'Time 3 (Equipe Verde)']);
    assert.ok(d.standings(c).rows.some((r) => r.name === 'Time 4 (Acquaforça)'));
    assert.throws(() => d.setTeam(c, 't2', { nick: 'acquaforça' }), /Já existe um time/);
  });

  test('Tabela e jogos mostram o cabeça de chave junto ao time', async () => {
    const ui = await read('../src/ui/championship.js');
    assert.ok(/function teamCell\(c, tid\)[\s\S]*?teamParts\(c, tid\)[\s\S]*?class="seedn fit">👑/.test(ui));
    assert.ok(/<td class="tn">\$\{teamCell\(c, r\.tid\)\}<\/td>/.test(ui), 'classificação');
    assert.ok(/<span class="h">\$\{teamCell\(c, home\)\}[\s\S]*?<span class="a">\$\{teamCell\(c, away\)\}/.test(ui), 'jogos');
    assert.ok(!/Equipe 1 a 4|'👥 Equipes'|<th>Equipe<\/th>/.test(ui), 'textos da aba usam "Time"');
  });

  test('Nomes dos times sem reticências na tabela, nos jogos e nos pênaltis (RN-177: inteiros numa linha, fonte ajustada)', async () => {
    const css = await read('../css/app.css');
    for (const sel of ['.tbl.std td.tn', '.pen-row .pn']) {
      const rule = css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))?.[1] || '';
      assert.ok(rule, `regra ${sel} não encontrada`);
      assert.ok(!/ellipsis/.test(rule), `${sel} não corta o nome`);
    }
    const fit = css.match(/^\.fit \{([^}]*)\}/m)?.[1] || '';
    assert.ok(/white-space: nowrap/.test(fit) && !/ellipsis/.test(fit), 'nome inteiro numa linha, sem "…"');
  });
});

suite('Campeonato — "Time N" fixo, nome do time em campo próprio e 3 linhas (RN-172)', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };
  const PL = [{ id: 'l1', name: 'Vandame', type: 'line' }];

  test('"Time 1".."Time 4" é fixo pela posição; o nome do time vai no campo próprio, sem parênteses digitados', async () => {
    const d = await import('../src/domain/index.js');
    let c = d.createChampionship();
    assert.deepEqual(c.teams.map((t) => [d.teamLabel(t), t.nick]), [['Time 1', ''], ['Time 2', ''], ['Time 3', ''], ['Time 4', '']]);
    c = d.setTeam(c, 't4', { nick: 'Acquaforte F.C.', seed: 'Vandame' }, PL).state;
    assert.deepEqual(d.teamParts(c, 't4'), { label: 'Time 4', nick: 'Acquaforte F.C.', seed: 'Vandame' });
    assert.equal(c.teams[3].name, 'Time 4 (Acquaforte F.C.)', 'nome completo também guardado (backup e mensagens)');
    assert.equal(d.teamName(c, 't4'), 'Time 4 (Acquaforte F.C.)');
    // o número não muda, mesmo se alguém digitar outro "Time N" no nome
    c = d.setTeam(c, 't4', { nick: 'Time 9 (Imbatíveis)' }, PL).state;
    assert.equal(d.teamParts(c, 't4').label, 'Time 4');
    assert.throws(() => d.setTeam(c, 't1', { nick: 'x'.repeat(61) }), /máx\. 60/);
  });

  test('Nome antigo com parênteses vira nome do time sem perder nada', async () => {
    const d = await import('../src/domain/index.js');
    assert.equal(d.nickFromName('Time 4 (Acquaforte F.C.)'), 'Acquaforte F.C.');
    assert.equal(d.nickFromName('Equipe 2'), '');
    assert.equal(d.nickFromName('Equipe 3 (Furacão)'), 'Furacão');
    assert.equal(d.nickFromName('Azul'), 'Azul');
    const { teams } = d.parseTeamsText('Time 1 (Furacão)\nx\n\nTime 2\ny\n\nTime 3 (Os Craques)\nz\n\nTime 4\nw', PL);
    assert.deepEqual(teams.map((t) => t.nick), ['Furacão', '', 'Os Craques', '']);
    const again = d.applyTeamsText(d.createChampionship(), d.teamsText({ teams }), PL).state;
    assert.deepEqual(again.teams.map((t) => t.nick), ['Furacão', '', 'Os Craques', '']);
  });

  test('Tela: identificação em 3 linhas (Time N, nome do time, cabeça de chave) na tabela e nos jogos', async () => {
    const ui = await read('../src/ui/championship.js');
    const cell = ui.match(/function teamCell\(c, tid\) \{([\s\S]*?)\n\}/)?.[1] || '';
    const order = ['class="tnum fit"', 'class="tnick fit"', 'class="seedn fit"'].map((k) => cell.indexOf(k));
    assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], 'Time N → nome do time → cabeça de chave');
    assert.ok(/data-input="m:nick"/.test(ui), 'campo próprio para o nome do time na janela');
    assert.ok(/class="team-num">\$\{esc\(teamParts\(c, m\.tid\)\.label\)\}/.test(ui), 'número fixo mostrado (não editável)');
    const css = await read('../css/app.css');
    for (const k of ['.tnum', '.tnick']) assert.ok(new RegExp(`^\\${k} \\{[^}]*display: block`, 'm').test(css), `${k} em linha própria`);
    assert.ok(/^\.fit \{[^}]*word-break: normal[^}]*hyphens: none/m.test(css), 'sem quebrar palavras no meio');
  });

  test('Tabela com todas as colunas P a SG, numéricas centralizadas e margem até a borda direita', async () => {
    const ui = await read('../src/ui/championship.js');
    const head = ui.match(/<table class="tbl std">\s*<thead><tr>([\s\S]*?)<\/tr><\/thead>/)?.[1] || '';
    const cols = [...head.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    assert.deepEqual(cols, ['#', 'Time', 'P', 'J', 'V', 'E', 'D', 'GP', 'GC', 'SG']);
    const css = await read('../css/app.css');
    assert.ok(/^\.tbl\.std th:nth-child\(n\+3\), \.tbl\.std td:nth-child\(n\+3\) \{[^}]*text-align: center/m.test(css), 'P a SG centralizadas');
    assert.ok(/^\.tbl\.std th:nth-child\(n\+3\) \{ width: 22px; \}/m.test(css), 'colunas numéricas com a mesma largura');
    assert.ok(/^\.tbl\.std th:last-child, \.tbl\.std td:last-child \{ padding-right: 7px; \}/m.test(css), 'SG com margem até a borda');
  });
});

suite('Campeonato — lances: gol, assistência e gol contra; artilharia e menção honrosa automáticas (RN-173)', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };
  const PL = [{ id: 'p1', name: 'Igor', type: 'line' }, { id: 'p2', name: 'Thiago', type: 'line' }, { id: 'p3', name: 'Renato', type: 'line' }];
  const setup = async () => {
    const d = await import('../src/domain/index.js');
    let c = d.createChampionship();
    c = d.setTeam(c, 't1', { nick: 'Azul', seed: 'Igor', roster: 'Thiago' }, PL).state;
    c = d.setTeam(c, 't4', { nick: 'Branco', seed: 'Renato' }, PL).state;
    return { d, c }; // 1º jogo: t1 (esquerda) x t4 (direita)
  };
  const ev = (d, side, type, scorer, assist) => d.makeEvent({ side, type, scorer, assist }, PL);

  test('Sem a palavra "fixo" ao lado do Time N', async () => {
    const ui = await read('../src/ui/championship.js');
    assert.ok(!/fixo<\/small>|>fixo</.test(ui));
    assert.ok(/class="team-num">\$\{esc\(teamParts\(c, m\.tid\)\.label\)\}<\/div>/.test(ui), 'Time N continua aparecendo (não editável)');
  });

  test('Gol com assistência opcional; gol contra nunca tem assistência', async () => {
    const { d } = await setup();
    const g1 = ev(d, 'home', 'goal', 'Igor', 'Thiago');
    assert.deepEqual([g1.scorer, g1.assist], [{ pid: 'p1', name: 'Igor' }, { pid: 'p2', name: 'Thiago' }]);
    assert.equal(ev(d, 'home', 'goal', 'Igor', '').assist, null, 'assistência pode ficar vazia');
    assert.equal(ev(d, 'away', 'own', 'Renato', 'Igor').assist, null, 'gol contra ignora assistência');
    assert.throws(() => ev(d, 'home', 'goal', 'Igor', 'igor'), /outro jogador/);
    assert.throws(() => ev(d, 'home', 'goal', ''), /autor/);
    assert.deepEqual(d.creditedGoals([g1, ev(d, 'away', 'own', 'Renato')]), { home: 2, away: 0 }, 'gol contra do jogador da direita conta para a esquerda');
  });

  test('Placar e lances consistentes: lances não passam do placar; apagar o placar apaga os lances', async () => {
    const { d, c: c0 } = await setup();
    const id = c0.group[0].id;
    const evs = [ev(d, 'home', 'goal', 'Igor', 'Thiago'), ev(d, 'away', 'own', 'Renato')];
    assert.throws(() => d.setGroupScore(c0, id, 1, 0, evs), /mais gols nos lances/);
    let c = d.setGroupScore(c0, id, 3, 1, evs).state; // 1 gol da esquerda e 1 da direita ainda sem autor: permitido
    assert.equal(c.group[0].events.length, 2);
    assert.deepEqual(d.goalsWithoutAuthor(c).length, 1);
    c = d.setGroupScore(c, id, 2, 0).state; // só o placar: os lances continuam
    assert.equal(c.group[0].events.length, 2);
    assert.throws(() => d.setGroupScore(c, id, 1, 0), /mais gols nos lances/);
    c = d.setGroupScore(c, id, null, null).state;
    assert.deepEqual(c.group[0].events, []);
  });

  test('Resuminho por time: gol "Autor (Assistência)"; gol contra "Autor (contra)" embaixo do time do jogador', async () => {
    const { d, c: c0 } = await setup();
    const c = d.setGroupScore(c0, c0.group[0].id, 2, 0, [ev(d, 'home', 'goal', 'Igor', 'Thiago'), ev(d, 'away', 'own', 'Renato')]).state;
    const s = d.matchSummary(c.group[0]);
    assert.deepEqual(s.home.map((x) => [x.type, x.text]), [['goal', 'Igor (Thiago)']]);
    assert.deepEqual(s.away.map((x) => [x.type, x.text]), [['own', 'Renato (contra)']]);
    const sw = d.swapGroupSides(c, c.group[0].id).state; // lados invertidos: cada lance segue o time do jogador
    assert.deepEqual(d.matchSummary(sw.group[0]).away.map((x) => x.text), ['Igor (Thiago)']);
    assert.deepEqual(d.creditedGoals(sw.group[0].events), { home: 0, away: 2 });
  });

  test('Artilharia automática pelos jogos (gol contra não conta) e menção honrosa ao maior assistente', async () => {
    const { d, c: c0 } = await setup();
    let c = d.setGroupScore(c0, c0.group[0].id, 3, 1, [
      ev(d, 'home', 'goal', 'Igor', 'Thiago'), ev(d, 'home', 'goal', 'Igor'), ev(d, 'home', 'goal', 'Thiago', 'Igor'), ev(d, 'away', 'goal', 'Renato'),
    ]).state;
    c = d.setGroupScore(c, c.group[1].id, 0, 1, [ev(d, 'home', 'own', 'Fulano')]).state; // gol contra: ninguém ganha gol
    const sc = d.scorerRanking(c);
    assert.deepEqual(sc.map((r) => [r.name, r.goals, r.position]), [['Igor', 2, 1], ['Renato', 1, 2], ['Thiago', 1, 2]]);
    assert.ok(!sc.some((r) => r.name === 'Fulano'));
    assert.deepEqual(d.assistRanking(c).map((r) => [r.name, r.assists]), [['Igor', 1], ['Thiago', 1]]);
    assert.deepEqual(d.honorableMention(c).map((r) => r.name), ['Igor', 'Thiago'], 'empate: os dois recebem a menção');
    c = d.setGroupScore(c, c.group[0].id, 4, 1, [...c.group[0].events, ev(d, 'home', 'goal', 'Igor', 'Thiago')]).state;
    assert.deepEqual(d.honorableMention(c).map((r) => [r.name, r.assists]), [['Thiago', 2]]);
    assert.equal(d.scorerRanking(c)[0].goals, 3);
  });

  test('Semifinal e final guardam os lances e somam na artilharia', async () => {
    const d = await import('../src/domain/index.js');
    let c = withScores(BY_GD); // ordem t1, t2, t4, t3 → sf1 t1 x t3, sf2 t2 x t4
    c = d.setSemifinalScore(c, 'sf1', 1, 0, [d.makeEvent({ side: 'home', type: 'goal', scorer: 'Ari' })]).state;
    c = d.setSemifinalScore(c, 'sf2', 0, 1).state;
    c = d.setFinalScore(c, 1, 0, [d.makeEvent({ side: 'home', type: 'goal', scorer: 'Ari', assist: 'Bia' })]).state;
    c = d.setSemifinalScore(c, 'sf1', 2, 0).state; // corrigir só o placar mantém o lance
    assert.equal(d.semifinals(c).matches.find((m) => m.id === 'sf1').events.length, 1);
    assert.deepEqual(d.scorerRanking(c).map((r) => [r.name, r.goals]), [['Ari', 2]]);
    assert.deepEqual(d.honorableMention(c).map((r) => r.name), ['Bia']);
  });

  test('Tela: lances embaixo de cada time, verde/vermelho, prêmios sem lançamento manual de gol', async () => {
    const ui = await read('../src/ui/championship.js');
    assert.ok(/<span class="h">\$\{teamCell\(c, home\)\}\$\{eventsList\(sum\.home\)\}<\/span>/.test(ui) && /\$\{teamCell\(c, away\)\}\$\{eventsList\(sum\.away\)\}/.test(ui));
    assert.ok(/class="ev \$\{e\.type === 'own' \? 'og' : 'g'\}"/.test(ui));
    assert.ok(/Menção honrosa/.test(ui) && /honorableMention\(c\)/.test(ui));
    assert.ok(!/data-act="cgoal-new"/.test(ui), 'sem botão de lançar gol manual na premiação');
    assert.ok(/data-act="cev-new" data-side="\$\{side\}" data-type="goal"/.test(ui) && /data-type="own"/.test(ui), 'gol e gol contra na janela do jogo');
    const css = await read('../css/app.css');
    assert.ok(/^\.ev\.g \{ color: var\(--goal-fg\); \}/m.test(css) && /^\.ev\.og \{ color: var\(--danger-fg\); \}/m.test(css));
    // verde legível nos dois temas (contraste ≥ 4,5:1 sobre o fundo dos cartões)
    const hex = (h) => h.match(/\w\w/g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const lum = (h) => { const [r, g, b] = hex(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const vars = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
    const light = vars(css.match(/:root \{([\s\S]*?)\}/)[1]);
    const dark = vars(css.match(/:root\[data-theme="dark"\] \{([\s\S]*?)\}/)[1]);
    for (const [n, v] of [['claro', light], ['escuro', dark]]) assert.ok(ratio(v['goal-fg'], v.surface) >= 4.5, `verde do gol no tema ${n}`);
  });
});

suite('Campeonato — nome do time longo (até 60 caracteres)', () => {
  test('"Tudo Nosso Nada Deles FC" e nomes maiores são salvos e exibidos inteiros', async () => {
    const d = await import('../src/domain/index.js');
    const longo = 'Tudo Nosso Nada Deles FC';
    const maior = 'Associação Atlética Tudo Nosso Nada Deles Futebol Clube 2026'; // 60 caracteres
    assert.equal(maior.length, 60);
    let c = d.setTeam(d.createChampionship(), 't2', { nick: longo }).state;
    assert.deepEqual(d.teamParts(c, 't2'), { label: 'Time 2', nick: longo, seed: '' });
    assert.equal(d.teamName(c, 't2'), `Time 2 (${longo})`);
    c = d.setTeam(c, 't3', { nick: maior }).state;
    assert.equal(d.teamParts(c, 't3').nick, maior, 'sem cortar nenhum caractere');
    assert.ok(d.standings(c).rows.some((r) => r.name === `Time 3 (${maior})`));
    const back = d.applyTeamsText(d.createChampionship(), d.teamsText(c)).state; // ida e volta pelo texto colado
    assert.deepEqual([d.teamParts(back, 't2').nick, d.teamParts(back, 't3').nick], [longo, maior]);
    assert.equal(d.CHAMP_RULES.maxNameLength, 60);
  });

  test('O campo da janela usa o mesmo limite (maxlength) e o nome nunca é cortado (RN-177: uma linha, fonte ajustada)', async () => {
    const read = async (rel) => {
      const url = new URL(rel, import.meta.url);
      if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
      return (await import('node:fs/promises')).readFile(url, 'utf8');
    };
    const ui = await read('../src/ui/championship.js');
    assert.ok(/id="m-tnick" data-input="m:nick"[^>]*maxlength="\$\{CHAMP_RULES\.maxNameLength\}"/.test(ui));
    const css = await read('../css/app.css');
    assert.ok(/class="tnick fit"/.test(ui) && !/^\.tnick \{[^}]*ellipsis/m.test(css) && !/^\.fit \{[^}]*ellipsis/m.test(css));
  });
});

suite('Campeonato — placar automático pelos lances, lados simétricos e desfazer (RN-174)', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };
  const PL = [{ id: 'p1', name: 'Isaías', type: 'line' }, { id: 'p2', name: 'Balão', type: 'line' }, { id: 'p3', name: 'Erik', type: 'line' }];

  test('O placar é exatamente o que os lances dão (gol → próprio lado; gol contra → adversário); sem lance = 0 x 0', async () => {
    const d = await import('../src/domain/index.js');
    const c0 = d.createChampionship();
    const id = c0.group[0].id; // Time 1 (esquerda) x Time 4 (direita)
    const E = (side, type, s, a) => d.makeEvent({ side, type, scorer: s, assist: a }, PL);
    let c = d.setMatchEvents(c0, id, [E('home', 'goal', 'Isaías', 'Balão'), E('home', 'own', 'Fulano'), E('away', 'own', 'Erik')]).state;
    const m = c.group.find((x) => x.id === id);
    assert.deepEqual([m.homeGoals, m.awayGoals], [2, 1], 'gol do Isaías + contra do Erik para a esquerda; contra do Fulano para a direita');
    assert.equal(m.events.length, 3);
    c = d.setMatchEvents(c, id, m.events.slice(0, 1)).state; // tirou dois lances: o placar acompanha
    assert.deepEqual([c.group[0].homeGoals, c.group[0].awayGoals], [1, 0]);
    c = d.setMatchEvents(c, id, []).state;
    assert.deepEqual([c.group[0].homeGoals, c.group[0].awayGoals], [0, 0], 'jogo sem gol: 0 x 0');
  });

  test('Semifinal e final também têm o placar pelos lances', async () => {
    const d = await import('../src/domain/index.js');
    let c = withScores(BY_GD);
    c = d.setMatchEvents(c, 'sf1', [d.makeEvent({ side: 'away', type: 'goal', scorer: 'Ari' })]).state;
    const sf1 = d.semifinals(c).matches.find((x) => x.id === 'sf1');
    assert.deepEqual([sf1.homeGoals, sf1.awayGoals, sf1.winner], [0, 1, 't3']);
    c = d.setMatchEvents(c, 'sf2', []).state; // 0 x 0: avança o 2º colocado
    c = d.setMatchEvents(c, 'final', [d.makeEvent({ side: 'home', type: 'own', scorer: 'Bia' })]).state;
    const f = d.finalMatch(c);
    assert.deepEqual([f.homeGoals, f.awayGoals, f.champion], [0, 1, 't2']);
  });

  test('Janela do jogo: sem +/− solto, placar pelos lances, os dois lados com o mesmo tamanho e botão Desfazer', async () => {
    const ui = await read('../src/ui/championship.js');
    const modal = ui.match(/function scoreModal\(c, m\) \{([\s\S]*?)\n\}/)?.[1] || '';
    assert.ok(modal.length > 0);
    assert.ok(!/cs-step|stepper/.test(modal), 'sem botões de mudar o placar à mão');
    assert.ok(/const cr = creditedGoals\(m\.events\)/.test(modal) && /id="sb-home">\$\{cr\.home\}/.test(modal) && /id="sb-away">\$\{cr\.away\}/.test(modal));
    assert.ok(/data-act="cev-undo"/.test(ui), 'botão Desfazer');
    const css = await read('../css/app.css');
    assert.ok(/^\.sb \{[^}]*grid-template-columns: minmax\(0, 1fr\) 24px minmax\(0, 1fr\)/m.test(css), 'duas colunas iguais');
    assert.ok(/^\.sb-num \{[^}]*width: 76px; height: 64px/m.test(css), 'caixa do número com tamanho fixo nos dois lados');
    const app = await read('../src/ui/app.js');
    assert.ok(/'cev-undo': \(\) => \{\s*const m = app\.ui\.modal;\s*if \(m\.events\?\.length\) m\.events\.pop\(\);/.test(app), 'desfaz o último lance');
    assert.ok(/champExec\(\(c\) => setMatchEvents\(c, m\.id, m\.events\)\)/.test(app), 'salvar grava os lances e o placar sai deles');
    assert.ok(!/'cs-step'/.test(app));
  });
});

suite('Campeonato — jogos: times alinhados pelo topo e nome/lances em uma linha (RN-175)', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };
  const rule = (css, sel) => css.match(new RegExp(`^${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))?.[1] || '';

  test('Os dois lados do jogo ficam alinhados pelo topo, com o placar entre eles', async () => {
    const css = await read('../css/app.css');
    const ml = rule(css, '.mline');
    assert.ok(/align-items: start/.test(ml), 'lados pelo topo');
    assert.ok(/grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/.test(ml), 'placar no meio, lados com a mesma largura');
    assert.ok(/align-self: start/.test(rule(css, '.mline .score')));
  });

  test('Nome do time e lances em uma linha, sem reduzir a fonte e sem rolar a tela (cada lado contém o excesso)', async () => {
    const css = await read('../css/app.css');
    assert.ok(/white-space: nowrap/.test(rule(css, '.mline .tnum, .mline .tnick, .mline .seedn, .mline .ev')), 'sem quebra de linha');
    const side = rule(css, '.mline .h, .mline .a');
    assert.ok(/white-space: nowrap/.test(side) && /overflow-x: auto/.test(side) && /min-width: 0/.test(side), 'excesso contido no próprio lado');
    assert.ok(!/ellipsis/.test(side), 'sem reticências');
    assert.ok(/font-size: 13px/.test(rule(css, '.mline .tnick')) && /font-size: 15px/.test(rule(css, '.mline .tnum')), 'fonte do nome mantida');
    assert.ok(/font-size: 11\.5px/.test(rule(css, '.ev')), 'fonte dos lances mantida');
  });
});

suite('Campeonato — jogos: fonte se ajusta para nome e lances caberem em uma linha (RN-175)', () => {
  test('Texto longo encolhe só o necessário (mínimo legível) e cabe na largura do lado; texto curto fica com a fonte normal', async () => {
    if (typeof document === 'undefined') return; // medição de layout: só no navegador (tests/index.html)
    const { fitMatchTexts, MIN_FIT_PX } = await import('../src/ui/fit.js');
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:-9999px;top:0;width:300px;font-family:sans-serif';
    const side = 'display:block;white-space:nowrap;overflow-x:auto;width:120px;font-weight:700';
    box.innerHTML = `<div class="mline"><span class="h" style="${side}">
        <span class="tnum" style="display:block;white-space:nowrap;font-size:15px">Time 2</span>
        <span class="tnick" style="display:block;white-space:nowrap;font-size:13px">Tudo Nosso Nada Deles F.C.</span>
        <span class="ev" style="display:block;white-space:nowrap;font-size:11.5px">⚽ Isaías (Jonathan (Cabeção))</span></span></div>`;
    document.body.appendChild(box);
    try {
      fitMatchTexts(box);
      const [num, nick, ev] = ['.tnum', '.tnick', '.ev'].map((s) => box.querySelector(s));
      assert.equal(num.style.fontSize, '', '"Time 2" cabe: fonte normal');
      for (const [el, orig] of [[nick, 13], [ev, 11.5]]) {
        const px = parseFloat(el.style.fontSize);
        assert.ok(px >= MIN_FIT_PX && px < orig, `encolheu de ${orig}px para ${px}px (mínimo ${MIN_FIT_PX}px)`);
        assert.ok(el.scrollWidth <= el.clientWidth + 0.5 || px === MIN_FIT_PX, `${el.textContent} cabe numa linha`);
        assert.ok(el.getBoundingClientRect().height < px * 2, 'uma linha só');
      }
    } finally {
      box.remove();
    }
  });

  test('A tela chama o ajuste depois de cada desenho e ao girar o celular', async () => {
    const read = async (rel) => {
      const url = new URL(rel, import.meta.url);
      if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
      return (await import('node:fs/promises')).readFile(url, 'utf8');
    };
    const app = await read('../src/ui/app.js');
    assert.ok(/root\.innerHTML = html;\n\s*fitMatchTexts\(root\);/.test(app), 'depois de desenhar');
    assert.ok(/addEventListener\('resize', \(\) => fitMatchTexts\(root\)\)/.test(app), 'ao girar/redimensionar');
    const fit = await read('../src/ui/fit.js');
    assert.ok(/export const MIN_FIT_PX = 8\.5;/.test(fit) && /\.mline \.tnick/.test(fit) && /\.mline \.ev/.test(fit) && /, \.fit'/.test(fit));
  });
});

suite('Campeonato — regulamento editável pelo administrador (RN-176)', () => {
  const base = () => createChampionship({ title: 'Teste', id: 'c1', now: '2027-03-01T10:00:00Z' });

  test('Sem edição, o campeonato usa o texto padrão', () => {
    const c = base();
    assert.equal(regulationOf(c), CHAMP_REGULATION);
    assert.equal(quickOf(c), CHAMP_QUICK);
    assert.equal(regulationCustom(c), false);
  });

  test('O texto padrão vai e volta pelo editor sem mudar nada', () => {
    assert.deepEqual(parseRegulationText(regulationText(CHAMP_REGULATION)), CHAMP_REGULATION.map((s) => ({ title: s.title, items: [...s.items] })));
    assert.deepEqual(parseQuickText(quickText(CHAMP_QUICK)), CHAMP_QUICK.map((q) => ({ ...q })));
    const r = setRegulation(base(), { regulation: regulationText(CHAMP_REGULATION), quick: quickText(CHAMP_QUICK) });
    assert.equal(r.state.regulation, null, 'igual ao padrão: continua seguindo o padrão');
    assert.equal(r.state.quick, null);
  });

  test('Alterar uma regra grava só neste campeonato, sem mexer no original', () => {
    const c = base();
    const txt = regulationText(CHAMP_REGULATION).replace('2 tempos de 10 minutos cada.', '2 tempos de 12 minutos cada.');
    const q = quickText(CHAMP_QUICK).replace('2 tempos de 10 min', '2 tempos de 12 min');
    const r = setRegulation(c, { regulation: txt, quick: q });
    assert.equal(r.message, 'Regulamento atualizado.');
    assert.ok(regulationOf(r.state)[1].items.includes('2 tempos de 12 minutos cada.'));
    assert.ok(quickOf(r.state)[0].text.startsWith('2 tempos de 12 min'));
    assert.equal(quickOf(r.state)[0].icon, '⏱');
    assert.equal(regulationCustom(r.state), true);
    assert.equal(c.regulation, null, 'comando não muta o campeonato recebido');
    assert.ok(CHAMP_REGULATION[1].items.includes('2 tempos de 10 minutos cada.'), 'texto padrão intacto');
  });

  test('Formato: linha em branco separa blocos, 1ª linha é o título, marcador "-" é opcional', () => {
    const s = parseRegulationText('1. Geral\r\n- Regra A\n  •  Regra   B  \n\n\n2. Outra\nRegra C');
    assert.deepEqual(s, [{ title: '1. Geral', items: ['Regra A', 'Regra B'] }, { title: '2. Outra', items: ['Regra C'] }]);
    assert.deepEqual(parseQuickText('Pontos: V 3 · E 1\n🟨 Cartões: 2 amarelos = vermelho'),
      [{ icon: '', title: 'Pontos', text: 'V 3 · E 1' }, { icon: '🟨', title: 'Cartões', text: '2 amarelos = vermelho' }]);
  });

  test('Texto vazio, linha sem "Título: texto" ou grande demais é recusado', () => {
    assert.throws(() => setRegulation(base(), { regulation: '  \n ', quick: 'A: b' }), /./);
    assert.throws(() => setRegulation(base(), { regulation: 'A', quick: '' }), /./);
    assert.throws(() => parseQuickText('Sem dois pontos'), /./);
    assert.throws(() => parseQuickText('Título:   '), /./);
    assert.throws(() => parseRegulationText('x'.repeat(9000)), /./);
    assert.throws(() => parseRegulationText(`T\n${'y'.repeat(401)}`), /./);
  });

  test('Restaurar o padrão e herdar no próximo campeonato', () => {
    const edited = setRegulation(base(), { regulation: 'Regras\nSó uma', quick: 'Tempo: 15 min' }).state;
    const next = createChampionship({ title: 'Próximo', id: 'c2', from: edited });
    assert.deepEqual(regulationOf(next), [{ title: 'Regras', items: ['Só uma'] }]);
    assert.equal(quickOf(next)[0].text, '15 min');
    assert.ok(next.regulation !== edited.regulation, 'cópia, não o mesmo objeto');
    const back = resetRegulation(edited);
    assert.equal(back.state.regulation, null);
    assert.equal(regulationOf(back.state), CHAMP_REGULATION);
    assert.equal(createChampionship({ title: 'Sem base', id: 'c3' }).regulation, null);
  });
});

suite('Campeonato — nome do time padronizado em toda a aba (RN-177)', () => {
  const read = async (rel) => {
    const url = new URL(rel, import.meta.url);
    if (typeof document !== 'undefined') return (await fetch(url, { cache: 'no-store' })).text();
    return (await import('node:fs/promises')).readFile(url, 'utf8');
  };
  const rule = (css, sel) => {
    const i = css.indexOf(`\n${sel} {`);
    return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
  };

  test('Blocos: Time N, nome do time e cabeça de chave, cada linha com ajuste de fonte (fit)', async () => {
    const ui = await read('../src/ui/championship.js');
    assert.ok(ui.includes('<span class="tnum fit">${esc(p.label)}</span>${p.nick ? `<span class="tnick fit">${esc(p.nick)}</span>`'), 'Time N e nome');
    assert.ok(ui.includes('<small class="seedn fit">👑 ${esc(p.seed)}</small>'), 'cabeça de chave');
    for (const where of ['<td class="tn">${teamCell(c, r.tid)}', '<span class="sb-team">${teamCell(c, m.home)}', '<span class="h">${teamCell(c, home)}'])
      assert.ok(ui.includes(where), `bloco usado em ${where}`);
    assert.ok(/<span class="tnick fit">\$\{esc\(teamParts\(c, t\.id\)\.nick\)\}/.test(ui), 'aba Times');
    assert.ok((ui.match(/teamSub\(c, r\.tid, r\.team\)/g) || []).length === 2, 'prêmios: time em 2 linhas embaixo do atleta');
  });

  test('Nenhum nome de time solto: em frases e títulos ele vem protegido (teamIn/namesIn)', async () => {
    const ui = await read('../src/ui/championship.js');
    const loose = ui.split('\n').filter((l) => /esc\(teamName\(/.test(l))
      .filter((l) => !/aria-label=|class="tin fit">\$\{esc\(teamName|const names = c\.teams\.map|pill chall fit|tin fit">\(\$\{esc\(teamName/.test(l));
    assert.deepEqual(loose, [], 'todo nome de time em texto passa por teamIn/namesIn ou por elemento .fit');
    for (const call of ['namesIn(c, semifinalNote(c, m))', 'namesIn(c, n)', 'namesIn(c, w)', '<b class="ev-tname">${teamIn(c, tid)}</b>', 'const name = (side) => teamIn(c,'])
      assert.ok(ui.includes(call), call);
  });

  test('CSS: .fit numa linha, sem reticências, sem quebra no meio; tabelas com largura fixa', async () => {
    const css = await read('../css/app.css');
    const fit = rule(css, '.fit');
    assert.ok(/white-space: nowrap/.test(fit) && /max-width: 100%/.test(fit) && /overflow-x: auto/.test(fit), fit);
    assert.ok(!/ellipsis/.test(fit) && !/break-word|anywhere/.test(fit));
    assert.ok(/display: inline-block/.test(rule(css, '.tin')));
    assert.ok(!/overflow-wrap: break-word/.test(rule(css, '.tnick')) && !/break-word/.test(rule(css, '.seedn')), 'blocos não quebram no meio');
    assert.ok(/table-layout: fixed/.test(rule(css, '.tbl.std')) && /table-layout: fixed/.test(rule(css, '.tbl.aw')), 'tabelas não alargam a tela');
    const fitJs = await read('../src/ui/fit.js');
    assert.ok(/FIT_SELECTOR = '[^']*\.fit'/.test(fitJs), 'o ajuste vale para toda a classe .fit');
  });

  test('namesIn protege cada nome inteiro (o mais longo primeiro) e escapa o resto do texto', () => {
    // mesma lógica do namesIn da tela, aplicada a nomes de teste
    const names = ['Time 2 (Tudo Nosso Nada Deles F.C.)', 'Time 1'].sort((a, b) => b.length - a.length);
    const re = new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
    const out = 'Empate: avança Time 2 (Tudo Nosso Nada Deles F.C.), 2º. Time 1 fora.'.replace(re, (n) => `[${n}]`);
    assert.equal(out, 'Empate: avança [Time 2 (Tudo Nosso Nada Deles F.C.)], 2º. [Time 1] fora.');
  });

  test('No navegador: nome longo encolhe e fica inteiro numa linha (bloco estreito e dentro de frase)', async () => {
    if (typeof document === 'undefined') return;
    const { fitMatchTexts, MIN_FIT_PX } = await import('../src/ui/fit.js');
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:-9999px;top:0;width:160px;font-family:sans-serif;font-size:14px';
    const fitCss = 'white-space:nowrap;max-width:100%;overflow-x:auto';
    box.innerHTML = `<span class="tnick fit" style="display:block;font-weight:700;${fitCss}">Tudo Nosso Nada Deles F.C.</span>
      <p style="margin:0">Vez de <b><span class="tin fit" style="display:inline-block;${fitCss}">Time 2 (Tudo Nosso Nada Deles F.C.)</span></b></p>
      <span class="tnum fit" style="display:block;${fitCss}">Time 1</span>`;
    document.body.appendChild(box);
    try {
      fitMatchTexts(box);
      const [nick, tin, num] = ['.tnick', '.tin', '.tnum'].map((s) => box.querySelector(s));
      assert.equal(num.style.fontSize, '', 'nome curto: fonte normal');
      for (const el of [nick, tin]) {
        const px = parseFloat(el.style.fontSize);
        assert.ok(px >= MIN_FIT_PX && px < 14, `${el.textContent}: ${px}px`);
        assert.ok(el.getBoundingClientRect().height < px * 2, 'uma linha só (sem "F.C." sozinho embaixo)');
      }
    } finally {
      box.remove();
    }
  });
});
