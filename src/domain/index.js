// API pública do domínio. A interface (src/ui) e a persistência (src/storage) importam SOMENTE daqui.
// Nada nesta pasta pode depender de DOM, window, localStorage ou da interface (verificado em testes).
//
// Mapa dos módulos:
//   constants   posições, formações, estrelas, limites
//   stars       cálculo e formatação de estrelas (soma, média, mediana, amplitude)
//   players     cadastro: validação, filtros, snapshot
//   tactics     atribuição de função (D/M/A) e desvio tático
//   draw        sorteio otimizado, goleiros, ordem estratégica de saída
//   setup       plano da pelada, tolerância, limites e preparação do sorteio
//   session     estado da pelada, consultas, integridade e transação
//   tieRules    DECISÃO de vitória/empate (saída dupla, par ou ímpar, direito ao empate)
//   rotation    APLICAÇÃO do resultado: permanência, fila, divisão/recomposição
//   vests       coletes dupla-face (Amarelo/Azul) das equipes em campo
//   arrivals    atrasados
//   removals    retirada da rotação (sem motivo) e reposição automática em cascata
//   adjustments transferência, ordem, troca, goleiros, correção de permanência
//   balance     avisos de desequilíbrio
//   stats       desempenho e resumos
//   share       texto para WhatsApp
//   admin       permissões: visitante só lê × PIN mestre para qualquer alteração × senha master de estrelas (RN-149), formato do PIN
//   roster      importação da base de atletas em lote (lista em texto)
//   finance     presenças, pagamentos do dia, cashback, aportes, rankings semestrais, Pix e reset de testes
//   names       nome atual do cadastro propagado a todo o histórico pelo ID do atleta (RN-154)
//   championship campeonato semestral (4 equipes): grupos, desempate, semifinais, final/pênaltis, prêmios (RN-159 a RN-168)

export * from './constants.js';
export { isValidStars, sumStars, mean, median, range, formatStars, starsText } from './stars.js';
export { newId, normalizeName, nameKey, validatePlayer, snapshotPlayer, filterPlayers, playerDraft, togglePosition } from './players.js';
export { assignRoles, tacticalDeviation, formationText } from './tactics.js';
export { createRng } from './rng.js';
export { drawTeams, planTeamSizes, exitGroups, optimizeOrder, orderCost, staggerPattern, incompleteTarget, assignGoalkeepers, WEIGHTS } from './draw.js';
export { LIMITS, clampLinePerTeam, clampTolerance, clampTransferQty, planParticipation, goalkeeperNote, toleranceInfo, defaultTitle, prepareDraw,
  goalkeeperOrder, moveInGoalkeeperOrder, goalkeeperPreview,
  newCall, currentCall,
  lineSelectedCount, lineLimitStatus, toggleCallSelection, selectForCall, selectAllLine } from './setup.js';
export {
  DEFAULT_CONFIG, RuleError, createSession, redraw, startSession, finishSession,
  KICKOFF_DELAY_MIN, MAX_PELADA_HOURS, kickoffTime, clockOf, resolveFinishTime, redrawNeedsConfirm, REDRAW_CONFIRM_TEXT, finishConfirmation,
  teamPids, linePositions, positionOf, label, isComplete, queueLabel, player, teamStats, lineStarsRef, allTeamsInOrder, validate,
  usesGkQueue, goalkeeperLineup, goalkeeperPlaces,
} from './session.js';
export { SCENARIOS, fieldSituation, analyzeResult, drawHint, advantageStatus } from './tieRules.js';
export { registerResult, vestPreview } from './rotation.js';
export { VESTS, VEST_ORDER, vestOf, vestName, incomingVest, vestsText, ensureVests } from './vests.js';
export { addLatePlayer, lineInPlay } from './arrivals.js';
export { removePlayer, removePlayers, togglePick, logText } from './removals.js';
export { simulateTransfer, transferPlayers, movePlayerInOrder, swapPlayers, moveGoalkeeper, moveGoalkeeperInLineup, setPermanence } from './adjustments.js';
export { balanceWarnings, BALANCE_THRESHOLDS } from './balance.js';
export {
  playerStats, balanceSummary, gamesSummary, teamExitGroups, outGallery, gameBoard, drawLineup,
  RANKING_PERIODS, RANKING_SORTS, RANKING_MIN_GAMES, rankingSessions, historyRanking,
} from './stats.js';
export { shareText } from './share.js';
export {
  PIN_RULES, PUBLIC_ACTIONS, ADMIN_ACTIONS, requiresAdmin, validatePinFormat, adminExpiry, isAdminActive,
  STARS_PIN_RULES, STARS_ACTION, starsChanges, requiresStarsPin, assertPlayersWrite, starsChangesText,
} from './admin.js';
export { parseRosterLine, parseRoster, planRosterImport, applyRosterImport, rosterPlanSummary, rosterText, seedPlayers } from './roster.js';
export {
  FINANCE_RULES, PAYMENT_METHODS, QR_MAX_CHARS, formatMoney, parseMoney, financeSettings, setPixConfig, setPixQr,
  semesterOf, semesterLabel, countedPeladas, paymentOf, attendanceRecords, FIRST_CYCLE_ID, NEXT_CYCLE, cycleList, cycleOfDate,
  currentCycle, cyclesAvailable, cycleRanking, suggestCycleLabel, closeCycle, startCycle, cycleCashback, statement, groupCashback, paymentSummary, setPayment, addContribution, removeContribution, resetPreview, resetCycle,
  isPaid, closedCycleOf, assertSessionDeletable, reopenInfo, reopenCycle, settleParty, unsettleParty, financeAthletes, cashbackTable, cashbackTotals, FIELD_DURATIONS, DEFAULT_FIELD_DURATION, DEFAULT_PRICES, dayKey, durationLabel, priceHistory, pricesOn, sessionPrices, fieldDurationOf, setFieldDuration, setPrices, removePrices, peladasFrom, dayClosing, presenceText, CASHBACK_SORTS, ordinal, resetWord,
  CALL_PAYMENT_METHODS, toggleCallPayment, keepCallPayments, drawPayments, cashReport, callPaymentOf,
} from './finance.js';
export { reconcileNames, namesReportSummary } from './names.js';
export {
  CHAMP_RULES, TIEBREAK_CRITERIA, CHAMP_QUICK, CHAMP_REGULATION, GROUP_FIXTURES, defaultChampionshipTitle, createChampionship, validateChampionship,
  renameChampionship, REG_LIMITS, regulationOf, quickOf, regulationCustom, regulationText, quickText, parseRegulationText, parseQuickText,
  setRegulation, resetRegulation, teamOf, teamName, teamLabel, teamNick, nickFromName, teamParts, teamSeedName, athleteRef, parseNameList, PICK_KINDS, athleteOptions, setTeam, parseTeamsText, applyTeamsText, teamsText,
  teamLineup, moveGroupMatch, swapGroupSides, setFirstRound, bracketPlan, bracketWaiting, BRACKET_LABELS,
  setGroupScore, standings, tiebreakNotes, tieKey, setTieDraw, drawTie, clearTieDraw,
  setLeaderSlot, semifinals, semifinalNote, setSemifinalScore, penaltyStatus, finalMatch, setFinalScore, setPenaltyFirst, addPenaltyKick, undoPenaltyKick, podium,
  playedMatches, goalkeeperRanking, addGoals, removeScorer, scorerRanking, scorerWarnings, setHighlight, championshipAthletes,
  makeEvent, creditedGoals, matchSummary, goalsWithoutAuthor, assistRanking, honorableMention, setMatchEvents,
} from './championship.js';
