// Sincronização com a nuvem — parte pura (sem rede, sem navegador), testada em tests/cloud.test.js.
// - diffDb: o que mudou entre duas versões do banco local (jogadores, peladas, configurações);
// - addToOutbox: acumula mudanças pendentes de envio (fila offline, RN-115);
// - mergeRemote: aplica dados vindos da nuvem sem apagar o que ainda está pendente neste aparelho;
// - conversões entre as linhas do Supabase e os objetos do app.

const json = (x) => JSON.stringify(x ?? null);

export function emptyOutbox() {
  // appStateBase: configurações como estavam (vindas da nuvem) quando a 1ª mudança local pendente foi feita.
  // champs: campeonatos (RN-159 a RN-168), com a versão da nuvem em que a mudança se baseou, como as peladas.
  return { players: [], playersDeleted: [], peladas: {}, peladasDeleted: [], appState: false, appStateBase: null, champs: {}, champsDeleted: [] };
}

export function outboxSize(ob) {
  return ob.players.length + ob.playersDeleted.length + Object.keys(ob.peladas).length + ob.peladasDeleted.length + (ob.appState ? 1 : 0)
    + Object.keys(ob.champs || {}).length + (ob.champsDeleted || []).length;
}

/** Configurações sincronizadas (uma linha só no Supabase). */
export function appStateOf(db) {
  return { settings: db.settings ?? {}, setup: db.setup ?? null, activeSessionId: db.activeSessionId ?? null };
}

/**
 * Diferenças entre `prev` e `next`.
 * @returns {{players: string[], playersDeleted: string[], peladas: string[], peladasDeleted: string[], appState: boolean}}
 */
export function diffDb(prev, next) {
  const out = { players: [], playersDeleted: [], peladas: [], peladasDeleted: [], appState: false, champs: [], champsDeleted: [] };
  const prevP = new Map((prev.players || []).map((p) => [p.id, json(p)]));
  const nextP = new Map((next.players || []).map((p) => [p.id, json(p)]));
  for (const [id, j] of nextP) if (prevP.get(id) !== j) out.players.push(id);
  for (const id of prevP.keys()) if (!nextP.has(id)) out.playersDeleted.push(id);
  const prevS = new Map((prev.sessions || []).map((s) => [s.id, json(s)]));
  const nextS = new Map((next.sessions || []).map((s) => [s.id, json(s)]));
  for (const [id, j] of nextS) if (prevS.get(id) !== j) out.peladas.push(id);
  for (const id of prevS.keys()) if (!nextS.has(id)) out.peladasDeleted.push(id);
  out.appState = json(appStateOf(prev)) !== json(appStateOf(next));
  // Campeonatos ficam numa tabela própria: nunca entram nas configurações (caixa/cashback) nem nas peladas.
  const prevC = new Map((prev.championships || []).map((c) => [c.id, json(c)]));
  const nextC = new Map((next.championships || []).map((c) => [c.id, json(c)]));
  for (const [id, j] of nextC) if (prevC.get(id) !== j) out.champs.push(id);
  for (const id of prevC.keys()) if (!nextC.has(id)) out.champsDeleted.push(id);
  return out;
}

export function isEmptyDiff(d) {
  return !d.players.length && !d.playersDeleted.length && !d.peladas.length && !d.peladasDeleted.length && !d.appState
    && !(d.champs || []).length && !(d.champsDeleted || []).length;
}

/**
 * Acrescenta um diff à fila de envio (não muta). Para cada pelada guarda a versão da nuvem em que a
 * mudança se baseou (a PRIMEIRA, para detectar conflito com outro admin). O conteúdo enviado é sempre
 * o estado atual do aparelho no momento do envio.
 */
export function addToOutbox(ob, d, versions = {}, appStateBase = null, champVersions = {}) {
  const o = JSON.parse(JSON.stringify(ob));
  o.champs = o.champs || {};
  o.champsDeleted = o.champsDeleted || [];
  for (const id of d.champs || []) {
    if (!(id in o.champs)) o.champs[id] = champVersions[id] ?? 0;
    o.champsDeleted = o.champsDeleted.filter((x) => x !== id);
  }
  for (const id of d.champsDeleted || []) {
    delete o.champs[id];
    if (!o.champsDeleted.includes(id)) o.champsDeleted.push(id);
  }
  if (d.appState && !o.appState) o.appStateBase = appStateBase ? JSON.parse(JSON.stringify(appStateBase)) : null;
  for (const id of d.players) {
    if (!o.players.includes(id)) o.players.push(id);
    o.playersDeleted = o.playersDeleted.filter((x) => x !== id);
  }
  for (const id of d.playersDeleted) {
    o.players = o.players.filter((x) => x !== id);
    if (!o.playersDeleted.includes(id)) o.playersDeleted.push(id);
  }
  for (const id of d.peladas) {
    if (!(id in o.peladas)) o.peladas[id] = versions[id] ?? 0;
    o.peladasDeleted = o.peladasDeleted.filter((x) => x !== id);
  }
  for (const id of d.peladasDeleted) {
    delete o.peladas[id];
    if (!o.peladasDeleted.includes(id)) o.peladasDeleted.push(id);
  }
  if (d.appState) o.appState = true;
  return o;
}

// ------------------------------------------------------------------ linhas do Supabase ↔ app

export function rowToPlayer(r) {
  return {
    id: r.id,
    name: r.name,
    stars: Number(r.stars),
    type: r.type,
    positions: Array.isArray(r.positions) ? [...r.positions] : [],
    createdAt: r.created_at || null,
    updatedAt: r.updated_at || null,
  };
}

export function playerToRow(p) {
  return { id: p.id, name: p.name, stars: p.stars, type: p.type, positions: p.type === 'gk' ? [] : p.positions, createdAt: p.createdAt || null };
}

/**
 * Junta o que veio da nuvem com o banco local, respeitando o que está pendente na fila (`ob`):
 * item pendente fica com a versão local; o resto passa a ser igual à nuvem (inclusive exclusões).
 * @param {object} local banco local
 * @param {{players?: object[], peladas?: {id, version, state}[], appState?: object|null, championships?: {id, version, state}[]}} remote
 *   só as partes recebidas (sem `championships` = tabela de campeonatos ainda não criada: os locais ficam como estão)
 * @returns {{db: object, versions: object, champVersions: object}}
 */
export function mergeRemote(local, remote, ob, versions = {}, champVersions = {}) {
  const db = { ...local };
  const v = { ...versions };
  const cv = { ...champVersions };
  if (remote.championships) {
    const up = new Set(Object.keys(ob.champs || {}));
    const del = new Set(ob.champsDeleted || []);
    db.championships = dedupeById([
      ...remote.championships.filter((r) => !up.has(r.id) && !del.has(r.id)).map((r) => r.state),
      ...(local.championships || []).filter((c) => up.has(c.id)),
    ]);
    for (const id of Object.keys(cv)) if (!remote.championships.some((r) => r.id === id)) delete cv[id];
    for (const r of remote.championships) cv[r.id] = r.version;
  }
  if (remote.players) {
    const up = new Set(ob.players);
    const del = new Set(ob.playersDeleted);
    db.players = dedupeById([
      ...remote.players.filter((r) => !up.has(r.id) && !del.has(r.id)),
      ...(local.players || []).filter((p) => up.has(p.id)),
    ]);
  }
  if (remote.peladas) {
    const up = new Set(Object.keys(ob.peladas));
    const del = new Set(ob.peladasDeleted);
    db.sessions = dedupeById([
      ...remote.peladas.filter((r) => !up.has(r.id) && !del.has(r.id)).map((r) => r.state),
      ...(local.sessions || []).filter((s) => up.has(s.id)),
    ]);
    // Versão conhecida da nuvem: só a das peladas que existem lá (a base dos pendentes não muda aqui).
    for (const id of Object.keys(v)) if (!remote.peladas.some((r) => r.id === id)) delete v[id];
    for (const r of remote.peladas) v[r.id] = r.version;
  }
  if (remote.appState && !ob.appState) {
    db.settings = { ...(local.settings || {}), ...(remote.appState.settings || {}) };
    db.setup = remote.appState.setup ?? null;
    db.activeSessionId = remote.appState.activeSessionId ?? null;
  }
  return { db, versions: v, champVersions: cv };
}

// ------------------------------------------------------------------ mescla das configurações (RN-133)

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isIdList = (x) => Array.isArray(x) && x.every((i) => isObj(i) && typeof i.id === 'string');

/**
 * Mescla em três vias: `base` (o que este aparelho tinha da nuvem quando mudou), `local` (este aparelho)
 * e `remote` (a nuvem agora, possivelmente com mudanças de outro admin).
 * - só um lado mudou → vale esse lado;
 * - objetos → campo a campo;
 * - listas com `id` (aportes, acertos, ciclos) → item a item: o que cada admin incluiu fica, o que um
 *   excluiu sai, e um item alterado dos dois lados fica com a versão deste aparelho;
 * - qualquer outro conflito real → vale este aparelho (quem está enviando agora).
 */
export function merge3(base, local, remote) {
  if (json(local) === json(base)) return remote;
  if (json(remote) === json(base) || json(remote) === json(local)) return local;
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const v = merge3(b[k], local[k], remote[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (isIdList(local) && isIdList(remote) && (base === undefined || base === null || isIdList(base))) {
    const by = (list) => new Map((list || []).map((i) => [i.id, i]));
    const b = by(base);
    const l = by(local);
    const r = by(remote);
    const ids = [...r.keys(), ...[...l.keys()].filter((id) => !r.has(id))];
    return ids.map((id) => merge3(b.get(id), l.get(id), r.get(id))).filter((x) => x !== undefined);
  }
  return local;
}

/** Identidade da chamada (RN-152): a pelada depois da qual ela foi aberta. */
function callKey(setup) {
  if (!setup) return 'none';
  return setup.after === undefined ? 'legacy' : `after:${setup.after}`;
}

const isBlankCall = (c) => !c || !(c.selected?.length || c.gkOrder?.length || Object.keys(c.payments || {}).length || c.title || c.scheduled);

/**
 * Mescla da chamada (RN-152): campo a campo só quando é a mesma chamada. Se um lado já abriu outra (pelada
 * encerrada), vale a nova inteira, sem trazer de volta marcados da antiga. Se os dois abriram, a que está em
 * branco nunca apaga a que já tem presença marcada.
 */
function mergeCall(base, local, remote) {
  const localNew = callKey(local) !== callKey(base);
  const remoteNew = callKey(remote) !== callKey(base);
  if (!localNew && !remoteNew) return merge3(base, local, remote);
  if (!localNew) return remote;
  if (!remoteNew) return local;
  if (isBlankCall(local)) return remote;
  if (isBlankCall(remote) || callKey(local) !== callKey(remote)) return local;
  return merge3(null, local, remote);
}

/** Configurações a enviar: as deste aparelho mescladas com as da nuvem (sem apagar o que outro admin gravou). */
export function mergeAppState(base, local, remote) {
  if (!base || !remote) return local;
  const m = merge3(base, local, remote);
  return { settings: m.settings ?? {}, setup: mergeCall(base.setup, local.setup, remote.setup) ?? null, activeSessionId: m.activeSessionId ?? null };
}

function dedupeById(list) {
  const seen = new Set();
  return list.filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
}

// ------------------------------------------------------------------ envio confirmado sem resposta (sinal caiu)

/** JSON com chaves em ordem alfabética: o jsonb do Postgres não preserva a ordem, então comparamos assim. */
export function stableStringify(x) {
  if (Array.isArray(x)) return `[${x.map(stableStringify).join(',')}]`;
  if (x && typeof x === 'object') {
    return `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(x[k])}`).join(',')}}`;
  }
  return JSON.stringify(x ?? null);
}

/** Impressão digital curta de um estado (djb2 sobre o JSON canônico), para guardar na fila sem ocupar espaço. */
export function stateFingerprint(state) {
  const s = stableStringify(state);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/**
 * "Conflito" que na verdade é o NOSSO envio anterior: a nuvem gravou, mas a resposta se perdeu (sinal caiu) e o
 * aparelho ficou com a versão antiga. Se o que está na nuvem é exatamente um dos envios deste aparelho ainda sem resposta,
 * não há outro administrador: basta adotar a versão da nuvem como base e reenviar o estado atual.
 */
export function isOwnLostWrite(sentFingerprints, cloudState) {
  const list = Array.isArray(sentFingerprints) ? sentFingerprints : [sentFingerprints];
  return !!cloudState && list.filter(Boolean).includes(stateFingerprint(cloudState));
}
