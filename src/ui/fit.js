// Ajuste de fonte dos cards de jogo do campeonato (RN-175). Sem dependências: dá para testar isolado.

/** Menor fonte (px) a que um nome/lance do jogo pode chegar ao se ajustar à largura do lado. */
export const MIN_FIT_PX = 8.5;

/** O que é ajustado: nome do time, cabeça de chave e cada lance, dentro dos dois lados do jogo. */
export const FIT_SELECTOR = '.mline .tnum, .mline .tnick, .mline .seedn, .mline .ev';

/**
 * Nos cards de jogo, nome do time, cabeça de chave e cada lance ficam em UMA linha. O que não cabe na largura do seu lado
 * diminui a fonte de meio em meio ponto até caber (mínimo MIN_FIT_PX), em vez de quebrar ou ficar escondido.
 * Chamada depois de cada desenho da tela e ao girar/redimensionar.
 */
export function fitMatchTexts(root = document) {
  for (const el of root.querySelectorAll(FIT_SELECTOR)) {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth + 0.5 && size > MIN_FIT_PX) {
      size = Math.max(MIN_FIT_PX, size - 0.5);
      el.style.fontSize = `${size}px`;
    }
  }
}
