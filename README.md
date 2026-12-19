# ABR — Amigos Beira Rio (desde 2008)

PWA (instalável no Android) da pelada dos **Amigos Beira Rio**: cadastro permanente de jogadores, sorteio
otimizado, fila PRO/RE/TRI, rodízio, coletes Amarelo/Azul, regras de empate, atrasados, retiradas, desfazer,
histórico e backup.
Sem etapa de build: HTML + CSS + JavaScript (ES modules). Dados unificados na nuvem (Supabase), com
cópia em cada aparelho para funcionar offline no campo.

## Como rodar

**No computador (Windows):**

```bash
powershell -ExecutionPolicy Bypass -File tools/serve.ps1 -Port 8080
```

Abra `http://localhost:8080`. Testes automatizados: `http://localhost:8080/tests/index.html`.
Com Node instalado também dá para rodar: `node tests/run-node.mjs`.

**No celular Android (instalar como app):** o PWA precisa de HTTPS. A forma mais simples:
1. Publique esta pasta inteira num host estático gratuito (GitHub Pages, Netlify Drop — arrastar a pasta —, Cloudflare Pages).
2. Abra o endereço no Chrome do Android → menu ⋮ → **Instalar app** / **Adicionar à tela inicial**.
3. Depois de aberto uma vez, funciona sem internet (service worker).

Os dados ficam no **banco unificado (Supabase)** e são iguais em todos os celulares; cada aparelho guarda
uma cópia para abrir sem sinal. **Ajustes → Exportar backup** continua disponível para guardar uma cópia.

## Banco na nuvem (Supabase) — configuração única

1. No painel do Supabase do projeto, abra **SQL Editor → New query**, cole o conteúdo de
   `supabase/schema.sql` e clique em **Run**. Isso cria as tabelas, as permissões (RLS), as funções
   protegidas, liga o tempo real (Realtime) e carrega os 79 atletas da lista oficial (só na primeira vez, com o cadastro vazio: rodar de novo não recria atletas).
2. Numa consulta separada, defina o **PIN mestre** (4 a 8 números) — não salve o PIN em arquivo:
   `select public.set_master_pin('SEU_PIN');`
3. Também numa consulta separada, defina a **senha master de estrelas** (4 a 8 números, diferente do PIN):
   `select public.set_stars_pin('OUTRA_SENHA');` — só ela libera definir ou mudar o nível dos atletas.
4. Pronto: abra o app. Em **Ajustes → Banco na nuvem** deve aparecer "Conectado".

A conexão usa só a chave **publicável** do Supabase, gravada em `src/cloud/config.js` (ela é feita para
ficar no app). **Não é preciso configurar variáveis de ambiente no Vercel**: o app não tem etapa de
build. Nunca coloque a chave secreta (`sb_secret_…` / service_role) no app.

## Identidade visual e ícones

Escudo oficial no cabeçalho, na tela inicial e como ícone do app. Cores: Azul Royal `#002B7F` e Amarelo
Ouro `#FFD100`, fundo `#F4F6F9`. Para regenerar o escudo transparente (`img/escudo-abr.png`) e os ícones
(`icons/`) a partir de `Escudo Pelada Beira Rio.jpeg`:

```bash
powershell -ExecutionPolicy Bypass -File tools/make-icons.ps1
```

Se o celular já tinha o app instalado com o ícone antigo, pode ser preciso remover e instalar de novo
para o Android trocar o ícone da tela inicial (o visual e as regras atualizam sozinhos).

## Modo Claro e Modo Escuro

Toque no botão **🌙/☀️** do cabeçalho (em qualquer tela) ou escolha em **Ajustes → Aparência**. O app começa no
Modo Claro e **só muda quando você toca**: não segue o horário nem o tema do celular. A escolha fica guardada
naquele aparelho, não pede PIN e não muda o tema dos outros. A barra de status acompanha a cor do cabeçalho.

## Coletes Amarelo/Azul

O app mostra o colete (dupla-face) de cada equipe em campo:
- **1º jogo:** Time 1 de **Amarelo**, Time 2 de **Azul**.
- **Vitória:** o vencedor continua com a mesma cor; quem entra veste a cor de quem saiu.
- **Empate em que saem os dois:** o 1º que entra veste Amarelo, o 2º veste Azul.
- **Empate em que só um sai** (par ou ímpar ou desafiante que fica): quem fica mantém a cor.
- O time **PRO** mostra um colete metade amarelo/metade azul ("entra com o colete de quem sair") até o
  resultado; a confirmação do resultado já diz as cores da próxima partida.

## Administradores (PIN mestre) e visitantes

- **Visitantes (qualquer pessoa):** só leitura. Veem em tempo real todas as abas, a lista de jogadores,
  times, sorteios, resultados e o histórico, sem login, senha ou código. Podem compartilhar no WhatsApp
  e exportar backup. Tocar num jogador mostra a ficha dele, sem edição.
- **Administradores** entram com o **PIN mestre** único da ABR (botão 🔒 em Jogadores ou Ajustes; precisa
  de internet). O acesso dura 12 horas no aparelho, inclusive sem sinal no campo. Só eles alteram
  qualquer coisa: cadastrar e excluir jogadores, posições, presentes, sorteio, iniciar e
  encerrar a pelada, resultados, coletes, atrasados, retiradas, ajustes e importações.
- **Atualizar o banco:** se o `supabase/schema.sql` já foi rodado numa versão anterior, rode-o de novo
  (ele remove o antigo código do jogador; o PIN mestre e os dados continuam).
- **Sem sinal:** o admin continua usando o app; as alterações ficam na fila (barra no topo) e sobem
  sozinhas quando o sinal voltar. Se outro admin mexeu na mesma pelada antes, vale a versão dele e você
  é avisado.
- **Trocar o PIN mestre:** Ajustes → Alterar PIN mestre (admin), ou no SQL Editor com `set_master_pin`.

### Senha master de estrelas (nível dos atletas)

As **estrelas** têm uma trava própria, separada do PIN mestre: os admins comuns cuidam da pelada do dia a
dia (chamada, esteira, pagamentos, sorteio…), mas **só quem tem a senha master de estrelas define o nível**.

- Pedem a senha master: mudar as estrelas de um atleta, **cadastrar jogador novo** (inclusive atrasado),
  importar lista de atletas ou backup que mude algum nível. Antes de salvar abre a janela
  "🔐 Senha master de estrelas" mostrando o que vai mudar (ex.: "Branco 2,5 → 3★"). Cancelar volta ao
  formulário sem gravar nada.
- Editar nome, tipo ou posições e excluir jogador continuam só com o PIN mestre.
- **Mudar o nome de um atleta** (desempate, padronização, apelido) troca o nome em **todo o histórico**: peladas antigas,
  jogos, sorteios, movimentações, presenças, aportes e cashback, sempre no mesmo atleta (nada se perde nem duplica).
  Estrelas e posições das peladas antigas continuam as do dia. Para conferir e corrigir nomes antigos que ficaram de
  antes: **Ajustes → 🔁 Atualizar nomes no histórico** (admin): mostra o que vai mudar e só grava se você confirmar.
- A senha é conferida **no servidor** a cada alteração (precisa de internet). Mesmo que alguém tente gravar
  direto, o banco recusa estrela nova ou alterada sem ela e o cadastro volta ao que está na nuvem.
- **Definir pela primeira vez** (SQL Editor, consulta separada; não salve a senha em arquivo):
  `select public.set_stars_pin('OUTRA_SENHA');` — 4 a 8 números, diferente do PIN mestre. Enquanto ela não
  for definida, ninguém consegue cadastrar jogador novo nem mudar estrelas.
- **Trocar:** Ajustes → 🔐 Alterar senha master de estrelas (pede a senha atual), ou de novo no SQL Editor.
- 5 erros seguidos bloqueiam novas tentativas por 30 s, dobrando até 5 min.

## Caixa: presenças, pagamentos, cashback e rankings

Aba **Caixa** (💲 na barra de baixo). O **1º ciclo oficial** já está valendo (desde 10/12/2026 não há mais modo teste);
as peladas registradas antes disso fazem parte dele.
- **Presença:** quem está na pelada ganha uma presença quando ela é **iniciada** (sorteio não iniciado não conta).
- **Linha:** R$ 18 por pelada (R$ 15 operacional + R$ 3 de cashback; valores iniciais, reajustáveis com data de
  vigência em Ajustes). Cada presença **paga** (Pix, Cartão ou Dinheiro) soma o cashback vigente na data (**R$ 3** hoje); pendente não soma (o crédito aparece quando o pagamento é marcado).
- **Goleiros:** contam presença (ranking Top 4), são isentos da taxa e **nunca** geram os R$ 3 automáticos; o
  cashback deles vem só de **aportes livres** (ex.: R$ 30, R$ 50) lançados pelo admin.
- **Festa (R$ 300):** o cashback abate a taxa; paga-se só a diferença. O cashback só zera quando o admin inicia
  um ciclo novo marcando "Zerar (novo ano da festa)".
- **Ranking de Linha** (Top 32 com vaga prioritária) e **Goleiros** (Top 4), por **ciclo/semestre**, com % sobre os
  jogos realizados. Os ciclos encerrados continuam no seletor do ranking para consulta.
- **Ciclos manuais (admin, Ajustes → Financeiro e Pix):** **🏁 Encerrar ciclo/semestre atual** (fecha o ranking
  para o sorteio do campeonato) e **▶️ Iniciar novo ciclo/semestre** (ranking recomeça). Pedem para digitar
  ENCERRAR / INICIAR. Pelada feita na folga, entre o encerramento e o novo início, conta no próximo ciclo.
  Ao encerrar, o ranking fica **guardado (🔒)**: não muda mais, e as peladas desse ciclo não podem ser excluídas.
  Encerrou por engano? **↩️ Reabrir último ciclo encerrado** (digitar REABRIR); se um ciclo novo já foi iniciado,
  só dá enquanto ele estiver vazio.
- **Cashback (qualquer pessoa):** no topo, o **resumo do total de cashback** do período (total geral em R$ e as parcelas Linha, 🧤 Goleiros,
  Presenças pagas e Aportes, sempre de todos os atletas). Abaixo, tabela geral com **🧤 Goleiros** em cima e **Linha** embaixo (cada atleta uma vez só),
  com a busca por nome. Colunas: **Presença** (presenças / jogos realizados no ciclo e o %, ex.: `3/4 · 75%`),
  **Aportes** e **Cashback** (R$). Ordem padrão **por presença** (quem mais veio primeiro; empate, ordem alfabética); o seletor
  **Por presença | A–Z** troca para ordem alfabética. À esquerda de cada nome aparece a **colocação** (`1º`, `2º`…) por
  presença, que continua visível em A–Z. A **linha de corte** do próximo campeonato separa os **4 primeiros goleiros** e os
  **32 primeiros de linha** (só presença conta; empate na fronteira, ordem alfabética); quem está abaixo fica em cinza. Toque num atleta para ver o detalhe (peladas, lançamentos, aportes, quanto falta para a festa e períodos
  anteriores) e em **← Tabela** para voltar. O admin registra no detalhe o **acerto da festa** de cada período.
- **Pix:** chave, "Copia e Cola" e QR Code da tesouraria, com botão de copiar (também no atalho 💠 da tela inicial).
- **Na chamada (admin):** na frente de cada atleta de linha marcado há **Pix / Cartão / Dinheiro**. Toque para marcar,
  toque de novo para voltar a pendente. Vale antes do sorteio (vai junto para a pelada) e durante a pelada (intervalo).
  Goleiros não têm botões (isentos).
- **Nova pelada começa do zero:** depois de encerrar uma pelada, a próxima chamada vem sem ninguém marcado (linha e
  goleiros) e sem título, horário ou pagamentos. O histórico não muda. Se você sair da tela no meio da chamada e voltar,
  o que já marcou continua lá; refazer ou descartar o sorteio do dia também mantém os marcados.
- **Limite de 25 de linha:** a chamada aceita no máximo 25 jogadores de linha (5 times de 5); goleiros não contam.
  Para marcar outro com 25 marcados, desmarque alguém. À direita da lista fica um painel fixo "Selecionados: X/25" e os
  nomes de quem está marcado, na ordem em que foram marcados. Tocar num nome desmarca o atleta.
  A trava vale também para **atrasados**: com 25 de linha na pelada, só entra outro se alguém for retirado (goleiro
  entra normalmente). A janela de atrasados mostra "Linha na pelada: X/25".
- A chamada não "pula": marcar presença, pagamento ou ordem dos goleiros atualiza só o item tocado, que fica parado sob o dedo.
  O aviso "⏳ Salvando…" é um selo flutuante abaixo do cabeçalho e não empurra a tela.
- **Horários:** ao tocar em Sortear, o início oficial da pelada é a hora do celular + 3 minutos. Para encerrar, a janela
  pede o horário de encerramento (campo vazio; o botão "Usar horário atual" preenche se for agora) e só encerra depois
  que você confirma. Depois de "Encerrar", aparece a confirmação final "Sim, encerrar às HH:MM".
- **Novo sorteio com times já formados** pede confirmação ("Sim, refazer sorteio"); o 1º sorteio da pelada é direto.
- **Admin (PIN mestre):** **Caixa do dia** (marcar Pix, Cartão ou Dinheiro de cada atleta de linha — não há mais "Isento"; goleiros são isentos —, com o **fechamento de
  caixa**: no topo, a **duração do campo** (1h, 1h30 ou 2h; padrão 2h); atletas e valor por forma, pendentes com nomes e soma
  geral conferida com o esperado; e o **Resultado do dia** (recebido, pagamento do campo, cashback do dia e a sobra para o
  caixa operacional, em vermelho se não cobrir campo + cashback); atalho
  "💰 Pagamentos" no sorteio e em "⋯ Mais" na partida), **Aportes** e, em **Ajustes → Financeiro e Pix**,
  **💲 Reajustar valores** (valor da pelada, **cashback por presença paga** — R$ 3,00 no início, pode ir de R$ 0,00 para
  cima — e campo por duração, com data "a partir de": dias anteriores mantêm os valores da época), configurar o Pix/QR Code e **🧹 Zerar lançamentos de teste** (apaga peladas, presenças, pagamentos e aportes;
  mantém cadastro e Pix; pede para digitar ZERAR; recusa com pelada em andamento ou rascunho). Depois de zerar,
  começa o ciclo oficial, e o botão vira **⚠️ Apagar todo o histórico**, que pede APAGAR TUDO.
- **Dois admins ao mesmo tempo:** aportes, ciclos e acertos lançados por admins diferentes (mesmo um deles sem
  sinal) são juntados, sem um apagar o do outro.

## Campeonato semestral

Aba **Campeonato** (🏆 na barra de baixo), **separada da pelada do dia**: não mexe na chamada, no sorteio, no caixa
nem no cashback. Qualquer pessoa consulta; só o administrador (PIN mestre) altera.

- **📋 Regulamento**, com a **⚡ Consulta rápida do jogo**: 2 tempos de 10 min sem intervalo, 2 amarelos =
  vermelho (equipe com 1 a menos, sem suspensão), 6ª falta no tempo = tiro livre direto, pontos e desempates.
  O administrador (PIN mestre) toca em **✏️ Editar regulamento** para ajustar o texto: no regulamento, a 1ª linha de
  cada bloco é o título, uma regra por linha e linha em branco entre os blocos; na consulta rápida, `ícone Título: texto`
  por linha. Vale para o campeonato aberto (o próximo começa com esse texto); **↺ Restaurar o padrão** volta ao original.
  É só o texto: pontos, desempates, semifinais e pênaltis continuam calculados pelas regras do app.
- **👥 Times**: **Time 1 a Time 4** são fixos. Em **✏️ Editar**, o campo **Nome do time** guarda o nome escolhido
  pelo cabeça de chave (ex.: `Acquaforte F.C.` ou `Tudo Nosso Nada Deles FC`, até 60 caracteres, sem parênteses). Na tabela e nos jogos, cada time
  aparece em até 3 linhas: **Time N**, o nome do time e o 👑 cabeça de chave, sem cortes com "…".
- Cada time tem cabeça de chave, goleiro titular e elenco. Em **✏️ Editar**, cada campo busca no
  cadastro enquanto você digita: cabeça de chave entre todos (linha e goleiros), goleiro só entre goleiros e elenco só
  entre os de linha (toque em "＋ Nome" para ir adicionando; ✕ tira). Nome fora do cadastro também é aceito. Ou use
  **📋 Colar as 4 equipes** (um bloco por equipe, separados por linha em branco):

  ```
  Time Azul
  Cabeça: Danilo
  Goleiro: Jarbas
  Igor, Thiago, Japa

  Time Amarelo
  …
  ```
- O **cabeça de chave joga pela equipe**: se for goleiro, ele é o goleiro titular; se for de linha, entra no topo da
  linha (contado uma vez só).
- **⚽ Tabela — dinâmica do sorteio** (todo campeonato novo):
  1. **🎲 Definir a 1ª rodada (ordem do sorteio)**: toque nas equipes na ordem sorteada — esquerda e direita do 1º jogo,
     depois do 2º (só antes do primeiro placar).
  2. Lance os placares dos 2 jogos da 1ª rodada. O app monta sozinho o **3º jogo (perdedores x perdedores)** e o
     **4º (vencedores x vencedores)**; o 5º e o 6º são os confrontos que sobram. **No empate, o time da esquerda conta
     como perdedor** só para montar esses jogos (pontos e gols continuam os do placar). Até lá, os jogos 3 a 6 aparecem
     como "Perdedor do 1º jogo x Perdedor do 2º jogo" etc.
  3. Precisa mudar algo? **↕ Organizar a ordem dos jogos** permite subir/descer (↑ ↓) e trocar os lados (⇄) à mão.

  Toque numa partida para lançar o placar. Classificação automática (vitória 3, empate 1, derrota 0)
  com desempate por vitórias → saldo → gols pró → confronto direto → sorteio (feito no app ou registrado do campo).
- **🏅 Mata-mata**: semifinais 1º x 4º e 2º x 3º (empate: avança o mais bem classificado); o 1º colocado escolhe
  jogar a 1ª ou a 2ª partida. Final com pênaltis (3 cobranças cada e depois alternadas), registrados cobrança a cobrança.
- **Lances do jogo**: ao tocar num jogo, além do placar, registre por time **⚽ Gol** (autor + assistência opcional) e
  **🔴 Gol contra** (só o autor, que é do próprio time; o gol conta para o adversário).
  O **placar é automático** (sem +/−): sai dos lances. **↩ Desfazer** tira o último lance. Embaixo de cada time aparece o resuminho: gol em
  verde "Autor (Assistência)" e gol contra em vermelho "Autor (contra)". Nos jogos, os dois times ficam alinhados pelo topo e
  cada nome/lance fica em uma linha; o que for mais largo que o lado diminui um pouco a fonte até caber.
- **Nome do time em toda a aba**: na tabela, nos jogos e no placar da janela do jogo aparece em 3 linhas — **Time N**,
  o nome do time e o 👑 cabeça de chave —, cada uma inteira numa linha (nome longo fica com a fonte um pouco menor, sem
  "…" e sem "F.C." sozinho embaixo). Em frases (lances, pênaltis, pódio, avisos) o nome completo "Time N (nome)" também
  fica inteiro numa linha; nos prêmios, "Time N" e o nome do time aparecem embaixo do atleta.
- **⭐ Prêmios**: goleiro menos vazado (automático pelos placares), **artilharia automática** pelos gols lançados nos
  jogos, **🎖️ menção honrosa ao maior assistente** (automática pelas assistências) e destaque eleito pelos cabeças de
  chave (com votos e observações).

**Para o campeonato ir para a nuvem**, rode de novo o `supabase/schema.sql` no SQL Editor do Supabase (cria a tabela
`campeonatos`; pode rodar sem medo: nada é apagado e nenhum atleta é recriado). Antes disso, o campeonato fica só no aparelho de quem lançou e a
aba mostra um aviso.

## Importar lista de atletas

**Jogadores → ⬆ Importar lista de atletas**: cole ou abra um `.txt` com um atleta por linha,
`Nome; estrelas; posições` (ex.: `Branco; 2,5; D`, `Fabio; 2; G`, `Leo Baiano; X` para excluir).
**Conferir lista** mostra o que será criado/atualizado/excluído e os erros por linha; **Aplicar**
grava. "Mesclar" mantém o resto do cadastro; "Substituir" exclui quem não estiver na lista.
**Lista do grupo já vem no app:** na primeira vez que o app é aberto num aparelho, o cadastro já começa
com os 79 atletas da lista oficial, sem precisar importar, e logo depois passa a mostrar o cadastro da
nuvem. A lista também é carregada no Supabase pelo `supabase/schema.sql`.

## Arquitetura

```
src/domain/       Regras de negócio puras — sem interface, sem navegador, testáveis isoladamente
  index.js        API pública (a interface e a persistência só importam daqui)
  stars.js        Cálculo de estrelas: soma, média, mediana, amplitude, formatação
  players.js      Cadastro: validação, filtros, snapshot
  tactics.js      Atribuição de função (b-matching): 1 função por jogador
  draw.js         Sorteio: simulated annealing + goleiros + ordem estratégica de saída
  setup.js        Plano da pelada, tolerância, limites, preparação do sorteio
  session.js      Estado da pelada, consultas, integridade e transações
  tieRules.js     Decisão de vitória/empate (saída dupla, par ou ímpar, direito ao empate)
  rotation.js     Aplicação do resultado: permanência, fila, divisão/recomposição
  vests.js        Coletes Amarelo/Azul das equipes em campo
  arrivals.js     Atrasados          removals.js    Retirada e reposição em cascata
  adjustments.js  Transferência, ordem, troca, goleiros
  balance.js      Avisos de desequilíbrio      stats.js  Desempenho e resumos
  share.js        Texto para WhatsApp          constants.js / rng.js
  admin.js        Permissões: visitante só lê × PIN mestre para alterar × senha master de estrelas (nível)
  roster.js       Importação da base em lote
  finance.js      Presenças, pagamentos, cashback, aportes, rankings, Pix e reset de testes
  championship.js Campeonato semestral: grupos, desempates, semifinais, final/pênaltis e prêmios
src/storage/      Cópia local versionada, pilha de desfazer (40 passos), exportar/importar
src/cloud/        Supabase: carga, Realtime, fila offline, login de admin (sync.js); parte pura (diff.js)
supabase/         schema.sql: tabelas, RLS, funções protegidas, Realtime e lista oficial
vendor/           supabase-js 2.118.0 (guardado no app, sem CDN)
src/ui/           Interface (views, modais, controlador). Nenhuma regra de negócio aqui.
tests/            Testes (harness próprio, roda no navegador e no Node), incluindo
                  isolation.test.js, que garante que src/domain não depende da interface
```

Toda operação da partida é **transacional**: o motor trabalha numa cópia, valida as invariantes
(nenhum jogador duplicado ou desaparecido, campo/fila consistentes, tipos corretos) e só então o
novo estado é gravado. Se algo falhar, nada muda. Antes de cada operação o estado anterior vai para a
pilha de desfazer.

## Sorteio

- Equipes completas = ⌊linha / N⌋; sobras ficam concentradas numa equipe **em formação** no fim da fila.
- Custo minimizado globalmente: diferença (amplitude + desvio quadrático) da soma de estrelas entre
  completos, jogadores fora da formação desejada (tabela 2–15), e para a equipe incompleta com k atletas:
  soma próxima de **Alvo = M_time − (N − k) × M_atleta** (média dos completos menos as vagas que faltam
  preenchidas por atletas médios) + diversidade de posições (versatilidade se for 1 jogador).
- Goleiros **não entram no sorteio** (só linha). No **topo** da tela de presença fica a seção **"Ordem de chegada
  dos goleiros"**: toque em cada goleiro à medida que chega (▲ ▼ ajustam, ✕ desmarca); abaixo vem a lista só de
  linha. Se tocar em Sortear sem goleiro marcado, o app pergunta antes. O 1º goleiro vai para o Time 1, o 2º para o Time 2, o 3º para o Time 3… inclusive times da fila; times sem
  goleiro ficam "aguardando goleiro".
- **Esteira de goleiros (antes e durante o jogo):** se um time fica sem goleiro (retirada, resultado, time desfeito),
  assume quem aguarda time; se ninguém aguarda, o goleiro do próximo time da fila sobe para o gol dele, e a vaga desce
  pela fila até o último time que tinha goleiro. "Aguardando goleiro" só quando não há goleiro disponível depois.
- Ordem interna: escalonamento fixo por estrelas (posições de baixo para cima). Com 5: posição 5 = 1º
  melhor, 4 = pior, 3 = 3º, 2 = 4º, 1 = 2º melhor; mesmo padrão generalizado para 2 a 15 atletas e para a
  equipe incompleta. Os mais fortes nunca ficam vizinhos.

## Regras de rodízio e empate (decisão em `src/domain/tieRules.js`, aplicação em `src/domain/rotation.js`)

| Situação no momento do resultado | Empate |
|---|---|
| **1º jogo**, PRO ou RE incompleto | **Par ou ímpar** (sempre no 1º jogo): o vencedor fica com permanência; o perdedor sai. |
| **1º jogo**, PRO **e** RE completos | **Par ou ímpar**: saem os dois, PRO e RE entram; o vencedor do par ou ímpar volta à fila na frente do perdedor. |
| 2º jogo em diante, PRO **e** RE completos | Saem os dois (sempre). Na fila: desafiante antes do defensor; se ninguém tinha permanência (ex.: Time 3 x Time 4), na ordem em que entraram. |
| 2º jogo em diante, um time defende permanência | Desafiante (quem entrou de fora) fica e passa a defender; quem defendia sai. |
| 2º jogo em diante, ninguém com permanência e sem PRO e RE completos (raro) | Quem entrou primeiro fica; o outro sai. |

Do 2º jogo em diante **não existe par ou ímpar**. Essas regras são automáticas (não há opção em Ajustes).

- Vitória: vencedor fica com permanência; perdedor vai ao fim da fila; PRO entra sem permanência.
- Quem sai de campo perde a permanência. Estatísticas separadas: vitórias oficiais, empates,
  permanências por empate, vitórias no par ou ímpar.
- Ao ir para o fim da fila, se a última equipe estiver incompleta, o time que saiu a completa
  **de baixo para cima** (preservando a sequência); o restante forma nova equipe. Não divide se não
  houver vagas.
- "Completa" = N jogadores de linha.
- **Goleiros (rodízio):** quem fica em campo mantém o goleiro; o goleiro de quem perde vai para o **primeiro
  time sem goleiro** (campo, PRO, RE…). Ex.: 5 times e 3 goleiros — Time 1 vence o Time 2 e o Goleiro 2 vai
  para o Time 4. Empate segue a regra dos times. Todo card (campo e fila) mostra o goleiro do time ou
  "aguardando goleiro"; 🧤 Goleiros troca goleiros de time (▲ ▼ ⤓).


### Times que saíram (topo da tela da partida)
Acima dos botões de resultado fica a galeria de miniaturas (4 por linha no celular) de cada time que saiu de campo,
na ordem dos jogos: time, colete, estrelas, goleiro e linha (G/D/M/A, nome e estrelas) **como jogou naquele jogo**,
com a etiqueta "Perdeu p/ Time X" (borda e X vermelhos) ou "Empatou c/ Time Y" (borda e X turquesa). Com mais de 8,
aparecem as 8 últimas e o botão "Ver todos". A explicação detalhada de cada jogo continua no 📋 Registro e em
"Último jogo", no fim da tela.

### Outras decisões
- Histórico → aba **Sorteio**: mostra o sorteio que valeu (o último antes do 1º jogo), com nome, estrelas e goleiro de
  cada vaga guardados no momento do sorteio. Peladas antigas são recuperadas pelas escalações dos jogos.
- Histórico → **🏅 Ranking**: acumulado de todas as peladas (ou deste semestre / últimos 30 dias), com tabelas de **linha**
  e de **goleiros**: presenças, jogos, V-E-D, pontos (3-1-0), aproveitamento e maior sequência de vitórias (goleiros:
  jogos sem perder). Ordena por pontos, aproveitamento (mínimo de 3 jogos para o topo) ou presença. Sem gols: o app não os registra.
- Histórico → aba **Jogos**: mural com um quadrante por jogo (2 por linha) e as miniaturas dos dois times como jogaram.
  Vencedor limpo; perdedor com borda e X vermelhos. No empate, o X turquesa vai só em quem saiu de campo (os dois, na saída
  dupla); quem ficou aparece limpo. Os textos detalhados ficam em Movimentações.
- Atrasado de linha entra na base da última equipe da fila se houver vaga; senão abre nova equipe.
  Goleiro atrasado vai para o próximo time da sequência sem goleiro (se todos tiverem, aguarda time).
- **Retirar (X vermelho):** tira o atleta só da rotação da pelada em andamento, sem motivo e sem marcar lesão; na próxima
  pelada ele entra na chamada e no sorteio normalmente. O histórico mostra apenas "Fulano saiu da rotação — Time X, pos. N."
  (retiradas antigas também aparecem assim). A vaga é reposta **automaticamente**, na mesma esteira de
  "subir a lista" do rodízio. A posição 1 do Próximo entra no topo do time que perdeu o jogador; a
  posição 1 do Ré vai para o topo do Próximo; a do Tri vai para o Ré, e assim por diante. A vaga termina
  no último time da fila. Se alguém da fila desiste, só os times de trás sobem. Goleiro que sai é reposto
  pelo goleiro que aguarda time (sem ninguém aguardando, o time fica sem goleiro até chegar um). Nenhuma escolha
  manual; dá para desfazer.
- **Retirar vários de uma vez:** na janela Retirar, toque em todos que vão sair (de um ou de vários times; toque de novo
  desmarca) e confirme "Retirar (N)". A reposição segue a mesma esteira, um por vez, na ordem dos toques; Desfazer volta o lote.
- Editar o cadastro nunca altera peladas anteriores (cada pelada guarda um snapshot dos jogadores).

## Previsto para o futuro
- Bloquear jogadores em equipes específicas antes de um novo sorteio.
