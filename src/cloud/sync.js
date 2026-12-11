// Sincronização com o banco unificado (Supabase) — RN-113 a RN-117.
// O aparelho guarda uma cópia local (cache) para funcionar sem sinal. Toda gravação de administrador
// vai para uma fila (outbox) e é enviada assim que houver internet; mudanças de outros aparelhos chegam
// em tempo real (Realtime). Regras de jogo continuam no domínio; aqui só se move dados.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import {
  emptyOutbox, outboxSize, diffDb, isEmptyDiff, addToOutbox, mergeRemote, mergeAppState, rowToPlayer, playerToRow, appStateOf,
  stateFingerprint, isOwnLostWrite, stableStringify,
} from './diff.js';

const K = {
  outbox: 'pelada.outbox', versions: 'pelada.versions', champVersions: 'pelada.versions.campeonatos', token: 'pelada.admin.token', stars: 'pelada.admin.stars',
};
/** Erro de banco ainda sem a tabela/função (schema.sql antigo no Supabase). */
const NOT_CONFIGURED = /function .* does not exist|Could not find the function|relation .* does not exist|schema cache|Could not find the table|ainda não foi configurado/i;
const RETRY_MS = 20000;

const read = (k, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (k, v) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* armazenamento indisponível */
  }
};
const clone = (x) => JSON.parse(JSON.stringify(x));

// Códigos de jogador foram removidos (RN-116: visitante só lê); apaga o que ficou de versões anteriores.
write('pelada.codigos', null);

let client = null;
let hooks = null; // { getDb, setDb, cache, onStatus }
let baseline = null;
let ob = emptyOutbox();
let versions = {};
let champVersions = {}; // versão da nuvem de cada campeonato (tabela própria, RN-159)
let flushing = false;
let retryTimer = null;

export const cloud = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  connected: false, // dados da nuvem já recebidos nesta abertura
  realtime: false,
  pending: 0,
  lastSync: null,
  error: '',
  needLogin: false,
  champMissing: false, // a tabela de campeonatos ainda não existe no Supabase (rodar schema.sql)
};

function status(patch = {}) {
  Object.assign(cloud, patch, { pending: outboxSize(ob) });
  hooks?.onStatus?.();
}

function persistQueue() {
  write(K.outbox, ob);
  write(K.versions, versions);
  write(K.champVersions, champVersions);
  status();
}

// ------------------------------------------------------------------ acesso de administrador (token)

/** Token de administrador deste aparelho: { token, expiresAt } ou null. */
export function adminSession() {
  const t = read(K.token, null);
  return t && t.token && Date.parse(t.expiresAt) > Date.now() ? t : null;
}

export function adminUntil() {
  const t = adminSession();
  return t ? Date.parse(t.expiresAt) : 0;
}

function rpcError(error) {
  const msg = error?.message || String(error);
  if (/ADMIN_EXPIRED/.test(msg)) {
    write(K.token, null);
    status({ needLogin: outboxSize(ob) > 0 });
    return new Error('O acesso de administrador expirou. Entre com o PIN de novo.');
  }
  if (/STARS_LOCKED/.test(msg)) {
    const err = new Error('Estrelas bloqueadas: só a senha master de estrelas pode definir ou alterar o nível dos atletas.');
    err.starsLocked = true;
    return err;
  }
  if (/Failed to fetch|NetworkError|network|fetch failed|Load failed/i.test(msg)) return new Error('Sem conexão com a nuvem. Tente de novo com sinal.');
  if (/function .* does not exist|Could not find the function|relation .* does not exist|schema cache/i.test(msg)) {
    return new Error('O banco na nuvem ainda não foi configurado (rode supabase/schema.sql no Supabase).');
  }
  return new Error(msg.replace(/^ADMIN_\w+:\s*/, ''));
}

async function rpc(name, args) {
  if (!client) throw new Error('Sem conexão com a nuvem.');
  const { data, error } = await client.rpc(name, args);
  if (error) throw rpcError(error);
  return data;
}

/** Login com o PIN mestre (precisa de internet). Vale 12 h neste aparelho. */
export async function login(pin) {
  const res = await rpc('admin_login', { p_pin: pin });
  if (!res?.ok) throw new Error(res?.message || 'PIN incorreto.');
  write(K.token, { token: res.token, expiresAt: res.expires_at });
  status({ needLogin: false });
  flush();
  return adminUntil();
}

export async function logout() {
  const t = adminSession();
  write(K.token, null);
  write(K.stars, null);
  status();
  if (t) rpc('admin_logout', { p_token: t.token }).catch(() => {});
}

export async function changePin(newPin) {
  const t = adminSession();
  if (!t) throw new Error('Entre com o PIN atual primeiro.');
  await rpc('admin_change_pin', { p_token: t.token, p_new_pin: newPin });
}

// ------------------------------------------------------------------ senha master de estrelas (RN-149)

/** Desbloqueio de estrelas guardado só até a alteração subir: { token, expiresAt } ou null. */
function starsSession() {
  const t = read(K.stars, null);
  return t && t.token && Date.parse(t.expiresAt) > Date.now() ? t : null;
}

/** Confere a senha master de estrelas no servidor (precisa de internet e do acesso de admin). */
export async function unlockStars(pin) {
  const t = adminSession();
  if (!t) throw new Error('Entre com o PIN mestre primeiro.');
  const res = await rpc('admin_stars_unlock', { p_token: t.token, p_pin: pin });
  if (!res?.ok) throw new Error(res?.message || 'Senha master de estrelas incorreta.');
  write(K.stars, { token: res.token, expiresAt: res.expires_at });
}

/** Troca a senha master de estrelas: pede a senha atual (desbloqueio) e grava a nova. */
export async function changeStarsPin(currentPin, newPin) {
  await unlockStars(currentPin);
  const t = adminSession();
  const s = starsSession();
  try {
    await rpc('admin_change_stars_pin', { p_token: t.token, p_stars_token: s.token, p_new_pin: newPin });
  } finally {
    write(K.stars, null);
  }
}

function lockStars() {
  const t = adminSession();
  const s = starsSession();
  write(K.stars, null);
  if (t && s) rpc('admin_stars_lock', { p_token: t.token, p_stars_token: s.token }).catch(() => {});
}

/** O servidor recusou estrelas sem a senha master: descarta o envio e volta o cadastro ao da nuvem. */
async function revertPlayers(message) {
  ob.players = [];
  persistQueue();
  const { data, error } = await client.from('players').select('*').order('name');
  if (!error && data) applyRemote((db) => { db.players = data.map(rowToPlayer); });
  hooks.onConflict?.(`${message} O cadastro voltou ao que está na nuvem.`);
}

// ------------------------------------------------------------------ gravação local → fila

/**
 * Chamado depois de cada gravação local. Administrador: enfileira e tenta enviar.
 * Não administrador: devolve false (quem chamou desfaz a mudança local).
 */
export function track(db) {
  if (!baseline) {
    baseline = clone(db);
    return true;
  }
  const d = diffDb(baseline, db);
  if (isEmptyDiff(d)) return true;
  if (!adminSession()) return false;
  ob = addToOutbox(ob, d, versions, appStateOf(baseline), champVersions);
  baseline = clone(db);
  persistQueue();
  flush();
  return true;
}

/** Cópia do banco como estava na última gravação aceita (para desfazer uma mudança negada). */
export function baselineCopy() {
  return baseline ? clone(baseline) : null;
}

function applyRemote(fn) {
  const db = clone(hooks.getDb());
  fn(db);
  hooks.setDb(db);
  baseline = clone(db);
  hooks.cache(db);
}

// ------------------------------------------------------------------ envio da fila

export async function flush() {
  if (flushing || !client || !hooks) return;
  if (!outboxSize(ob)) return status();
  const t = adminSession();
  if (!t) return status({ needLogin: true });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return status({ online: false });
  flushing = true;
  try {
    const db = hooks.getDb();
    if (ob.playersDeleted.length) {
      const ids = [...ob.playersDeleted];
      await rpc('admin_delete_players', { p_token: t.token, p_ids: ids });
      ob.playersDeleted = ob.playersDeleted.filter((id) => !ids.includes(id));
      persistQueue();
    }
    if (ob.players.length) {
      const sent = db.players.filter((p) => ob.players.includes(p.id));
      const sentJson = new Map(sent.map((p) => [p.id, JSON.stringify(p)]));
      let ok = true;
      try {
        const args = { p_token: t.token, p_players: sent.map(playerToRow) };
        const res = await client.rpc('admin_upsert_players', { ...args, p_stars_token: starsSession()?.token ?? null });
        if (res.error) {
          // schema.sql ainda não atualizado no Supabase: grava como antes (o desbloqueio de estrelas nem existe lá).
          if (!/function .* does not exist|Could not find the function|schema cache/i.test(res.error.message || '')) throw rpcError(res.error);
          await rpc('admin_upsert_players', args);
        }
      } catch (e) {
        if (!e.starsLocked) throw e;
        ok = false;
        write(K.stars, null);
        await revertPlayers(e.message);
      }
      if (ok) {
        const now = hooks.getDb();
        ob.players = ob.players.filter((id) => {
          const cur = now.players.find((p) => p.id === id);
          return cur && sentJson.has(id) && sentJson.get(id) !== JSON.stringify(cur);
        });
        persistQueue();
        if (!ob.players.length && starsSession()) lockStars(); // nível já subiu: fecha o desbloqueio
      }
    }
    for (const id of [...ob.peladasDeleted]) {
      await rpc('admin_delete_pelada', { p_token: t.token, p_id: id });
      ob.peladasDeleted = ob.peladasDeleted.filter((x) => x !== id);
      delete versions[id];
      persistQueue();
    }
    for (const id of Object.keys(ob.peladas)) {
      const s = hooks.getDb().sessions.find((x) => x.id === id);
      if (!s) {
        delete ob.peladas[id];
        continue;
      }
      const sentJson = JSON.stringify(s);
      // Guarda a impressão digital do que vai subir: se o sinal cair depois de a nuvem gravar, o próximo
      // envio reconhece o "conflito" como o nosso próprio envio (sem resposta) e não descarta nada.
      ob.sent = { ...(ob.sent || {}), [id]: [...(ob.sent?.[id] || []), stateFingerprint(s)].slice(-8) };
      persistQueue();
      const res = await rpc('admin_save_pelada', { p_token: t.token, p_pelada: s, p_base_version: ob.peladas[id] });
      if (res?.ok) {
        versions[id] = res.version;
        delete ob.sent[id];
        const cur = hooks.getDb().sessions.find((x) => x.id === id);
        if (cur && JSON.stringify(cur) !== sentJson) ob.peladas[id] = res.version; // mudou durante o envio
        else delete ob.peladas[id];
      } else if (res?.conflict) {
        if (!(await adoptOwnLostWrite(id))) await resolveConflict(id, s, res.message);
      }
      persistQueue();
    }
    if (ob.appState) await sendAppState(t.token);
    await sendChampionships(t.token);
    status({ lastSync: new Date().toISOString(), error: '', online: true, needLogin: false });
  } catch (e) {
    status({ error: e.message });
  } finally {
    flushing = false;
    scheduleRetry();
  }
}

/**
 * RN-133: envia as configurações (aportes, ciclos, acertos, Pix, seleção) sem apagar o que outro admin
 * gravou enquanto este aparelho estava sem sinal: lê a nuvem, mescla em três vias e grava só se a versão
 * da nuvem não mudou no meio (senão lê e mescla de novo). Banco antigo sem a função nova: grava como antes.
 */
async function sendAppState(token) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const local = appStateOf(hooks.getDb());
    const { data: row, error } = await client.from('app_state').select('*').eq('id', 1).maybeSingle();
    if (error) throw rpcError(error);
    const remote = row ? { settings: row.settings ?? {}, setup: row.setup ?? null, activeSessionId: row.active_pelada_id ?? null } : null;
    const merged = mergeAppState(ob.appStateBase, local, remote);
    const args = { p_token: token, p_settings: merged.settings, p_setup: merged.setup, p_active_id: merged.activeSessionId };
    const res = await client.rpc('admin_save_app_state_v2', { ...args, p_base_version: row?.version ?? 0 });
    if (res.error) {
      if (!/function .* does not exist|Could not find the function|schema cache/i.test(res.error.message || '')) throw rpcError(res.error);
      await rpc('admin_save_app_state', args); // schema.sql ainda não atualizado no Supabase
    } else if (res.data?.conflict) continue; // outro admin gravou no meio: lê e mescla de novo
    // Traz para este aparelho o que veio do outro admin, sem perder o que mudou aqui durante o envio.
    const now = appStateOf(hooks.getDb());
    const changed = JSON.stringify(now) !== JSON.stringify(local);
    const next = changed ? mergeAppState(local, now, merged) : merged;
    if (JSON.stringify(next) !== JSON.stringify(now)) {
      applyRemote((db) => {
        db.settings = next.settings;
        db.setup = next.setup;
        db.activeSessionId = next.activeSessionId;
      });
    }
    ob.appState = changed;
    ob.appStateBase = changed ? merged : null;
    persistQueue();
    return;
  }
  throw new Error('Outro administrador está gravando as configurações agora. Tentando de novo em instantes.');
}

/**
 * Campeonatos (RN-159 a RN-168): tabela própria `campeonatos`, com versão como as peladas. Banco ainda sem a tabela
 * (schema.sql antigo): o campeonato fica guardado neste aparelho e na fila, sem atrapalhar peladas e caixa.
 */
async function sendChampionships(token) {
  if (cloud.champMissing || !(Object.keys(ob.champs || {}).length || (ob.champsDeleted || []).length)) return;
  try {
    for (const id of [...(ob.champsDeleted || [])]) {
      await rpc('admin_delete_campeonato', { p_token: token, p_id: id });
      ob.champsDeleted = ob.champsDeleted.filter((x) => x !== id);
      delete champVersions[id];
      persistQueue();
    }
    for (const id of Object.keys(ob.champs || {})) {
      const c = (hooks.getDb().championships || []).find((x) => x.id === id);
      if (!c) {
        delete ob.champs[id];
        continue;
      }
      const sentJson = JSON.stringify(c);
      const res = await rpc('admin_save_campeonato', { p_token: token, p_campeonato: c, p_base_version: ob.champs[id] });
      if (res?.ok) {
        champVersions[id] = res.version;
        const cur = (hooks.getDb().championships || []).find((x) => x.id === id);
        if (cur && JSON.stringify(cur) !== sentJson) ob.champs[id] = res.version; // mudou durante o envio
        else delete ob.champs[id];
      } else if (res?.conflict) await resolveChampConflict(id, c, res.message);
      persistQueue();
    }
  } catch (e) {
    if (!NOT_CONFIGURED.test(e.message)) throw e;
    status({ champMissing: true });
  }
}

/** Outro admin gravou o campeonato antes: vale a nuvem (a versão deste aparelho fica guardada como cópia). */
async function resolveChampConflict(id, localState, message) {
  const { data } = await client.from('campeonatos').select('id,version,state').eq('id', id).maybeSingle();
  if (data && stableStringify(data.state) === stableStringify(localState)) {
    // era o nosso próprio envio (a resposta se perdeu quando o sinal caiu): só adota a versão
    champVersions[id] = data.version;
    delete ob.champs[id];
    return;
  }
  delete ob.champs[id];
  write(`pelada.conflito.campeonato.${id}`, { at: new Date().toISOString(), state: localState });
  applyRemote((db) => {
    db.championships = (db.championships || []).filter((c) => c.id !== id);
    if (data) {
      db.championships.push(data.state);
      champVersions[id] = data.version;
    } else delete champVersions[id];
  });
  hooks.onConflict?.(`${message || 'Conflito no campeonato.'} Ficou valendo a versão da nuvem; a deste aparelho foi guardada como cópia.`);
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  if (outboxSize(ob)) retryTimer = setTimeout(() => flush(), RETRY_MS);
}

/**
 * Outro admin gravou a pelada antes (RN-115): vale a versão da nuvem. A versão deste aparelho é
 * guardada em `pelada.conflito.<id>` (dá para exportar no backup) e o usuário é avisado.
 */
async function adoptOwnLostWrite(id) {
  const { data } = await client.from('peladas').select('id,version,state').eq('id', id).maybeSingle();
  if (!data || !isOwnLostWrite(ob.sent?.[id], data.state)) return false;
  versions[id] = data.version;
  delete ob.sent[id];
  const cur = hooks.getDb().sessions.find((x) => x.id === id);
  if (cur && stableStringify(cur) !== stableStringify(data.state)) ob.peladas[id] = data.version; // reenvia o que mudou depois
  else delete ob.peladas[id];
  return true;
}

async function resolveConflict(id, localState, message) {
  if (ob.sent) delete ob.sent[id];
  write(`pelada.conflito.${id}`, { at: new Date().toISOString(), state: localState });
  delete ob.peladas[id];
  const { data } = await client.from('peladas').select('id,version,state').eq('id', id).maybeSingle();
  applyRemote((db) => {
    db.sessions = db.sessions.filter((s) => s.id !== id);
    if (data) {
      db.sessions.push(data.state);
      versions[id] = data.version;
    } else {
      delete versions[id];
      if (db.activeSessionId === id) db.activeSessionId = null;
    }
  });
  hooks.onConflict?.(`${message || 'Conflito na pelada.'} Ficou valendo a versão da nuvem; a deste aparelho foi guardada como cópia.`);
}

// ------------------------------------------------------------------ nuvem → aparelho

export async function pullAll() {
  if (!client) return;
  try {
    const [pl, pe, st] = await Promise.all([
      client.from('players').select('*').order('name'),
      client.from('peladas').select('id,version,state').order('created_at'),
      client.from('app_state').select('*').eq('id', 1).maybeSingle(),
    ]);
    const err = pl.error || pe.error || st.error;
    if (err) throw rpcError(err);
    // Campeonatos à parte: sem a tabela (schema.sql antigo), os campeonatos locais ficam como estão.
    const ch = await client.from('campeonatos').select('id,version,state').order('created_at');
    status({ champMissing: !!ch.error });
    const remote = {
      players: pl.data.map(rowToPlayer),
      peladas: pe.data,
      appState: st.data ? { settings: st.data.settings, setup: st.data.setup, activeSessionId: st.data.active_pelada_id } : null,
      ...(ch.error ? {} : { championships: ch.data }),
    };
    const { db, versions: v, champVersions: cv } = mergeRemote(hooks.getDb(), remote, ob, versions, champVersions);
    versions = v;
    champVersions = cv;
    hooks.setDb(db);
    baseline = clone(db);
    hooks.cache(db);
    persistQueue();
    status({ connected: true, online: true, error: '', lastSync: new Date().toISOString() });
    flush();
  } catch (e) {
    status({ error: rpcError(e).message });
  }
}

function onPlayerChange(payload) {
  const id = payload.new?.id || payload.old?.id;
  if (!id || ob.players.includes(id) || ob.playersDeleted.includes(id)) return;
  applyRemote((db) => {
    db.players = db.players.filter((p) => p.id !== id);
    if (payload.eventType !== 'DELETE') db.players.push(rowToPlayer(payload.new));
  });
}

function onPeladaChange(payload) {
  const id = payload.new?.id || payload.old?.id;
  if (!id || id in ob.peladas || ob.peladasDeleted.includes(id)) return;
  if (payload.eventType !== 'DELETE' && versions[id] >= payload.new.version) return; // já temos esta versão
  applyRemote((db) => {
    db.sessions = db.sessions.filter((s) => s.id !== id);
    if (payload.eventType === 'DELETE') delete versions[id];
    else {
      db.sessions.push(payload.new.state);
      versions[id] = payload.new.version;
    }
  });
  write(K.versions, versions);
}

function onChampChange(payload) {
  const id = payload.new?.id || payload.old?.id;
  if (!id || id in (ob.champs || {}) || (ob.champsDeleted || []).includes(id)) return;
  if (payload.eventType !== 'DELETE' && champVersions[id] >= payload.new.version) return; // já temos esta versão
  applyRemote((db) => {
    db.championships = (db.championships || []).filter((c) => c.id !== id);
    if (payload.eventType === 'DELETE') delete champVersions[id];
    else {
      db.championships.push(payload.new.state);
      champVersions[id] = payload.new.version;
    }
  });
  write(K.champVersions, champVersions);
}

function onAppStateChange(payload) {
  if (ob.appState || payload.eventType === 'DELETE') return;
  const r = payload.new;
  applyRemote((db) => {
    db.settings = { ...(db.settings || {}), ...(r.settings || {}) };
    db.setup = r.setup ?? null;
    db.activeSessionId = r.active_pelada_id ?? null;
  });
}

/**
 * Liga a sincronização. `h`: { getDb, setDb(db), cache(db), onStatus(), onConflict(msg) }.
 * Sem a biblioteca do Supabase (ou sem rede), o app segue com a cópia local.
 */
export function initCloud(h) {
  hooks = h;
  ob = { ...emptyOutbox(), ...read(K.outbox, {}) };
  versions = read(K.versions, {});
  champVersions = read(K.champVersions, {});
  baseline = clone(h.getDb());
  status({ needLogin: outboxSize(ob) > 0 && !adminSession() });
  const lib = typeof window !== 'undefined' ? window.supabase : null;
  if (!lib?.createClient) {
    status({ error: 'Biblioteca do Supabase não carregou; usando só os dados deste aparelho.' });
    return;
  }
  client = lib.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  client
    .channel('abr-banco')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, onPlayerChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'peladas' }, onPeladaChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'app_state' }, onAppStateChange)
    .subscribe((s) => {
      status({ realtime: s === 'SUBSCRIBED' });
      if (s === 'SUBSCRIBED' && cloud.connected) pullAll(); // reconectou: pega o que perdeu
    });
  // Canal separado: se a tabela de campeonatos ainda não existir, o canal principal (peladas, caixa) não é afetado.
  client.channel('abr-campeonatos').on('postgres_changes', { event: '*', schema: 'public', table: 'campeonatos' }, onChampChange).subscribe();
  window.addEventListener('online', () => {
    status({ online: true });
    pullAll();
  });
  window.addEventListener('offline', () => status({ online: false }));
  pullAll();
}
