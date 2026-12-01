// Tema da interface: Modo Claro ou Modo Escuro, só por escolha manual (RN-151).
// Nada aqui consulta o relógio nem o sistema operacional. A escolha fica só neste aparelho:
// não passa por save(), não vai para a nuvem nem para o backup e não exige PIN.
// O index.html repete a aplicação inicial num script curto, antes do CSS, para não piscar ao abrir
// (chave e cores precisam ser iguais às daqui: conferido em tests/theme.test.js).

// Fora do prefixo "pelada." de propósito: "Limpar dados deste aparelho" não pode trocar o tema.
export const THEME_KEY = 'abr.tema';
export const DEFAULT_THEME = 'light';

/** `color` = cor da barra de status do celular; igual ao cabeçalho (--bar) de cada tema no CSS. */
export const THEMES = {
  light: { name: 'Claro', icon: '☀️', color: '#002B7F' },
  dark: { name: 'Escuro', icon: '🌙', color: '#0B1740' },
};

export function normalizeTheme(value) {
  return Object.hasOwn(THEMES, value) ? value : DEFAULT_THEME;
}

export function otherTheme(theme) {
  return normalizeTheme(theme) === 'dark' ? 'light' : 'dark';
}

/**
 * Controle do tema. Recebe o armazenamento (função, porque o acesso pode falhar) e o documento,
 * para ser testado sem tocar na escolha real do aparelho.
 */
export function createTheme({ storage = () => globalThis.localStorage, doc = globalThis.document } = {}) {
  let current = DEFAULT_THEME;

  function apply(theme) {
    current = normalizeTheme(theme);
    doc.documentElement.dataset.theme = current;
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[current].color);
    return current;
  }

  function load() {
    let saved = null;
    try {
      saved = storage().getItem(THEME_KEY);
    } catch {
      /* armazenamento bloqueado: usa o padrão */
    }
    return apply(saved);
  }

  /** Aplica e guarda a escolha. `saved: false` = vale só até fechar o app (armazenamento bloqueado ou cheio). */
  function set(theme) {
    apply(theme);
    try {
      storage().setItem(THEME_KEY, current);
      return { theme: current, saved: true };
    } catch {
      return { theme: current, saved: false };
    }
  }

  return { load, set, toggle: () => set(otherTheme(current)), current: () => current };
}
