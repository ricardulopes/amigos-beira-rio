// Ajuste de fonte para caber numa linha (RN-175 e RN-177). Sem dependências: dá para testar isolado.

/** Menor fonte (px) a que um nome/lance pode chegar ao se ajustar à largura disponível. */
export const MIN_FIT_PX = 8.5;

/**
 * O que é ajustado: nos cards de jogo, nome do time, cabeça de chave e cada lance (RN-175); em toda a aba Campeonato,
 * qualquer elemento marcado com a classe `fit` (identificação do time em blocos e nomes de time dentro de frases, RN-177).
 */
export const FIT_SELECTOR = '.mline .tnum, .mline .tnick, .mline .seedn, .mline .ev, .fit';

/**
 * Cada texto ajustado fica em UMA linha. O que não cabe na largura disponível diminui a fonte de meio em meio ponto até
 * caber (mínimo MIN_FIT_PX), em vez de quebrar no meio do nome ou ser cortado com "…".
 * Chamada depois de cada desenho da tela e ao girar/redimensionar.
 */
export function fitMatchTexts(root = document) {
  for (const el of root.querySelectorAll(FIT_SELECTOR)) {
    el.style.fontSize = '';
    if (!el.clientWidth) continue; // escondido (aba recolhida): ajusta quando aparecer
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 0.5 && size > MIN_FIT_PX) {
      size = Math.max(MIN_FIT_PX, size - 0.5);
      el.style.fontSize = `${size}px`;
    }
  }
}
