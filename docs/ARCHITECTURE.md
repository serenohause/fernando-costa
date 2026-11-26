# Arquitetura do Projeto

> Decisões específicas deste domínio. O `CLAUDE.md` tem as convenções gerais
> que valem para qualquer projeto do template.

## Origem: migração do base44

Este projeto **não parte de um protótipo novo**. Ele é a reconstrução, em
React + Vite + TypeScript + Supabase, de um backoffice que já existe e roda
na plataforma base44, cujo código-fonte está em `projeto-original/`.

`projeto-original/` substitui `prototypes/` como **fonte da verdade visual e
de domínio**. As regras de fidelidade do `CLAUDE.md` valem integralmente
sobre ele: cor, tipografia, espaçamento, hierarquia, breakpoints e microcopy
migram como estão. Divergência sutil conta como bug de implementação, não
como polimento. Se algo no original parecer errado ao implementar, sinalizar
ao usuário e esperar decisão — nunca corrigir silenciosamente.

O que o original entrega hoje: 30 páginas (~13.6k linhas), ~14k linhas de
componentes, 16 entidades, 50 componentes shadcn/ui, 2 edge functions
(`gerenciarColaborador`, `aprovarColaborador`) e 1 agente de IA
(`assistente_backoffice`).

## Domínio

- **Tipo de sistema:** backoffice de gestão para escritório de arquitetura —
  CRM, funil comercial, contratos, execução de projetos, atividades da
  equipe, financeiro (a pagar / a receber), cadastro de fornecedores,
  orçamento por cliente e mapa geográfico de propriedades.
- **Público/usuários finais:** equipe interna do escritório. Seis funções,
  com visões bem diferentes do sistema:
  | Função | O que enxerga |
  |---|---|
  | Diretor | tudo, incluindo financeiro e equipe |
  | Coordenador | painel executivo, projetos, atividades do time que coordena |
  | Administrativo | operação + financeiro + equipe |
  | Financeiro | recebíveis, pagamentos, painel executivo |
  | Arquiteto | apenas "Minhas Atividades" e projetos onde é responsável |
  | Estagiário | mesmo recorte do Arquiteto |
- **O que representa um tenant aqui:** um **escritório de arquitetura**.
  O escritório Fernando Costa é o primeiro tenant. Todo dado de negócio —
  cliente, negociação, contrato, projeto, tarefa, lançamento financeiro,
  fornecedor, colaborador — pertence a exatamente um escritório e nunca
  atravessa a fronteira.

O sistema original é single-tenant (nenhuma entidade tem `tenant_id`).
A migração introduz multitenancy desde o início — decisão explícita do
usuário, para não pagar uma migration dolorosa depois.

## Entidades centrais

As 16 entidades do base44, agrupadas por módulo. Todas ganham `tenant_id`;
as exceções estão marcadas e justificadas.

### Fundação (auth, equipe, permissões)

| Entidade | Descrição | Tem tenant_id? |
|---|---|---|
| `tenants` | O escritório. Tabela nova, não existe no original. | — (é a raiz) |
| `Collaborator` | Membro da equipe: nome, `role`, `area`, coordenador responsável, status (Ativo/Férias/Afastado). Ligado a um usuário do Supabase Auth. | Sim |
| `PermissoesUsuario` | Matriz colaborador × menu × (`pode_visualizar`, `pode_editar`). | Sim |
| `SolicitacaoAcesso` | Fila de aprovação: quem tentou entrar e ainda não é colaborador ativo. | Sim |

### Comercial

| Entidade | Descrição | Tem tenant_id? |
|---|---|---|
| `Client` | CRM. Pessoa física ou jurídica, origem do lead, CPF/CNPJ (com campos normalizados para deduplicação). | Sim |
| `Negociacao` | Pipeline. Etapas: Lead recebido → Qualificado → Proposta enviada → Em negociação → Fechamento. Status Ativa/Ganha/Perdida, com motivo de perda. | Sim |
| `ClientIntake` | Formulário público de briefing, acessado por token com validade de 24h. Preenchido pelo **cliente final**, sem login. | Sim (mas com política de acesso anônimo por token — ver abaixo) |

### Entrega

| Entidade | Descrição | Tem tenant_id? |
|---|---|---|
| `Contract` | Contrato assinado: tipo, valor total, forma de cobrança, parcelamento. | Sim |
| `Project` | Projeto em execução. Status (Prospecção → … → Concluído) e fase atual (Briefing → Layout → Perspectivas → … → Alvará). Responsável comercial e responsável operacional são pessoas diferentes. | Sim |
| `Task` | Etapa do fluxo do projeto, por fase. | Sim |
| `Atividade` | Trabalho atribuído a um colaborador, com prazo e coordenador. Base do relatório de produtividade. | Sim |
| `PropriedadeMapa` | Coordenadas geográficas de terreno/obra, para o mapa de projetos. | Sim |

### Financeiro e suprimentos

| Entidade | Descrição | Tem tenant_id? |
|---|---|---|
| `AccountReceivable` | Parcela a receber, ligada a contrato/projeto/cliente. | Sim |
| `AccountPayable` | Despesa a pagar, com categoria e recorrência. | Sim |
| `FinancialCategory` | Categoria de receita/despesa por centro de custo. | Sim |
| `Fornecedor` | Fornecedor por tipologia, com modelo de parceria e comissão. | Sim |
| `ChecklistOrcamento` | Checklist de orçamento por cliente/projeto, com valor estimado, aprovado e comissão. | Sim |

## Primeira feature (fatia vertical de validação)

**Fundação de acesso**: Supabase Auth → `tenants` → `Collaborator` →
`PermissoesUsuario` → `SolicitacaoAcesso` → shell de navegação com o menu
filtrado por permissão.

É a fatia certa porque nenhum outro módulo funciona sem ela: no original,
o `Layout.jsx` filtra os itens de menu por `role` + `PermissoesUsuario`
antes de renderizar qualquer página, e usuário sem colaborador ativo cai na
tela de acesso pendente.

## Ordem dos módulos

Cada módulo é uma fatia vertical completa:

1. schema (migration)
2. RLS + teste de isolamento
3. seed de dados simulados no escritório de teste
4. hooks em `src/features/<modulo>/hooks.ts`
5. UI fiel ao original
6. auditoria de segurança
7. **deploy**

Um commit por camada. O módulo só é dado por encerrado depois de o usuário
ver a tela funcionando com o dado simulado **e do deploy no ar**.

### Do módulo 4 em diante: o que se testa, e o que parou de se testar

O trabalho continua **módulo a módulo**, na ordem da tabela acima. O que muda
é a validação, e o motivo é medido: os três primeiros módulos custaram cerca
de doze horas, e boa parte foi rigor aplicado ao que já estava provado. O
módulo 2 produziu 189 casos de teste e o módulo 3 produziu 213 — para o mesmo
padrão, aplicado a tabelas diferentes.

O que era genuinamente novo já aconteceu: multitenancy, permissão de menu
virando regra de escrita no banco, e a porta pública sem autenticação.
**Nenhum módulo restante abre superfície nova.** São tabela com `tenant_id`,
leitura por colaborador ativo, escrita por `can_edit_menu`, e telas.

#### O que continua

**A suíte de invariantes** (`npm run test:pattern`). Módulo novo acrescenta
uma linha em `pattern_tables` e ganha 26 asserções: RLS ligada, anônimo sem
privilégio, policy nos quatro comandos, `WITH CHECK` declarado, `tenant_id`
not null, `unique (id, tenant_id)`, índice por `tenant_id`, isolamento entre
escritórios nos dois sentidos, colaborador afastado sem leitura, escrita
presa ao menu certo, e a chave de menu sendo de fato lida.

Ela é o que sustenta todo o resto do corte, e por isso foi validada por
mutação: acesso anônimo derruba 2 casos, RLS desligada derruba 9, leitor
ganhando permissão derruba 3. Se ela deixar de cair quando o padrão quebra,
o corte deixa de ser seguro.

**Teste próprio do módulo, curto** — só a regra de negócio que a suíte não
tem como conhecer: coluna gerada, restrição de unicidade, check de domínio,
valor calculado. Alvo de 10 a 15 casos, não 44.

#### O que parou

- **Suíte de RLS por módulo.** As 71 do CRM mais as 52 de ponta a ponta
  reafirmavam o que a suíte de invariantes já afirma sobre a mesma tabela.
- **Injeção de defeito por módulo.** Vale uma vez, para validar o padrão —
  e já valeu. Repetir por módulo reprova o que já foi provado.
- **Agente de auditoria por módulo.** Só quando algo sai do padrão.

#### Quando o corte não vale

Qualquer coisa que fuja do padrão volta ao tratamento completo, com auditoria
dedicada e injeção de defeito: escrita sem sessão autenticada, dado vindo de
terceiro, superfície pública, ou cálculo cujo erro só apareceria no dinheiro
de alguém. Foi assim que o formulário público do módulo 3 ganhou suíte
própria — e foi lá que apareceu o achado que travou o deploy.

O julgamento é meu, e é declarado antes de começar o módulo, não depois.

### Como os módulos 3 a 9 são feitos (mudou depois do 2)

Os módulos 1 e 2 produziram ~114 asserções cada. No 1 isso se pagou: achamos
tabela aberta para a internet, chave-mestra válida até 2036 e três caminhos
de escalação de privilégio. No 2 foi rigor repetido — o mesmo padrão aplicado
a uma tabela — e levou mais de uma hora só na parte de banco.

Do módulo 3 em diante:

1. **Um agente por módulo faz schema e RLS juntos.** São acoplados: a RLS
   depende das colunas, e verificar coluna gerada ou restrição sem aplicar não
   verifica nada. Dois agentes sequenciais custavam uma rodada de ida e volta
   sem ganho.
2. **Os invariantes do padrão têm suíte única e parametrizada**, em
   `supabase/tests/pattern-invariants.sql` (`npm run test:pattern`). Ela roda
   sobre toda tabela de negócio de todo módulo e afirma: RLS ligada, anônimo
   sem privilégio, os quatro comandos com policy, `WITH CHECK` declarado,
   `tenant_id` not null, `unique (id, tenant_id)` para FK composta, índice
   começando por `tenant_id`, isolamento entre escritórios nos dois sentidos,
   colaborador afastado sem leitura, escrita presa ao menu certo, e a chave de
   menu sendo de fato lida. Módulo novo acrescenta **uma linha** em
   `pattern_tables` e ganha as 26 asserções.
3. **Teste próprio do módulo cobre só o que é específico dele** — coluna
   gerada, restrição de unicidade, superfície pública por token, regra de
   negócio. Curto, e sobre o que o padrão não alcança.

A suíte de invariantes foi validada por mutação: acesso de leitura para
anônimo derruba 2 casos, RLS desligada derruba 9, leitor ganhando permissão
de editar derruba 3. Suíte verde que não acusa defeito injetado não é suíte —
e este projeto já produziu cinco asserções vazias antes de adotar essa
checagem.

A auditoria (6) não é opcional antes do deploy: é a condição que
`.claude/skills/deploy/SKILL.md` impõe, e existe porque o deploy é o momento
em que o sistema passa a ser alcançável por quem não foi convidado. Achado
crítico ou alto em aberto trava o deploy até ser corrigido ou até o usuário
reconhecer o risco explicitamente.

O dado real do base44 é importado **no fim de tudo** (ver
`docs/SCHEMA-PLAN.md`) — as colunas `legacy_id` já nascem prontas para isso
desde a primeira migration.

O ambiente de deploy é Vercel (frontend) sobre o mesmo projeto Supabase
hospedado. Como não há ambiente de staging separado, **o que está no ar é o
mesmo banco que o desenvolvimento usa**. Enquanto o banco só tem o
escritório de teste, isso é aceitável. Deixa de ser no momento em que o dado
real do cliente entrar: aí é obrigatório separar produção de
desenvolvimento em dois projetos Supabase, e essa separação precisa
acontecer **antes** da importação, não depois.

### Os dez módulos

| # | Módulo | Entidades | Estado |
|---|---|---|---|
| 1 | **Fundação** | tenants, collaborators, menus, collaborator_permissions, access_requests | **no ar** |
| 2 | CRM | Client, ClientDetail | a fazer |
| 3 | Pipeline | Negociacao, ClientIntake (formulário público) | a fazer |
| 4 | Contratos | Contract | a fazer |
| 5 | Projetos | Project, Task (fluxo do projeto) | a fazer |
| 6 | Atividades | Atividade, MinhasAtividades, RelatorioProdutividade | a fazer |
| 7 | Financeiro | AccountReceivable, AccountPayable, FinancialCategory | a fazer |
| 8 | Fornecedores e Orçamento | Fornecedor, ChecklistOrcamento | a fazer |
| 9 | Mapa | PropriedadeMapa, MapaProjetos | a fazer |
| 10 | Dashboards | Dashboard, DashboardExecutivo, DashboardComercial | a fazer |
| 12 | Configurações | service_types (tipos de serviço do Pipeline) | em dev |

O módulo 12 não vem do original: nasceu de um pedido do escritório, e é onde
entra o que antes só mudava por migration. Hoje tem uma opção — os tipos de
serviço do Pipeline, que a 0084 tirou do enum e pôs numa tabela por escritório.
Outras devem vir, e a tela já é dividida em seções por isso.

Dashboards ficam por último de propósito: agregam dado de todos os módulos
anteriores, e construí-los antes significaria refazê-los a cada módulo novo.

### Fora da escada: a landing page do produto e a fila de leads

Os dez módulos acima são o backoffice, o que um escritório usa. A landing
page é outra coisa: é a página que VENDE o backoffice, e o dado dela é de quem
ainda não é cliente de ninguém. Ela não tem número na escada porque não compete
com nenhum módulo por ordem: podia ter sido feita antes do 1 ou depois do 10.

O que ela traz de novo para a arquitetura, e é o que importa registrar:

- **Uma tabela de negócio sem `tenant_id`.** `public.product_leads` guarda o
  e-mail deixado na página. Quem digitou não tem login e não tem escritório,
  então não existe `tenant_id` capaz de descrever a linha. O precedente já era
  da `0027` (`public_endpoint_hits`), com uma diferença que muda o desenho:
  aquela não guarda dado pessoal e por isso bastava não ter `GRANT`; esta
  guarda, e por isso tem policy de leitura.
- **Um papel acima do tenant.** `public.platform_admins` é quem FAZ o produto,
  e não quem usa um escritório. É o primeiro ator do sistema que existe fora de
  escritório, e fica deliberadamente fora da matriz de menus: não é permissão
  que um Diretor possa conceder na tela de Colaboradores, porque não é acesso
  dele para dar. Linha entra por migration ou pelo painel da Supabase.
  `public.is_platform_admin()` responde sobre quem pergunta e sobre mais
  ninguém, porque não recebe parâmetro.
- **A terceira porta pública, e a primeira sem credencial.**
  `capture-lead` é a terceira edge function com `verify_jwt = false`. As duas do
  módulo 3 têm o token do link; esta não tem nada, porque a página de venda é
  aberta. O que segura a porta é o limite de requisições contado no Postgres
  (`0027`, com teto próprio), `anon` sem `EXECUTE` em
  `public.capture_product_lead`, e a função de banco receber parâmetro nomeado
  em vez de `jsonb`.
- **`grant update` de COLUNA.** A policy de UPDATE de `product_leads` diz QUEM
  pode escrever; quais colunas é outro mecanismo, porque RLS não tem
  granularidade de coluna. O privilégio é `update (status, contacted_at,
  notes)`, e é o que impede a equipe do produto de reescrever o e-mail que a
  pessoa digitou. Primeiro uso disso no projeto.
- **Uma segunda entrada de build.** `lp/index.html` é servida em `/lp`, no mesmo
  projeto da Vercel, sem React e sem sessão. São públicos diferentes e os
  bundles não se encostam: quem abre a LP não baixa o React.
- **Uma tela sem item na barra lateral e sem menu na matriz.** `/Leads`. O
  padrão de "rota sem entrada na sidebar" já existia (`/RelatorioProdutividade`,
  `/Perfil`), mas por outro motivo: lá é discrição, aqui é que o acesso não cabe
  na matriz de permissão do escritório.

**É também o único lugar do projeto onde o fluxo do `CLAUDE.md` foi seguido ao
pé da letra.** Em todo o resto, `projeto-original/` ocupa o lugar de
`prototypes/` (ver "Desvios do padrão do CLAUDE.md"); a LP não tem original, e
por isso nasceu de um protótipo HTML em `prototypes/lp-hausone.html`, aprovado
antes de qualquer schema. A fidelidade a ele não é promessa: `tests/lp-fidelidade.mjs`
afirma zero pixel de diferença em três larguras.

## Ambiente de banco

**Sem Supabase local em Docker.** O desenvolvimento aponta direto para o
projeto Supabase hospedado. O token da CLI (`SUPABASE_ACCESS_TOKEN`) vem do
`direnv`, fora do repositório; a URL e a `anon key` do projeto ficam no
`.env`.

Consequências que precisam ser respeitadas:

- **`supabase db reset` não é usado.** Contra um projeto hospedado ele apaga
  o banco inteiro. Por isso não existe script `db:reset` no `package.json` —
  se um dia for necessário, é comando digitado à mão.
- **Migration aplicada é aplicada de verdade.** Não há ambiente descartável
  para errar.
- **Quem pode aplicar, e sob quais limites.** Um subagente pode rodar
  `supabase db push` das migrations que ele mesmo escreveu, e pode criar dado
  de teste. Não pode: `supabase db reset`, `DROP` de qualquer objeto criado
  por migration anterior, alterar dado do seed, nem `git push`. Escrita de
  teste roda dentro de transação com `ROLLBACK` — um agente já alterou a
  função de um colaborador do seed por testar sem transação, e a reversão
  manual funcionou por sorte, não por desenho.
  Aplicar no banco é decisão de quem orquestra, tomada por tarefa: quando o
  passo depende de verificar comportamento real (RLS, coluna gerada,
  restrição de unicidade), verificar sem aplicar não verifica nada.
- **Migration já aplicada não é editada.** Nem para corrigir comentário. O
  arquivo passa a divergir do que o banco recebeu, e a próxima máquina a
  aplicar do zero pega um schema diferente do que está em produção. Correção
  vira migration nova. Aconteceu uma vez na 0015 (só `COMMENT ON`, com o
  banco atualizado à mão para bater) — está registrado como dívida, não como
  precedente.
- **Os testes de isolamento de RLS rodam contra o banco real.** Para não
  deixar sujeira, cada teste roda dentro de uma transação com `ROLLBACK` no
  fim, e usa dados marcados como de teste. Isso vale enquanto o banco não
  tiver dado de produção; quando o dado real do base44 entrar, os testes
  passam a exigir um projeto separado de staging.
- **O Auth Hook que escreve o `tenant_id` no JWT precisa ser ligado no
  painel** (Authentication > Hooks). O `config.toml` sozinho só configura
  ambiente local, que aqui não existe. **Já está ligado**, apontando para
  `public.custom_access_token_hook`, e o caso 0.1 de
  `supabase/tests/rls-isolation.mjs` acusa se alguém desligar.
- **Tabela nova em `public` NÃO nasce fechada — nasce fechada só a partir da
  migration 0007.** O bootstrap do Supabase deixa um `ALTER DEFAULT PRIVILEGES`
  pendurado no papel `postgres` que concede `GRANT ALL` a `anon` e
  `authenticated` em toda tabela criada em `public`. As migrations 0002–0005
  caíram nessa: as sete tabelas da fundação ficaram legíveis e graváveis pela
  chave publicável até a 0007 revogar tudo e desarmar o default. Consequência
  para os próximos módulos: **`ENABLE ROW LEVEL SECURITY` sozinho não protege
  nada se o `GRANT` estiver aberto, e `GRANT` sozinho não protege nada se a RLS
  estiver desligada** — toda tabela nova precisa dos dois, escritos à mão ao
  lado da policy, e de um teste que prove com a chave publicável que a tabela
  não responde.

### Como se prova que dev tem tudo que prod tem, sem ler produção

Leitura direta do banco de produção está bloqueada pela camada de permissão do
Claude Code. A diferença entre os ambientes se responde pelo git (`main` é o que
está em produção) e, quando precisa de prova de schema, por um **banco de
referência descartável**. Feito em 27/10/2026, e a receita fica registrada
porque ela tem três pedras no caminho:

1. `git worktree add --detach <tmp> main`, e no worktree trocar `project_id` e
   deslocar as portas do `config.toml`. Assim o repositório principal não é
   tocado e nenhum container colide com outro projeto Supabase da máquina.
2. `supabase start` **não consegue** aplicar a migration 0052: o
   `comment on policy ... on storage.objects` exige ser dono da tabela, e o papel
   que a CLI usa não é. Então subir a base com a pasta de migrations vazia e
   aplicar os arquivos à mão, por `psql` dentro do container.
3. Aplicar **como `postgres`**, não como `supabase_admin`. O segundo é o
   superusuário da imagem e resolveria o erro acima, mas trocaria o dono de cada
   objeto criado e falsearia justamente os grants que se quer comparar. O certo
   é dar a `postgres` filiação em `supabase_storage_admin`, imitando o
   hospedado.

A comparação é de catálogo, não de `pg_dump`: uma consulta que lista tabela,
coluna, restrição, índice, função, policy, RLS, enum, gatilho, visão e grant,
rodada nos dois bancos, e `comm` nas duas saídas. Sai objeto por objeto, sem
ruído de ordem nem de dono. Ela **não** compara corpo de função, então mudança
de corpo (como a da 0115) precisa de conferência à parte, por `md5(prosrc)`.

Resultado da primeira execução: 111 migrations de main aplicadas do zero sem um
erro, e **zero objetos existindo só na referência**. Tudo que as migrations de
main constroem está em dev. A diferença era exatamente o módulo de leads
(0112 a 0115) e os grants abaixo.

**Dois achados, e o primeiro desmentiu a 0114.**

A tabela `supabase_migrations.schema_migrations` do banco de dev estava
**errada, não atrasada**: registrava topo `0092` enquanto os objetos de até
`0111` estavam todos aplicados. Consertada por insert das 19 linhas que
faltavam. Lição operacional: para saber se uma migration foi aplicada, conferir
o objeto que ela cria, extraindo o nome do próprio arquivo. Chutar o nome do
objeto produz falso negativo, e produziu.

Os privilégios padrão de `service_role` em `public` divergiam entre o hospedado
(`arwdDxtm`) e um banco reconstruído só pelas migrations (`Dxtm`, sem escrita de
dado). A causa não é desvio: o bootstrap hospedado concede tudo, a 0007
desarmou o default só para `anon` e `authenticated` e deixou `service_role`
intacto de propósito, e a imagem local da CLI tem outro bootstrap. A
consequência é concreta: num banco reconstruído, `scripts/criar-usuario.mjs`
falha, porque escreve em `tenant_users` e `collaborators` com a chave de
serviço. A **0117** escreve essa postura em migration (no-op medido nos
ambientes hospedados: 427 grants antes e depois).

Fica **aberto por decisão do usuário**: fechar `service_role` (manter `Dxtm` e
conceder tabela por tabela) é a postura mais restritiva e é a que o desenho da
0114 presumia, mas quebra os scripts de operador e muda o comportamento de
produção. E o default de **sequences**, onde `anon` e `authenticated` seguem com
`rwU` no hospedado: a 0007 fechou tabelas e não sequences. Hoje é inofensivo
porque não existe uma sequence em `public` (medido: zero), mas a primeira que
nascer nasce alcançável pela chave publicável.

## A restrição distingue dado importado de dado nascido aqui

Decisão do usuário na etapa de importação, implementada pelas migrations
**0061–0066**. O discriminador é `legacy_id`: toda tabela migrada tem
`legacy_id text` com o id da linha no base44, preenchido **só** pela importação.
Linha com `legacy_id` veio de lá; linha com `legacy_id` nulo nasceu nesta
aplicação.

Onde havia `check (X)`, passou a haver `check (X or legacy_id is not null)`.
Onde havia `NOT NULL` que a origem não tinha como preencher, o `NOT NULL` saiu e
a obrigatoriedade virou `check (<coluna> is not null or legacy_id is not null)`.
Onde havia unicidade que o base44 nunca teve, o índice único virou **parcial**
(`where legacy_id is null`) e um **trigger** fechou o caso que o índice parcial
não expressa (linha nova colidindo com linha importada).

Três propriedades, e é por elas que a forma é essa:

- **nada se perde na importação** — o base44 não guardava aquilo, e recusar a
  linha perderia também o fato que ele guardava;
- **o sistema não afrouxa** — tudo que a tela criar continua obrigado
  exatamente como antes, porque a tela nunca preenche `legacy_id`;
- **é auditável** — toda linha que usou a exceção sai numa consulta, e cada
  `COMMENT` de constraint diz qual é a exceção e que ela some quando `legacy_id`
  é nulo.

Isso é **diferente** de derrubar o check, que foi o que a `0060` fez em
`task_checklist_items`: lá a tela também não tinha como preencher a data, então
não havia regra a preservar. Aqui a tela tem.

**Limite conhecido, e ele é o preço:** a exceção acompanha a **linha**, não o
momento da importação. Uma parcela importada continua podendo ser editada pela
tela para "paga sem data", para sempre. Fechar isso pediria congelar o estado do
dia da importação em outra coluna — mais schema e mais caminho de erro do que a
regra vale. Onde a exceção larga demais seria perigosa, ela foi **estreitada**
em vez de generalizada: `accounts_receivable.value` aceita zero em linha
importada e continua recusando negativo em qualquer linha.

Toda suíte de schema afetada ganhou o par de casos que sustenta a regra: a linha
**com** `legacy_id` entra, e a mesma linha **sem** `legacy_id` continua sendo
recusada pelo mesmo check. É o segundo caso que impede a mudança de virar
afrouxamento geral.

## Desvios do padrão do CLAUDE.md

- **Sem etapa de protótipo HTML.** `projeto-original/` cumpre o papel de
  `prototypes/`. O gate de aprovação da etapa 2 do `/start-project` foi
  substituído pela decisão do usuário de usar o original como referência.
- **shadcn/ui + Radix entram no stack.** O original é construído sobre eles;
  reescrever 50 componentes de UI do zero quebraria a fidelidade visual sem
  ganho. Os tokens de tema (`--background`, `--primary`, `--sidebar-*`, …)
  são portados do `index.css` v3 para o `@theme` do Tailwind v4, mantendo os
  mesmos valores HSL. Divergência de cor/espaçamento em relação ao original
  é bug, não escolha.
- **Bibliotecas herdadas do original**, mantidas onde a tela depende delas:
  `recharts` (dashboards), `react-leaflet` + `@react-google-maps/api`
  (mapa), `@hello-pangea/dnd` (kanban do pipeline), `framer-motion`
  (transições de rota), `date-fns`, `jspdf` + `jspdf-autotable`
  (exportação), `react-hook-form` (formulários grandes), `sonner` (toasts).
- **Desnormalização do base44 não é portada.** O original guarda
  `client_id` + `client_name` lado a lado, sem FK, porque o base44 não tem
  join. No Postgres isso vira FK + join. Onde o valor precisa ser
  historicamente congelado (nome do cliente no contrato assinado), a cópia
  é mantida **de propósito** e documentada na migration.

## Autenticação e notificações — decisões do usuário

**Login por e-mail e senha.** O `projeto-original/` não tem tela de login: a
plataforma base44 autenticava antes de o app carregar, e o código só recebia
`base44.auth.me()`. A tela foi construída seguindo o padrão que o original já
usa nas telas de autenticação fora do shell (`SolicitarAcesso.jsx`,
`AcessoPendente.jsx`) — degradê slate, cartão `max-w-md`, bloco escuro com
ícone, botão `slate-900` de largura cheia. Não é design novo; é a mesma
linguagem aplicada a uma tela que faltava.

**Sem provedor de e-mail, por ora.** O original manda e-mail em três momentos
(solicitação de acesso registrada, acesso aprovado, convite de colaborador),
todos via `base44.integrations.Core.SendEmail`. Não há equivalente no
Supabase para e-mail transacional arbitrário, e a decisão foi seguir sem
provedor por enquanto. Consequências:

- A fila de solicitações continua funcionando: o pedido é registrado e
  aparece na tela de Controle de Acesso. O que não acontece é o aviso.
- Alguém precisa olhar a tela — ninguém é notificado.
- **A copy das telas que prometiam e-mail foi alterada**, com aprovação do
  usuário. É a única divergência deliberada de texto em relação ao original
  até aqui: uma tela que promete e-mail e não manda faz a pessoa esperar
  indefinidamente por algo que não vem.
- Quando um provedor for escolhido (Resend ou SMTP do escritório), a copy
  original volta junto com o envio.

## Como se cadastra um escritório novo

Por comando, não por tela:

```
npm run create-tenant -- \
  --name "Ateliê Norte" \
  --slug atelie-norte \
  --director-name "Fulano de Tal" \
  --director-email fulano@atelienorte.com.br \
  [--director-area projects] \
  [--email-domain atelienorte.com.br]
```

Ele cria, em uma execução: o tenant, o usuário de login do primeiro Diretor
(senha gerada), o colaborador, o vínculo em `tenant_users` e as 16 linhas de
permissão. A senha vai para `scripts/credenciais-<slug>.local` (modo 0600,
ignorado pelo git por `*.local`) e nunca para o terminal — é entregue por canal
seguro, mesmo caminho já usado nas 15 contas do escritório real. Ao terminar, o
comando prova com **login real** (chave publicável, não a de serviço) que o
Diretor novo entra, vê o escritório dele e só ele, vê zero linha dos outros, e
que um usuário de outro escritório vê zero do novo.

A quarta asserção usa uma conta de **escritório de teste**, cuja senha está em
`supabase/seed/credenciais*.local` e é legitimamente nossa. Ela não personifica
pessoa de verdade: minerar sessão de um Diretor real pela admin API (magic link)
seria tecnicamente possível e deixaria um evento de login no nome dessa pessoa,
para sempre, num Auth com dado de cliente. Se o banco não tiver escritório de
teste, a asserção 4 é **pulada e anunciada** num bloco "conferência incompleta",
com o motivo — asserção pulada e anunciada é honesta; asserção que passa por
cima de uma pessoa real, não. Falha sai com código 1; pulada sai com 0.

**Por que comando e não tela.** Criar tenant é a operação mais privilegiada de
um sistema multitenant: quem a faz nasce fora de todo escritório, antes de
existir a fronteira que a RLS aplica. Uma tela exigiria um papel acima de
Diretor, uma rota alcançável pela internet e uma policy que escreve em
`tenants` — três superfícies novas no produto para uma operação que acontece
uma vez por cliente. A escolha do usuário foi não acrescentar nenhuma: quem
cadastra escritório é quem tem a chave de serviço.

**Por que o primeiro Diretor nasce ativo.** O fluxo normal de entrada passa por
`access_requests` e exige que um **Diretor** aprove (migration 0013). Um
escritório recém-criado não tem Diretor nenhum: ninguém poderia aprovar
ninguém, e ele nasceria permanentemente inacessível. Por isso este primeiro
Diretor é criado já `active` e já vinculado, sem passar por `access_requests`.
É a única exceção ao fluxo de aprovação no sistema inteiro, ela acontece fora
do produto, e é ela que justifica o comando existir. Do segundo colaborador em
diante o caminho é o normal, pela tela de Controle de Acesso.

**Permissões do Diretor: gravadas, mas não é delas que o acesso depende.**
`can_edit_menu` (0019) e `can_view_menu` (0059) devolvem `true` para Diretor
`active` do tenant do JWT sem consultar a matriz, e a barra lateral também não
consulta (`src/features/auth/navigation.ts` devolve o menu inteiro quando
`role === 'director'`). As 16 linhas existem por causa da tela: o
`PermissoesManager` monta a matriz de `MENUS_SISTEMA` e cai para `false` onde
não há linha, então um Diretor sem elas apareceria no Controle de Acesso com as
16 caixas desmarcadas — a tela dizendo "não acessa nada" sobre quem acessa
tudo. É a mesma escolha do seed do módulo 1.

**Domínio de e-mail é opcional, e domínio público é recusado.** A unicidade de
`tenant_email_domains.domain` é **global** (migration 0002): cadastrar
`gmail.com` rotearia qualquer usuário de Gmail do mundo para aquele escritório
e impediria qualquer outro tenant de reivindicar o domínio, para sempre. É o
motivo pelo qual o escritório Fernando Costa está fora dessa tabela. O comando
carrega uma lista de domínios públicos conhecidos e recusa; a lista é um piso e
não um teto, por isso o domínio também aparece na confirmação digitada.

**Este é o único script do projeto sem a trava de escritório de teste**, e é
deliberado. Os dez seeds de `supabase/seed/` abortam ao encontrar qualquer
tenant fora de `supabase/seed/tenants.mjs`, porque seed reescreve dado e não
pode rodar perto de dado de cliente. Este comando é o contrário: ele existe
justamente para rodar contra o banco de produção, que é onde escritório novo
nasce. Herdar a trava seria herdá-la ao contrário. O que a substitui:

- confirmação digitada antes da primeira escrita — o operador precisa digitar o
  slug por extenso, com a URL do projeto na tela (`--sim-criar-escritorio-de-verdade`
  pula, e o nome é longo de propósito). É fácil ter o `.env` do banco errado; é
  difícil digitar o slug de um escritório que não se pretendia criar;
- recusa se o slug já existir, dizendo o que achou — nunca sobrescreve;
- recusa se o e-mail do Diretor já tiver conta no Auth (e-mail é global; reusar
  poria alguém de outro escritório dentro deste em silêncio);
- **nenhum `delete` fora do desfazer do próprio erro** — diferente dos seeds,
  este script só cria;
- **diário em disco e desfazer automático, inclusive por interrupção** (abaixo).

**O diário, e o pior estado que este comando poderia produzir.** Não é erro — é
morte súbita no meio. Ctrl-C, queda de rede ou `kill` entre criar o tenant e
criar o Diretor deixa um escritório que ninguém acessa (entrar exige aprovação
de um Diretor, e não há nenhum) e que **trava os dez seeds para sempre** (a
trava conta tenants, não Diretores), sem nada em lugar nenhum explicando por
quê. Por isso, antes de cada escrita o estado vai para
`scripts/create-tenant-<slug>.journal.local` (0600, gravado por arquivo
temporário + `rename`, que é atômico). Daí decorrem três coisas:

1. `SIGINT`/`SIGTERM` disparam o mesmo desfazer do erro tratado, e o fluxo de
   criação **para** — sem isso, criação e limpeza correm juntas e o que for
   gravado depois do apagamento sobrevive;
2. o desfazer **pergunta ao banco** o que existe (por slug e por e-mail) em vez
   de confiar numa lista em memória. Uma lista não enxerga a escrita que já
   saiu pela rede e ainda não voltou: foi assim que um `SIGTERM` anunciou "nada
   ficou pela metade" deixando um usuário de Auth vivo. O handler também espera
   a escrita em voo terminar antes de reconciliar;
3. a execução **seguinte** lê os diários pendentes, confere no banco o que de
   fato ficou, mostra inclusive quantos Diretores o tenant tem, e oferece
   limpar antes de seguir — em vez de a pessoa descobrir pelo seed abortando
   semanas depois. Com `--sim-criar-escritorio-de-verdade` ele **aborta** em vez
   de apagar sozinho.

O que o diário **não** cobre, e fica na mão: ele é um arquivo local, então uma
execução seguinte em outra máquina não vê pendência nenhuma; `kill -9` durante
o próprio `rename`, ou perda de energia antes de o filesystem gravar de fato
(não há `fsync`). Nesses casos a limpeza é apagar o tenant pelo slug (que
cascateia) e o usuário do Auth pelo e-mail, no painel.

A conferência **não** desfaz o escritório se falhar: ele foi criado e existe, e
apagar dado por causa de uma sonda que pode ter falhado sozinha é pior do que
avisar. O comando sai com código 1, grita, e imprime como limpar à mão.

**O que o comando não cumpre sozinho:** ele cria **um** Diretor, que é o mínimo
para destravar o ovo e a galinha. "Garantir mais de um Diretor" continua sendo
item obrigatório desta doc — com um só, o escritório fica sem quem administre no
primeiro afastamento. O comando avisa isso no fim; o segundo Diretor entra pela
tela de Controle de Acesso.

## Assinatura self-service pela LP — decisões do usuário (26/11/2026)

A LP deixa de ser só captação: qualquer pessoa assina, paga no Stripe e recebe
o escritório com o primeiro Diretor. Isso **revê** a decisão acima de que
escritório só nasce por comando, sem desfazer o motivo dela: continua sem
existir tela que crie tenant. Quem cria é uma edge function disparada pelo
webhook do Stripe, com a assinatura digital conferida, e só com pagamento (ou
teste com cartão) confirmado. O comando `create-tenant` continua para casos
especiais, e a lógica dele é a base da função.

Negócio:

- **Três planos por faixa de usuários** (sugestão inicial: Essencial até 5,
  Profissional até 15, Escritório sem limite). Preços e limites moram no
  Stripe e numa tabela de planos, não no código. **Os planos diferem só no
  número de usuários**: todos os módulos em todos os planos.
- **O limite conta todo colaborador em atividade**, com ou sem login. Quem
  assina é o gestor; contar só quem tem login deixaria todo escritório no
  plano básico. A trava fica no cadastro de colaborador, na aprovação de
  acesso e na volta de Férias/Afastado para Ativo.
- **Mensal e anual**, anual com desconto equivalente a dois meses.
- **Teste grátis de 14 dias com cartão** cadastrado no início; primeira
  cobrança no 15º dia.
- **Pagamento falhou: 7 dias de tolerância**, com aviso no sistema; depois o
  escritório é suspenso até regularizar.
- **Nota fiscal por emissor automático** (NFS-e) ligado ao pagamento
  confirmado. Pode entrar numa segunda fase; até lá, emissão manual.
- **Termos de uso, privacidade e contrato de dados (LGPD):** rascunho escrito
  a partir do que o sistema faz, revisão de advogado antes de produção.
- **Escritório Fernando Costa: cortesia**, sem assinatura no Stripe e fora da
  suspensão; pode virar assinatura paga depois.
- **Assinatura cancelada: dados guardados por 90 dias**, depois apagados. O
  prazo vai escrito nos termos.

Técnico (recomendação aceita como ponto de partida):

- Escritório nasce no **webhook do Stripe**, idempotente pelo id do evento.
- **Provedor de e-mail (Resend)** passa a ser obrigatório: o Diretor novo
  recebe o link para criar a senha, e recuperação de senha passa a existir.
  Revê a decisão "sem provedor de e-mail, por ora".
- **Suspensão pelo claim do JWT:** escritório suspenso deixa de receber o
  `tenant_id` no token, e toda a RLS existente nega sozinha. Nenhuma policy
  muda.
- **Limite de usuários conferido no servidor** ao cadastrar colaborador.
- Dev usa o **modo de teste** do Stripe; prod, o modo real. Webhook e chaves
  por ambiente.

### As edge functions da assinatura (26/11/2026)

`start-subscription` (pública) grava a intenção e abre o Checkout;
`stripe-webhook` (pública, assinatura do Stripe conferida) cria o escritório e
espelha a assinatura; `billing-portal` (só Diretor) abre o portal;
`resend-setup-link` (pública) reenvia o link de criar senha. O cabeçalho de
cada uma tem o desenho completo. Decisões que valem registrar aqui:

- **E-mail que já tem conta é recusado em `start-subscription`, e a recusa
  revela que a conta existe** (409 `email_unavailable`, "Se você já tem conta
  no HausOne, entre pelo login"). Resposta neutra não é possível: o caminho
  normal devolve a URL do Checkout, e o recusado não pode. Aceito porque o
  cadastro aberto do Auth já responde a mesma pergunta, a frase não diz
  escritório nem papel, e o limite (8 por 10 min por origem) encarece
  varredura. Quando o Resend existir: responder sempre igual e avisar por
  e-mail.
- **Webhook sem SDK do Stripe**: HMAC-SHA256 manual com tolerância de 5 min,
  e chamadas REST form-encoded (`_shared/stripe.ts`). Nenhuma dependência nova.
  O estado da assinatura é sempre relido da API, nunca tirado do evento.
- **O escritório nasce pelos mesmos passos do `create-tenant`**, reescritos em
  `_shared/provision-tenant.ts` com desfazer pelo banco (tenant por id, usuário
  do Auth por e-mail). O script não foi tocado; quem muda um muda o outro.
- **O link de criar senha sai pelo Supabase Auth** (`resetPasswordForEmail`,
  redirect `<APP_URL>/criar-senha`) depois de o escritório existir. Falha de
  envio não desfaz nada: o evento fica `processed` com `setup_email_failed` no
  `error`. Enquanto o SMTP próprio não existir, o envio falha ou não chega.
  Reenviar: "Mandar o link de novo" (`resend-setup-link`) com o e-mail do
  Diretor, inclusive chamada manual à função.
- **Reenvio só para quem ainda não escolheu a senha**: Diretor nascido por
  assinatura com `user_metadata.senha_provisoria = true` (0139/0140). O hash de
  senha não serve de critério: o Auth grava um mesmo para conta criada sem
  senha (medido). Resposta sempre igual e envio depois da resposta.
- **Contrato com o frontend**: `success_url` =
  `<APP_URL>/assinatura/confirmada?session_id=...`; `cancel_url` =
  `<APP_URL>/lp/assinar/?plano=<chave>&ciclo=<mensal|anual>&checkout=cancelado`;
  `return_url` do portal = `<APP_URL>/Settings?section=subscription`.

## Segurança — estado e decisões

Auditoria do módulo 1 rodada antes do primeiro deploy. Resumo do que foi
fechado e do que segue aberto por decisão.

### Fechado

**Tabelas abertas para a internet.** As tabelas criadas pelas migrations
0002–0005 receberam privilégio total para `anon` e `authenticated` sem que
nenhuma migration pedisse: o bootstrap do Supabase deixa um
`alter default privileges ... grant all on tables to anon, authenticated`
pendurado no papel `postgres`, e migration roda como `postgres`. Leitura,
escrita e `DELETE` funcionavam com a chave publicável — a que vai no
navegador. A 0007 revoga e desarma o default. **Regra que fica: RLS sem
`GRANT` dá "permission denied"; `GRANT` sem RLS entrega a tabela. Precisa
dos dois, escritos à mão, em toda tabela nova.**

**Chaves de API legadas.** O projeto nascia com o formato antigo ativo ao
lado do novo, e a `service_role` legada era uma chave-mestra válida **até
2036**, sem rotação possível. Desligadas no módulo 1. O `.env` usa a chave
`sb_secret_`.

**Chave de ASSINATURA HS256 legada.** Fechada só no módulo 8, e por meses
esta seção afirmou que estava — o parágrafo acima falava de "chaves JWT
legadas" no plural e dava as duas coisas por resolvidas. Eram duas coisas
diferentes: desligar as chaves de **API** não mexe na chave de **assinatura
de JWT**.

A HS256 ficou com status `previously_used`. Chave nesse estado **continua
validando token** — e HS256 é simétrica, então o segredo que verifica é o
mesmo que assina. A auditoria do módulo 8 forjou um token com `tenant_id`
escolhido a mão, assinado com o segredo real do projeto, e leu dado vivo:
checklists, valores aprovados, comissões, fornecedores. Toda a RLS e toda
policy de storage ficavam de fora do caminho.

Revogada em 2026-08-04, com autorização explícita do usuário. Provado nos
dois lados depois da revogação: token forjado com o segredo real recebe
`401 "No suitable key was found to decode the JWT"`, e login legítimo (ES256)
lê o mesmo caminho com `200`. A revogação não derrubou sessão — as duas
chaves nasceram juntas em 2026-07-29 e a ES256 já era a `in_use`, então não
havia token HS256 legítimo em circulação.

**Por que 572 asserções não pegaram isso:** nenhuma tentava assinar nada.
Era o ponto cego que esta mesma doc registrava desde o módulo 1 — e ele
deixou de ser teórico exatamente aqui.

**Escalação de privilégio na própria linha.** Policy não fecha isso: o
`WITH CHECK` não enxerga o estado anterior da linha. Um gestor podia trocar a
própria `role`, criar linha já vinculada ao próprio `user_id`, ou soltar o
próprio `user_id` e colá-lo na linha de um Diretor. Fechado por trigger que
compara antes e depois.

**Gestão de equipe restrita a Diretor.** A matriz do `SCHEMA-PLAN.md` dizia
"Diretor e Administrativo" — erro de leitura do original, onde `admin` é
papel de plataforma do base44 e não o `Administrativo` do escritório.

### "Acessar como" em produção: reauditoria de 27/10/2026

A auditoria original da feature rodou com o escopo escrito "deploy só em dev", e
as conclusões dela sobre as travas de ambiente estavam vazias: as migrations
0109 e 0110 estão em `main`, a função está publicada em produção e
`VITE_IMPERSONATION` está no ambiente Production da Vercel. A feature está no ar
em hausone.com.br, com cliente real, **por decisão do usuário**. Perguntado
entre desligar e corrigir, ele escolheu manter ligado e corrigir.

Os textos que afirmavam o contrário foram corrigidos onde era possível
(`config.toml`, `src/lib/env.ts`, o diálogo que o cliente abre, o comentário em
`Collaborators.tsx`) e, onde não era, registrados em migration nova: o cabeçalho
da 0109 continua dizendo "SO NO AMBIENTE DE DESENVOLVIMENTO", porque migration
aplicada não se edita, e a 0118 carrega a correção.

**Quatro achados críticos, os quatro fechados:**

1. **O e-mail decidia quem entra, a linha decidia quem autoriza.** A credencial
   saía de `collaborators.email`, que é contato interno e o Diretor edita na tela
   Equipe (`has_column_privilege('authenticated', ..., 'email', 'UPDATE')` é
   `true`, com a policy `collaborators_update_director`, e a unicidade é por
   tenant). Um Diretor punha ali o endereço de uma conta de outro escritório, ou
   de um platform admin, e recebia a sessão dela; a trilha registrava o
   colaborador original. Fechado na **0118**: o e-mail vem de `auth.users` pelo
   `user_id` do alvo, e a edge function ainda compara `link.user.id` com o
   `target_user_id` autorizado.
2. **Diretor assumia Diretor**, e o encadeamento só estava barrado no navegador.
   Fechado na 0118, recusando alvo `role = 'director'`: como só Diretor é ator,
   não existe segunda volta. O caso de teste 2.9, que afirmava o contrário, foi
   invertido.
3. **A chave de volta sobrevivia ao logout**, com o token do Diretor dentro, e a
   faixa aparecia para quem logasse depois naquele navegador. Fechado dando dono
   à chave (`alvoUserId`), exigindo esse dono para desenhar a faixa e para
   voltar, e apagando a chave no `useSignOut`.
4. **Senha trocada antes da recusa**, em `create-collaborator-login` (achado fora
   do escopo pedido, mesma família). Fechado na **0119**, extraindo as
   validações para `check_collaborator_login_link`, que só lê.

A emissão também ganhou teto (10 por 5 minutos, por usuário e não por IP), que
não existia.

**O que continua aberto, e o usuário escolheu conviver:**

- **A sessão assumida não expira e não há como encerrar pelo sistema.** O único
  encerramento é o clique opcional na faixa. `[auth.sessions]` está comentado no
  `config.toml` (sem `timebox`, sem `inactivity_timeout`) e
  `impersonation_events` não tem `ended_at`, então a trilha não responde "até
  quando valeu".
- **De dentro da sessão assumida dá para criar via de acesso permanente:** trocar
  a senha e provavelmente o e-mail do alvo. `secure_password_change` exige ter
  entrado recentemente, e a sessão assumida acabou de nascer. Falta medir em dev:
  se `updateUser({ password })` passa sem nonce, e se `generateLink` para e-mail
  inexistente cria conta. Agravante: o projeto não tem provedor de e-mail, então
  o alvo não é avisado de nada.
- **A trilha existe no banco e não existe no produto.** Nenhum arquivo em `src/`
  lê `impersonation_events`. O Diretor, que a policy elegeu como auditor, não tem
  tela por onde abrir. Ela é à prova de apagamento por quem está impersonando
  (sem policy de escrita, e a chave de serviço não vive no navegador), mas não
  registra IP, nem agente, nem marca as linhas escritas: correlacionar "quem fez
  esta escrita" é a olho, por horário.
- **Sobrou uma trava de servidor**, `IMPERSONATION_ENABLED`, global, sem escopo
  por escritório, prazo, motivo ou aprovação. É o único botão de desligar.
- **A parede da senha provisória** é dispensada quando a chave de impersonação
  existe no `localStorage` (`AppLayout`), e a chave é item de navegador.

Nada disso tem leitura de produção por trás: leitura direta do banco de produção
está bloqueada pela camada de permissão, e a análise foi por código e por git.
Quatro perguntas só a produção responderia, e estão registradas como pendentes:
se `IMPERSONATION_ENABLED` está realmente setado lá, quais os valores reais do
painel de Auth, se existe linha de `collaborators` com `email` divergindo do
`auth.users` apontado pelo `user_id`, e quantas linhas `impersonation_events`
existem sobre o cliente real.

### Aberto por decisão do usuário

**Cadastro aberto (`disable_signup: false`).** Qualquer pessoa cria conta no
projeto. Hoje não enxerga nada — sem vínculo em `tenant_users` não há claim,
e sem claim a RLS não devolve linha (provado em teste). Mantido enquanto o
fluxo de criação de usuário não for definido.

Risco que aparece com o domínio real, e que precisa ser resolvido **antes**
da importação: `register-access-request` vincula automaticamente quem entra
com um e-mail que já está em `collaborators`. Se essa linha estiver `active`,
a pessoa entra **sem passar por aprovação de Diretor**. Hoje é teórico
porque o domínio de teste é fictício e o Supabase recusa cadastro em domínio
inexistente. Com o domínio do escritório, deixa de ser.

**Financeiro é legível por qualquer colaborador ativo do escritório.** Achado
médio da auditoria do módulo 7, e o usuário decidiu manter — "faça da forma que
está no original". É de fato o original: as entidades do base44 não declaram
restrição de leitura, e nem `AccountsReceivable.jsx` nem `AccountsPayable.jsx`
checam permissão em lugar nenhum. A permissão de menu só **esconde** o item da
barra lateral; ela não guarda a rota, e `redirectTargetFor` só redireciona papel
individual (arquiteto, estagiário).

Provado com login real: o coordenador Rafael, com `receivables can_view = false`,
leu as 28 parcelas e a soma de R$ 693.000. "Exportar PDF" também não é gated —
quem abre a tela exporta a carteira.

Se um dia o escritório quiser financeiro só para Diretor, Administrativo e
Financeiro, o lugar do recorte é a policy de SELECT (migration 0042, comentário
corrigido pela 0047), não a tela.

**Uma requisição pode gerar até 32.767 linhas de dinheiro.** Achado médio da
auditoria do módulo 7, mantido por decisão do usuário — "deixar como o original".
Nem `installment_count` nem `recurrence_count` têm teto de negócio: o limite é o
do `smallint`. O `max="24"` do formulário original é atributo de navegador, não
regra. Provado no banco: 32.767 parcelas geradas, último vencimento em 4757, 4,1
segundos.

O caminho da recorrência é herdado literalmente
(`projeto-original/src/pages/AccountsPayable.jsx:171` faz `count || 120`).
Agrava, e não estava no original: não há exclusão em lote de recebível na tela, e
o contrato não pode mais ser apagado enquanto tiver parcelas (FK sem cascade, por
decisão consciente — apagar contrato não apaga dinheiro em silêncio). Desfazer um
dedo errado é linha a linha.

**Orçamento e PDF de aprovação são legíveis por qualquer colaborador ativo.**
Achado médio da auditoria do módulo 8. Mesma classe da leitura larga já
aceita no módulo 7, e coerente com a decisão do usuário lá ("faça da forma
que está no original") — no base44 não há checagem de permissão em tela
nenhuma, e o arquivo é URL **pública**. A nossa versão é estritamente mais
apertada: bucket privado, isolado por tenant, URL assinada com 5 min.

O que fica largo é a leitura: arquiteto e estagiário leem valores, comissões
por fornecedor, e **baixam o PDF de aprovação de compra do cliente** — o
documento mais sensível do módulo. Provado com login real da arquiteta
Camila, com `client_budget` e `suppliers` em `can_view = false` nos dois.
Escrita continua presa a `can_edit` (coordenador e administrativo barrados,
provado).

Se o escritório quiser restringir, o recorte é em dois lugares que precisam
concordar: a policy de SELECT das tabelas (0050/0054) **e** a policy de
SELECT do bucket (0052). Mexer só numa das duas cria uma tela que lista o
anexo e não abre, ou o contrário.

**Arquivo órfão no Storage.** Pendência declarada na migration 0052, com o
tamanho medido na auditoria do módulo 8. Storage não tem FK: apagar item,
cotação ou checklist não apaga o objeto. Os hooks varrem os caminhos antes do
DELETE, mas é best-effort — e `remove()` sem permissão **falha em silêncio**
(devolve sucesso com zero apagados). Órfão custa armazenamento e continua
alcançável por caminho dentro do próprio escritório; **não** atravessa tenant
(provado). Fechar de verdade pede faxina que compare bucket com banco.

**Onde o cliente mora é legível por qualquer colaborador ativo.** Achado médio
da auditoria do módulo 9, e a terceira vez que esta decisão aparece — mesma
classe já aceita no financeiro (módulo 7) e no orçamento (módulo 8), e coerente
com a instrução do usuário de ser fiel ao original, que não checa permissão em
tela nenhuma.

O que muda de grau aqui é o dado: coordenada com precisão de cerca de 11 cm,
endereço formatado, loteamento, quadra e lote. Provado com login real da
arquiteta Camila, com `map can_view = false`: leu os 12 pinos e as 30 tags. A
permissão de menu só esconde o item da barra lateral, e `/MapaProjetos` não
está na lista de redirecionamento de papel individual.

Se o escritório quiser apertar, o lugar é a policy de SELECT da migration 0058,
por `auth_collaborator_role()`.

**O diário do projeto é legível por qualquer colaborador ativo.** Quarta vez que
esta decisão aparece — mesma classe já aceita no financeiro (módulo 7), no
orçamento (módulo 8) e no mapa (módulo 9), e coerente com o original, que não
checa permissão de leitura em tela nenhuma: a gaveta do diário carrega a linha do
tempo inteira para quem abre o cartão, e o que some para quem não é Diretor ou
Coordenador são só os botões de escrever.

O que muda de grau aqui é o dado, e ele é novo neste banco: **anotação marcada
como interna** (`visibility = 'internal'`, que recorta o relatório para o cliente
e não o acesso de quem trabalha aqui) e **foto de obra da residência do cliente**,
no bucket `project-diary-files`. Isso pesa sobre o item aberto mais grave desta
doc — produção e desenvolvimento no mesmo projeto Supabase.

Se o escritório quiser apertar, o recorte é em dois lugares que precisam
concordar: as policies de SELECT das cinco tabelas (migration 0070) **e** a
policy de SELECT do bucket (0071). Mexer só numa das duas cria uma tela que lista
o anexo e não abre, ou o contrário.

**No diário, escrever e apagar são regras diferentes.** A regra de escrita já
mudou três vezes, sempre a pedido do escritório:

1. **0070, cargo.** Diretor ou Coordenador, porte literal das telas do base44,
   que perguntam a **função** e não consultam `PermissoesUsuario` em lugar
   nenhum.
2. **0107, permissão de menu.** `can_edit_menu('project_flow')`, o menu de onde
   a gaveta do diário é aberta ("todos os usuários podem ter acesso ao diário do
   projeto, desde que tenham acesso ao módulo que aparece isso"). O diário entrou
   no padrão do resto do sistema.
3. **0123, vínculo.** Qualquer colaborador com status `active` escreve ("o que
   nós queremos é que todos os colaboradores possam ter acesso a registrar visita
   à obra"), e **apagar** passou para `can_delete_project_diary()`, que é a regra
   da 0107 inteira, agora só para o DELETE. A separação existe porque
   `can_edit_menu('project_flow')` não governa só o diário: ela governa também
   criar, editar e apagar tarefa do quadro, então conceder esse menu ao
   financeiro só para ele registrar uma visita daria junto o poder de apagar
   tarefa.

São duas funções, e as 18 policies do módulo se dividem entre elas:
`is_project_diary_writer()` nas 12 de INSERT e UPDATE (as cinco tabelas mais o
bucket), `can_delete_project_diary()` nas 6 de DELETE. O isolamento das cinco
tabelas e a separação entre as duas funções têm suíte própria desde a 0123:
`supabase/tests/diario-rls.sql` (`npm run test:rls:diario`).

A consequência técnica é obrigatória e está na mesma migration: os eventos
automáticos nascem dentro do arraste de cartão de um **Arquiteto**, e os sete
Arquitetos do escritório real têm `can_edit_menu('project_flow')`. Por isso a
gravação automática é `public.record_project_diary_event`, `security definer`,
que confere **a permissão do fluxo** por dentro — mesmo desenho de
`generate_contract_installments` (0044) e `mark_negotiation_won` (0067). Sem ela,
o diário perderia em silêncio as ações mais frequentes do Fluxo do Projeto.

**Painel: o rótulo diz de quem é o número.** Achado alto da auditoria do módulo
10, corrigido antes do deploy. Duas coisas empilhadas:

1. **`can_view` em `activities` não concedia nada.** A policy da 0038 só honrava
   `can_edit_menu`, e a própria migration assumiu por escrito que Administrativo
   receberia `can_edit` no seed — o seed dá `can_view` apenas. Resultado: o menu
   "Atividades" aparecia para o Administrativo e a lista vinha vazia. Corrigido
   pela **0059**, que faz `can_view` conceder leitura ampla, como no original
   (lá `pode_visualizar` mostra o menu e `Atividade.list()` devolve tudo — não
   existe leitura parcial). A escrita não mudou.

   Por que 650 asserções não pegaram: o caso C5 da suíte de padrão ("quem tem
   apenas can_view LÊ") usava fixture no nome do próprio leitor, então passava
   pelo ramo do responsável e não afirmava nada sobre `can_view`. A fixture foi
   corrigida e a asserção provada com dente — com a policy velha, ela falha.

2. **Os cartões de atividade do Painel Executivo mostravam a carga de quem
   olhava, com rótulo de escritório.** Depois da 0059 sobra o caso de quem não
   tem nenhuma permissão no menu — no seed, o Financeiro, para quem o Executivo
   é o único painel liberado. "Atrasadas: 0" ficava indistinguível de
   "escritório em dia".

   O original não tem resposta para isso (lá todos liam tudo, e o rótulo nunca
   mentia), então valeu a instrução do usuário de resolver da melhor forma: o
   rótulo passa a dizer o escopo ("Minhas atividades atrasadas") quando a
   leitura é pessoal, e fica idêntico ao original quando é ampla. Nenhum número
   muda, nada é escondido, nenhuma trava nova.

### Ponto cego dos testes — fechado no módulo 8

Ficou aberto do módulo 1 ao 7, escrito aqui o tempo todo: as suítes provavam
que a RLS segura **token legítimo**, e nenhuma exercitava token forjado.
Passavam 100% enquanto o sistema era falsificável. Não era asserção vazia —
era escopo faltando.

Deixou de ser teórico na auditoria do módulo 8 (ver "Chave de ASSINATURA
HS256 legada", acima). Fechado por `supabase/tests/forged-token.mjs`
(`npm run test:forged`, 9 casos):

- nenhuma chave HS256 fora de `revoked`, e existe chave assimétrica `in_use`
- token HS256 assinado com o **segredo real do projeto** é recusado em quatro
  tabelas de módulos diferentes
- token `alg:none` é recusado
- **controle positivo**: login legítimo lê o mesmo caminho e devolve `200`

Duas decisões de desenho que o arquivo carrega, e que valem para qualquer
teste de segurança futuro deste projeto:

1. **O segredo é o real, buscado na Management API.** Forjar com segredo
   adivinhado não prova nada — o `401` viria da assinatura errada, não da
   chave estar revogada, e o teste passaria para sempre mesmo com a chave
   religada. Este projeto já escreveu uma asserção vazia exatamente assim.
2. **Sem o segredo, o teste ABORTA em vez de pular.** Teste de segurança que
   se cala quando não consegue verificar vira um "passou" no relatório, que é
   pior que teste nenhum.

### Módulo 2 (CRM) — auditoria e o que ficou registrado

Auditoria focada, sem achado crítico ou alto. Os invariantes do padrão não
foram reauditados: têm suíte automatizada validada por mutação.

Fechado nesta rodada:

- **Cache do navegador atravessava troca de usuário.** `queryClient.clear()`
  só rodava no botão Sair. Sessão que termina por token expirado emite
  `SIGNED_OUT` sem passar por mutation, e o cache ficava de pé — outro
  colaborador logando na mesma aba dentro de 5 minutos recebia os dados do
  anterior enquanto o refetch corria. Não atravessa RLS; atravessa memória.
  Hoje o dano seria intra-escritório; com o segundo escritório seria dado
  pessoal cruzando tenant sem nenhuma falha de policy.
- **A listagem lia o cadastro inteiro.** `select('*')` mandava CPF, data de
  nascimento, endereços e observações de todos os clientes para qualquer
  colaborador ativo — inclusive para quem o redirecionamento de rota manda
  para fora do CRM, porque a API não redireciona ninguém. A listagem passou a
  pedir as oito colunas que exibe; editar busca o cadastro no clique.
- **`*` não era escapado na busca.** O PostgREST traduz `*` em `%` nos
  operadores `like`/`ilike`, então digitar `*` listava o escritório inteiro.
- **Mensagem crua do Postgres aparecia na tela de erro**, descrevendo schema.
  Passou a mostrar o código; a mensagem vai para o console.
- **Trava do seed filtrava no cliente**, dependendo de a lista de tenants vir
  inteira. Passou a perguntar ao banco.
- **"Diretor afastado não escreve" existia só em comentário.** Agora tem
  quatro casos de teste, incluindo Diretor de férias e a recusa da própria
  policy.

Aberto e registrado como decisão:

- **O termo de busca viaja na query string**, e o campo pede explicitamente
  CPF/CNPJ. Isso põe documento de cliente nos logs de request do projeto
  Supabase, com a retenção dele. Não é exposto a usuário — é log de quem
  administra o projeto. Com dado real isso é assunto de proteção de dados
  pessoais, não de RLS. A saída é mover a busca para RPC via POST; fica
  registrado como pendência da etapa de importação, não do módulo.
- **Leitura de cliente é larga**: qualquer colaborador ativo lê nome, CPF,
  telefone, e-mail, data de nascimento e os dois endereços de todos os
  clientes. É o recorte aprovado e é o que o original faz. O caso 6.C2 de
  `crm-rls.sql` é o que vai acusar se alguém apertar isso um dia.

### Módulo de LP: auditoria e o que ficou registrado

Auditoria rodada antes do deploy, com escopo no módulo inteiro: banco, porta
pública, página e painel. Dois achados altos, zero críticos. O desenho de banco
passou sem achado: não há caminho de vazamento da fila, nem por Realtime (as
duas tabelas não estão na publication, e ela não é `FOR ALL TABLES`), nem por
view, nem por mensagem de erro, nem pelo OpenAPI do `anon`.

**O limite da porta pública não limitava nada: a identidade era escolha de quem
chamava.** `clientKey` lia o PRIMEIRO valor de `x-forwarded-for`, com o
comentário "o resto da lista é escrito por quem chama". Está invertido: proxy
acrescenta ao FIM, então o primeiro valor é o único que o cliente controla.
Medido: 25 requisições de um host, cada uma com um cabeçalho diferente, deram 25
baldes de contagem, 25 leads gravados e ZERO recusas.

Não era só deste módulo. O mesmo código serve `open-client-intake` e
`submit-client-intake`, e as migrations 0025, 0026 e 0027 justificam decisões
apoiadas em "há limite de requisição na frente". **É a segunda vez que este
mecanismo não funcionava, e por metades diferentes: a 0027 corrigiu a CONTAGEM,
que vivia na memória do isolate, e isto corrigiu a IDENTIDADE que a contagem
usava.** Nas duas vezes o texto afirmava que a defesa existia.

A ordem passou a ser `cf-connecting-ip`, `x-real-ip` e o ÚLTIMO item de
`x-forwarded-for`, e o valor gravado leva prefixo dizendo qual venceu. O prefixo
não é enfeite: não dá para saber de fora qual cabeçalho a plataforma hospedada
entrega, e chutar seria repetir o erro de documentar defesa sem conferir. A
própria tabela responde:

```sql
select split_part(client_key, ':', 1) as fonte, count(*)
  from public.public_endpoint_hits group by 1;
```

No stack local quem informa é o `x-real-ip` do kong. **Conferir isso em dev e em
prod depois do deploy:** se aparecer `xff:`, o degrau mais fraco é o que está em
uso. O texto da coluna foi corrigido pela migration 0113, porque migration
aplicada não se edita.

**Teto global, não feito, e é decisão pendente.** Com identidade confiável, o
teto por IP volta a valer. O que ele não cobre é atacante com muitos IPs, e a
defesa para isso seria um teto por função que não dependa de identidade
nenhuma. Ele tem contrapartida real: um atacante pode se grudar no teto e deixar
o formulário fora do ar, trocando "a fila enche de lixo" por "lead de verdade
não entra". É escolha de quem vende, não de quem implementa.

**CSP só na LP.** A página de venda é servida na MESMA origem do backoffice, e a
sessão do Supabase mora no `localStorage` dessa origem. Hoje a LP não carrega
script de terceiro nenhum e não renderiza nada vindo do usuário, então o risco é
o próximo passo, não o de hoje: no dia em que alguém puser um pixel de campanha
ali, ele roda com acesso ao token de quem está logado no sistema. A política está
em `vercel.json` (que não aceita comentário, e é por isso que o raciocínio está
aqui), vale para `/lp` e `/lp/*`, e bloqueia script de outra origem.

`script-src` leva `'unsafe-inline'` porque a página tem um script em linha no
`<head>` que precisa rodar antes da primeira pintura. Tirá-lo exigiria nonce, que
host estático não gera, ou script externo bloqueante, que custa uma ida à rede
antes de pintar. A parte que importa continua valendo: origem de fora é
recusada. **`tests/lp-fidelidade.mjs` manda a CSP lida do `vercel.json` na página
e afirma que ela chegou, que recusa script de outra origem, e que a tela
continua idêntica ao protótipo**. CSP que bloqueie a folha de estilo mudaria a
página inteira, e o diff de pixel acusaria.

A alternativa mais forte é servir a LP num domínio separado, aí a origem da
sessão nunca encosta na página pública. Fica registrada como opção, não feita.

**A armadilha de robô se chamava `site`.** Gerenciador de senha trata `site`,
`url` e `website` como campo de endereço e preenche sozinho, mesmo fora da tela.
O custo do falso positivo é exatamente o lead que a página existe para pegar: a
pessoa vê "Recebemos seu e-mail" e o lead é descartado. O campo passou a ter
nome que nenhum preenchedor reconhece, e a queda passou a ser CONTADA em
`public_endpoint_hits` (escopo `capture-lead-armadilha`), porque o único
vestígio antes era uma linha de log, e log rotaciona.

**Dependências.** `npm audit` apontava 1 crítica e 4 altas. A que tocava este
módulo era `zod < 4.6.6`, e é o único lugar onde entrada anônima encontra zod;
estava mitigada de fato pelo teto de 64 KB do corpo. Corrigidas todas, e o piso
declarado em `package.json` subiu junto com o lock, porque intervalo que ainda
permitisse a versão vulnerável deixaria a correção só no lock. Os oito `pin` de
`npm:zod@` das edge functions foram para a mesma versão, para schema
compartilhado não divergir.

**O que ficou aberto, e é decisão de quem vende:** os números e os depoimentos
simulados da página, a política de privacidade que os três links do rodapé ainda
não têm, o `noindex` do `<head>`, e a confirmação de que nome, telefone e
endereço das capturas de tela são fictícios. Nenhum deles é falha técnica, e
nenhum deles pode ir ao ar sem decisão explícita.

### Obrigatório antes da importação do dado real

> **A importação já aconteceu** (`scripts/import-base44.mjs`, tenant
> `fernando-costa`). O estado desta lista no momento em que o dado real entrou:
>
> | Item | Estado |
> |---|---|
> | Separar produção de desenvolvimento em dois projetos Supabase | **NÃO FEITO.** O dado real convive com os dois escritórios de teste no mesmo projeto. É o item aberto de maior gravidade. Mitigação parcial: os dez seeds abortam neste banco desde que o tenant real nasceu, e a conferência da importação prova que nenhum `legacy_id` do base44 caiu em outro tenant. |
> | Restringir acesso ao banco por rede | **NÃO FEITO.** |
> | Apagar as contas de teste do seed | **NÃO FEITO.** As 12 contas de teste (senhas conhecidas, em `supabase/seed/credenciais*.local`) continuam ativas no mesmo projeto Auth. |
> | Resolver cadastro aberto + auto-vínculo | **NÃO FEITO.** |
> | Cadastrar o domínio de e-mail real em `tenant_email_domains` | **DECIDIDO NÃO FAZER**, e o motivo é o dado: são 7 domínios para 15 pessoas, 11 delas com e-mail pessoal. A unicidade de `domain` é global — cadastrar `gmail.com` rotearia qualquer usuário de Gmail do mundo para este escritório. O acesso é por conta criada com senha inicial e vinculada ao colaborador por `legacy_id`; o auto-cadastro por domínio não é usado por este escritório. |
> | Garantir mais de um Diretor | **FEITO.** O export tem três Diretores ativos, os três com login. |
> | Decidir o que fazer com o Nominatim | **NÃO FEITO**, e agora vale para dado real: 218 pinos de propriedade de cliente estão no banco. |
> | Configurar a chave do Google antes de existir chave | Sem mudança: a variável continua não existindo. |

Nenhum destes bloqueia o deploy do escritório de teste, e todos bloqueiam a
entrada de dado de produção:

- Separar produção de desenvolvimento em dois projetos Supabase.
- Restringir o acesso ao banco por rede — hoje aceita conexão de qualquer IP.
- Apagar as contas de teste do seed (senhas conhecidas, em
  `supabase/seed/credenciais.local`).
- Resolver o cadastro aberto + auto-vínculo descrito acima.
- Cadastrar o domínio de e-mail real em `tenant_email_domains` **antes** de
  qualquer pessoa tentar entrar: sem ele, o Supabase recusa o cadastro e o
  erro não explica o motivo.
- Garantir mais de um Diretor no escritório. Diretor é o único papel que
  gerencia equipe, e Diretor afastado não lê nada — escritório com um
  Diretor só fica sem quem administre se ele se afastar.
- **Decidir o que fazer com o Nominatim.** A tela do mapa manda para
  `nominatim.openstreetmap.org` a coordenada exata clicada — que é onde fica o
  terreno ou a residência do cliente — e o texto digitado na caixa de busca,
  que o microcopy convida a preencher com endereço. Vai do navegador do
  colaborador direto para a OpenStreetMap Foundation, fora do Brasil, sem
  contrato e sem DPA, com o IP de quem clicou. É o comportamento do original.

  Hoje é médio porque o dado é fictício. **Com dado real vira transferência
  internacional de dado de localização de pessoa física** — mesma classe do CPF
  na query string, já listado aqui. Saídas: proxy em Edge Function, instância
  própria de Nominatim, ou aceite explícito registrado nesta doc.

  Vale lembrar que os tiles têm o mesmo caminho, em grau menor:
  `tile.openstreetmap.org` e `server.arcgisonline.com` (Esri) recebem o
  enquadramento do mapa, que está sempre centrado nas propriedades dos clientes.
- **Configurar a chave do Google antes de existir chave.** Se
  `VITE_GOOGLE_MAPS_API_KEY` for preenchida na Vercel, ela vai para o bundle —
  é o que o prefixo `VITE_` significa, e é assim em qualquer uso client-side do
  Google Maps. Antes disso, no console do Google Cloud: restrição por
  referenciador HTTP (só o domínio de produção) **e** restrição por API (só
  Geocoding). Sem as duas, a cota do escritório é de quem achar a chave.

  Hoje a variável não existe e nada vaza — conferido nos bundles local e de
  produção. E o caminho até ela é código morto: `geocodeAddress` só é chamada
  por `useGeocodeProjectSite`, que nenhuma tela chama ainda, porque o fluxo de
  "contrato aprovado gera projeto" está adiado. Ou seja: preencher a variável
  hoje só teria a desvantagem.

## Fora de escopo (decisão do usuário)

- **Páginas de marketing**: `LeadsMarketing`, `Campanhas`, `Conteudos`,
  `MidiaPaga`, `RelatoriosMarketing`, `MetasComerciais`. São stubs mortos —
  chamam entidades que não existem no base44
  (`base44.entities.LeadMarketing?.list()`), e `MetasComerciais.jsx` tem
  zero linhas.
- **`Collaborator.senha_temporaria`**: o original guarda senha em texto
  puro. Não é portado. Onboarding de colaborador passa a ser convite por
  e-mail do Supabase Auth.

## Pontos de atenção herdados do original

- **`PermissoesUsuario.menu` é texto livre e está corrompido.** O enum tem
  `Negoциações` (com caracteres cirílicos) e `Aprova​ções` (com
  zero-width space), além de duplicatas semânticas (`Clientes` vs `CRM`,
  `Contratos` vs `Contratos & Propostas`). Na migração vira `menu_key`
  com slug ASCII estável, e o rótulo em português fica só na UI.
- **Autorização hoje é só frontend.** O `Layout.jsx` esconde itens de menu,
  mas nada impede a chamada direta à entidade. No Supabase, a autoridade
  passa a ser a RLS; o frontend só trata o erro de acesso negado.
- **`ClientIntake` é público por token.** Precisa de política própria:
  leitura/escrita anônima restrita ao registro cujo token bate e cuja
  validade de 24h não expirou. É o único ponto do sistema onde dado é
  gravado sem sessão autenticada — trata como superfície de ataque.
- **`projeto-original/` está no `.gitignore`.** A fonte da verdade visual
  não está versionada. Se o original mudar ou sumir, a referência de
  fidelidade some junto.

## Status

- [x] Domínio definido
- [ ] Plano de schema aprovado
- [ ] Scaffold criado
- [x] Auth + RLS + isolamento validado (módulo 1; `supabase/tests/`, rodado
      contra o banco hospedado — 95 casos em SQL, 93 ponta a ponta)
- [ ] Primeira feature implementada
- [ ] Auditoria de arquitetura rodada
- [x] Deploy em produção (módulo 1, https://fernando-costa.vercel.app — ver a
      seção "Produção" do `README.md`)
