# PRD — Pelada Organizada

Documento de requisitos consolidado. Ele descreve **o comportamento atualmente implementado** e as
decisões tomadas onde as regras originais eram ambíguas ou conflitantes. Em caso de dúvida, este
documento é a referência de regra de negócio; o código de referência está em `src/domain/`
(empates: `tieRules.js` e `rotation.js`; sorteio: `draw.js` e `setup.js`; estrelas: `stars.js`).

Cada regra tem um identificador (`RN-xx`) para ser citada em discussões, commits e testes.

---

## 1. Visão geral

Aplicativo mobile-first (PWA instalável no Android, funciona offline) para organizar peladas de
futebol entre amigos — personalizado para a pelada **ABR — Amigos Beira Rio (desde 2008)** —, do
cadastro dos jogadores até o encerramento da sequência de jogos:

1. Cadastro permanente de jogadores.
2. Seleção dos presentes e configuração da pelada.
3. Sorteio otimizado (equilíbrio técnico e tático, equipe em formação, goleiros, ordem de saída).
4. Partida em andamento: campo, fila (PRO, RE, TRI…), resultados, rodízio e regras de empate.
5. Atrasados, lesões/saídas com reposição automática em cascata, transferências, ajustes de ordem, desfazer.
6. Histórico imutável, estatísticas, compartilhamento no WhatsApp, backup e restauração.
7. Campeonato semestral (aba própria, independente da pelada do dia): regulamento, tabela, mata-mata e prêmios (seção 20).

### Glossário

| Termo | Significado |
|---|---|
| **N** | Jogadores de linha por equipe (configurável de 2 a 15; padrão 5). Não inclui o goleiro. |
| **Equipe completa** | Tem N jogadores de linha (e goleiro, se a opção "só é completa com goleiro" estiver ligada). |
| **Equipe em formação** | Equipe incompleta, normalmente a última da fila, que recebe atrasados e sobras. |
| **Campo** | As duas equipes jogando (slot A e slot B). |
| **Fila** | Equipes aguardando, em ordem: PRO (próximo), RE (seguinte), TRI (terceiro), 4º, 5º… |
| **Ordem interna** | Sequência dos jogadores de uma equipe, de cima (topo) para baixo (base). |
| **Base / sai 1º** | O último jogador da lista: é o primeiro a ser transferido quando a equipe é dividida. |
| **Posição** | Numeração de baixo para cima: posição 1 = base (sai primeiro), posição N = topo (RN-33a). |
| **Permanência** | Estado de uma equipe em campo que conquistou o direito de ficar (por vitória, por empate como desafiante ou por par ou ímpar) e agora o **defende**. |
| **Desafiante** | Equipe em campo sem permanência, enfrentando quem defende permanência. |
| **Pelada / sessão** | Uma sequência de jogos de um dia, com seus participantes, sorteio, jogos e movimentações. |

---

## 2. Cadastro permanente de jogadores

- **RN-01** Cada jogador tem: nome, classificação técnica, tipo (`linha` ou `goleiro`) e posições.
- **RN-02** Classificação: 1, 1,5, 2, 2,5 ou 3 estrelas. Nenhum outro valor é aceito.
- **RN-03** Posições de linha: Defesa (D), Meio-campo (M), Ataque (A). Um jogador de linha tem **uma,
  duas ou três** posições (mínimo uma). Posições não são exclusivas.
- **RN-04** Goleiros são categoria separada, com classificação própria e **sem** posições de linha
  (ao virar goleiro, as posições são descartadas; ao virar linha, é obrigatório escolher ao menos uma).
- **RN-05** Nome obrigatório, até 40 caracteres, espaços extras removidos. Não pode haver dois jogadores
  com o mesmo nome, ignorando maiúsculas/minúsculas e acentos ("João" = "joao").
- **RN-06** Operações: adicionar, editar (todos os campos, incluindo trocar o tipo), excluir, pesquisar
  por nome (ignora acentos), filtrar por posição, por estrelas e por tipo (goleiros).
- **RN-07** Editar ou excluir um jogador **nunca** altera estrelas, tipo e posições das peladas já registradas: cada
  pelada guarda um *snapshot* (nome, estrelas, tipo, posições) de cada participante no momento em que ele entrou.
  *Exceção (RN-154, 2026-12-10):* o **nome** novo do cadastro é aplicado a todo o histórico do mesmo atleta (ID).

### 2.1 Importação da base em lote (`src/domain/roster.js`)

- **RN-103** A base pode ser importada colando uma lista (ou abrindo um `.txt`/`.csv`), um atleta por
  linha. Formato recomendado: `Nome; estrelas; posições` (colunas separadas por `;`, `|` ou tabulação).
  Também aceito em texto livre: `Nome 2,5★ D,M`, `Nome (G) 2`, `Nome X`. Letras: D/M/A = posições,
  **G** = goleiro, **X** = excluir do cadastro; `?` = não informado; linhas com `#` são comentários.
  Em texto livre, número sem ★ e sem casa decimal não vira estrela quando "Nome número" já é um
  jogador cadastrado (ex.: "Felipe 2"); com `;` não há ambiguidade.
- **RN-104** Modo **mesclar** (padrão): o nome identifica o atleta (ignorando maiúsculas e acentos, RN-05).
  Atleta existente é atualizado só no que a linha informar (o resto fica como está) e mantém o mesmo
  id, então o histórico continua ligado a ele. Atleta novo precisa de estrelas e, se for de linha, de
  ao menos uma posição — **nada é inventado**: linha incompleta é recusada e apontada na conferência.
- **RN-105** `X` exclui o atleta do cadastro (peladas já registradas continuam intactas, RN-07). X para
  nome que não existe é apenas ignorado.
- **RN-106** Modo **substituir**: além de mesclar, exclui do cadastro quem não está na lista. Como é
  destrutivo, qualquer linha com erro bloqueia a importação inteira.
- **RN-107** Fluxo: colar/abrir → **Conferir lista** (prévia com novos, atualizados, excluídos, sem
  mudança, ignorados e erros por linha) → **Aplicar** (confirmação extra quando houver exclusões). No
  modo mesclar, linhas com erro são ignoradas e as válidas são aplicadas. "Carregar cadastro atual"
  gera a lista no mesmo formato (ida e volta sem alterações). Exige o PIN mestre (RN-114).
- **RN-112** Lista oficial do grupo **embutida no app** (`src/data/lista-oficial.js`, 79 atletas). Na
  **primeira abertura** num aparelho (nada salvo ainda), o cadastro já começa com ela, sem importação
  manual, e é salvo na hora (ids fixos). Aparelho que já tem dados não é alterado. Depois de "Apagar
  todos os dados" o cadastro fica vazio (a lista não volta sozinha). O botão "Usar lista oficial do
  grupo" na importação preenche o campo com a mesma lista e seleciona "Substituir"; ainda é preciso
  conferir e aplicar. Lista com qualquer linha inválida não é semeada (testado). Com o banco unificado
  (RN-113), a mesma lista também é carregada no Supabase pelo `supabase/schema.sql`; a cópia embutida
  serve de reserva enquanto o aparelho ainda não baixou os dados da nuvem.
  *Auditoria de 2026-11-19 (decidida pelo dono):* Wagner unificado em Vagner (fica o cadastro do Vagner),
  Humberto excluído, Cabeção → "Jonathan (Cabeção)", Mauricio → "Maurício Pai", grafias padronizadas
  (Udsney, Jarlesson, Ryan, Isaías, Kauã, Waguinho, Thiago, JP; Fonti, Phablo e Kleuber mantidos), acentos
  (Gardênio, Luizão, Maurício Filho, Fabrício, Júlio, Rogério, Vinícius, Jabá) e goleiros novos Johnin,
  João Marcos e Paulão (1,5★). Pares confirmados como pessoas diferentes: Roger/Rogério, Felipe/Felipe II,
  João/João Vitor, Van/Vandame/Ivan, Jabá/Japa, Luizão/Luizinho, Maurício Pai/Maurício Filho.

---

## 3. Seleção de participantes e configuração

- **RN-08** Antes do sorteio, o usuário marca os presentes. A seleção é da pelada e **não** altera o cadastro.
  Fica salva entre aberturas do app enquanto for a chamada do dia (RN-152).
- **RN-152 — Nova pelada começa com a chamada zerada** *(2026-12-01, pedido do dono; antes os marcados da pelada
  anterior reapareciam)*. (a) Encerrada a pelada, a próxima chamada começa **100% vazia**: nenhum jogador de linha,
  nenhum goleiro (ordem de chegada vazia), sem pagamentos, título ou horário; a linha por time volta ao padrão de
  Ajustes. O histórico não muda (escalação e pagamentos ficam dentro da pelada). (b) A chamada **em andamento não se perde**: sair
  da tela, fechar o app ou tocar de novo em "Nova pelada" mantém o que já foi marcado para o dia. "Novo sorteio" e
  "Descartar sorteio" também mantêm os marcados, porque é a mesma pelada. (c) A chamada guarda `sessionId` (pelada sorteada com
  ela; `null` = ainda não sorteada) e `after` (última pelada encerrada quando foi aberta). Sem pelada ativa, a que já
  tem `sessionId` venceu e é trocada por uma em branco, mesmo vinda da nuvem. Chamada de versão antiga (sem `sessionId`)
  também, se já houver pelada encerrada. (d) **Vários admins (RN-133):** a mescla campo a campo só vale para a mesma
  chamada (mesmo `after`). Se um lado já abriu a nova, ela vale inteira, sem trazer de volta os marcados da antiga; uma
  chamada em branco nunca apaga a que outro admin já começou. Regras: `newCall` e `currentCall` (`setup.js`) e
  `mergeCall` (`src/cloud/diff.js`).
- **RN-09** A tela mostra em tempo real: total de linha, total de goleiros, total geral, nº de equipes e
  o plano ("X equipes completas de N + 1 em formação com R").
- **RN-10** Configurações por pelada: N (2 a 15, padrão 5). *(Até 2026-11-20 havia também "sortear com ou sem
  goleiros" e "equipe só é completa com goleiro"; o dono decidiu removê-las com a fila de goleiros, RN-134.)*
- **RN-11** Horário combinado opcional + tolerância (configurável, padrão 10 min): a tela indica a partir
  de que horas o sorteio é recomendado. É apenas informativo; não bloqueia o sorteio.
- **RN-12** Pode-se cadastrar um jogador a partir da tela de seleção; ele já entra marcado.
- **RN-150 — Limite de 25 de linha e painel de selecionados** *(2026-11-27)*. A chamada aceita no máximo **25 jogadores de
  linha** marcados (decisão do dono: a pelada não joga com mais de 5 times de 5). O limite é fixo, não muda com N.
  (a) Marcar o 26º é recusado com aviso; desmarcar sempre pode; goleiros não contam. (b) "Todos" só marca se a linha
  cadastrada couber no limite; senão avisa para marcar um a um. (c) "Cadastrar jogador e marcar presença" com a linha
  lotada cadastra sem marcar. (d) Seleção acima de 25 (ex.: feita antes desta regra) bloqueia o Sortear até desmarcar
  o excesso. (e) Ao lado da lista fica um painel fixo "Selecionados: X/25" com os nomes marcados na ordem de marcação;
  tocar num nome desmarca. Com a linha lotada, quem não está marcado aparece esmaecido. (f) **Atrasados também** (decisão do dono
  em 2026-11-27): com 25 de linha na pelada (nas equipes ou na reserva), atrasado de linha é recusado com aviso e nada
  muda; goleiro atrasado entra normalmente; retirado (seção 11) libera a vaga. A janela de atrasados mostra
  "Linha na pelada: X/25". Cadastrar novo atleta pela janela com a linha lotada grava o cadastro, mas ele não entra.
  Regras no domínio: `toggleCallSelection`, `selectAllLine`, `lineLimitStatus` (`setup.js`), `lineInPlay` (`arrivals.js`).
- **RN-13** Só pode existir **uma** pelada ativa (rascunho ou ao vivo). Com uma pelada ao vivo, um novo
  sorteio é bloqueado até ela ser encerrada.

---

## 4. Formação das equipes

- **RN-14** Todos os presentes são aproveitados. Número de equipes = ⌊L / N⌋ completas + 1 equipe em
  formação com o resto (R = L mod N), se R > 0. Ex.: L = 21, N = 5 → 5, 5, 5, 5, 1.
- **RN-15** As sobras **não** são espalhadas: ficam concentradas na equipe em formação, sempre a última da fila.
- **RN-16** Se L < N, existe uma única equipe, em formação.
- **RN-17** Ordem inicial: Time 1 e Time 2 começam em campo; Time 3 é PRO, Time 4 é RE, e assim por diante.
  Os nomes "Time X" são identificadores temporários; equipes criadas depois recebem o próximo número.

### 4.1 Goleiros: chamada no sorteio, um goleiro por time e rodízio (RN-134 a RN-137, desde 2026-11-20)

Pedido do dono em 2026-11-20 (revisado no mesmo dia: a primeira versão deixava goleiro só nos dois times em
campo; o dono decidiu que os times da fila também recebem goleiro). **Substitui RN-19 a RN-21, RN-46, RN-60,
RN-70 e RN-78 em toda pelada nova**; peladas criadas antes continuam com o modelo antigo (descrito abaixo).

- **RN-134 — Goleiros separados da chamada de linha e fora do sorteio.** No **topo** da tela de presença fica a
  seção **"Ordem de chegada dos goleiros"** (separada da lista de linha): o admin toca nos goleiros cadastrados à
  medida que chegam (1º, 2º, 3º…), ajusta com ▲ ▼ e desmarca com ✕; cada um mostra para qual time vai
  (`goalkeeperPreview`). A lista de presença abaixo mostra **só jogadores de linha** ("Limpar" não desmarca
  goleiros) e o sorteio é só de linha. Ao tocar em **Sortear** sem nenhum goleiro marcado, o app pergunta antes
  ("Uai, nenhum goleiro foi marcado para hoje!…"), porque há dias sem goleiro. *(Revisado em 2026-11-20 a pedido
  do dono: antes a chamada dos goleiros era uma janela aberta só ao sortear.)* "Novo sorteio" mantém a ordem. As opções
  "sortear com/sem goleiros" e "equipe só é completa com goleiro" foram removidas: equipe completa = N de linha.
- **RN-135 — Um goleiro por time, pela ordem de chegada.** O 1º goleiro vai para o Time 1, o 2º para o Time 2,
  o 3º para o Time 3, e assim por diante, **inclusive times da fila**. Times sem goleiro ficam "aguardando goleiro".
  Se houver mais goleiros que times, os que sobram **aguardam time** (`session.gkQueue`). Todo card de time (em
  campo e na fila) mostra o goleiro dele ou "aguardando goleiro".
- **RN-136 — Rodízio.** Quem permanece em campo (vitória, empate do desafiante, par ou ímpar) mantém o goleiro.
  O goleiro de quem **sai** vai para o **primeiro time sem goleiro**, na sequência campo (lado A, lado B) → PRO →
  RE → … Ex.: 5 times e 3 goleiros — Time 1 vence o Time 2; o Goleiro 2 vai para o Time 4 (o Time 3 já tem o
  Goleiro 3). Na saída dupla, os dois goleiros soltos seguem a mesma sequência (o do lado A primeiro). Goleiro que
  aguardava time tem prioridade sobre o que acabou de sair (*decisão de implementação: quem esperou mais entra
  antes*). A explicação do resultado diz para onde foi cada goleiro. Empate segue a regra dos times.
- **RN-137 — Atrasado, retirada e ajuste.** Goleiro atrasado vai para o **próximo time da sequência sem goleiro**
  (no exemplo, o Time 5); se todos têm goleiro, aguarda no fim da fila de goleiros. Goleiro retirado da rotação
  é substituído pelo primeiro goleiro que aguarda time; sem ninguém aguardando, sobe o goleiro do próximo time da
  fila que tem (RN-178; *até 2026-12-17 o time ficava sem goleiro até chegar um*). Em 🧤 Goleiros (rascunho e partida), ▲ ▼ trocam goleiros de time e ⤓ manda
  um goleiro para a última posição. Rascunhos criados na primeira versão (goleiro aguardando com time sem
  goleiro) são corrigidos ao iniciar a pelada.
- Presença e financeiro não mudam (RN-118 a RN-120): todo goleiro da pelada ganha presença para o ranking de
  goleiros (Top 4); goleiro é isento da taxa e **nunca** gera os R$ 3 automáticos; o cashback dele vem só de
  aportes livres, que abatem a festa/campeonato pelo mesmo valor da linha.

**Modelo antigo (peladas anteriores a 2026-11-20):**

- **RN-18** N não inclui o goleiro.
- **RN-19** Sorteio **sem** goleiros: goleiros presentes ficam como *reserva* (participam, mas não são distribuídos).
- **RN-20** Sorteio **com** goleiros:
  - um goleiro por equipe, com prioridade para as primeiras da fila (as que jogam antes);
  - entre as equipes que recebem goleiro, o goleiro mais forte vai para a equipe de linha mais fraca;
  - goleiros excedentes vão para a equipe com menos goleiros e, em empate, com menor força total (linha + goleiros);
  - goleiros em falta: o app informa **quais equipes ficam sem goleiro**.
- **RN-21** O usuário pode mover goleiros entre equipes ou para a reserva a qualquer momento (controle separado).

---

## 5. Sorteio inteligente (otimização)

O sorteio **não** é aleatório simples: é uma otimização combinatória (simulated annealing com reinícios,
trocando jogadores entre equipes de tamanho fixo), que avalia o custo **global** de uma divisão.
Execuções diferentes produzem divisões diferentes de qualidade equivalente ("novo sorteio").

### 5.1 Atribuição de função (equilíbrio tático)

- **RN-22** Cada jogador de linha recebe **exatamente uma** função (D, M ou A), escolhida **entre as suas
  posições cadastradas**. Um jogador versátil nunca é contado em duas funções.
- **RN-23** Formação desejada por tamanho de equipe (preferência, não regra rígida):

| N | D | M | A | | N | D | M | A |
|---:|---:|---:|---:|---|---:|---:|---:|---:|
| 2 | 1 | 1 | 0 | | 9 | 3 | 4 | 2 |
| 3 | 1 | 1 | 1 | | 10 | 4 | 4 | 2 |
| 4 | 2 | 1 | 1 | | 11 | 4 | 5 | 2 |
| 5 | 2 | 2 | 1 | | 12 | 4 | 5 | 3 |
| 6 | 2 | 3 | 1 | | 13 | 5 | 5 | 3 |
| 7 | 3 | 3 | 1 | | 14 | 5 | 6 | 3 |
| 8 | 3 | 3 | 2 | | 15 | 5 | 6 | 4 |

- **RN-24** A atribuição maximiza quantos jogadores encaixam na formação (emparelhamento ótimo). Quem não
  encaixa recebe, dentre suas posições, a função menos sobrecarregada. Ninguém é excluído.
- **RN-25** "Fora da formação" = número de jogadores que não couberam no alvo (0 = formação ideal).
- **RN-26** Equipes com tamanho diferente de N usam o alvo do próprio tamanho. Equipe de 1 jogador não
  tem alvo (função preferida na ordem D > M > A, entre as posições dele).
- **RN-27** As funções são recalculadas sempre que a composição de uma equipe muda.

### 5.2 Função de custo

Custo total = técnico + tático (completas) + equipe em formação. Pesos atuais (`WEIGHTS` em `draw.js`):

| Componente | Cálculo | Peso |
|---|---|---|
| Técnico | amplitude (maior − menor soma de estrelas entre **completas**) | 3 |
| Técnico | soma dos quadrados dos desvios das somas em relação à média | 1 |
| Tático | jogadores fora da formação, por equipe completa | 1,2 |
| Em formação | \|soma da equipe − Alvo_Incompleto\| (RN-29) | 4 |
| Em formação (desempate) | média de \|estrelas do jogador − mediana do grupo\| | 0,5 |
| Em formação (≥ 2) | jogadores fora da formação do próprio tamanho | 0,8 |
| Em formação (= 1) | 3 − nº de posições do jogador (prefere versátil) | 0,5 |

- **RN-28** O equilíbrio técnico compara somas de estrelas **apenas entre equipes completas**.
- **RN-29 — Equilíbrio preditivo da equipe incompleta.** A equipe em formação (k atletas, faltando N − k
  vagas) **não** é comparada pela soma absoluta com as completas nem recebe "o que sobrou". O sorteio
  busca que a soma de estrelas dos k atletas fique próxima de:

  `Alvo_Incompleto = M_time − (N − k) × M_atleta`

  - `M_atleta` = média de estrelas por atleta de linha presente na pelada;
  - `M_time` = média da soma de estrelas dos times completos (do próprio sorteio em avaliação, por isso
    o alvo é recalculado a cada tentativa do otimizador).

  Assim, quando a equipe receber N − k reforços de nível médio, atinge o patamar dos completos.
  Ex.: completos com 9★, faltam 2 vagas e média de 2★/atleta → alvo = 9 − 2 × 2 = **5★**.
  Entre combinações igualmente próximas do alvo, prefere atletas próximos da mediana do grupo (desempate),
  evitando concentrar ali os melhores ou os piores. Sem times completos (só existe a equipe em formação),
  não há alvo. A tela de resultado do sorteio mostra a soma da equipe em formação, o alvo e o cálculo.
- **RN-30** A equipe em formação deve ter diversidade de posições (3 sobras → idealmente D, M, A;
  2 → D e M; 1 → jogador versátil). São preferências ponderadas, não regras rígidas.
- **RN-31** A equipe em formação entra na otimização global; não é preenchida "com o que sobrou".
- **RN-32** Critérios de qualidade verificados em teste: amplitude entre completas ≤ 0,5 estrela em
  grupos variados; resultado melhor que divisões aleatórias; formação 2-2-1 obtida quando possível;
  soma da equipe em formação a no máximo 0,5★ do Alvo_Incompleto (medição em 40 grupos aleatórios de
  21 a 29 atletas: desvio máximo 0,42★, médio 0,15★, sem piorar a amplitude entre completos).

---

## 6. Ordem estratégica dentro das equipes

- **RN-33** Cada equipe tem uma ordem de cima para baixo. Quando a equipe é dividida, **os jogadores
  saem pela base**: primeiro o último da lista, depois o penúltimo etc.
- **RN-33a** Numeração das posições, **de baixo para cima**: posição 1 é a base (primeiro a sair) e a
  posição N é o topo. Uma equipe com R atletas ocupa as posições 1..R; as vagas abertas são R+1..N.
- **RN-34 — Escalonamento interno das posições.** No sorteio, a ordem de cada equipe **não é aleatória**:
  os atletas são classificados do 1º melhor ao último (por estrelas) e distribuídos por um padrão fixo
  que intercala as forças, para que os mais fortes nunca fiquem em posições vizinhas e não subam juntos
  quando o time perder e for dividido. O padrão preenche "camadas" de fora para dentro:
  - camada 1: **1º melhor no topo** (posição N) e **2º melhor na base** (posição 1);
  - camada 2: o **pior** logo abaixo do topo (N − 1) e o **2º pior** logo acima da base (2);
  - camada 3: o 3º melhor em N − 2 e o 4º melhor em 3; camada 4: os próximos mais fracos; e assim por diante;
  - com N ímpar, a posição central fica com quem sobrar.

  | Atletas | Posições 1 → N (de baixo para cima), pelo ranking do time |
  |---:|---|
  | 2 | 2º, 1º |
  | 3 | 2º, 3º (pior), 1º |
  | 4 | 2º, 3º, 4º (pior), 1º |
  | 5 | 2º, 4º, 3º, 5º (pior), 1º |
  | 6 | 2º, 5º, 4º, 3º, 6º (pior), 1º |
  | 7 | 2º, 6º, 4º, 5º, 3º, 7º (pior), 1º |

  Vale para qualquer tamanho de 2 a 15 e para a equipe incompleta (com k atletas, o mesmo padrão com
  tamanho k). Garantia verificada em teste: os ⌈N/2⌉ melhores nunca ocupam posições vizinhas. Atletas com
  as **mesmas estrelas** são intercambiáveis no padrão; entre eles, o app escolhe a disposição que evita
  funções repetidas (D/M/A) entre os 2 e os 3 primeiros a sair.
- **RN-35** O número exibido ao lado de cada jogador é **sempre a sua posição real** (RN-33a): 1 = base,
  primeiro a sair. Vale para todas as telas (sorteio, partida, fila, editar ordem, histórico) e para o
  WhatsApp. As posições 1, 2 e 3 (próximas a sair) ficam destacadas em cores. A tela também mostra função
  atribuída, estrelas e a soma/funções de quem sairia nos grupos de posições 1, 1–2 e 1–3.
- **RN-36** Visualização padrão: topo (posição N) em cima e posição 1 embaixo, como a fila física. Existe
  "inverter visualização" (posição 1 em cima), que **não** altera a ordem armazenada nem a numeração.
- **RN-37** O usuário pode editar a ordem manualmente: ▲ sobe uma posição (sai mais tarde), ▼ desce uma
  posição (sai mais cedo), trocando de lugar com o vizinho. Também pode trocar dois jogadores de linha
  entre equipes (cada um assume a posição do outro).

---

## 7. Novo sorteio e reorganização

- **RN-38** Enquanto a pelada está em **rascunho** (nenhum jogo iniciado): novo sorteio com os mesmos
  participantes, alterar N, alterar configuração de goleiros, editar participantes e sortear de novo,
  ou descartar o sorteio. Cada sorteio recalcula composições, funções e ordens.
- **RN-39** Novo sorteio usa os dados **atuais** do cadastro dos participantes.
- **RN-40** Depois de iniciada (primeiro jogo em andamento), não é possível sortear de novo; ajustes
  são feitos por atrasados, retiradas, reposições, transferências, trocas e edição de ordem.
- **RN-41** Atrasados também podem ser adicionados durante o rascunho (mesma regra da seção 10).

---

## 8. Rodízio (resultado com vitória)

- **RN-42** Ao registrar um resultado, a situação da fila é avaliada **antes** de qualquer movimentação.
- **RN-43** Vitória: o vencedor fica em campo, **no mesmo slot**, e passa a defender permanência
  (vitórias oficiais +1). O perdedor sai, perde a permanência (derrotas +1) e vai para o fim da fila.
  O PRO entra no slot vago. A fila avança (RE vira PRO, TRI vira RE…).
- **RN-44** Toda equipe que **entra** em campo começa **sem permanência**.

### 8.1 Entrada na fila e divisão (recomposição)

- **RN-45** Quando uma equipe sai de campo e vai para o fim da fila:
  - se a **última equipe da fila tem vagas** (R atletas, vagas R+1..N), a equipe que saiu cede seus
    atletas **de baixo para cima**: sua posição 1 ocupa a vaga R+1, a posição 2 ocupa R+2, e assim por
    diante, até completar. Os atletas que já estavam na equipe incompleta **não mudam de posição**;
  - os jogadores que sobrarem formam **uma nova equipe** no fim da fila (novo número, anotada como
    "restante do Time X"), **renumerados a partir de 1** mantendo a sequência (se saíram k atletas, a
    antiga posição k+1 vira a 1, k+2 vira a 2…); a equipe original deixa de existir;
  - exemplo: Time 4 com posições 1–3 e Time 2 perdedor com 5 → posições 1 e 2 do Time 2 vão para as
    posições 4 e 5 do Time 4; posições 3, 4 e 5 do Time 2 formam o novo time como posições 1, 2 e 3;
  - se não sobrar ninguém, a equipe é desfeita (e goleiros remanescentes vão para a recebedora);
  - se a última equipe estiver completa (ou não houver fila), a equipe que saiu entra inteira no fim da
    fila, **sem divisão**.
- **RN-46** *(só peladas antigas; nas novas vale RN-134 a RN-137)* Goleiro na divisão: o goleiro de quem saiu acompanha o bloco transferido quando a recebedora
  está sem goleiro **e** (fica completa com o bloco, ou a equipe que saiu foi totalmente absorvida, ou
  a equipe que saiu tem mais de um goleiro). Caso contrário, o goleiro fica no restante.
- **RN-47** Ordem das operações: (1) quem sai vai para a fila, com divisão se necessário; (2) quem entra
  sai da frente da fila. Assim, uma equipe em formação na frente da fila é completada antes de entrar.
- **RN-48** Quando duas equipes saem (saída dupla), cada uma passa pela RN-45 na ordem definida em RN-55,
  podendo encadear divisões (a primeira completa a equipe em formação, o restante dela é completado pela segunda).
- **RN-49** Só a última equipe da fila recebe jogadores na divisão automática; vagas em outras equipes
  (por retirada, por exemplo) são resolvidas pela cascata automática (RN-76), que leva a vaga até a última.

**Exemplo de referência (teste automatizado):** N = 5; campo Time 1 × Time 2; PRO Time 3 (5); RE Time 4 (2).
Time 1 vence → Time 3 entra; Time 4 vira PRO e as posições 1, 2 e 3 do Time 2 ocupam as vagas 3, 4 e 5
do Time 4; as posições 4 e 5 do Time 2 formam o Time 5 (como posições 1 e 2), que vira RE.

---

## 9. Permanência e regras de empate (PRIORIDADE MÁXIMA)

### 9.1 Estado mantido por equipe

- **RN-50** Cada equipe mantém **separadamente**: vitórias oficiais, empates, derrotas, permanências
  conquistadas por empate, vitórias no par ou ímpar e o estado atual `permanência` (sim/não).
  Um contador de vitórias **não** é usado para decidir empates.
- **RN-51** Ganha permanência: quem vence; o desafiante que fica por empate (conta como vitória **para
  a regra**, mas não é vitória oficial no placar); o vencedor do par ou ímpar.
- **RN-52** Perde permanência: toda equipe que sai de campo, e toda equipe desfeita/redistribuída.
- **RN-53** Invariante: no máximo uma das equipes em campo tem permanência.

### 9.2 Decisão do empate (avaliada nesta ordem)

Definições no momento do empate: **PRO completo**, **RE completo** (RN-59) e "permanência em campo".
Tudo é automático; não há opção em Ajustes (revisado em 2026-11-20 a pedido do dono).

- **RN-56 — 1º jogo: par ou ímpar obrigatório.** Se a **primeira partida** da pelada (Time 1 x Time 2)
  empatar, **sempre** há par ou ímpar, haja ou não times completos na fila:
  - **Cenário A — PRO ou RE incompleto (ou ausente):** o vencedor do par ou ímpar fica, no mesmo slot, e
    ganha permanência; o perdedor vai para o fim da fila.
  - **Cenário B — PRO e RE completos:** os dois times em campo saem e entram PRO (slot A) e RE (slot B).
    O vencedor do par ou ímpar tem a **preferência na fila**: volta antes do perdedor. Ninguém fica com
    permanência. O resultado registrado é "empate" (vitória no par ou ímpar entra nas estatísticas).
- **RN-138 — Do 2º jogo em diante não existe par ou ímpar**, em hipótese alguma. As regras abaixo valem a
  partir do 2º jogo.
- **RN-54 — Saída dupla.** Se **PRO e RE estão completos**: os **dois** times em campo saem, **sempre**,
  não importa quantas vitórias, permanência, se acabou de ficar por empate ou quem era desafiante.
- **RN-55** Ordem de volta à fila na saída dupla: **desafiante sem permanência primeiro**, depois o defensor
  (preferência do desafiante). Se nenhum tinha permanência (times que entraram juntos, ex.: Time 3 x Time 4
  após a saída dupla do 1º jogo), voltam **na ordem em que entraram** (slot A, que entrou primeiro, depois
  slot B). O PRO entra no slot A e o RE no slot B. Ambos saem sem permanência.
- **RN-57 — Direito ao empate do desafiante.** Se não é saída dupla e uma equipe defende permanência: o
  **desafiante sem permanência fica** em campo e passa a defender permanência (permanências por empate +1);
  o defensor perde a permanência e vai para o fim da fila; o PRO entra.
- **RN-58** O direito ao empate não é imunidade: no jogo seguinte, quem ficou por empate é o defensor
  e precisa vencer. Se empatar de novo (sem saída dupla), o novo desafiante é que fica.
- **RN-138a** *(decisão do dono, 2026-11-20)* Caso raro: do 2º jogo em diante, empate entre dois times **sem**
  permanência e **sem** PRO e RE completos (ex.: após uma saída dupla, divisão ou retirada deixou a fila com
  time incompleto): sem par ou ímpar, **fica quem entrou primeiro** (slot A), que ganha permanência
  (permanências por empate +1); o outro vai para o fim da fila.

### 9.3 Completude da fila

- **RN-59** Para as regras de empate, conta apenas se **PRO** e **RE** estão completos (ver glossário).
  Equipe incompleta nunca conta como completa. Ex.: PRO completo + RE incompleto → só um completo →
  RN-57. PRO e RE completos → RN-54.
- **RN-60** *(só peladas antigas; nas novas vale RN-134 a RN-137)* Com a opção "equipe só é completa com goleiro", uma equipe com N de linha mas sem goleiro
  é incompleta para essas regras.

### 9.4 Conflito primeiro jogo × saída dupla — SUBSTITUÍDO

- **RN-61** e **RN-62** *(substituídas em 2026-11-20 por RN-56)*: antes a saída dupla prevalecia no 1º jogo e
  havia a opção "Par ou ímpar no 1º jogo mesmo com PRO e RE completos" em Ajustes. O dono decidiu que o
  par ou ímpar do 1º jogo é obrigatório e automático: com PRO e RE completos os dois saem e o par ou ímpar
  decide a ordem na fila. A opção foi removida (peladas antigas que tinham a opção gravada a ignoram).

### 9.5 Interface do resultado

- **RN-63** Três botões sempre visíveis no topo da tela da partida: Vitória do time A, Empate, Vitória do time B.
- **RN-64** Antes de confirmar, o app mostra a explicação do que vai acontecer e, no empate, a checagem:
  é o primeiro jogo? quantos completos aguardam (PRO/RE)? quem defende permanência? O vencedor do par ou
  ímpar só é pedido no empate do 1º jogo (RN-56).
- **RN-65** *(revisada em 2026-11-21)* A explicação e todas as movimentações de cada jogo (divisões, novas equipes,
  goleiros, coletes) ficam no **Registro** e em "Último jogo" no fim da tela; a caixa "Último resultado" acima dos
  botões saiu e deu lugar à galeria da RN-141. A tela também indica, antes do jogo, o que acontece se empatar.
- **RN-141 — Galeria dos times que saíram** *(2026-11-21)*. Acima dos botões de resultado, miniaturas (4 por linha no
  celular) de todos os times que **saíram de campo** por derrota ou empate, em ordem cronológica. Cada uma mostra o
  time, o colete e o total de estrelas daquele jogo, o goleiro e a linha (função G/D/M/A, nome e estrelas) e uma
  etiqueta "Perdeu p/ Time X" ou "Empatou c/ Time Y". Derrota: **borda e X vermelhos** semitransparentes; empate:
  **borda e X turquesa**. No empate em que um time fica (par ou ímpar, desafiante), só quem saiu aparece. A
  miniatura usa o retrato salvo no apito (`game.teamA/teamB`), então não muda quando os jogadores se misturam na
  fila; desfazer o resultado remove a miniatura. Com mais de 8, mostra as 8 mais recentes e o botão "Ver todos"
  (decisão de implementação, para os botões de resultado não descerem demais). Cálculo em `outGallery` (domínio).
- **RN-66** Ajuste manual de permanência existe apenas para correção de registro ("Mais opções").

### 9.6 Tabela-resumo

| Situação no momento do empate | Resultado |
|---|---|
| 1º jogo, PRO ou RE incompleto | Par ou ímpar. Vencedor fica com permanência; perdedor sai. |
| 1º jogo, PRO e RE completos | Par ou ímpar. Saem os dois; PRO e RE entram; vencedor do par ou ímpar volta antes à fila. |
| 2º jogo em diante, PRO e RE completos | Saem os dois. Fila: desafiante antes do defensor; sem permanência, na ordem em que entraram. |
| 2º jogo em diante, alguém defende permanência | Desafiante fica e ganha permanência; defensor sai. |
| 2º jogo em diante, ninguém com permanência (raro) | Quem entrou primeiro fica e ganha permanência; o outro sai. |

### 9.7 Coletes dupla-face Amarelo/Azul (`src/domain/vests.js`)

A ABR joga com coletes dupla-face (um lado **Amarelo `#FFD100`**, outro **Azul `#002B7F`**). O app indica
qual lado cada equipe em campo veste. A cor fica em `session.vests` (só para as equipes em campo) e é
recalculada em toda transação que muda o campo (resultado, retirada, transferência, atrasado).

- **RN-108** Abertura: a 1ª equipe em campo (Time 1) começa de **Amarelo** e a 2ª (Time 2) de **Azul**.
- **RN-109** Vitória: o vencedor **mantém** a cor; quem sobe da fila (PRO) veste a cor de quem saiu.
  Ex.: Amarelo vence → PRO entra de Azul; Azul vence → PRO entra de Amarelo.
- **RN-110** Empate com saída dupla: a 1ª equipe que sobe (PRO) veste **Amarelo** e a 2ª (RE) veste **Azul**.
- **RN-111** Empate em que só um sai (par ou ímpar, ou desafiante que permanece) e qualquer outra troca
  de campo (retirada que desfaz uma equipe, transferência): quem continua mantém a cor e quem entra veste
  a cor livre. *Decisão confirmada pelo dono (18/11/2026):* o pedido original definia vitória e empate com
  saída dupla; este caso segue a mesma lógica da vitória (a cor acompanha quem fica).
- Integridade: as duas equipes em campo nunca têm a mesma cor (verificado em `validate()`).
- Interface: ícone de colete colorido e faixa "Colete Amarelo/Azul" nos dois times em campo; os botões
  de vitória têm a cor do colete da equipe; a equipe **PRO** mostra o colete dupla-face neutro com
  "Entra com o colete de quem sair" (a cor só é definida pelo resultado); a confirmação do resultado
  mostra "Próxima partida: Time X de Amarelo, Time Y de Azul" e o "Último resultado" registra os coletes.
  Histórico de jogos e texto do WhatsApp (🟡/🔵) também indicam a cor.
- Peladas salvas antes desta regra (esquema 1) recebem as cores pela ordem do campo ao carregar (esquema 2).

---

## 10. Jogadores atrasados

- **RN-67** Botão "Adicionar jogador atrasado": escolher um cadastrado que não está participando, ou
  cadastrar um novo e adicioná-lo na hora.
- **RN-68** Atrasados entram **por ordem de chegada** (registrada com número e horário). Nunca há novo
  sorteio nem reorganização das equipes existentes.
- **RN-69** Jogador de linha atrasado: entra **estritamente por ordem de chegada**, sem considerar
  estrelas nem posições de jogo. Se a última equipe da fila tem R atletas (posições 1..R), o atrasado
  ocupa a **posição R+1**; quem já estava não muda de posição. Com a equipe completa, o próximo atrasado
  abre uma nova equipe em formação no fim da fila, na **posição 1**. Ex.: Time 5 com posições 1 e 2 → o
  1º atrasado entra na 3, o 2º na 4, o 3º na 5 e o 4º abre o Time 6 na posição 1. (Sem fila, considera a
  última equipe em campo apenas se houver menos de duas em campo.) Os avisos de RN-72 continuam apenas
  informativos e nunca mudam onde o atrasado entra.
- **RN-70** *(só peladas antigas; nas novas vale RN-134 a RN-137)* Goleiro atrasado: vai para a primeira equipe sem goleiro, na ordem PRO, RE, …, depois campo;
  se todas tiverem goleiro, vai para a última da fila. Em sorteio sem goleiros, vai para a reserva.
- **RN-71** Estrelas, funções, contagem e completude são atualizadas na hora.
- **RN-72** Aviso de desequilíbrio (sem reorganizar nada): equipe que fica completa com soma diferente
  em ≥ 1,5 estrela da média das demais completas; equipe em formação (≥ 2) com média distante ≥ 0,75 da
  mediana do grupo; equipe com 2 ou mais jogadores fora da formação.
- **RN-73** Um jogador retirado anteriormente pode voltar como atrasado (a retirada fica marcada como "retornou").

**Exemplo de referência (teste):** 18 de linha, N = 5 → 5, 5, 5, 3. Quatro atrasados: os dois primeiros
completam o 4º time; os dois seguintes abrem o 5º; o quinto atrasado entra no 5º. *(Até 2026-11-27 o exemplo partia de 23
de linha; com o limite de 25 da RN-150 ele foi reduzido.)* Atrasado de linha que passaria de 25 é recusado (RN-150).

---

## 11. Retirada da rotação (saídas durante a pelada)

- **RN-74** Retirar jogador da rotação da pelada em andamento. *(Até 2026-12-10 pedia um motivo: Lesão, Saída antecipada,
  Desistência ou Outro; desde a RN-157 não há motivo.)*
- **RN-75** Afeta só a pelada atual; o cadastro não muda. Contagem, estrelas, funções e completude são
  atualizadas. Equipe que fica vazia é removida (se estava em campo, a próxima da fila entra).
- **RN-76 — Reposição automática em cascata ("subir a lista").** A saída de um jogador de linha segue a
  mesma esteira do rodízio, sem escolha manual e sem considerar posição de jogo ou estrelas:
  - a vaga é suprida pela **posição 1** (próximo a sair) da equipe seguinte na ordem campo → PRO → RE → TRI…:
    equipe em campo (qualquer uma das duas) é reposta pelo **PRO**; equipe da fila, pela equipe logo atrás dela;
  - quem entra ocupa a **vaga de cima** da equipe que recebe (como no rodízio, RN-45); quem estava acima de
    quem saiu desce uma posição; a equipe que cedeu é renumerada a partir de 1 (o 2º vira 1º…);
  - a vaga passa para a equipe que cedeu e a cascata se repete até a **última equipe da fila**, que fica
    com uma vaga a menos (e é desfeita se ficar vazia);
  - vale igualmente para quem sai de dentro da fila (desistência antes de entrar): só as equipes de trás sobem;
  - vaga na última equipe da fila, ou sem fila, fica aberta.
- **RN-77** A retirada não altera permanência, estatísticas, campo nem a ordem das equipes. A lógica de
  vitória/empate/derrota (seções 8 e 9) continua a mesma.
- **RN-78** *(só peladas antigas; nas novas vale RN-134 a RN-137)* Goleiro retirado: mesma esteira, só entre equipes com goleiro. A próxima equipe na ordem que
  tem goleiro cede um; se ela ainda ficar com goleiro, a cascata para; senão continua. Sem goleiro na
  sequência, a equipe fica sem goleiro. Retirada da reserva não move ninguém. Depois de aplicar, o app
  mostra todas as movimentações; tudo vai para o histórico e pode ser desfeito.

> **Decisão (2026-11-18, pedido do dono):** a sugestão manual de reposição por posição/estrelas foi
> substituída pela cascata automática. Interpretação adotada: "topo da fila" = posição 1 da equipe
> (próximo a sair) e "fim do Próximo" = vaga de cima, como no rodízio.

- **RN-147 — Retirada em lote** *(2026-11-21)*. A janela "Retirar jogadores" aceita **vários atletas** (de um time ou de
  vários): tocar adiciona, tocar de novo desmarca; o botão mostra "Retirar (N)". A retirada aplica a mesma regra de um por vez (RN-76 a RN-78/RN-137), **em cadeia, na ordem em que foram
  tocados**: cada saída vê a esteira já ajustada pela anterior. Tudo ou nada: se um falhar, nenhum sai. "Desfazer"
  desfaz o lote inteiro. Cálculo em `removePlayers` (domínio).
- **RN-157 — Retirar sem lesão** *(pedido do dono em 2026-12-10; altera a RN-74 e a RN-147)*. O botão **Retirar** da
  pelada em andamento mostra um **X vermelho** (no lugar da ambulância) e serve só para tirar o atleta da rotação e subir
  o próximo pela esteira (RN-76 a RN-78/RN-137); a dinâmica da pelada não muda. A janela não pede mais motivo nem
  observação, e nada de "Lesão" é gravado: o registro da saída e a movimentação guardam só nome, time e posição
  ("Fulano saiu da rotação — Time 1, pos. 4."). O app não guarda status de lesão no atleta: na próxima pelada ele entra
  na chamada e no sorteio normalmente. **Histórico:** a aba Participantes não marca mais quem saiu, e as movimentações
  são exibidas por `logText` (domínio), que refaz o texto de toda retirada sem o motivo, inclusive das antigas. Os
  registros antigos guardados não são reescritos (histórico imutável); apenas deixam de exibir o motivo. Na conferência
  de 2026-12-10, as 4 peladas gravadas tinham 39 retiradas, todas com o motivo padrão "Lesão"; nenhuma aparece mais.

---

## 12. Transferências manuais

- **RN-79** Ferramenta de simulação: equipe de origem, equipe de destino e quantidade k. Saem as
  **posições 1..k** da origem (de baixo para cima) e ocupam as **vagas de cima** do destino: com R atletas
  no destino, a posição 1 da origem vira R+1, a 2 vira R+2, e assim por diante. Quem já estava no destino
  não muda de posição; quem fica na origem é renumerado a partir de 1. A simulação mostra, para cada
  jogador, "pos. X da origem → pos. Y do destino" (mesma lógica do rodízio, RN-45).
- **RN-80** Mostra antes → depois para as duas equipes: jogadores, estrelas e formação D-M-A, além de
  avisos (destino acima de N, desequilíbrio). Só aplica após confirmação.

---

## 13. Partida em andamento — operação e segurança

- **RN-81** Tela principal: botões de resultado (fixos no topo), as duas equipes em campo lado a lado
  (jogadores, função, estrelas, goleiro, marcadores de saída, estado de permanência), ações rápidas e a
  fila com rótulos dinâmicos (PRO, RE, TRI, 4º…). Equipes a partir do 4º lugar da fila aparecem resumidas.
- **RN-82** Ações rápidas: Atrasado, Retirar, Transferir, Ordem, Desfazer, Compartilhar, Registro (log),
  Mais (trocar jogadores, goleiros, ajuste de permanência, histórico). E "Encerrar pelada".
- **RN-83** Toda operação é **transacional**: aplicada numa cópia, validada e só então gravada. Se
  falhar, nada muda e o usuário vê a mensagem.
- **RN-84** Invariantes sempre verificadas: nenhum jogador em duas equipes; nenhum jogador ativo
  desaparecido; todo jogador em equipe é ativo; cada equipe está exatamente uma vez no campo ou na fila;
  no máximo duas em campo; goleiros só em vaga de goleiro e linha só em vaga de linha.
- **RN-85** Desfazer: restaura exatamente o estado anterior da última operação (até 40 passos por pelada).
- **RN-86** Encerrar pelada: move para o histórico (status encerrada) e libera um novo sorteio.
- **RN-145 — Início no sorteio + 3 min** *(2026-11-21)*. Ao tocar em **Sortear**, o app grava como início oficial da pelada o
  horário do aparelho **mais 3 minutos** (`kickoffAt`), tempo de ajeitar a chuteira e entrar em campo. Refazer o sorteio
  recalcula. Ao começar a pelada, `startedAt` recebe esse horário (rascunho antigo sem ele usa a hora do início).
  Datas de presença/ranking usam esse início; o histórico mostra "início às HH:MM".
- **RN-146 — Encerramento com horário confirmado** *(2026-11-21)*. "Encerrar pelada" abre uma janela com o campo
  **Horário de encerramento vazio** (nada pré-selecionado) e o atalho opcional **"Usar horário atual"**. Sem horário,
  não encerra. O horário vira data a partir do início (antes do início = passou da meia-noite); horário no futuro
  ou pelada com mais de 12 h são recusados com aviso. O registro guarda "Pelada encerrada às HH:MM".
  *(Auditoria 2026-11-21)* Encerrar nos 3 min antes do início oficial (começou e desistiu) grava o próprio início, sem
  travar; hora antes do início que não pode ser madrugada recebe "está no futuro ou antes do início da pelada (HH:MM)".
- **RN-148 — Travas anti-toque acidental** *(2026-11-22)*. (a) **Novo sorteio com times já formados** (rascunho sorteado, pelo
  "SORTEAR" da chamada ou pelo "🎲 Novo sorteio") abre a confirmação "Deseja realmente fazer um novo sorteio? Isso vai
  substituir os times atuais e refazer a formação." com **Cancelar** e **Sim, refazer sorteio** (que recalcula o início +3 min,
  RN-145). O 1º sorteio da pelada segue direto. (b) **Encerrar** tem duas etapas: o botão Encerrar só valida o horário e
  mostra "Encerrar a pelada às HH:MM (início às HH:MM), depois de N jogo(s)?"; só **Sim, encerrar às HH:MM** encerra
  (Voltar retorna ao horário). Regras em `redrawNeedsConfirm` e `finishConfirmation` (domínio).

---

## 14. Histórico

- **RN-87** Cada pelada registra: data/hora, título, configuração, snapshot de todos os participantes,
  sorteio(s) realizados (composição e ordem), cada jogo (as duas escalações no momento, resultado,
  cenário aplicado, par ou ímpar, explicação, quem ficou/saiu/entrou, divisões), atrasados com ordem de
  chegada, retiradas com motivo e o log completo de movimentações.
- **RN-88** Telas do histórico: Jogos, Sorteio inicial, Movimentações, Desempenho (J/V/E/D por jogador,
  calculado dos registros dos jogos) e Participantes (dados da época, atrasados, retiradas).
- **RN-89** O histórico nunca é alterado por edições posteriores no cadastro. Pode ser excluído
  manualmente (com confirmação).
- **RN-142 — Aba Sorteio do histórico** *(correção de 2026-11-21)*. Mostra o **sorteio que valeu** (o último antes do
  1º jogo; os anteriores foram refeitos e só contam no rodapé). Causa do bug: a aba lia o 1º sorteio e buscava os
  nomes no snapshot da pelada, que é trocado a cada "Refazer sorteio" com outros participantes; quem só estava no
  1º sorteio ficava em branco (na "Pelada de sábado", 15 de 29 vagas). Agora cada sorteio guarda um retrato
  congelado com nome e estrelas de cada vaga (linha e goleiros). Peladas antigas são recuperadas na leitura: nome
  e estrelas vêm do retrato, senão do snapshot da pelada, senão das escalações salvas nos jogos; sem fonte, a
  vaga aparece como "(sem registro)". Cálculo em `drawLineup` (domínio).
- **RN-143 — Ranking acumulado** *(2026-11-21)*. Histórico → aba **🏅 Ranking** (ao lado de "Peladas"), só leitura, calculado
  das peladas salvas (ao vivo ou encerradas; rascunho não conta). Tabelas separadas de **Linha** e **Goleiros**, pelo
  papel em cada jogo (linha × gol); presença pelo tipo do atleta naquela pelada. Colunas: presenças, jogos,
  V-E-D, pontos (**vitória 3, empate 1, derrota 0**, decisão do dono), aproveitamento = pontos ÷ (3 × jogos) e, na
  linha, a maior sequência de vitórias; nos goleiros, jogos sem perder. Estrelas aparecem só como referência
  (cadastro da pelada mais recente). O app não registra gols, então não há artilharia nem gols sofridos (decisão do
  dono). Filtros: Geral, Este semestre, Últimos 30 dias; ordenar por Pontos, Aproveitamento ou Presença. No
  aproveitamento, quem tem menos de 3 jogos fica abaixo dos demais (aparece esmaecido). Cálculo em `historyRanking`.
- **RN-144 — Aba Jogos do histórico em mural** *(2026-11-21)*. Os textos técnicos de cada jogo saíram dessa aba (continuam
  em "Movimentações"). Cada jogo vira um **quadrante** com "Jogo N" e o desfecho curto ("Vitória Time X", "Empate" e,
  no 1º jogo, quem venceu o par ou ímpar) e as miniaturas dos **dois times** como jogaram (retrato do apito: colete,
  estrelas, goleiro, G/D/M/A, nomes e estrelas). 2 quadrantes por linha = 4 miniaturas na largura do celular.
  Vencedor: limpo, borda azul; perdedor: borda e X vermelhos. Empate *(ajuste de 2026-11-21)*: o X marca só quem **saiu de
  campo** — na saída dupla, os dois com borda e X turquesa; quando um time ficou (par ou ímpar, desafiante, quem entrou
  primeiro), ele aparece limpo e só o que saiu leva o X turquesa. Quem saiu vem do registro do jogo (`game.leaving`);
  jogo antigo sem esse registro marca os dois. Nomes não são cortados: quebram só entre palavras. Cálculo em `gameBoard` (domínio).

---

## 15. Compartilhamento (WhatsApp)

- **RN-90** Texto com título, data, configuração e cada equipe na ordem (campo, depois fila), com rótulo
  (EM JOGO/PRO/RE…), colete das equipes em campo (🟡 Amarelo / 🔵 Azul, RN-108), soma de estrelas, goleiro (ou "sem goleiro") e jogadores numerados pela posição real
  (topo listado primeiro, posição 1 por último com a marca "sai 1º"), igual às telas.
- **RN-91** Opções: mostrar estrelas, mostrar ordem de saída, mostrar funções.
- **RN-92** Ações: compartilhamento nativo do celular, abrir WhatsApp, copiar texto.

---

## 16. Armazenamento, backup e restauração

- **RN-93** Os dados oficiais ficam no **banco unificado na nuvem** (seção 16.2). Cada aparelho guarda
  uma cópia local (localStorage, esquema versionado e migração) para abrir rápido e funcionar sem sinal.
  O app pede armazenamento persistente ao navegador.
- **RN-94** Exportar backup (arquivo JSON) e enviar backup (compartilhamento de arquivo).
- **RN-95** Importar backup: valida o arquivo (jogadores pela mesma validação do cadastro; peladas pela
  validação de integridade), mostra o resumo, pede confirmação, substitui os dados e guarda uma cópia
  dos dados anteriores.
- **RN-96** "Limpar dados deste aparelho" com confirmação: apaga só a cópia local (e o acesso de admin
  do aparelho) e baixa tudo de novo da nuvem. Nada é apagado para os outros. Avisa se houver alterações
  ainda não enviadas. Importar backup (RN-95) substitui os dados na nuvem, para todos (só admin).
- **RN-97** Configurações padrão em Ajustes: nome do grupo, tolerância e N (goleiros e par ou ímpar são automáticos,
  RN-134 e RN-56).

### 16.1 Modo administrador por PIN no aparelho — SUBSTITUÍDO (histórico)

> **Substituído em 2026-11-19 pela seção 16.2 (RN-113 a RN-117).** O PIN criado em cada aparelho foi
> removido (o registro antigo `pelada.admin` é apagado ao abrir o app). Texto mantido só como histórico.

- **RN-98** Autenticação leve, só no aparelho (sem servidor): PIN de **4 a 8 números**. Guarda-se apenas
  sal aleatório + hash SHA-256 (`pelada.admin` no localStorage), nunca o PIN. O primeiro uso de uma
  ação protegida pede para **criar** o PIN (digitar e repetir).
- **RN-99** Exigem PIN: cadastrar jogador (inclusive "novo atrasado" não cadastrado), editar nome,
  estrelas, tipo ou posições, excluir jogador, importar lista em lote, importar backup, apagar todos os
  dados, excluir pelada do histórico, alterar o PIN. **Livres**: ver cadastro e telas, marcar presença,
  sortear, iniciar, registrar resultados, atrasados já cadastrados, lesões/reposições, transferências,
  ordem, trocas, goleiros, desfazer, compartilhar e exportar backup.
- **RN-100** A liberação vale **15 minutos** e renova a cada ação de administrador. Botão 🔒/🔓 em
  Jogadores e em Ajustes para entrar ou bloquear na hora. Recarregar o app bloqueia.
- **RN-101** Após **5 erros** seguidos, espera de 30 s, dobrando a cada novo erro até 5 min (persistente
  entre recargas). Acerto zera o contador.
- **RN-102** O PIN **não vai no backup** e importar um backup não o altera. Esqueceu o PIN: exportar
  backup → limpar os dados do site no Chrome → importar o backup → criar PIN novo.
  **Limite conhecido:** é uma proteção contra alterações acidentais ou casuais, não segurança forte —
  quem tem o aparelho e conhece o navegador consegue contorná-la (tudo roda localmente).

### 16.2 Banco unificado (Supabase) e PIN mestre (`supabase/schema.sql`, `src/cloud/`, `src/domain/admin.js`)

Decisões do dono (2026-11-19): sem sinal, o admin continua e o app envia depois; a nuvem começa só com
os 78 atletas da lista oficial (peladas antigas ficam no backup local). A primeira versão tinha código
por jogador para a própria posição; no mesmo dia o dono **simplificou**: visitante só lê, sem código,
login ou senha, e toda alteração passa a exigir o PIN mestre (RN-116 reescrita).

- **RN-113 — Banco unificado e PIN mestre.** Jogadores, peladas (atual e histórico, com equipes,
  campo, fila, coletes, jogos e registro), seleção de presentes, pelada ativa e ajustes ficam no
  Supabase, iguais para todos os aparelhos. Há **um único PIN mestre** (4 a 8 números) para os
  administradores da ABR, definido no próprio Supabase (`select set_master_pin('…')` no SQL Editor) e
  guardado só como hash bcrypt no servidor. Ninguém cria PIN no aparelho. O login (precisa de internet)
  devolve um acesso válido por **12 horas** naquele aparelho, inclusive sem sinal. 5 erros seguidos
  bloqueiam por 30 s, dobrando até 5 min. "Sair do modo administrador" encerra o acesso; trocar o PIN
  derruba o acesso dos outros aparelhos.
- **RN-114 — Quem pode o quê.** Sem PIN qualquer pessoa **vê todas as abas**, compartilha e exporta
  backup, e **não altera nada** (RN-116). Todo o resto exige o PIN mestre: selecionar
  presentes e sortear, iniciar, resultados, atrasados, retiradas, transferências, ordem, trocas,
  goleiros, coletes, permanência, desfazer, encerrar, cadastro, estrelas (estas também com a senha master de estrelas, RN-149), posições de qualquer jogador,
  exclusões, importações, ajustes, excluir histórico e trocar o PIN. A regra vale no servidor: o banco não aceita
  gravação direta (RLS só de leitura) e as funções de gravação conferem o acesso de admin.
- **RN-115 — Sem sinal e conflitos.** O aparelho mantém uma cópia local. Gravação de admin vai para
  uma fila e sobe assim que houver internet (tentativas a cada 20 s e ao voltar o sinal); a barra no
  topo mostra "sem internet" e quantas alterações aguardam. Cada pelada tem número de versão: se dois
  admins alteraram a mesma pelada sem sinal, **vale a de quem enviou primeiro**; o outro é avisado e a
  versão dele fica guardada no aparelho (`pelada.conflito.<id>`). Jogadores e ajustes: vale a última
  gravação. *(Auditoria 2026-11-21)* Se o sinal cair **depois** de a nuvem gravar e antes da resposta chegar, o
  próximo envio daria um falso conflito: agora o aparelho guarda a impressão digital (JSON canônico) dos envios sem
  resposta e, se a nuvem tiver exatamente um deles, adota a versão e reenvia o que mudou depois, sem descartar nada.
- **RN-116 — Visitante só lê.** (Reescrita em 2026-11-19; substitui o "código do jogador".) Quem
  abre o app sem PIN é **visitante**: vê em tempo real todas as abas, listas, times, sorteios, placares
  e histórico, **sem digitar nada, sem login e sem senha**, e não altera nada — nem a própria posição.
  Tocar num jogador abre a **ficha só de leitura**; o botão "Editar (admin)" pede o PIN mestre. Não há
  código nem cadastro para jogadores. No servidor, nenhuma função de gravação é liberada sem o acesso de
  admin; o `schema.sql` apaga a função e a tabela de códigos da versão anterior.
- **RN-117 — Tempo real.** Mudanças feitas por qualquer admin aparecem nos outros aparelhos conectados na hora (Supabase Realtime), sem recarregar. Ao reconectar,
  o app baixa tudo de novo para não perder nada. Mudança pendente deste aparelho nunca é sobrescrita
  pelo que chega.
- **RN-149 — Senha master de estrelas** *(2026-11-27)*. O nível dos atletas é um privilégio separado do PIN
  mestre (que continua liberando a pelada do dia a dia: chamada, esteira, pagamentos, sorteio etc.). **Definir ou
  alterar estrelas exige a senha master de estrelas**, exclusiva, diferente do PIN mestre:
  (a) **o que pede a senha:** gravação do cadastro em que algum atleta **muda de nível** ou que **cria jogador
  novo** (cadastro comum, atrasado, importação de lista e importação de backup). Decisão do dono em 2026-11-27:
  cadastro novo também pede, para fechar a brecha de excluir e recadastrar com outro nível. Editar nome, tipo,
  posições e excluir jogador seguem só com o PIN mestre. (b) **Como pede:** antes de salvar abre a janela
  "Senha master de estrelas" com a lista do que muda ("Branco 2,5 → 3★", "Novato (novo) 3★"); cancelar volta ao
  formulário sem gravar. A senha é pedida **a cada alteração** (não fica liberada no aparelho). (c) **Servidor:**
  a senha fica só como hash bcrypt (`admin_secret.stars_pin_hash`), definida no SQL Editor
  (`select set_stars_pin('…')`, sem acesso pelo app) ou trocada em Ajustes informando a atual; não pode ser igual ao
  PIN mestre. `admin_stars_unlock` (exige o acesso de admin) devolve um desbloqueio de 30 min ligado àquele acesso,
  usado só para a fila subir; o app o encerra (`admin_stars_lock`) assim que o cadastro sobe. `admin_upsert_players`
  recusa (`STARS_LOCKED`) qualquer jogador novo ou estrela diferente da do banco sem esse desbloqueio — vale também
  para versões antigas do app. Recusado, o aparelho descarta o envio e volta o cadastro ao da nuvem, com aviso.
  Sem a senha definida no Supabase, ninguém cria jogador nem muda estrelas. 5 erros seguidos bloqueiam por 30 s,
  dobrando até 5 min. (d) **Domínio:** `starsChanges` / `assertPlayersWrite` (`src/domain/admin.js`) descrevem a
  mesma regra, testada (admin comum não altera; senha master altera). (e) **Limite conhecido:** as estrelas
  congeladas dentro de uma pelada (`session.snapshot`, RN histórico imutável) vêm do cadastro e não são editáveis
  pelo app; o servidor não inspeciona o JSON da pelada.

**Chave do Supabase:** o app usa só a chave **publicável** (`src/cloud/config.js`), que permite ler e
chamar as funções protegidas. A chave secreta nunca vai para o app (verificado em teste). Como não há
etapa de build, não há variáveis de ambiente no Vercel.

### 16.3 Financeiro, presenças, cashback e rankings (`src/domain/finance.js`)

Pedido do dono em 2026-11-19: digitalizar o controle de presenças, pagamentos e cashback, começando em
**modo teste** (sem importar a planilha antiga), com uma ferramenta para zerar tudo antes do ciclo oficial.
Não exigiu mudança no banco: presença e pagamento ficam dentro de cada pelada (`peladas.state`) e aportes,
Pix e modo teste ficam nos ajustes do grupo (`app_state.settings.finance`), gravados pelas funções `admin_*` já existentes.

- **RN-118 — Presença.** Cada atleta que está na pelada (no `snapshot`: selecionados, atrasados, retirados
  da rotação e goleiros reserva) tem **uma presença** quando a pelada é **iniciada** (ao vivo ou encerrada).
  Sorteio não iniciado (rascunho) não conta. O tipo da presença (linha ou goleiro) é o daquela pelada: o mesmo
  atleta pode ter histórico como linha e como goleiro. "Jogos realizados" = peladas iniciadas no período.
- **RN-119 — Taxa e pagamento do dia.** Linha paga **R$ 18** por pelada (R$ 15 operacional + R$ 3 retidos para o
  cashback). Goleiro é **isento** (não aceita Pix/Cartão/Dinheiro; aparece como "Isento (goleiro)"). O admin marca,
  por pelada, **Pix**, **Cartão** (maquininha), **Dinheiro** (incluído em 2026-11-20) ou **Isento**; sem marcação = pendente. *(Desde a RN-156 o "Isento" de linha não é mais registrado.)* Tocar de novo na forma
  marcada volta a pendente. O pagamento não é movimentação de jogo: não vai para o desfazer e desfazer um
  resultado não apaga pagamentos.
- **RN-120 — Cashback.** Cada presença como linha **paga** (Pix, Cartão ou Dinheiro) soma **R$ 3** ao cashback do
  período do atleta (RN-128). Goleiros (e quem quiser) acumulam por **aportes livres** lançados pelo admin (ex.: R$ 30,
  R$ 50). *Decisão do dono (2026-11-20, substitui a anterior):* pagamento **pendente** ou marcado **Isento** não gera
  cashback; o crédito aparece assim que o pagamento é marcado. Assim o cashback prometido no extrato é igual ao que o
  caixa reteve (R$ 3 de cada pagante). O extrato mostra quantas presenças ficaram sem cashback por falta de pagamento.
- **RN-121 — Semestres (substituída por RN-128 em 2026-11-19).** Antes o ranking virava sozinho em 1º de
  janeiro/1º de julho e o cashback no fim do ano. Agora o semestre é um **ciclo manual** (RN-128); o calendário
  só serve para sugerir o nome do ciclo ("1º semestre de 2027").
- **RN-122 — Rankings.** "Ranking de Linha" e "Goleiros", por ciclo: presenças, % = presenças ÷ jogos
  realizados no ciclo. Ordem: mais presenças; empate por nome (só para exibir). **Top 32** (linha) e
  **Top 4** (goleiros) ficam destacados com a linha de corte da vaga prioritária no campeonato; empate exatamente
  na linha de corte é avisado (a decisão do desempate é dos organizadores).
- **RN-123 — Festa de fim de ano (R$ 300).** Todo atleta abate o cashback do período da taxa da festa e
  paga só a diferença; com R$ 300 ou mais, a festa aparece como quitada. O cashback **só zera quando o admin
  inicia um ciclo marcando "Zerar (novo ano da festa)"** (RN-128) — não zera mais sozinho na virada do ano.
- **RN-124 — Extrato (livre para todos).** *(Desde a RN-153 a aba se chama **Cashback**, abre numa tabela geral e o extrato é o detalhe ao tocar no atleta.)* O atleta escolhe o próprio nome (lembrado no aparelho) e vê jogos do
  ciclo aberto (na folga, do ciclo encerrado), com %, cashback do período (presenças × R$ 3 + aportes), quanto
  falta para a festa, pendências de pagamento, os lançamentos do período, o cashback de **todos** os períodos
  anteriores (RN-131) e quantos lançamentos da folga vão para o próximo ciclo. A lista de nomes inclui quem saiu do
  cadastro mas tem presenças, aportes ou acertos (marcado "fora do cadastro"), para o dinheiro continuar conferível.
- **RN-125 — Pix da tesouraria.** O admin configura chave Pix, nome do recebedor, código "Copia e Cola"
  (começa com `000201`) e a imagem do QR Code (reduzida no aparelho para até 480 px). Todos veem e copiam
  em Caixa → Pix e no atalho 💠 da tela inicial.
- **RN-126 — Permissões.** Ranking, extrato e Pix são livres (só leitura). Pagamentos do dia, aportes,
  encerrar/iniciar ciclos, configuração do Pix e o reset exigem o PIN mestre (RN-114).
- **RN-127 — Modo teste e reset.** O financeiro começa em **modo teste** (aviso na aba Caixa). *(Modo teste encerrado em 2026-12-10, sem zerar nada: ver RN-153.)* Em Ajustes →
  Financeiro e Pix, o admin pode **zerar os lançamentos**: apaga todas as peladas (histórico, presenças,
  pagamentos) e os aportes, na nuvem e em todos os aparelhos; mantém cadastro, Pix e ajustes; exige digitar
  ZERAR e que nenhuma pelada esteja em andamento. Depois disso o app entra no **ciclo oficial** (os ciclos
  manuais recomeçam com um único ciclo aberto, RN-128).
- **RN-128 — Ciclos manuais (encerrar/iniciar semestre).** Pedido do dono em 2026-11-19: o fechamento real da
  pelada acontece semanas antes do campeonato/festa (sorteio dos times, cobrança de pendências, folga), então o
  período é controlado à mão em Ajustes → Financeiro e Pix (PIN mestre):
  - **Encerrar ciclo/semestre atual**: guarda a data de fim (pode renomear o ciclo, ex.: "2º semestre de 2026").
    O ranking desse ciclo fica fechado e continua consultável em Caixa → Ranking (seletor de ciclos).
  - **Iniciar novo ciclo/semestre**: só com o anterior encerrado; nome obrigatório e único (sugestão: o semestre
    de daqui a um mês). Ranking e contagem de jogos recomeçam a partir dele.
  - Ambos exigem digitar ENCERRAR / INICIAR para confirmar.
  - *Decisão do dono:* pelada (ou aporte) feita **na folga** — depois do encerramento e antes do novo início —
    **conta no próximo ciclo**. Até lá aparece como "⏳ Próximo" no ranking e como aviso no extrato.
  - *Decisão do dono:* o cashback **zera só quando o admin mandar**: ao iniciar o ciclo, escolhe "Continua
    acumulando" (ex.: do 1º para o 2º semestre) ou "Zerar (novo ano da festa)".
  - Sem nenhum ciclo cadastrado existe um ciclo aberto implícito desde o início do ciclo oficial. Os ciclos ficam
    em `settings.finance.cycles` (`{ id, label, start, end, resetCashback, frozen? }`).

Proteções da auditoria de ponto cego (pedido do dono em 2026-11-20):

- **RN-129 — Ciclo encerrado blindado.** Ao encerrar, o app guarda o ranking do ciclo (linha e gol: total de jogos e
  presenças de cada atleta, em `frozen`). Em ciclo encerrado o ranking exibido é o guardado ("🔒 Ranking guardado
  no encerramento") e não muda mais. Pelada de ciclo encerrado **não pode ser excluída** do histórico (é preciso
  reabrir o ciclo, RN-130). Mudar um pagamento de pelada de ciclo encerrado é permitido (pagamento atrasado), mas
  pede confirmação, porque muda o cashback daquele período (o ranking guardado não muda). Rascunhos e peladas da
  folga não são bloqueados.
- **RN-130 — Reabrir o último ciclo encerrado.** Para corrigir um encerramento feito por engano (PIN mestre +
  digitar REABRIR). Na folga, o último ciclo encerrado volta a ficar aberto; o ranking guardado é descartado e as
  peladas/aportes da folga voltam a contar nele. Se um ciclo novo já foi iniciado, ele só pode ser desfeito
  enquanto estiver **vazio** (nenhuma pelada nem aporte depois do início dele); senão o app recusa.
- **RN-131 — Períodos anteriores e acerto da festa.** O extrato lista o cashback de todos os períodos já zerados
  (mais recente primeiro). O admin pode **registrar o acerto da festa** de cada atleta em cada período (data,
  valor do cashback na hora, observação) e desfazer o registro; o acerto é só um registro para a tesouraria, não
  altera o cashback. Fica em `settings.finance.partySettlements`.
- **RN-132 — Zerar mais seguro.** O reset (RN-127) recusa se houver pelada em andamento **ou sorteio em
  rascunho**. No ciclo oficial o botão vira "⚠️ Apagar todo o histórico (recomeçar do zero)" e a palavra exigida
  passa de ZERAR para **APAGAR TUDO**, com aviso de que o histórico real será apagado. A conferência da palavra é
  feita no domínio (`resetCycle`).
- **RN-133 — Dois admins ao mesmo tempo nas configurações.** Aportes, ciclos, acertos, Pix e seleção ficam num
  registro único na nuvem. Para um admin que ficou sem sinal não apagar o que outro gravou, o aparelho guarda a
  versão em que se baseou e, ao enviar, lê a nuvem e **mescla em três vias**: aportes/acertos/ciclos item a item
  (o que cada um incluiu fica, o que um excluiu sai), demais campos pelo lado que mudou; conflito real no mesmo
  campo fica com quem está enviando (a chamada de presença segue também a RN-152). A gravação usa `admin_save_app_state_v2`, que só grava se a versão da nuvem
  não mudou no meio (senão o app lê e mescla de novo). Enquanto o `schema.sql` novo não for rodado no Supabase, o
  app mescla do mesmo jeito e grava pela função antiga. Pagamentos e resultados de jogo continuam com o controle
  por pelada (RN-115).
- **RN-139 — Pagamento na chamada** *(2026-11-20)*. Na tela de chamada/presença, cada atleta de **linha marcado** tem
  na frente do nome os botões **Pix**, **Cartão** e **Dinheiro** (goleiros não têm: são isentos, RN-119). Nada
  marcado = pendente; tocar marca (fica destacado); tocar de novo no ativo volta a pendente; tocar em outro troca.
  Antes do sorteio, a marcação fica com a chamada (`setup.payments`, sincronizada com as configurações, RN-133) e
  passa para a pelada no sorteio (só linha presente; desmarcar a presença descarta o pagamento). Com a pelada em
  rascunho ou ao vivo, o botão mexe direto no pagamento da pelada (o mesmo da aba Caixa), então dá para marcar no
  intervalo. Pelada encerrada só se ajusta pela aba Caixa (para não misturar com a chamada da próxima). Isento de
  linha não existe mais (RN-156). Exige o PIN mestre, como todo pagamento.
- **RN-140 — Fechamento de caixa** *(2026-11-20)*. A aba **Caixa do dia** mostra, para a pelada escolhida: por forma
  (Pix, Cartão, Dinheiro) a quantidade de atletas e o valor; os **pendentes** (quantidade, valor e nomes) e a
  **soma geral**, conferida com o esperado (linha presente × R$ 18, sem os isentos). Recebido + pendente = esperado;
  com zero pendentes aparece "Caixa fechado". Cálculo em `cashReport` (domínio), sempre em centavos.
- **RN-153 — Fim do modo teste e aba Cashback** *(pedido do dono em 2026-12-10)*. O **1º ciclo oficial já está
  ativo** e as peladas já registradas (4 até hoje) pertencem a ele e são mantidas: o modo teste acabou **sem zerar
  nada**. (a) O domínio trata o financeiro sempre como ciclo oficial (`financeSettings().mode === 'official'`, mesmo que a
  nuvem ainda guarde "test"): some o aviso "🧪 Modo teste" da aba Caixa, Ajustes mostra "Ciclo oficial" e o "zerar"
  (RN-127) passa a exigir **APAGAR TUDO** (RN-132). (b) A aba **Extrato** passa a se chamar **Cashback**. (c) *(Itens c e d substituídos pela RN-155.)* Ela
  abre numa **tabela geral** (`cashbackTable`), com a busca por atleta mantida: seção **Goleiros** em cima e **Linha**
  embaixo, cada uma em ordem alfabética, com as colunas **Linha** (presenças/jogos realizados no ciclo), **Gol**
  (idem), **Aportes** (R$, "—" sem aporte) e **Cashback** (R$, do período, RN-120/RN-128). Presença no gol nunca gera
  cashback automático. (d) Goleiros = cadastrados como goleiro **ou** com presença no gol no ciclo; Linha = cadastrados
  de linha **ou** com presença na linha. O **atleta híbrido** (gol e linha) aparece nas duas seções, com os mesmos
  números e as colunas Linha e Gol separadas — nunca somadas. Quem saiu do cadastro e não jogou no ciclo fica na Linha.
  (e) Tocar num atleta abre o detalhe individual (o antigo extrato: peladas do ciclo, lançamentos, aportes, quanto
  falta para a festa, acertos), com o botão **← Tabela** para voltar. A aba sempre abre na tabela: a escolha "meu
  nome" lembrada no aparelho deixou de existir (substitui essa parte da RN-124).
- **RN-154 — Nome do atleta vale em todo o histórico** *(pedido do dono em 2026-12-10; altera a RN-07 só quanto ao
  nome)*. O atleta é identificado pelo **ID**; o nome é rótulo. (a) Ao mudar o nome no cadastro (desempate de nomes
  iguais, padronização, apelido), o nome novo passa a valer em todo lugar onde aquele ID aparece: snapshot das peladas
  (inclusive encerradas e a em andamento), escalações de cada jogo, sorteios, retiradas, registros do log com ID,
  aportes, acertos da festa e ranking guardado de ciclo encerrado. Presenças, jogos, estatísticas, pagamentos e
  cashback continuam no mesmo atleta, sem criar outro. (b) **Estrelas, tipo e posições** das peladas antigas
  continuam os do dia (o histórico técnico segue imutável). (c) Textos prontos do histórico (log de movimentações,
  explicações e movimentos dos jogos) não têm ID: o nome antigo é trocado só como **nome inteiro** e só quando não é
  ambíguo; se o nome antigo era de mais de um atleta da pelada ou aparece dentro do nome de outro atleta dela (ex.: "Zé"
  e "Zé Grande"), o texto fica como estava e o caso aparece no relatório. Títulos e observações digitados pelos
  admins não são alterados. Atleta excluído do cadastro fica com o último nome conhecido. (d) Propagação automática ao
  salvar o cadastro, ao importar lista de atletas ou backup e ao desfazer um lance; as peladas alteradas sobem para a
  nuvem pelo caminho normal (`save()` → fila → `admin_save_pelada`, com controle de versão; aportes/acertos pela
  mescla das configurações, RN-133). (e) **Reconciliação retroativa:** Ajustes → "🔁 Atualizar nomes no histórico"
  (PIN mestre) confere todo o histórico, mostra o relatório (quem, quais peladas, quantos registros e textos, textos
  mantidos por ambiguidade, registros sem ID) e só grava depois da confirmação. Rodar de novo não muda nada.
  Regras em `src/domain/names.js` (`reconcileNames`, `namesReportSummary`).
  *Auditoria em 2026-12-10 (cópia local sincronizada da nuvem, 4 peladas, 86 atletas):* todos os registros com nome
  têm ID (nenhum registro só com texto). Só a pelada de 29/11/2026 tinha nomes antigos: "Jarbas (Goleiro)" →
  "Jarbas (Gol)", "JP (Goleiro)" → "JP (Gol)" e "Marcos gol" → "Marcos (Gol)" — 25 registros ligados por ID (snapshot,
  escalações dos jogos, sorteio) e 26 trechos de texto (log e jogos), nenhum ambíguo; financeiro sem nomes antigos;
  89 presenças antes e depois. Ficam como cadastros separados, por serem de tipo diferente (linha × goleiro), os pares
  Fonti/Fonti (Gol), JP/JP (Gol), Marcos/Marcos (Gol), Pedro/Pedro (Gol) e Wender/Wender gol — nada foi unificado.
- **RN-155 — Tabela de cashback: presença única e ordem por presença** *(pedido do dono em 2026-12-10; substitui os
  itens (c) e (d) da RN-153)*. (a) Cada atleta (entrada do cadastro) aparece **uma única vez**, na seção do seu tipo
  no cadastro: **Goleiros** em cima (entradas de goleiro, ex.: "JP (Gol)"), **Linha** embaixo. Fora do cadastro: a
  seção do tipo da última presença; sem presença, Linha. Não há mais repetição em duas seções. (b) As colunas Linha e
  Gol viram uma coluna única **Presença** no formato `X/Y · Z%` (presenças do atleta no ciclo ÷ jogos realizados,
  percentual arredondado; sem jogos realizados = 0%), seguida de **Aportes** ("—" sem aporte) e **Cashback** (R$). A
  regra do cashback não muda (só presença paga na linha + aportes; gol não gera cashback). (c) **Ordem padrão: por
  presença** (mais presenças primeiro; empate: ordem alfabética — *desde a RN-158*; antes o empate era pelo maior cashback). Um seletor visível "Por presença | A–Z"
  troca para ordem alfabética; só essas duas ordens, escolha válida só nesta tela/aparelho (livre, só leitura). (d)
  Tocar em qualquer linha continua abrindo o detalhe do atleta. Regras em `cashbackTable(..., query, sort)` e
  `presenceText` (`src/domain/finance.js`).
- **RN-158 — Colocação e corte do próximo campeonato na aba Cashback** *(pedido do dono em 2026-12-10; altera a RN-155 (c))*.
  (a) Cada atleta mostra a **colocação** (`1º`, `2º`, `3º`…) à esquerda do nome, em cada seção (Goleiros e Linha),
  calculada **só por presença** no ciclo: mais presenças primeiro; **empate: ordem alfabética** — o mesmo critério do
  ranking oficial (RN-121/RN-122). Cashback e aportes não entram. Quem não tem presença no ciclo fica sem colocação ("–")
  e fora do corte. (b) **Corte:** os **4** primeiros goleiros e os **32** primeiros de linha estão dentro, exatamente
  (`FINANCE_RULES.topGk`/`topLine`); empate na fronteira (ex.: 32º e 33º com as mesmas presenças) é decidido pela ordem
  alfabética, então nunca passam de 4 e 32. Na ordem por presença, uma linha discreta "Corte · top 4" / "Corte · top 32"
  separa quem está dentro; quem está abaixo fica em cinza. Legenda curta acima da tabela: "Corte: top 4 goleiros e top 32
  linha por presença. Empate: ordem alfabética; abaixo do corte, em cinza." (c) Em **A–Z** e na busca, a colocação e o
  cinza continuam os calculados por presença (só a ordem de exibição muda; a linha de corte só aparece na ordem por
  presença). (d) Conferência em 2026-12-10 com os dados reais: os 4 goleiros e os 32 de linha dentro do corte são os
  mesmos do Ranking oficial. Regras em `cashbackTable` (`position`, `qualified`, `cut`, `cutTie`) e `ordinal`.
- **RN-179 — Resumo do total de cashback na aba Cashback** *(pedido do dono em 2026-12-18)*. No topo da aba Cashback,
  antes da busca e da tabela, um bloco mostra o **Total de cashback** (R$) do período (desde o último "zerar cashback")
  somando **todos** os atletas da tabela — a busca e a ordem não mudam o total — e linhas curtas: por seção **Linha** e
  **🧤 Goleiros** (cada atleta na seção do cadastro, como na tabela) e por origem **Presenças pagas** (quantidade ×
  R$ 3,00) e **Aportes**. Linha + Goleiros = Presenças pagas + Aportes = Total, igual à soma da coluna Cashback e ao total
  da aba Aportes. A regra não muda: presença no gol não gera cashback (o goleiro só soma aportes). Valores no formato
  `R$ 0,00`, alinhados à direita, sem rolagem lateral em 360 px (claro e escuro); recalculado a cada pagamento, presença
  ou aporte. Regras em `cashbackTotals` e no campo `totals` de `cashbackTable` (`src/domain/finance.js`).
- **RN-180 — Duração do campo, resultado do dia e valores com vigência** *(pedido do dono em 2026-12-18; altera a
  RN-140 só no valor da pelada, que passa a ser o vigente na data)*. (a) No topo do card **Fechamento de caixa** (antes de
  Pix/Cartão/Dinheiro) há um seletor com exatamente **1h**, **1h30** e **2h** (padrão **2h**). A escolha fica na própria
  pelada (`session.fieldDuration`, em minutos); trocar recalcula na hora e não mexe em outros dias. Pelada sem escolha
  salva (todas as anteriores) vale 2h. (b) Abaixo do fechamento, **Resultado do dia**: **Recebido no dia** (Pix + Cartão +
  Dinheiro), **Pagamento do campo** (valor da duração escolhida), **Cashback do dia** (R$ 3 por presença paga na linha;
  gol não gera) e **Sobra / caixa operacional** = recebido − campo − cashback (reserva, confraternização, churrasco).
  Sobra negativa aparece em vermelho com "Saldo insuficiente: faltam R$ X para cobrir campo + cashback". (c) Em
  **Ajustes → Financeiro e Pix** aparecem os valores vigentes hoje e o histórico de vigências; o admin usa **💲 Reajustar
  valores** para editar o valor da pelada (inicial R$ 18,00) e do campo (iniciais 1h R$ 160,00, 1h30 R$ 200,00, 2h
  R$ 240,00) com **data de vigência obrigatória** ("a partir de"). Cada pelada usa a faixa com a maior data de vigência
  até o dia dela (data de início; rascunho, data de criação); sem faixa anterior, os valores iniciais. Assim dias
  anteriores ficam com os valores da época. Mesma data de vigência substitui a faixa; data no passado mostra quantas
  peladas passam a usar os valores novos; excluir uma vigência (com confirmação) devolve os dias dela à faixa anterior.
  (d) *(Substituído pela RN-181, que torna o cashback reajustável.)* **Decisão de interpretação:** o cashback continua **fixo em R$ 3** por presença paga (regra do ciclo, RN-120); um
  reajuste do valor da pelada muda só a parte operacional (valor − R$ 3), e o valor não pode ser menor que R$ 3. Os dados
  ficam em `settings.finance.prices` (lista com `id`, mesclada item a item entre admins, RN-133) e em
  `session.fieldDuration`, sem mudança no banco (SQL). Dados ausentes ou inválidos caem nos padrões. Regras em
  `FIELD_DURATIONS`, `pricesOn`, `sessionPrices`, `setPrices`, `removePrices`, `fieldDurationOf`, `setFieldDuration`,
  `peladasFrom` e `dayClosing` (`src/domain/finance.js`).
- **RN-181 — Cashback por presença com vigência** *(pedido do dono em 2026-12-18; substitui a decisão (d) da RN-180 e
  altera a RN-120 só no valor)*. A janela **Reajustar valores** ganha o campo **Cashback por presença (R$)** (inicial
  R$ 3,00), com a mesma data de vigência: pode subir ou descer (R$ 2, R$ 4, R$ 5…) e pode ser **R$ 0,00**; negativo é
  recusado, e o valor da pelada não pode ser menor que ele (do valor da pelada, o que passa do cashback é operacional).
  Cada presença paga na linha credita o cashback **vigente na data daquela pelada** (`attendanceRecords` →
  `cashbackCents`), então dias anteriores mantêm o valor da época, inclusive numa vigência retroativa ou substituída na
  mesma data. Isso vale para o cashback do atleta e do período (`cycleCashback`, extrato, `groupCashback`), a tabela e o
  resumo da aba Cashback (RN-179), o fechamento do dia (cashback do dia, operacional × cashback) e a sobra (RN-180). Presença
  no gol continua sem cashback. Vigências antigas, nuvem sem o campo ou valor inválido valem **R$ 3,00**. Como o valor
  pode variar entre peladas, o resumo e o extrato mostram a quantidade de presenças pagas e o total, sem "× R$ 3".
  Regras em `pricesOn` (`cashback`), `setPrices` e `normalizePrices` (`src/domain/finance.js`).
- **RN-156 — Sem "Isento" para atleta de linha** *(pedido do dono em 2026-12-10; altera a RN-119 e a RN-139)*. Na aba
  Caixa (Caixa do dia), o pagamento de cada atleta de linha tem só **Pix**, **Cartão** e **Dinheiro**, os mesmos botões
  da chamada; o botão **Isento** saiu. O domínio também recusa "Isento" para linha (`setPayment`), então nenhum caminho
  grava um isento novo. Goleiro continua **isento da taxa** ("Isento (goleiro)", sem botões; cashback por aportes).
  **Histórico preservado:** um "Isento" de linha gravado antes continua valendo como era (não gera cashback, fica fora
  do esperado no fechamento de caixa, que mostra "X de linha isento(s)" só quando houver) e aparece na linha do atleta
  como "Isento (registro antigo)"; tocar em Pix, Cartão ou Dinheiro troca, e tocar de novo volta a pendente. Na
  conferência de 2026-12-10, as 4 peladas gravadas não tinham nenhum atleta de linha marcado como isento.

---

## 17. Requisitos não funcionais

- Mobile-first (referência: 360 px de largura), botões grandes (mín. ~44 px), alto contraste para uso
  ao ar livre, Modo Claro e Modo Escuro por escolha manual (RN-151).
- **RN-151 — Modo Claro/Escuro manual** *(2026-12-01; substitui o tema automático pelo sistema)*. (a) Só o usuário
  troca o tema: pelo botão ☀️/🌙 do cabeçalho, presente em todas as telas (mostra o modo para o qual vai mudar), ou em
  **Ajustes → Aparência**. O app nunca segue o horário nem o sistema, e `color-scheme: only …` pede ao navegador
  que não escureça a página sozinho. (b) Sem escolha salva, abre no **Modo Claro** — inclusive nos celulares em modo escuro, que
  antes abriam escuros. (c) A escolha fica só no aparelho (`localStorage`, chave `abr.tema`), vale para visitante e
  administrador sem PIN e não vai para a nuvem nem para o backup. "Limpar dados deste aparelho" não a apaga (por isso a chave
  fica fora do prefixo `pelada.`). Se o aparelho não permitir gravar, o tema muda e o app avisa que não guardou.
  (d) O tema é aplicado antes do CSS (script curto no `index.html`), sem piscar ao abrir. (e) A `<meta name="theme-color">`
  acompanha a cor do cabeçalho: `#002B7F` no claro e `#0B1740` no escuro. A tela de abertura do app instalado usa a
  cor fixa do manifesto (azul). (f) Textos com contraste mínimo de 4,5:1 nos dois temas (fora itens desabilitados ou
  esmaecidos de propósito); os pares de cores principais são verificados em teste. Código: `src/ui/theme.js`.
- **Tela estável na chamada** *(2026-11-21)*: marcar presença, tocar em Pix/Cartão/Dinheiro e mexer na ordem dos goleiros
  atualizam só a linha/região tocada (linhas, seção de goleiros, resumo e botão Sortear são regiões `data-patch`), sem
  recriar a página; a rolagem compensa mudanças de altura acima, então o item tocado fica parado sob o dedo.
  Sem toque (mudança vinda da nuvem, ex.: outro admin marcando goleiros), segura o primeiro item visível. O aviso da
  nuvem ("⏳ Salvando…", sem internet, PIN) é um **selo flutuante** preso embaixo do cabeçalho: não ocupa espaço nem
  empurra o conteúdo ao aparecer/sumir, e não captura toques (exceto o aviso de PIN, que é clicável).
- Identidade visual da **ABR — Amigos Beira Rio (desde 2008)**: escudo oficial (`img/escudo-abr.png`,
  fundo transparente) no cabeçalho e em destaque na tela inicial; ícones do PWA gerados do escudo
  (`tools/make-icons.ps1`). Paleta: Azul Royal `#002B7F` (cabeçalho, filtros ativos, textos fortes),
  Amarelo Ouro `#FFD100` (ação principal, estrelas, destaques — sempre com texto azul ou preto), fundo
  `#F4F6F9` com cartões brancos e bordas sutis.
- PWA instalável (manifesto + ícones + service worker) e **funciona offline**. A instalação no Android
  exige hospedagem HTTPS.
- Sem etapa de build. Única dependência: `@supabase/supabase-js` 2.118.0, guardada no próprio app
  (`vendor/supabase.js`, sem CDN) para funcionar offline.
- Sorteio de um grupo típico (20–30 jogadores) em cerca de 100 ms.

---

## 18. Testes automatizados (cobertura atual: 388 testes)

Executar em `tests/index.html` (navegador) ou `node tests/run-node.mjs`.

| Arquivo | Cobre |
|---|---|
| `tests/rules.test.js` | Os 12 cenários de empate exigidos (1 a 12), variações (1b, 1c, 8b), rodízio básico, exemplo de divisão, não-divisão, goleiro na divisão, conservação de jogadores em 10 jogos seguidos |
| `tests/operations.test.js` | Atrasados (exemplo dos 18), limite de 25 de linha para atrasados (RN-150), goleiro atrasado, aviso de desequilíbrio, retirada com reposição em cascata (campo, fila, último da fila, sem fila, equipe esvaziada, goleiro, permanência e rodízio depois da retirada), transferência, ordem, goleiros, integridade, transação, desfazer, estatísticas, cadastro, snapshot, backup, texto de compartilhamento |
| `tests/draw.test.js` | Atribuição de função, planejamento de equipes, equilíbrio técnico e tático, equipe em formação, goleiros, ordem estratégica |
| `tests/domain.test.js` | Cálculo de estrelas (validação, soma, média, mediana, amplitude, formatação), plano da pelada, aviso de goleiros, tolerância, limites, limite de 25 de linha na chamada (RN-150), preparação do sorteio, dicas de empate, situação de vantagem, resumos |
| `tests/cloud.test.js` | Visitante não grava (mudança sem admin é recusada e não entra na fila); banco unificado: diferenças entre versões, fila offline (sem duplicar, versão-base da primeira mudança, exclusões), pelada nova, mescla com a nuvem com e sem pendências, conversão de linhas |
| `tests/admin.test.js` | Senha master de estrelas (RN-149: admin comum não altera nível, senha master altera, cadastro novo e importações também pedem), formato do PIN mestre, visitante só vê/compartilha/exporta × PIN mestre para qualquer alteração, sem código do jogador, acesso de 12 h; lista oficial embutida; leitura da lista em lote (formatos, "Felipe 2", erros), mesclar, X, jogador novo incompleto, ida e volta, substituir |
| `tests/vests.test.js` | Coletes Amarelo/Azul: abertura, vitória de cada cor, sequência de vitórias, empate com saída dupla, empate com um só saindo, indicador neutro da PRO, prévia e explicação, WhatsApp, integridade (cores diferentes), migração de peladas antigas |
| `tests/goalkeepers.test.js` | Goleiros (RN-134 a RN-137, RN-178): esteira automática (antes e durante o jogo, cascata, campo não cede), ordem de chegada, sorteio só de linha, 1º/2º em campo e fila, vitória/empate/saída dupla com 5 times e 3 goleiros, 1 goleiro só, atrasado, retirada, reordenar, integridade, WhatsApp, presença e cashback do goleiro |
| `tests/finance.test.js` | Financeiro (RN-118 a RN-132): cashback por presença com vigência: edição de R$ 0 a R$ 5, negativo recusado, retroativo sem alterar dias anteriores em extrato/resumos/fechamento, fallback R$ 3 (RN-181); duração do campo 1h/1h30/2h (padrão 2h), recebido/campo/cashback/sobra do dia, reajuste com vigência sem alterar dias anteriores, validação e persistência/compatibilidade (RN-180); resumo do total de cashback zerado, com presenças pagas e aportes, subtotais por seção e origem, busca sem mudar o total (RN-179); colocação 1º/2º… e corte exato de 4 goleiros e 32 de linha por presença com empate na fronteira resolvido pela ordem alfabética, A–Z e busca preservando colocação (RN-158); linha só registra Pix/Cartão/Dinheiro e isento antigo preservado (RN-156), cashback só com pelada paga (Pix/Cartão/Dinheiro), ranking guardado no encerramento e exclusão bloqueada, reabrir ciclo, períodos anteriores e acerto da festa, atleta excluído com aportes, zerar com rascunho/palavra forte no oficial; dinheiro em centavos, R$ 18 = 15 + 3, presença só em pelada iniciada e com o tipo do snapshot, ciclos manuais (encerrar/iniciar, folga conta no próximo, ciclo encerrado consultável), rankings com Top 32/Top 4 e empate no corte, cashback que só zera quando o admin manda e período anterior no extrato, aportes, festa quitada, extrato, pagamento puro (goleiro isento), resumo do caixa, Pix/QR validados, reset |
| `tests/call.test.js` | Nova pelada com a chamada zerada (RN-152): fluxo completo chamada → sorteio → jogo → encerrar → nova pelada vazia (linha e goleiros) com histórico intacto, sobra de versão antiga, chamada em andamento preservada, refazer e descartar sorteio, ligação com o app, admin sem sinal não traz os marcados antigos, chamada em branco não apaga a já começada |
| `tests/theme.test.js` | Modo Claro/Escuro (RN-151): padrão claro, alternância, persistência ao reabrir, armazenamento bloqueado, limpeza dos dados não troca o tema, nada segue o sistema ou o horário, aplicação inicial do `index.html` igual à do app, barra de status igual ao cabeçalho e contraste mínimo das cores |
| `tests/caixa.test.js` | Campo de cashback na janela Reajustar valores e nenhum R$ 3 fixo na interface (RN-181); Seletor de duração no topo do fechamento, resultado do dia vindo do domínio, reajuste com vigência em Ajustes (RN-180); Resumo do total de cashback no topo da aba, vindo do domínio, R$ à direita (RN-179); Colocação à esquerda do nome, cinza abaixo do corte, linha de corte só na ordem por presença e legenda (RN-158); Botões de pagamento do Caixa do dia só Pix/Cartão/Dinheiro, sem Isento (RN-156); aba Cashback (RN-153/RN-155): coluna única Presença `X/Y · Z%` sem colunas Linha/Gol, seletor "Por presença" × "A–Z" (padrão presença, livre para visitante), sem aviso de modo teste, rótulo "Cashback" (e o nome antigo "extrato" ainda abre a aba), tabela com goleiros antes da linha e colunas Linha/Gol/Aportes/Cashback, busca mantida, toque abre o detalhe e "← Tabela" volta. A ordem alfabética e o atleta híbrido (duas seções, sem somar) são testados em `finance.test.js` (`cashbackTable`) |
| `tests/retirada.test.js` | Retirar sem lesão (RN-157): sai da rotação e o próximo sobe, nenhum motivo/"Lesão" no registro, no log, no estado nem no WhatsApp, motivo antigo ignorado, `logText` mostra retiradas antigas sem o motivo (o guardado não muda), atleta volta normal na pelada seguinte; interface com X vermelho (claro e escuro), sem ambulância, janela sem motivo, histórico sem pill de retirada |
| `tests/names.test.js` | Nome do atleta em todo o histórico (RN-154): pelada jogada de verdade (jogos, log, retirada, atrasado) renomeada em snapshot, escalações, sorteio, retiradas e textos sem mudar estrelas/escalações/resultados; estatísticas e ranking sem duplicar; financeiro (aportes, acertos, ranking guardado, presenças e cashback preservados); reconciliação retroativa de várias peladas com relatório e segunda execução sem mudanças; texto ambíguo mantido e relatado; nome inteiro; atleta excluído; registro sem ID relatado; ligação com o app (salvar, lista, backup, desfazer, botão com PIN e confirmação) |
| `tests/championship.test.js` | Campeonato (RN-159 a RN-168, RN-176): regulamento padrão e editável (texto↔blocos, restaurar, herdar no próximo, limites); nome do time padronizado em toda a aba (RN-177: blocos e frases com fit, sem nome solto, CSS sem quebra/reticências, medição no navegador), turno único, pontuação 3/1/0, placar editável/apagável/inválido, comandos sem mutar o estado; ordem dos critérios (saldo antes de gols pró e do confronto direto, gols pró antes do confronto direto, confronto direto só entre 2 equipes e 3 empatadas em tudo direto para o sorteio, sorteio manual e no app com semente, sorteio só com a fase completa, sorteio antigo invalidado); semifinais 1º x 4º e 2º x 3º, vantagem do 1º/2º no empate, vitória do 3º/4º, escolha da 1ª/2ª partida presa ao 1º colocado, placar invalidado quando a classificação muda; final e pênaltis (3 cada, decisão antecipada, alternadas, quem cobra primeiro, desfazer, placar mudado); goleiro menos vazado automático (grupos + mata-mata, sem pênaltis, desempate por jogos); artilharia e destaque manuais; colar as 4 equipes, edição, nomes do cadastro (RN-154); busca no cadastro na janela da equipe (cabeça de chave entre todos, goleiro só goleiros, elenco só linha com adição progressiva, acentos, ordem); cabeça de chave no gol ou na linha sem contar duas vezes, equipes antigas, nomes "(Gol)" no texto colado; ordem livre dos jogos (subir/descer, inverter lados com placar, rodadas renumeradas, classificação igual, ordem guardada); persistência isolada (diferenças/fila/mescla com e sem a tabela na nuvem, banco local e backup antigo, SQL); todo botão da aba com ação e campeonato fora do `exec()`/caixa |
| `tests/isolation.test.js` | Visitante só lê: ações livres do app só de leitura/navegação, todo campo que altera dados exige PIN, nenhuma função do banco liberada sem ser de admin; o banco recusa estrela nova/alterada sem o desbloqueio da senha master e o app pede a senha antes de salvar (RN-149); o domínio não usa DOM/navegador/armazenamento, só importa a si mesmo, e interface/persistência/nuvem só o acessam por `src/domain/index.js`; nenhuma chave secreta do Supabase no app |

**Não coberto por teste automatizado:** a execução do SQL e a conversa real com o Supabase. Conferido
à mão em 2026-11-19: login com PIN mestre, gravação de ajustes, Realtime entre duas conexões e recusa de
gravação sem PIN e uma pelada inteira (sorteio, resultados, encerramento, histórico). Ainda não
conferidos: fila sem sinal, conflito entre dois admins e Android real.

---

## 19. Pendências e itens futuros

- **Campeonato (2026-12-11):** o `supabase/schema.sql` foi rodado e a tabela `campeonatos` está no ar (conferido: leitura
  pública, gravação só com PIN). **Incidente:** rodar o arquivo de novo recriou 6 atletas da lista oficial que tinham sido
  renomeados no app (Ari → Ary; Fabio, Jarbas, João Marcos, Johnin e Paulão → "… (Gol)"), criados às 10:45 e sem uso em
  pelada, chamada, caixa ou campeonato. Corrigido no arquivo: a lista oficial agora só entra com o cadastro vazio. Os 6
  cadastros extras foram apagados pelo dono no mesmo dia (conferido: 86 atletas, 76 de linha e 10 goleiros "(Gol)").
- **Atleta híbrido (decisão do dono, 2026-12-11):** quem joga na linha e no gol tem dois cadastros separados (ex.:
  "Wender" de linha e "Wender (Gol)" goleiro), porque o nível muda com a posição. Não é duplicidade; nas buscas do
  campeonato o de linha aparece no elenco e o "(Gol)" na lista de goleiros.

- **Não testado em um Android real** (só em emulação de tela no navegador).
- Bloquear jogadores em equipes específicas antes de um novo sorteio (previsto no pedido original).
- Teste ponta a ponta com o Supabase real e com dois celulares (Realtime, fila offline, conflito).
- Todas as peladas do histórico são baixadas a cada abertura; com muitos anos de histórico, paginar.
- Divisão automática considera só a última equipe da fila (RN-49); a cascata de retirada (RN-76) garante
  que as vagas de retiradas terminem nela.

---

## 20. Campeonato semestral (RN-159 a RN-168) — `src/domain/championship.js`, aba **Campeonato**

*(Pedido do dono em 2026-12-11.)* Aba própria no menu inferior, **separada e independente** da pelada do dia: não usa
chamada, sorteio, rodízio, coletes, caixa nem cashback, e nada do que se faz nela altera esses dados.

- **RN-159 — Regulamento oficial** *(editável pelo administrador desde a RN-176)*. O regulamento completo do Campeonato da Pelada Beira Rio fica sempre visível
  na aba (subaba **Regulamento**), com um bloco **⚡ Consulta rápida do jogo** (aberto no Regulamento; recolhível nas
  subabas Tabela e Mata-mata): 4 equipes; 2 tempos de 10 min sem intervalo (só pausa para hidratação e troca de lado);
  2 amarelos no mesmo jogador = vermelho (expulso da partida, equipe com 1 a menos até o fim, **sem suspensão** para a
  próxima); limite de 5 faltas por tempo e, a partir da **6ª falta no tempo**, **tiro livre direto**; pontuação;
  vantagem na semifinal; pênaltis na final. Os textos vêm do domínio (`CHAMP_QUICK`, `CHAMP_REGULATION`).
- **RN-160 — Equipes, cabeças de chave, goleiros e elencos.** 4 equipes (Equipe 1 a 4 até receberem nome), cada uma com
  **cabeça de chave**, **goleiro titular** e **elenco**. Edição por equipe (nome único, obrigatório) ou **colando as 4
  equipes em texto** (blocos separados por linha em branco: 1ª linha = nome; `Cabeça: X` e `Goleiro: X`, ou os nomes
  marcados com `(c)` e `(gol)`; o resto é o elenco, por linha ou vírgula; numeração e marcadores são ignorados). O
  cabeça de chave entra no topo do elenco; o goleiro fica à parte. Nome igual ao do cadastro (ignorando acentos e
  maiúsculas) liga o atleta pelo ID (`pid`) e o nome atualizado no cadastro passa a valer no campeonato (RN-154);
  os demais ficam como **avulsos** (só o nome). Avisos (sem bloquear): atleta em duas equipes, cabeça de chave ou
  goleiro não informado, nomes fora do cadastro. Placares, artilharia e destaque continuam ligados às posições
  t1…t4 quando as equipes são editadas.
  **Janela "Editar equipe" com busca no cadastro** *(pedido do dono em 2026-12-11)*: cada campo puxa os atletas do
  cadastro da pelada e **filtra enquanto se digita** (ignora acentos e maiúsculas, acha em qualquer parte do nome; quem
  começa com o texto vem primeiro — `athleteOptions` no domínio). (a) **Cabeça de chave:** todos os atletas, **linha e
  goleiros** (goleiro com 🧤). (b) **Goleiro titular:** **só goleiros**. Nos dois, tocar num nome o marca como escolhido
  (✓, com botão "Trocar"); nome digitado sem tocar na lista é aceito como avulso, sem travar. Digitar um nome que é o
  começo de outro (ex.: "Ari" de "Ariel") não escolhe sozinho. (c) **Elenco:** busca **só entre os atletas de linha**,
  tocando em "＋ Nome" o atleta entra no elenco e sai das opções (cabeça de chave e goleiro também não aparecem); a busca
  limpa e continua pronta para o próximo. Os já adicionados ficam listados, com "avulso" quando fora do cadastro e ✕
  para tirar. "➕ Adicionar … como avulso" aceita nome fora do cadastro. O formato salvo da equipe não mudou (equipes já
  salvas abrem com os mesmos nomes; os ligados ao cadastro já aparecem como escolhidos).
- **RN-161 — Fase de grupos.** Turno único: 6 partidas em 3 rodadas (1x4, 2x3 · 1x3, 4x2 · 1x2, 3x4). Vitória = 3,
  empate = 1, derrota = 0. O administrador lança, corrige e apaga placares (inteiros de 0 a 99; apagar pede confirmação)
  e a classificação (P, J, V, E, D, GP, GC, SG) é recalculada na hora.
- **RN-162 — Critérios de desempate**, nesta ordem, depois dos pontos: (1) mais vitórias; (2) maior saldo de gols;
  (3) mais gols pró; (4) confronto direto; (5) sorteio. **Decisões de interpretação (2026-12-11):** (a) confronto direto
  **só entre 2 equipes** (vale o jogo entre elas; se foi empate, sorteio). Com **3 ou mais** equipes empatadas em
  tudo, **não há confronto direto: vai direto para o sorteio** *(decisão do dono em 2026-12-11, para ficar simples de
  explicar; a mini-tabela só com os jogos entre os empatados foi descartada)*; (b) o **sorteio** só vale com as 6 partidas lançadas e só para equipes empatadas em todos os critérios: o
  administrador sorteia **no app** (aleatório, registrado como "feito no app") ou **registra o sorteio feito no campo**
  tocando nas equipes na ordem sorteada; o registro pode ser apagado; se um placar mudar e o empate deixar de ser o
  mesmo, o sorteio antigo deixa de valer e o app pede outro só se ainda houver empate. (c) Observação: com 4 equipes em
  turno único, o critério 1 nunca separa equipes empatadas em pontos (3 pontos = 1 vitória ou 3 empates, e quem empatou
  com todos impede que outro tenha 1 vitória e 2 derrotas); ele continua na ordem por estar no regulamento. A tela
  explica o critério usado em cada desempate.
- **RN-163 — Semifinais**: `1º x 4º` e `2º x 3º`, com o mais bem classificado como mandante. Só são definidas com a
  fase de grupos completa e sem empate pendente. **Empate no tempo normal: avança o mais bem classificado** (1º ou 2º),
  sem prorrogação nem pênaltis. Placar lançado com outras equipes (a classificação mudou depois) não vale e a tela pede
  para relançar.
- **RN-164 — Escolha do 1º colocado geral**: jogar a **1ª ou a 2ª partida** das semifinais. Fica registrada e ordena as
  semifinais na tela ("1ª partida · 2º x 3º", "2ª partida · 1º x 4º"). A escolha fica presa à equipe que a fez: se o 1º
  colocado mudar, ela volta a ficar em aberto. Só pode ser feita com a classificação definida.
- **RN-165 — Final**: vencedor de `1º x 4º` (mandante) x vencedor de `2º x 3º`. Empate no tempo normal → **pênaltis**:
  3 cobranças para cada equipe, alternadas, começando pela equipe escolhida (padrão: mandante; só antes da 1ª
  cobrança). A disputa acaba antes se um lado não puder mais alcançar o outro. Empate após as 3 → **cobranças
  alternadas** até que, com o mesmo número de cobranças, uma equipe converta e a outra não. O administrador registra
  cada cobrança (⚽ converteu / ❌ perdeu) e pode desfazer a última. Mudar o placar da final para vitória descarta as
  cobranças; lançar o mesmo empate de novo as mantém. Campeão e vice aparecem no topo da aba.
- **RN-166 — Goleiro menos vazado (automático)**: gols sofridos pela equipe do goleiro titular em todos os placares
  lançados (grupos, semifinais e final; **tempo normal**, pênaltis não contam). Ordem: menos gols sofridos; empate →
  mais partidas disputadas; persistindo, mesma colocação. Mostra jogos e média por jogo. Equipe sem jogo não entra.
  *(Decisão 2026-12-11: vale o total de gols sofridos, como diz o regulamento — "menos vazado"; a média por jogo aparece
  só como informação.)*
- **RN-167 — Artilharia (manual)**: o administrador lança gols por atleta e equipe (escolhendo do elenco ou digitando,
  com quantidade), soma/tira 1 pelo `+`/`−` da tabela; chegando a 0 o atleta sai da lista. Sem assistências. Ranking
  por gols (empate na mesma colocação, ordem alfabética só para exibir). Aviso quando os gols lançados para uma equipe
  passam dos gols dela nos placares.
- **RN-168 — Destaque (manual)**: atleta eleito pela votação dos cabeças de chave, equipe (opcional), campo para os
  **votos** e para **observações**. Pode ser editado ou apagado (com confirmação).
- **RN-160 (complemento, pedido do dono em 2026-12-11) — Cabeça de chave joga pela equipe.** Se for **goleiro no
  cadastro**, ele **é o goleiro titular** (o campo Goleiro fica travado nele na janela; se outro goleiro tinha sido
  informado, ele sai do gol e o app avisa). Se for **de linha** (ou avulso), entra **no topo da linha** do elenco. Nunca
  aparece duas vezes: a equipe mostra "na linha"/"no gol", "Linha (n)" e o total de atletas (linha + goleiro). Equipes
  salvas antes desta regra são mostradas do jeito certo (`teamLineup`). No texto colado, "Jarbas (Gol)" que existe no
  cadastro (atleta híbrido) fica com o nome inteiro; "(gol)" em nome fora do cadastro continua sendo a marca de goleiro.
- **RN-169 — Ordem livre dos jogos da fase de grupos** *(pedido do dono em 2026-12-11)*. Os 6 confrontos do turno único
  continuam os mesmos, mas a **ordem de jogo** é do administrador: em **Tabela → ↕ Organizar a ordem dos jogos**, cada
  jogo tem ↑/↓ (sobe/desce uma posição) e **⇄ Lados** (troca quem fica à esquerda; o placar já lançado acompanha as
  equipes). As rodadas são numeradas pela posição (jogos 1–2 = 1ª rodada, 3–4 = 2ª, 5–6 = 3ª). Classificação, goleiro
  menos vazado e mata-mata não mudam com a ordem. **Pendente de definição do dono:** montar a 2ª rodada automaticamente
  pelo resultado (Perdedor 1 x Perdedor 2, Vencedor 1 x Vencedor 2) e a regra "no empate, o time da esquerda joga em
  seguida" — o dono respondeu que a 2ª rodada é automática e que, no empate, a esquerda joga em seguida, mas ainda vai
  explicar quem é "vencedor"/"perdedor" quando um jogo da 1ª rodada empata; até lá a ordem é ajustada à mão.
- **Permissões**: visitante vê tudo (tabela, mata-mata, equipes, prêmios, regulamento) e só troca de subaba ou de
  campeonato; qualquer alteração pede o PIN mestre (RN-114/RN-116).
- **Vários campeonatos**: cada semestre é um campeonato ("Campeonato 2027/1" por padrão). Os anteriores continuam
  guardados e podem ser consultados; criar, renomear e excluir (com confirmação) são do administrador.
- **Persistência isolada**: no aparelho, `db.championships` (esquema 3 do banco local; backup antigo sem campeonatos
  não apaga os atuais). Na nuvem, tabela própria **`campeonatos`** (RLS só leitura; gravação só pelas funções
  `admin_save_campeonato`/`admin_delete_campeonato`, com token do PIN mestre e controle de versão como as peladas,
  Realtime em canal separado). Nada vai para `app_state` (configurações/caixa) nem para `peladas`. Enquanto o
  `supabase/schema.sql` atualizado não for rodado no Supabase, o campeonato fica só no aparelho (aviso na aba), sem
  atrapalhar a sincronização das peladas e do caixa.
- **RN-170 — Dinâmica do sorteio da fase de grupos** *(definida pelo dono em 2026-12-11; substitui a pendência da RN-169)*.
  (a) **1ª rodada pelo sorteio**: em Tabela → 🎲 *Definir a 1ª rodada*, o admin toca as equipes na ordem sorteada
  (esquerda e direita do 1º jogo, depois do 2º); só antes do primeiro placar. (b) **2ª rodada automática** quando os 2
  jogos da 1ª têm placar: 3º jogo = Perdedor 1 x Perdedor 2; 4º = Vencedor 1 x Vencedor 2. **No empate, o time da
  esquerda conta como perdedor e o da direita como vencedor só para montar a rodada** — pontos, V/E/D e gols vêm do placar.
  (c) 3ª rodada: 5º = Vencedor 1 x Perdedor 2; 6º = Perdedor 1 x Vencedor 2 (lados/ordem padrão adotados; ajustáveis à mão).
  (d) Até a 1ª rodada terminar, os jogos 3 a 6 aparecem como "Perdedor do 1º jogo x …" e não aceitam placar. Corrigir um
  placar da 1ª rodada remonta os jogos 3 a 6 enquanto nenhum deles tiver placar; depois disso, só ajuste manual (↑ ↓ ⇄).
  A antiga ideia "no empate, a esquerda joga em seguida" foi descartada. Testes: `tests/championship.test.js` (RN-170).
- **RN-171 — "Time N", cabeça de chave junto ao time e nomes sem reticências** *(pedido do dono em 2026-12-11)*.
  (a) Times novos começam como **Time 1 a Time 4**; o nome criativo vai **entre parênteses no mesmo campo** (ex.:
  `Time 4 (Acquaforça)`), até 30 caracteres (cabe em até 2 linhas em 360 px). Nome "Equipe N…" salvo antes é exibido
  como "Time N…" (`displayTeamName`), sem precisar editar; ao editar o time, já grava como "Time". Os textos da aba
  passaram a dizer "Time(s)" (subaba **👥 Times**). (b) A **tabela de classificação** e os **jogos** mostram, sob o nome
  do time, o **👑 cabeça de chave** (`teamSeedName`). (c) Nomes de times **nunca são cortados com "…"**: quebram linha
  (tabela, jogos e pênaltis), com colunas e espaçamentos ajustados para caber em até 2 linhas sem rolagem horizontal.
- **RN-172 — "Time N" fixo + nome do time em campo próprio, 3 linhas e colunas alinhadas** *(pedido do dono em
  2026-12-11; substitui a RN-171 (a))*. (a) **Time 1 a Time 4 é fixo** (pela posição t1..t4) e não se edita. O **nome do
  time**, escolhido pelo cabeça de chave, fica num **campo próprio** (`nick`, opcional, até 60 caracteres desde 2026-12-11 — antes 24 —, sem repetir),
  sem digitar parênteses. O nome completo "Time 4 (Acquaforte F.C.)" continua guardado em `name` (backup, mensagens).
  Times salvos antes (nome "Time 4 (Acquaforte F.C.)", "Equipe 2"…) são lidos sem perder nada (`nickFromName`). No texto
  colado, a 1ª linha "Time 4 (X)" vira o nome X. (b) Na **tabela** e nos **jogos**, cada time aparece em até 3 linhas:
  **Time N** · **nome do time** · **👑 cabeça de chave**, sem reticências e sem quebrar palavras no meio (nome com mais de
  ~16 caracteres pode ocupar 2 linhas na coluna estreita da tabela, quebrando entre palavras). (c) Colunas **P, J, V, E,
  D, GP, GC, SG** com a mesma largura, centralizadas, e o SG com margem até a borda direita em 360 px.
- **RN-173 — Lances do jogo, artilharia automática e menção honrosa** *(pedido do dono em 2026-12-11; altera a RN-167)*.
  (a) Na janela de cada jogo (grupos, semifinais e final), além do placar, o admin registra **lances** por time:
  **gol** (autor + **assistência opcional**, do mesmo time e diferente do autor) e **gol contra** (só o autor, **sem
  assistência**). **Decisão de interpretação:** o gol contra fica do lado do **time do jogador que o fez** (em vermelho,
  embaixo dele) e o gol conta para o adversário. (b) **Consistência:** os gols dos lances nunca passam do placar
  (adicionar um lance além do placar aumenta o placar; o placar não desce abaixo dos lances; salvar com mais lances que
  gols é recusado). O placar pode ter gols ainda sem autor (aviso informativo em Prêmios). Apagar o placar apaga os
  lances; corrigir só o placar mantém os lances; inverter os lados do jogo leva cada lance junto com o time do jogador.
  (c) **Resuminho** embaixo de cada time no jogo: gol em **verde** "Autor (Assistência)" (`--goal-fg`, contraste ≥ 4,5:1
  nos dois temas) e gol contra em **vermelho** "Autor (contra)". (d) **Prêmios:** a **artilharia passa a ser automática**
  pelos gols dos lances (gol contra não conta; lançamentos manuais antigos continuam somando); **menção honrosa ao maior
  assistente** automática pelas assistências (empate: todos da 1ª colocação, com o ranking de assistências); goleiro menos
  vazado continua automático pelos placares; destaque continua manual. (e) O "Time N" na janela de edição aparece sem a
  palavra "fixo" (continua não editável).
- **RN-172 (complemento, 2026-12-11) — Nome do time até 60 caracteres.** O limite do campo **Nome do time** passou de 24
  para **60** (`CHAMP_RULES.maxNameLength`, que vale tanto na validação quanto no `maxlength` da janela), para aceitar
  nomes como "Tudo Nosso Nada Deles FC" com folga. Nomes longos aparecem inteiros: quebram entre palavras na tabela, nos
  jogos e nos cards dos times (um nome de 60 caracteres ocupa até 4 linhas na coluna da tabela em 360 px), sem reticências.
- **RN-174 — Placar automático pelos lances, lados simétricos e Desfazer** *(pedido do dono em 2026-12-11; altera a
  RN-173 (b))*. (a) Na janela do jogo **não há mais +/−**: o placar é **calculado pelos lances** (gol a favor → próprio
  time; gol contra → adversário) e salvar grava os lances com esse placar (`setMatchEvents`; sem lance = 0 x 0). Todo gol
  do placar vem de um lance (gol com autor e assistência opcional; gol contra sem assistência). Jogo salvo antes com
  placar diferente dos lances mostra um aviso: ao salvar, vale o placar dos lances. (b) Os dois lados do placar têm
  **exatamente o mesmo tamanho** em 360 px (grade de 2 colunas iguais; número numa caixa fixa de 76 × 64 px; nome do time
  embaixo, quebrando linha). (c) Botão **↩ Desfazer** tira o último lance lançado (além do ✕ de cada lance).
- **RN-175 — Jogos: times alinhados pelo topo e nome/lances em uma linha** *(pedido do dono em 2026-12-11; altera a
  RN-172 (b) só nos cards de jogo)*. (a) Os dois lados do jogo e o placar ficam **alinhados pelo topo**, mesmo quando um
  lado tem mais lances. (b) Nos jogos, **nome do time, cabeça de chave e cada lance ficam em uma linha só** (sem quebrar
  e sem reduzir a fonte: Time N 15 px, nome 13 px, lances 11,5 px). (c) Como em 360 px cada lado tem ~120 px, o que passar
  da largura fica **contido no próprio lado** (desliza de lado com o dedo, sem barra visível): a tela nunca rola na
  horizontal e nada é trocado por "…". Na tabela de classificação e nos pênaltis os nomes continuam quebrando linha.
- **RN-175 (ajuste do dono, 2026-12-11) — Fonte se ajusta para caber.** O dono esclareceu que **pode diminuir um pouco a
  fonte**: nos cards de jogo, cada nome do time, cabeça de chave e lance que não cabe na largura do seu lado **encolhe de
  meio em meio ponto até caber numa linha** (mínimo 8,5 px; `src/ui/fit.js`, chamado a cada desenho da tela e ao girar o
  celular). Quem cabe fica na fonte normal. Exemplo em 360 px: "Tudo Nosso Nada Deles F.C." 9,5 px e
  "Isaías (Jonathan (Cabeção))" 8,5 px, tudo visível. A contenção por lado (deslizar) fica só como reserva para textos que
  nem no mínimo caibam.
- **RN-176 — Regulamento editável pelo administrador** *(pedido do dono em 2026-12-11; altera a RN-159, que era texto
  fixo)*. Na subaba **📋 Regulamento**, quem tem o **PIN mestre** toca em **✏️ Editar regulamento** e ajusta o texto do
  regulamento e da **⚡ Consulta rápida** do campeonato aberto. Formato simples num campo de texto: no regulamento, a
  1ª linha de cada bloco é o título, uma regra por linha e uma linha em branco separa os blocos; na consulta rápida, uma
  linha por item, `ícone Título: texto` (ícone opcional). (a) Vale **só para aquele campeonato**; um campeonato novo
  começa com o texto do campeonato aberto (ajustes incluídos). (b) **↺ Restaurar o padrão** (com confirmação) volta ao
  texto original do app; texto salvo igual ao padrão passa a seguir o padrão. (c) Texto vazio, linha da consulta sem
  "Título: texto", mais de 8.000 caracteres ou linha com mais de 400 é recusado com mensagem. (d) **É só o texto exibido:**
  os cálculos do app (pontos 3/1/0, critérios de desempate, montagem da 2ª rodada, semifinais, pênaltis) continuam pelas
  regras do motor; o bloco "Critérios de desempate" continua mostrando os que o app usa. Mudar uma regra de cálculo
  exige alteração no app. Visitante só lê. Guardado em `regulation`/`quick` do campeonato (nulo = padrão), sincronizado
  pela tabela `campeonatos` como o resto (sem mudança no SQL).
- **RN-177 — Nome do time padronizado em toda a aba Campeonato** *(pedido do dono em 2026-12-11, com print de
  "Tudo Nosso Nada Deles F.C." quebrando e deixando "F.C." sozinho; altera a RN-172 (b) e estende a RN-175 a toda a aba)*.
  (a) **Em blocos** (tabela de classificação, cards dos jogos da fase de grupos e do mata-mata, placar no topo da janela
  do jogo): linha 1 **Time N**, linha 2 **nome do time**, linha 3 **👑 cabeça de chave** — cada linha **inteira numa linha
  só**; se não couber, a fonte diminui um pouco (de meio em meio ponto, mínimo 8,5 px, `src/ui/fit.js`, classe `fit`).
  Nada quebra no meio nem vira "…". (b) **Em frases e títulos** (cabeçalho dos lances na janela do jogo, "Gol do…",
  pênaltis — linhas, "Vez de…", quem cobra primeiro e vencedor —, pódio Campeã/Vice, sorteio registrado e aviso de
  sorteio, escolha da semifinal, notas das semifinais e da final, notas de desempate, avisos de gols sem autor, janelas
  da 1ª rodada, do sorteio e do destaque): o nome completo "Time N (nome)" vai **inteiro numa linha** (`teamIn`/`namesIn`
  na tela), com a mesma redução de fonte se preciso. (c) **Prêmios** (goleiro menos vazado, artilharia, menção honrosa):
  embaixo do atleta, "Time N" e o nome do time em 2 linhas, cada uma inteira; menção honrosa e destaque com o nome do
  time entre parênteses numa linha. (d) **Times**: "Time N · atletas" e o nome do time numa linha só. (e) Para caber em
  360 px, as colunas numéricas da classificação passaram de 23 para 22 px e as tabelas de prêmios têm largura fixa.
  Consulta rápida e regulamento não mostram nome de time. Verificado em 360 px, claro e escuro, com
  "Tudo Nosso Nada Deles F.C." (vira 8,5 px na tabela, 9,5 px nos jogos, 10 px em frases) e nomes curtos (fonte normal),
  sem rolagem horizontal.
- **RN-178 — Esteira automática de goleiros** *(pedido do dono em 2026-12-17, com prints: Time 9 em campo "aguardando
  goleiro" enquanto o Time 14, PRO, tinha o goleiro Wender; altera a parte final da RN-137)*. A mesma dinâmica da
  esteira de linha (RN-76/RN-77) vale para goleiros, **antes de começar (rascunho) e durante o jogo**: quando um time fica
  sem goleiro, (1) assume quem aguarda time (`gkQueue`, prioridade da RN-137); (2) sem ninguém aguardando, o goleiro do
  **próximo time da fila que tem goleiro** vai para o gol dele, e a vaga desce pela fila do mesmo jeito (o RE cede ao PRO, e
  assim por diante) até o último time que tinha goleiro, que fica **"aguardando goleiro"**. A linha dos times não muda.
  Time em campo **nunca cede** o goleiro ao adversário em campo. "Aguardando goleiro" só aparece quando não há goleiro
  disponível depois. A regra é aplicada em toda operação (`syncGoalkeepers` em `transact`): retirada, resultado, atrasado,
  transferência, time desfeito; uma pelada já gravada no formato anterior é corrigida na próxima operação, e a mensagem
  e o Registro explicam ("Goleiro X saiu do Time 14 e foi para o gol do Time 9."). *Decisão de implementação: sem uma
  operação, o app não grava sozinho a correção (visitante não altera nada, RN-116).*
