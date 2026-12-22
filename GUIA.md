# AIP Workspace: guia de configuração

Tudo é feito pelo navegador, sem instalar nada. Tempo estimado: 15 a 20 minutos, uma única vez.

## 0. Criar o repositório no GitHub

1. Abra https://github.com/new com a conta `WillBoelcke2`.
2. Nome: `aip-workspace`. Não marque nenhuma opção de arquivo inicial. Clique em **Create repository**.
3. Avise o Claude. Ele envia os arquivos para o repositório e, daí em diante, publica as mudanças por lá.

## 1. Criar o projeto no Firebase

1. Abra https://console.firebase.google.com com a sua conta Google da AI Pathology.
2. Clique em **Criar um projeto**, dê o nome `aip-workspace` e desative o Google Analytics.

## 2. Ativar o login com Google

1. No menu, abra **Authentication** e clique em **Vamos começar**.
2. Na aba **Sign-in method**, escolha **Google**, ative e salve.

## 3. Criar o banco de dados

1. No menu, abra **Firestore Database** e clique em **Criar banco de dados**.
2. Escolha o local `southamerica-east1 (São Paulo)` e o **modo de produção**.
3. Abra a aba **Regras**, apague o que estiver lá, cole o conteúdo do arquivo `firestore.rules` e clique em **Publicar**.

Essas regras são a proteção dos dados: só contas `@aipathology.com.br` verificadas leem e escrevem.

## 4. Conectar o app ao projeto

1. Clique na engrenagem, **Configurações do projeto**, role até **Seus apps** e clique no ícone **</>** (Web).
2. Dê o apelido `workspace` e registre. Não marque Firebase Hosting.
3. Copie o bloco `firebaseConfig` que aparece.
4. Envie esse bloco ao Claude, que atualiza o `config.js`. Ou edite você mesmo: no GitHub, abra `config.js`, clique no lápis, preencha `apiKey`, `authDomain`, `projectId` e `appId`, e confirme em **Commit changes**.

Esses valores não são segredo. Eles só identificam o projeto.

## 5. Publicar o site

No GitHub, abra o repositório, **Settings**, **Pages**. Em **Branch**, escolha `main` e a pasta `/ (root)`, e salve. Em um ou dois minutos o endereço aparece no topo da página, no formato `https://willboelcke2.github.io/aip-workspace/`.

O GitHub Pages só funciona em repositório privado nos planos pagos do GitHub. No plano gratuito, o repositório precisa ser público. O código não contém dados da empresa: todo o conteúdo fica no Firebase, atrás do login.

## 6. Autorizar o endereço

No Firebase, abra **Authentication**, **Settings**, **Authorized domains**, clique em **Add domain** e adicione `willboelcke2.github.io`.

## 7. Primeiro acesso

1. Abra o endereço do site e entre com o Google.
2. No rodapé da barra lateral, clique no seu nome e em **Importar JSON**. Escolha o arquivo `conteudo-inicial.json` para carregar as páginas e bases iniciais.

## Dia a dia

- **Mudar o app**: peça ao Claude. Ele altera o código no repositório e o site atualiza sozinho em cerca de um minuto.
- **Backup**: clique no seu nome, **Exportar backup (JSON)**. O arquivo pode ser reimportado a qualquer momento.
- **Dar ou tirar acesso**: qualquer conta `@aipathology.com.br` entra. Para mudar o domínio, altere `domain` no `config.js` e a linha do domínio nas regras do Firestore.
- **Custo**: o plano gratuito do Firebase (Spark) tem limites diários de leitura e gravação. Se o app avisar que o limite foi atingido, as gravações voltam no dia seguinte.

## Se algo der errado

| Mensagem | O que fazer |
|---|---|
| Falta conectar o Firebase | O `config.js` ainda está vazio (passo 4). |
| Este endereço ainda não está autorizado | Passo 6. |
| O login com Google ainda não foi ativado | Passo 2. |
| O banco recusou a leitura ou a gravação | As regras não foram publicadas (passo 3) ou a conta não é do domínio. |

## Google Agenda nas bases de dados

Em qualquer visualização de calendário há o botão **Mostrar Google Agenda**. Cada pessoa vê a própria agenda, só leitura. Clicar em um evento permite criar um item com ata.

Configuração única, feita por quem criou o projeto:

1. Ative a Google Calendar API: https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=aip-workspace
2. Em https://console.cloud.google.com/auth/audience?project=aip-workspace, deixe o tipo de usuário como **Interno**. Assim só contas da empresa autorizam o acesso e o Google não mostra o aviso de app não verificado.

## Papéis de acesso e páginas restritas

Depende das regras novas do arquivo `firestore.rules` (Firestore, aba Regras, colar e publicar).

- **Dono**: a primeira conta do domínio que entrar no app depois de publicar as regras novas. Entre você primeiro, antes de enviar o link ao time.
- **Papéis**: Administrador, Editor (padrão de quem entra) e Leitor. O dono e os administradores mudam os papéis em: seu nome, no rodapé, **Pessoas e acessos**. A lista mostra quem já entrou pelo menos uma vez.
- **Quem pode acessar**: no menu `...` de uma página ou base, escolha **Todo o time** ou **Só pessoas selecionadas**. Vale para tudo que estiver dentro dela, inclusive itens novos. Administradores sempre têm acesso, e só eles mudam essa configuração.

Se algo der errado depois de publicar as regras novas, volte às regras anteriores (abaixo) e publique de novo. O app continua funcionando sem papéis.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function membro() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email.matches('.*@aipathology[.]com[.]br$');
    }
    match /pages/{id} {
      allow read, write: if membro();
    }
  }
}
```

## Arquivos e imagens nas páginas

O app já tem os blocos **Imagem** e **Arquivo** (menu `/`, ou colar um print direto na página). Eles só funcionam depois de ativar o armazenamento, que exige o projeto no plano Blaze (faturamento vinculado):

1. No Firebase, abra **Storage** e clique em **Vamos começar**. Escolha o local `southamerica-east1`.
2. Na aba **Regras** do Storage, cole o conteúdo do arquivo `storage.rules` e publique.

Limite de 25 MB por arquivo. O link de cada arquivo é longo e impossível de adivinhar, mas quem tiver o link consegue abrir, mesmo que a página esteja restrita.

## Painel

O item **Painel** na barra lateral calcula, a partir das bases que cada pessoa pode ver: metas e progresso (pelos campos Atual e Alvo, ou pelas tarefas vinculadas), distribuição do pipeline, projetos e tarefas por status, tarefas abertas por pessoa e prazos.

## Drive e Gmail nas páginas

No menu `/` há **Arquivo do Google Drive** e **E-mail do Gmail**. Cada um abre uma busca na conta de quem está usando (só leitura) e insere um link na página. Configuração única:

1. Ative a Drive API: https://console.cloud.google.com/apis/library/drive.googleapis.com?project=aip-workspace
2. Ative a Gmail API: https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=aip-workspace
3. O tipo de usuário do app deve estar como **Interno** (mesmo passo da Google Agenda).

## Histórico de versões

Menu `...` de uma página, **Histórico de versões**. O app guarda o estado anterior a cada rodada de edição, no máximo uma versão a cada 10 minutos por página, e permite restaurar. Depende das regras atuais do arquivo `firestore.rules`.

## Modelos e comentários

- Ao abrir uma página ou item vazio aparecem os modelos (ata, 1:1, conselho, ficha de conta). Em um item de base, `...` → **Salvar como modelo desta base** cria um modelo próprio daquela base.
- **Duplicar**: `...` → **Duplicar** cria uma cópia da página ou do item ao lado do original (as subpáginas não são copiadas).
- **Modelo padrão**: `...` → **Usar como modelo padrão** faz todo item novo daquela base (ou toda subpágina nova daquela página-mãe) já nascer com o conteúdo da página escolhida. **Salvar como modelo** só deixa o modelo disponível para escolher numa página vazia. Para desfazer, abra o `...` da base ou da página-mãe → **Remover modelo padrão**.
- Toda página e item tem comentários no fim. Use `@` para citar alguém; a pessoa vê a citação na página Hoje.

## CRM comercial

Em **Nova base de dados** há o modelo **CRM comercial**, espelhado na planilha CRM 2026.2: fases (Discovery, Proposta, Negociação, Jurídico, Cadastro de fornecedor, Contrato assinado, Perdido), score de fechamento, ICP, produto de interesse, modelo de negócio, valor da proposta e ARR estimado, atualizações e pasta no Drive, mais CNPJ, ponto focal, responsável comercial, previsão de assinatura por trimestre, próxima tarefa com prazo e responsável, e motivo da perda.

- Cada fase tem campos esperados; o que falta aparece no item e no cartão do funil.
- Todo lead novo já nasce com a ficha de qualificação no corpo da página.
- O funil soma o valor por fase; o Painel mostra o valor em aberto por fase e por trimestre; a página Hoje mostra as próximas tarefas de cada responsável.
- Fases, opções de ICP, produto e modelo de negócio são editáveis: clique no cabeçalho da coluna ou no próprio campo.
- Com o CRM vazio, o app oferece trazer as contas da base Pipeline comercial.

## Dia a dia do time

- **Comece aqui**: a página com id `comece` aparece fixa no topo da barra lateral para todo mundo.
- **Quem é você**: o app liga o login à pessoa pelo nome cadastrado em Pessoas e acessos (o e-mail é a chave). O nome do cadastro não é mais trocado pelo nome da conta Google.
- **Nova tarefa**: botão na barra lateral, na página Hoje, atalho Alt+T e botão redondo no celular. Já sugere você como responsável.
- **Virar tarefa**: no menu de qualquer linha de texto (a alça à esquerda). Em uma ata dentro de Reuniões, a tarefa já sai ligada à reunião.
- **Avisos**: mostra quem citou você em comentários e quem atribuiu um item a você, nos últimos 30 dias.
- **Enviar sugestão**: grava na base "Sugestões e erros", com quem enviou e em que tela estava.
- **Equipes**: a base "Equipes" tem uma linha por equipe, com Membros e Líder. Em Nova tarefa dá para escolher uma equipe em vez de uma pessoa; a tarefa aparece em "Das suas equipes" na página Hoje de todos os membros, que também recebem um aviso. A página de cada equipe lista as tarefas dela.

## Bases mais completas

- **Texto longo**: propriedades de texto com mais de uma linha (ou marcadas como "texto longo" no menu da propriedade) mostram o conteúdo inteiro no item, com links e e-mails clicáveis. Clique no texto para editar. Na tabela aparece a primeira linha; o clique abre o texto completo.
- **Tabela agrupada**: no menu da visualização em tabela, "Agrupar por" separa as linhas por uma propriedade de seleção, status, pessoa ou relação (por exemplo, Tarefas por Projeto). Cada grupo pode ser recolhido. Quando a base tem Status, o grupo mostra quantos itens estão concluídos. O `+` ao lado do nome do grupo cria um item já dentro dele, e em grupo de relação o botão "Abrir" abre o item ligado (o projeto).
- **Filtro por período**: em campo de data, o filtro oferece Hoje, Esta semana, Até o fim desta semana (inclui o que está atrasado), Próxima semana, Próximos 7 dias, Este mês, Antes de hoje e Sem data. A semana vai de segunda a domingo.
- **Filtro "Em aberto"**: em campo de Status, a opção "Em aberto (não concluído)" mostra tudo que não está concluído, entregue ou cancelado.
- **Descrição da base**: menu "…" da base, "Adicionar descrição". O texto fica logo abaixo do título.
- **Link em propriedade de URL**: dentro do item, o botão "Abrir" ao lado do endereço.
- **Campos do cartão**: uma visualização em quadro pode fixar quais propriedades aparecem no cartão (campo `card` da visualização, definido na importação).
- **Prazo vencido**: no quadro, na lista, na galeria e no feed, a data aparece em vermelho quando é um prazo que já passou e o item não está concluído nem cancelado. Vale para a base de Tarefas e para qualquer campo de data chamado prazo, vencimento ou entrega. O cartão mostra os quatro primeiros campos preenchidos; quando o prazo venceu e ficou de fora desses quatro, ele entra como quinto. No cartão do quadro, a cor de cada etiqueta vira um ponto ao lado do texto.
- **Agenda de hoje**: uma base pode indicar quais datas contam como agenda (campo `agenda`); sem isso, qualquer data igual a hoje aparece na página Hoje.

## Mais visualizações

Toda base aceita sete formatos, no `+` ao lado das abas: Tabela, Quadro, Lista, Calendário, Cronograma, Galeria e Gráfico.

- **Calendário por semana:** no cabeçalho do calendário, troque entre Mês e Semana. A semana mostra os itens do dia no topo e, com a Google Agenda ligada, os compromissos na grade de horários.
- **Cronograma:** barras entre a data de início e a de fim (escolha as duas clicando na aba da visualização). A linha verde marca hoje.
- **Galeria:** um cartão por item; se a página do item tiver imagem, ela vira a capa.
- **Gráfico:** barras com a quantidade de itens (ou a soma de um campo numérico) por Status, Seleção ou Pessoa.

## Atas automáticas (bot de reuniões)

No menu lateral, **Atas** conecta o workspace às anotações do Gemini das suas reuniões no Meet. Depois de conectar, cada ata nova vira uma linha em Reuniões (resumo, decisões e link da ata) e uma tarefa para cada próximo passo.

- Sem prazo na ata, a tarefa vence 1 semana depois da reunião. "Hoje", "amanhã" e datas escritas são respeitados.
- Sem dono (ou dono de fora do time), a tarefa vai para o líder da equipe da reunião; se a reunião não for de uma equipe, fica com quem importou.
- A mesma ata entra uma vez só, mesmo que vários participantes estejam conectados.
- Reuniões com menos de 3 convidados, com título reservado (1:1, desempenho, feedback etc.) ou com mais de 3 dias ficam na lista para você decidir: Importar ou Ignorar.
- Em "Correções de nomes" ficam os termos que o Gemini erra, no formato `errado = certo`.
- O Google pede a conexão de novo a cada sessão do navegador (cerca de 1 hora); com a conexão ativa, o workspace procura atas novas sozinho.

### Robô das 6h (para quem administra)

A pasta `functions/` tem uma função agendada que roda todo dia às 6h (Brasília) e importa as atas de todas as pessoas do time, sem clique de ninguém. As mesmas regras valem: reuniões com menos de 3 convidados ou com título reservado não entram sozinhas.

Para publicar, abra o [Google Cloud Shell](https://shell.cloud.google.com) e rode:

```
git clone https://github.com/WillBoelcke2/aip-workspace.git && cd aip-workspace && ./tools/deploy-bot.sh
```

No fim, o script mostra o único passo manual: um superadministrador do Google Workspace autoriza a função a ler os arquivos criados pelo Meet (e nada mais) no Admin Console. Para testar na hora: `./tools/deploy-bot.sh run`.

### Radar Seed (para quem administra)

A mesma publicação inclui o Radar Seed: todo dia às 6h20 ele lê os e-mails do dono do workspace (só essa caixa), usa o Gemini do projeto para separar o que é de investidor e atualiza o CRM de fundos: nota datada, última conversa, próximo follow-up e status quando o e-mail comprova. O resumo do dia fica na página **Radar Seed**, restrita a administradores. Contatos ambíguos não entram no CRM; aparecem em "Para você decidir". Para testar: `./tools/deploy-bot.sh run seed`.

### Painel dos robôs e backup (para quem administra)

- **Robôs** (em Atalhos, só administradores): mostra a última execução de cada robô — atas, Radar Seed e backup — com o que foi feito e os erros. Um "!" aparece ao lado quando algum falhou ou ficou mais de 26 horas sem rodar.
- **Backup:** todo dia às 3h10 o banco inteiro do workspace é copiado para o Storage do projeto, e as últimas 30 cópias ficam guardadas. Ninguém do time acessa esses arquivos pelo app.
- No Cloud Shell: `./tools/deploy-bot.sh backups` lista as cópias; `./tools/deploy-bot.sh restore AAAA-MM-DD id-da-pagina` devolve uma página (e o que está dentro dela) ao estado daquele dia; sem o id, restaura todas. A restauração pede confirmação e não apaga o que foi criado depois.

## Painel

O Painel tem uma aba por área: **Resumo**, **Execução**, **Metas**, **Comercial** e **Captação** (as duas últimas só aparecem para quem tem acesso às bases). O Resumo abre com o que precisa de atenção e um cartão por área; clicar num cartão leva à aba dela. Passe o mouse sobre qualquer barra para ver o número exato. Tudo é calculado na hora a partir das bases.

Nos gráficos do Painel e nos blocos de gráfico das páginas, o título diz a conclusão (por exemplo, "TI concentra 9 das 21 tarefas atrasadas") e é calculado dos mesmos dados; o nome do gráfico fica como rótulo pequeno acima. As barras são cinza e só o que conta a história tem cor: vermelho para atraso, bloqueio e risco; verde para concluído, fase avançada ou o maior grupo. Não há legenda separada: o nome e o valor ficam na própria linha.

### Marketing: métricas de redes sociais

A aba **Marketing** do Painel tem três visões, no seletor do topo: **Nossos números**, **Referências** e **Ideias**.

**Nossos números** lê a base **Conteúdos**, que tem uma linha por post (data, conta, formato, visualizações, alcance, curtidas, comentários, envios, salvamentos, cliques no link, seguidores ganhos e tempo médio assistido). Abre com o bloco **Marketing nesta semana**: há quantos dias não sai post, a próxima ideia da fila e até três ações tiradas dos números. Abaixo vêm os números do período, a leitura automática, e os gráficos de retenção, formato, semana, envios e cliques. O **Calendário de publicações** mostra um quadrado por dia: preto quando houve post, cinza quando houve só story. **Mais vistos no período** é um gráfico de bolhas com os 10 conteúdos mais vistos: cada bolha fica na data em que o conteúdo saiu, a área é o número de visualizações e a cor é o formato; o número dentro da bolha é a posição na lista ao lado, e clicar abre o conteúdo.

Para atualizar, quem tem acesso à base Conteúdos tem dois caminhos.

**Sem arquivo (o mais rápido).** Uma vez só: no Painel, aba Marketing, clique em **Atualizar métricas** e arraste o botão **Coletar para o Workspace** para a barra de favoritos do navegador. Depois, sempre que quiser atualizar:

1. No Meta Business Suite, abra **Insights**, depois **Conteúdo**, e escolha o período.
2. Clique no favorito. Ele lê a tabela até o fim e abre o Workspace.
3. No Workspace aparece o cartão **Conferir antes de gravar**. Marque o que entra e clique em **Importar**.

**Com arquivo.** Na mesma tela do Business Suite, clique em **Exportar dados**. No Workspace, em **Atualizar métricas**, escolha o arquivo (ou cole os dados). O mesmo cartão de conferência aparece antes de gravar.

Como a conferência decide: o que já está na base é atualizado. Posts novos entram marcados. Stories novos só entram marcados quando têm clique no link ou citam a empresa. O que você desmarcar, ou apagar da base depois, fica de fora das próximas coletas; para trazer de volta, abra **Mostrar os que ficam de fora** e marque.

O favorito funciona na conta que estiver aberta no Business Suite, então serve tanto para o perfil de quem publica quanto para o da empresa. Ele depende do desenho da tela do Meta: se um dia ele avisar que não encontrou a tabela, use o caminho com arquivo e avise quem cuida do Workspace. Os números viajam no endereço da página só até o Workspace abrir e são retirados de lá em seguida.

Posts que já estão na base são atualizados, não duplicados. A importação reconhece os cabeçalhos em português e em inglês. A leitura automática descreve o período; com poucos posts ela não prova causa. Alcance, tempo assistido e cliques só existem nos conteúdos que vieram dos Insights.

### Marketing: referências, vídeos de referência e ideias de conteúdo

Na frente Marketing há mais três bases, que alimentam as visões Referências e Ideias:

- **Referências**: uma linha por conta que vale acompanhar, com quem é, seguidores, o padrão principal dos vídeos, o gancho que mais rendeu, as visualizações dele e o que copiar.
- **Vídeos de referência**: os 10 vídeos mais vistos de cada conta, um por linha, com visualizações, curtidas, comentários, duração, data, o padrão, a chamada usada no fim e uma frase sobre o que aproveitar.
- **Ideias de conteúdo**: a fila do que gravar. Cada ideia tem formato, padrão, em quem foi inspirada, o porquê e status (A fazer, Roteiro, Gravado, Publicado).

**Visão Referências.** O gráfico de pontos põe cada vídeo pela duração e pelas visualizações (a altura está em escala de 10×). Verde é o vídeo que pede um comentário; ponto vazado é o vídeo com muito menos curtidas por visualização que o normal da conta, sinal de alcance impulsionado, que não serve de modelo. Ao lado ficam os números que resumem a amostra. Abaixo, dois gráficos: quanto cada padrão de vídeo passa da mediana da própria conta, e os comentários por mil visualizações de quem pede e de quem não pede comentário, no geral e dentro de cada conta. Em **Contas de referência**, escolha a conta à esquerda; cada vídeo abre com o que aproveitar e três ações: **Assistir aqui** (o vídeo toca dentro do Workspace, vindo do Instagram), **Abrir no Instagram** e **Criar ideia a partir deste**, que põe uma ideia na fila já com o padrão e o porquê. Clicar em um ponto do gráfico leva direto ao vídeo.

**Visão Ideias.** As ideias aparecem agrupadas por status, na ordem da coluna Ordem. O status muda no próprio cartão. **Montar roteiro** escreve dentro da ideia a estrutura do vídeo (gancho, título fixo na tela, desenvolvimento, prova na tela, chamada final, legenda e uma lista de conferência), com a dica de abertura do padrão daquela ideia e o gancho da conta de referência; se a ideia já tem texto, o botão só abre. **Nova ideia** cria uma linha em branco na fila.

As três são bases comuns: dá para editar, incluir e apagar linhas direto nelas, e linha sem título não entra nas contas. Os números das referências e dos vídeos são uma amostra tirada à mão dos perfis públicos; a coluna Visto em diz de quando. Nas contas com muitos vídeos, a amostra cobre os 260 reels mais recentes. Com 3 a 13 vídeos por padrão, os gráficos indicam onde olhar e não provam causa.

Na base Conteúdos ficam só as contas que já estão nela. Na conferência de uma coleta, post de outra conta chega desmarcado.

## Páginas com bases, gráficos e colunas

Digite `/` numa página para inserir:

- **Colunas** (`/colunas`): 2 a 5 colunas lado a lado. Cada coluna recebe blocos comuns, inclusive bases e gráficos. No ponto de arraste que aparece à esquerda ao passar o mouse sobre as colunas dá para mudar a quantidade, desfazer as colunas (o conteúdo fica) ou excluir tudo. No celular, as colunas ficam uma embaixo da outra.
- **Visualização de uma base** (`/visualização`): mostra uma base que já existe dentro da página, com formato, filtro e ordenação próprios. O filtro vale só para aquele bloco; os itens são os mesmos da base. "Novo" cria o item já com os valores do filtro.
- **Base de dados - em linha** (`/inline`): cria uma base nova que aparece dentro da própria página.
- **Gráficos** (`/barras`, `/linhas`, `/rosca`, `/número`): contam os itens de uma base ou somam um campo numérico. Linhas usa um campo de data, mês a mês. Rosca aceita até 6 fatias; acima disso vira barras.

Numa visualização em tabela agrupada dentro de uma página, "Linhas mostradas" vale para cada grupo, e a contagem do grupo é sempre a real. Os gráficos de barras e de rosca também agrupam por relação (por exemplo, quantidade de tarefas por projeto).

**Portfólio de projetos (receita):** crie uma página e insira três blocos com `/visualização`. (1) Base Tarefas, formato Tabela, agrupar por Projeto, filtro Prazo "Até o fim desta semana" e Status "Em aberto": são as prioridades da semana, projeto a projeto. (2) Base Tarefas, formato Gráfico, agrupar por Projeto. (3) Base Projetos, formato Cronograma, com as datas de início e de entrega.

As bases também ganharam as visualizações **Feed** (itens mais recentes primeiro, com o começo do texto) e **Formulário** (quem preenche e envia cria um item; em "Campos do formulário" você escolhe o que aparece), e o Gráfico agora tem os tipos barras, linhas, rosca e número.

## Agenda sem conectar

O robô do servidor copia a Google Agenda de cada pessoa para o workspace de hora em hora, das 6h às 21h (os 7 dias anteriores e os 45 seguintes). Com isso a "Agenda de hoje" e os calendários mostram os compromissos sem pedir conexão. São guardados só horário, título e link do evento; eventos marcados como privados aparecem como "Ocupado" e os recusados não entram. Cada pessoa vê a própria agenda; administradores do workspace conseguem ler as cópias de todos.

## Foco por equipe

O Painel e a base de Tarefas abrem mostrando as suas equipes: o que é das equipes em que você está e o que está atribuído a você, mesmo sem equipe. No seletor "Mostrar" (no Painel) ou ao lado de "Ordenar" (em Tarefas) dá para trocar para **Toda a empresa** ou para uma equipe específica; a escolha fica guardada no seu navegador. É um filtro de quem olha, não uma restrição: ninguém perde acesso a nada. Quem está em todas as equipes abre em "Toda a empresa". Uma tarefa criada com o foco ligado já nasce na sua equipe (quando você tem só uma) e com você como responsável.

### Regra de follow-up dos fundos (Radar Seed)

- Cada mensagem que o dono do workspace envia a um fundo, sem resposta desde a anterior, conta **uma tentativa** e marca o próximo follow-up para **7 dias depois**. O campo "Tentativas sem retorno" mostra a contagem.
- Quando o fundo responde, a contagem zera e o follow-up é dado como concluído (a menos que o e-mail combine uma nova data).
- Depois de **3 tentativas seguidas sem retorno**, passada mais uma semana, o fundo vai para o status **Sem resposta** (com uma nota datada). Isso só acontece nas fases Mapeado, A conversar e Em conversa; em due diligence ou term sheet o robô apenas avisa na página Radar Seed.
- Follow-up só aparece como vencido no Painel se a data passou e não houve conversa desde então.

## Mover uma página para dentro de outra

Nos três pontinhos ao lado do nome da página, no menu lateral, escolha **Mover para…**, busque a página de destino e clique nela. A página leva junto tudo o que está dentro dela. Se o destino for uma página de acesso restrito, só quem acessa o destino continua vendo a página movida. Para voltar à raiz, escolha **Início do workspace**.

## Visualização "One page"

Em qualquer base, adicione uma visualização do tipo **One page** para ler um item por vez como um relatório de uma página: faixa de indicadores no topo, seletor do item com anterior e próximo, cabeçalho com as etiquetas e, abaixo, os campos organizados em cartões. Filtro, ordenação e busca da base valem aqui também. **Abrir e editar** abre o item para alterar os campos.

## Mudar a ordem das páginas no menu lateral

Arraste a página pelo nome e solte acima ou abaixo de outra para reordenar (uma linha verde mostra onde ela vai ficar). Soltar no meio de uma página coloca a arrastada dentro dela. Sem arrastar, use **Mover para cima** e **Mover para baixo** nos três pontinhos. A ordem vale para todo o time.

## Desfazer, refazer e selecionar tudo

**Ctrl+Z** desfaz a última alteração feita por você nesta sessão: texto digitado, bloco apagado ou movido, campo de uma base, página enviada para a lixeira, página movida. **Ctrl+Shift+Z** (ou Ctrl+Y) refaz. O histórico vale enquanto a aba estiver aberta; para voltar mais longe, use o histórico de versões da página. Dentro de um campo de busca ou de formulário, o Ctrl+Z é o do próprio campo.

**Ctrl+A** dentro de um bloco seleciona o texto do bloco; apertando de novo, seleciona a página inteira. Com tudo selecionado, Ctrl+C copia o texto, Ctrl+X recorta e Delete apaga os blocos (Ctrl+Z traz de volta).

## Importar arquivos de outros sistemas

No menu da conta, **Importar arquivo (JSON ou CSV)** aceita três coisas:

- um backup do próprio workspace (substitui os itens com o mesmo identificador);
- um **JSON de outro sistema** que contenha uma lista de itens, inclusive a resposta da API do Notion: cada lista vira uma base, e cada campo vira uma coluna;
- uma **planilha exportada em CSV** (separada por vírgula, ponto e vírgula ou tabulação), com o cabeçalho na primeira linha.

Os tipos das colunas são detectados sozinhos (número, data, link, caixa de seleção, seleção, status, texto) e podem ser ajustados depois. A base entra dentro da página que estiver aberta, com o mesmo acesso dela, ou na raiz se você estiver em outro lugar. Cada tabela entra com até 3.000 itens. Ctrl+Z logo em seguida desfaz a importação. Não importe dados de pacientes.

### Páginas do Notion e Markdown

O mesmo **Importar arquivo** também aceita um documento inteiro: o JSON de uma página do Notion (com os blocos em `children`) ou um arquivo **Markdown** (`.md`). Títulos, parágrafos, listas, checklists (com o que já estava marcado), citações e destaques viram blocos da página. Cada tabela do documento vira uma base dentro da página, com o nome do título que vem antes dela. Se a página aberta estiver vazia, ela recebe o conteúdo; senão, o documento entra como uma página nova dentro dela.

## Esvaziar a lixeira

Na **Lixeira**, o botão **Esvaziar lixeira** exclui para sempre tudo o que está lá (as páginas e o que há dentro delas). Ele pede uma confirmação: o primeiro clique mostra quantos itens serão excluídos, o segundo exclui. Não há Ctrl+Z para isso; o que resta é o backup diário, guardado por 30 dias. Reuniões importadas pelo robô das atas e excluídas para sempre não voltam a ser importadas.

## Revisão das reuniões pelo bot de atas

Depois de importar cada ata, o robô das 6h compara a reunião com as tarefas abertas dos participantes e da equipe, usando o Gemini dentro do Google Cloud da empresa. Para cada mudança ele guarda o trecho da ata que a justifica e um grau de certeza:

- **Certeza alta e trecho conferido na ata:** aplica sozinho (concluir, adiar o prazo, repassar para outra pessoa).
- **Certeza média:** vira sugestão para o **líder da equipe** aprovar ou rejeitar.
- **Certeza baixa:** não faz nada.

Ele também sugere **juntar** uma tarefa nova que repete uma antiga, **agrupar** passos pequenos da mesma pessoa em uma tarefa só e aponta tarefas **vagas**. Essas três nunca são aplicadas sozinhas.

Na página de cada reunião aparece o bloco **O que o bot entendeu desta reunião**, com os botões Aprovar, Rejeitar e Desfazer (para o líder e os administradores). Cada tarefa alterada mostra de qual reunião veio a mudança. O líder recebe um aviso em **Avisos** quando há sugestões.

Na véspera de uma reunião recorrente que esteja na agenda, o robô cria a linha da reunião com as **pendências** das anteriores, por pessoa; quando a ata chega, ela preenche essa mesma linha. Tarefas de reunião sem alteração há mais de três semanas geram uma pergunta ao dono em Avisos.

A página **Robôs** mostra quantas reuniões foram comparadas, quantas mudanças e sugestões saíram e a taxa de acerto (mudanças mantidas contra rejeitadas ou desfeitas). As rejeições entram como exemplo nas revisões seguintes. Para o bot só sugerir, sem aplicar nada sozinho, peça para desligar a aplicação automática.

## SLA nas bases

Uma base pode ter regras de SLA. Cada regra diz de qual data o prazo conta, quantos dias (úteis ou corridos) e qual data encerra a contagem; o número de dias pode variar pela combinação de opções do item, como categoria e urgência.

- O prazo e o texto do SLA são preenchidos sozinhos quando a data de início ou a classificação mudam.
- No topo da base aparece um cartão por regra: percentual entregue no prazo, tempo médio, quantos estão estourados, correndo, entregues fora do prazo e sem data de início. Clicar num número abre a lista dos itens.
- Dias úteis contam de segunda a sexta; feriados não são descontados.
- As regras ficam guardadas na própria base (campo `sla`) e hoje são configuradas pelo administrador.

## Robô das metas

Toda segunda às 13h o robô lê a apresentação mais recente do report semanal e as notas do Gemini da reunião de report, compara com a base Metas e deixa sugestões para os administradores aprovarem. Nada muda nas metas sem aprovação.

- As sugestões aparecem no Hoje ("Das metas") e no topo da base Metas, com a nota, o trecho da fonte e os botões Aceitar e Recusar.
- Regra das tranches: meta de tranche (T1, T2...) não validada no prazo não fica atrasada. Se a tranche seguinte já tem uma meta equivalente, a original vira "Acumulada" e aponta para ela; se não tem, o cartão cai para a tranche seguinte com o novo prazo.
- Número novo no campo Atual só é sugerido quando o trecho citado foi encontrado na fonte.
- Ao aceitar, a meta ganha uma seção "Revisão de (data)" com a nota e o trecho.
- Para rodar fora de hora: `./tools/deploy-bot.sh run metas`.

## Robô das redes (Instagram automático)

Às 7h, 13h e 19h o robô lê pela API do Instagram os posts e stories dos últimos 45 dias das contas configuradas, com as métricas, e deixa a lista na base Conteúdos. O workspace aplica a lista sozinho na próxima vez que alguém com acesso ao Marketing abre o app, com a mesma conferência da importação manual: atualiza o que já existe, inclui os posts novos, não traz de volta o que foi desmarcado ou apagado, e story só entra com clique no link ou citando a empresa.

- Só funciona para contas profissionais (comercial ou criador) cujo token foi gerado no painel de aplicativos da Meta.
- Os tokens ficam no Secret Manager do Google Cloud (segredo `IG_TOKENS`). Para guardar ou trocar o token de uma conta: `./tools/deploy-bot.sh token`. O token vale 60 dias e o robô renova sozinho toda semana.
- Para rodar fora de hora: `./tools/deploy-bot.sh run redes`.
- Contas de terceiros (fonte "Público") continuam pela importação manual.
- Sem token da Meta, o robô lê a planilha que o Windsor.ai atualiza todo dia no Drive do dono do workspace. A planilha precisa ter "WSP Instagram" no nome e as colunas media_id e timestamp; as demais (legenda, link, tipo, visualizações, alcance, curtidas, comentários, envios, salvamentos, seguidores, tempos do reel, usuário) são aproveitadas quando existem.

## Página compartilhada dentro de uma área restrita

Quando alguém recebe acesso a uma página (ou base) que fica dentro de uma área que essa pessoa não vê, a página aparece para ela na barra lateral, na seção **Compartilhadas com você**, com as subpáginas a que ela também tem acesso. A página-mãe continua invisível. Também aparece na busca e abre por link.

## Regras de integridade

O workspace completa sozinho o que não pode ficar em branco, para nada sumir dos quadros e das listas:

- **Status**: em qualquer base com campo de status, item sem status recebe a primeira opção (em Tarefas, "A fazer").
- **Tarefas, responsável**: tarefa sem responsável vai para o líder da equipe da tarefa; sem equipe, para quem criou.
- **Tarefas, equipe**: tarefa sem equipe recebe a equipe do responsável (a que ele lidera; senão, a primeira de que faz parte).
- **Tarefas, prazo**: tarefa aberta sem prazo recebe prazo de 7 dias.
- **Robô de atas**: a tarefa vai para a equipe de quem faz. A equipe do título da reunião só vale quando o responsável faz parte dela.

- **Outras bases**: quem cria é o dono. Se a base tem o campo Responsável e ele fica vazio, recebe quem criou o item. Uma base pode ter padrões fixos (por exemplo, todo fundo do CRM de Fundos tem o mesmo responsável) e uma regra de área pela equipe do responsável; hoje quem configura isso é o administrador.

As regras valem a cada salvamento. Se alguém apagar o status ou o responsável de uma tarefa, o valor padrão volta.
