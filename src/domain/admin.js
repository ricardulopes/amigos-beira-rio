// Permissões no banco unificado (RN-98 a RN-102, revisadas na migração para a nuvem — RN-113 a RN-117).
// Regras puras: quem pode fazer o quê, formato do PIN mestre e validade do acesso. Visitante só lê
// (RN-116); toda alteração exige o PIN mestre, conferido no servidor (Supabase). Aqui não há hash nem segredo.
import { RuleError } from './session.js';
import { formatStars } from './stars.js';

export const PIN_RULES = { minLength: 4, maxLength: 8, sessionHours: 12 };

/**
 * Únicas operações livres para quem não é administrador (RN-114, RN-116): ver tudo, compartilhar e
 * exportar backup. Nenhuma alteração; todo o resto exige o PIN mestre.
 */
export const PUBLIC_ACTIONS = {
  view: 'ver todas as abas, times, sorteios, resultados, histórico, rankings, extrato e Pix',
  share: 'compartilhar no WhatsApp',
  export: 'exportar backup',
};

/** O que o PIN mestre libera (texto da tela de Ajustes). */
export const ADMIN_ACTIONS = {
  draw: 'selecionar presentes e sortear',
  pelada: 'iniciar, registrar resultados, atrasados, retiradas, coletes, ajustes, desfazer e encerrar',
  'player-create': 'cadastrar jogador',
  'player-edit': 'editar nome, tipo ou posições de qualquer jogador (estrelas exigem a senha master de estrelas)',
  'stars-pin-change': 'alterar a senha master de estrelas (exige a senha atual)',
  'player-delete': 'excluir jogador',
  'roster-import': 'importar lista de atletas',
  'backup-import': 'importar backup',
  settings: 'alterar os ajustes do grupo',
  'history-delete': 'excluir pelada do histórico',
  'pin-change': 'alterar o PIN mestre',
  finance: 'registrar pagamentos do dia e aportes, encerrar/iniciar ciclos, configurar o Pix e zerar os lançamentos de teste',
};

export function requiresAdmin(action) {
  return !Object.prototype.hasOwnProperty.call(PUBLIC_ACTIONS, action);
}

/** Valida o formato do PIN: só dígitos, de 4 a 8. Lança Error com mensagem amigável. */
export function validatePinFormat(pin) {
  const p = String(pin ?? '').trim();
  if (!/^\d+$/.test(p)) throw new Error('O PIN deve conter só números.');
  if (p.length < PIN_RULES.minLength || p.length > PIN_RULES.maxLength) {
    throw new Error(`O PIN deve ter de ${PIN_RULES.minLength} a ${PIN_RULES.maxLength} dígitos.`);
  }
  return p;
}

/** Acesso de administrador vale 12 h a partir do login (o servidor também confere). */
export function adminExpiry(now = Date.now()) {
  return now + PIN_RULES.sessionHours * 60 * 60 * 1000;
}

export function isAdminActive(until, now = Date.now()) {
  return Number(until) > now;
}

// ------------------------------------------------------------------ senha master de estrelas (RN-149)

/**
 * Nível dos atletas é privilégio separado (RN-149): o PIN mestre comum cuida da pelada do dia a dia, mas
 * definir ou alterar estrelas exige a senha master de estrelas, conferida no servidor a cada gravação.
 * `unlockMinutes`: quanto tempo o servidor aceita o desbloqueio (só para a fila subir sem sinal ruim).
 */
export const STARS_PIN_RULES = { minLength: PIN_RULES.minLength, maxLength: PIN_RULES.maxLength, unlockMinutes: 30 };

export const STARS_ACTION = 'definir ou alterar as estrelas (nível) de um atleta, inclusive no cadastro novo e nas importações';

/**
 * Lista o que muda de nível entre dois cadastros: jogador novo (`from: null`) ou com estrelas diferentes.
 * Excluir jogador não conta (não define nível). Não altera as listas recebidas.
 */
export function starsChanges(before = [], after = []) {
  const old = new Map(before.map((p) => [p.id, p]));
  const out = [];
  for (const p of after) {
    const prev = old.get(p.id);
    if (!prev) out.push({ id: p.id, name: p.name, from: null, to: Number(p.stars) });
    else if (Number(prev.stars) !== Number(p.stars)) out.push({ id: p.id, name: p.name, from: Number(prev.stars), to: Number(p.stars) });
  }
  return out;
}

/** Precisa da senha master de estrelas para gravar `after` sobre `before`? */
export function requiresStarsPin(before, after) {
  return starsChanges(before, after).length > 0;
}

/**
 * Confere a gravação do cadastro (a mesma regra roda no servidor, em `admin_upsert_players`):
 * `access = { admin, stars }`. Sem admin nada grava; sem a senha master de estrelas, nenhuma estrela muda.
 * Lança RuleError com mensagem amigável; devolve as mudanças de nível liberadas.
 */
export function assertPlayersWrite(before, after, access = {}) {
  if (!access.admin) throw new RuleError('Alterar o cadastro exige o PIN mestre de administrador.');
  const changes = starsChanges(before, after);
  if (changes.length && !access.stars) {
    const names = changes.slice(0, 3).map((c) => c.name).join(', ') + (changes.length > 3 ? '…' : '');
    throw new RuleError(`Estrelas bloqueadas: só a senha master de estrelas define o nível dos atletas (${names}).`);
  }
  return changes;
}

/** Texto curto para o pedido da senha: "Fulano 2 → 2,5★; Novo (novo) 3★". */
export function starsChangesText(changes, fmt = formatStars) {
  return changes.map((c) => (c.from == null ? `${c.name} (novo) ${fmt(c.to)}★` : `${c.name} ${fmt(c.from)} → ${fmt(c.to)}★`)).join('; ');
}
