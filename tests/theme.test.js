// Modo Claro/Escuro manual (RN-151). Usa armazenamento e documento falsos: não mexe na escolha real do aparelho.
import { suite, test, assert } from './harness.js';
import { createTheme, normalizeTheme, otherTheme, THEMES, THEME_KEY, DEFAULT_THEME } from '../src/ui/theme.js';
import { createStore } from '../src/storage/storage.js';

async function readSource(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof document !== 'undefined') {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Não foi possível ler ${rel} (${res.status})`);
    return res.text();
  }
  const fs = await import('node:fs/promises');
  return fs.readFile(url, 'utf8');
}

function fakeDoc() {
  const meta = { content: '', setAttribute(_, v) { this.content = v; } };
  return { documentElement: { dataset: {} }, querySelector: () => meta, meta };
}

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
}

const mk = (st, doc = fakeDoc()) => ({ doc, theme: createTheme({ storage: () => st, doc }) });

/** Variáveis (`--nome: valor`) do primeiro bloco do CSS com esse seletor. */
function cssVars(css, selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `bloco ${selector} não encontrado`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

suite('Modo Claro/Escuro manual (RN-151)', () => {
  test('Sem escolha salva (ou com valor inválido) abre no Modo Claro e não grava nada', () => {
    for (const saved of [{}, { [THEME_KEY]: 'auto' }, { [THEME_KEY]: 'toString' }]) {
      const st = fakeStorage(saved);
      const { theme, doc } = mk(st);
      assert.equal(theme.load(), 'light');
      assert.equal(doc.documentElement.dataset.theme, 'light');
      assert.equal(doc.meta.content, THEMES.light.color);
      assert.deepEqual(st.data, saved, 'abrir o app não altera a escolha');
    }
    assert.equal(DEFAULT_THEME, 'light');
    assert.equal(normalizeTheme(null), 'light');
    assert.equal(otherTheme('light'), 'dark');
    assert.equal(otherTheme('dark'), 'light');
  });

  test('Alternar troca o tema, a cor da barra de status e volta no segundo toque', () => {
    const { theme, doc } = mk(fakeStorage());
    theme.load();
    assert.deepEqual(theme.toggle(), { theme: 'dark', saved: true });
    assert.equal(doc.documentElement.dataset.theme, 'dark');
    assert.equal(doc.meta.content, THEMES.dark.color);
    theme.toggle();
    assert.equal(theme.current(), 'light');
    assert.equal(doc.documentElement.dataset.theme, 'light');
    assert.equal(doc.meta.content, THEMES.light.color);
  });

  test('A escolha persiste: reabrir o app mantém o último tema escolhido', () => {
    const st = fakeStorage();
    const first = mk(st).theme;
    first.load();
    first.set('dark');
    assert.equal(st.data[THEME_KEY], 'dark');
    const reopened = mk(st);
    assert.equal(reopened.theme.load(), 'dark');
    assert.equal(reopened.doc.meta.content, THEMES.dark.color);
    reopened.theme.toggle();
    assert.equal(mk(st).theme.load(), 'light');
  });

  test('Armazenamento bloqueado: o tema muda na hora e avisa que não foi guardado', () => {
    const doc = fakeDoc();
    const theme = createTheme({ storage: () => { throw new Error('bloqueado'); }, doc });
    assert.equal(theme.load(), 'light');
    assert.deepEqual(theme.toggle(), { theme: 'dark', saved: false });
    assert.equal(doc.documentElement.dataset.theme, 'dark');
  });

  test('Sem automação: nada consulta o sistema ou o horário, e o navegador não escurece sozinho', async () => {
    for (const f of ['../css/app.css', '../index.html', '../src/ui/theme.js', '../src/ui/app.js', '../src/ui/views.js']) {
      assert.ok(!/prefers-color-scheme|matchMedia/.test(await readSource(f)), `${f} consulta o tema do sistema`);
    }
    assert.ok(!/new Date|Date\.now|setInterval|setTimeout/.test(await readSource('../src/ui/theme.js')), 'tema não depende do horário');
    const css = await readSource('../css/app.css');
    assert.ok(/color-scheme: only light;/.test(css) && /color-scheme: only dark;/.test(css), 'bloqueia o escurecimento automático');
    const app = await readSource('../src/ui/app.js');
    assert.equal((app.match(/theme\.(set|toggle)\(/g) || []).length, 2, 'só os dois botões (cabeçalho e Ajustes) mudam o tema');
  });

  test('index.html aplica a escolha antes do CSS, com a mesma chave e as mesmas cores', async () => {
    const html = await readSource('../index.html');
    const script = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(script && script.index < html.indexOf('rel="stylesheet"'), 'script do tema vem antes do CSS');
    for (const saved of [null, 'light', 'dark', 'auto']) {
      const initial = saved ? { [THEME_KEY]: saved } : {};
      const { theme, doc } = mk(fakeStorage(initial));
      theme.load();
      const boot = fakeDoc();
      boot.meta.content = html.match(/name="theme-color" content="([^"]+)"/)[1];
      new Function('localStorage', 'document', script[1])(fakeStorage(initial), boot);
      assert.equal(boot.documentElement.dataset.theme, doc.documentElement.dataset.theme, `tema com "${saved}"`);
      assert.equal(boot.meta.content, doc.meta.content, `barra de status com "${saved}"`);
    }
  });

  test('"Limpar dados deste aparelho" não troca o tema escolhido', () => {
    const data = new Map([['pelada.db', '{}'], [THEME_KEY, 'dark']]);
    const backend = {
      get length() { return data.size; },
      key: (i) => [...data.keys()][i] ?? null,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    };
    createStore(backend).clearLocal();
    assert.ok(!data.has('pelada.db'), 'os dados foram limpos');
    assert.equal(mk(backend).theme.load(), 'dark');
  });

  test('Barra de status igual ao cabeçalho e textos com contraste mínimo de 4,5:1 nos dois temas', async () => {
    const css = await readSource('../css/app.css');
    const light = cssVars(css, ':root');
    const dark = { ...light, ...cssVars(css, ':root[data-theme="dark"]') };
    for (const [name, vars] of Object.entries({ light, dark })) {
      const val = (k) => {
        let v = vars[k];
        while (v?.startsWith('var(')) v = vars[v.slice(4, -1)];
        assert.ok(/^#[0-9a-f]{6}$/i.test(v || ''), `${k} (${name}) não é uma cor simples: ${v}`);
        return v;
      };
      assert.equal(val('--bar').toUpperCase(), THEMES[name].color.toUpperCase(), `cabeçalho × barra de status (${name})`);
      const pairs = [['--warn', '--warn-bg'], ['--danger-fg', '--danger-bg'], ['--text', '--info-bg'], ['--ok', '--info-bg']];
      for (const fg of ['--text', '--muted', '--brand-fg', '--danger-fg', '--warn', '--ok', '--G']) {
        for (const bg of ['--bg', '--surface', '--surface-2']) pairs.push([fg, bg]);
      }
      for (const bg of ['--D', '--M', '--A', '--G']) pairs.push(['--role-ink', bg]);
      for (const bg of ['--danger', '--brand', '--live', '--out-loss']) pairs.push(['--brand-ink', bg]);
      pairs.push(['--accent-ink', '--accent'], ['--out-draw-ink', '--out-draw']);
      for (const [fg, bg] of pairs) {
        const c = contrast(val(fg), val(bg));
        assert.ok(c >= 4.5, `${name}: ${fg} sobre ${bg} tem contraste ${c.toFixed(2)}`);
      }
    }
  });
});
