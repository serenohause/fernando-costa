import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { formatAddress } from './address'
import { semAcento } from '@/lib/text'
import { fetchAllPages } from '@/lib/fetch-all'
import { instantRangeOf, type DateRange } from '@/lib/period'
import { accentInsensitivePattern, foldText } from '@/lib/search-pattern'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import { brasilApiCnpjResponseSchema, clientInputSchema, viaCepResponseSchema } from './schemas'
import type {
  Client,
  ClientInput,
  ClientListRow,
  CompanyLookup,
  DuplicateField,
  ZipcodeAddress,
  ClientPerson,
} from './types'
import type { ProjectStatus } from '@/lib/enums'
import { belongsToClient, clientReceivablesOrFilter } from '@/features/financial/recortes'

export const crmKeys = {
  all: ['crm'] as const,
  clients: (search: string) => [...crmKeys.all, 'clients', search] as const,
  client: (id: string | null | undefined) => [...crmKeys.all, 'client', id] as const,
  clientsByIds: (ids: string[]) => [...crmKeys.all, 'clients-by-ids', [...ids].sort()] as const,
  /* Dentro de `all`: o painel mostra projetos e faturamento, e mexer no cliente
     não muda nenhum dos dois — mas gravar um cliente novo a partir de um
     briefing muda, e uma invalidação só cobre as duas telas. */
  history: (id: string) => [...crmKeys.all, 'history', id] as const,
  people: (id: string | null | undefined) => [...crmKeys.all, 'people', id ?? ''] as const,
}

/* `Client.list('name', 500)` é como o original carrega a tela. */
const CLIENTS_LIST_LIMIT = 500

const CRM_ERROR_MESSAGES: DatabaseErrorMessages = {
  /* Pessoas do cadastro (migration 0102): cônjuge, segundo titular, sócio. */
  client_people_client_id_name_key:
    'Esta pessoa já está no cadastro deste cliente. Edite a que existe em vez de adicionar outra.',
  client_people_name_not_blank_check: 'Dê um nome à pessoa.',
  client_people_name_length_check: 'O nome é longo demais (máximo de 200 caracteres).',
  client_people_email_format_check: 'Informe um e-mail válido para esta pessoa.',
  client_people_tax_id_length_check: 'O CPF/CNPJ é longo demais (máximo de 30 caracteres).',
  client_people_phone_length_check: 'O telefone é longo demais (máximo de 50 caracteres).',
  client_people_notes_length_check:
    'As observações são longas demais (máximo de 2000 caracteres).',
  /*
    A chave de deduplicação do CRM, na forma `cpf:<digitos>` ou
    `email:<normalizado>`. É índice único PARCIAL (0065), e por isso ficou fora
    do primeiro inventário de mensagens — foi o teste supabase/tests/
    error-messages.mjs que a encontrou depois de passar a enxergar índice.
  */
  clients_tenant_id_client_key_key:
    'Já existe um cliente com este CPF/CNPJ ou e-mail neste escritório. Abra o cadastro que já existe em vez de criar um segundo — se forem pessoas diferentes, confira o documento digitado.',
  /*
    APAGAR UM CLIENTE esbarra em oito vínculos, e nenhum deles tem cascade — de
    propósito: sumir com o cadastro não pode sumir com contrato, dinheiro ou
    histórico. Cada frase nomeia o que trava e a tela onde se resolve, porque
    "violates foreign key constraint" não diz nada a quem está tentando limpar
    uma duplicata.
  */
  contracts_client_id_fkey:
    'Este cliente tem contrato. Exclua ou transfira o contrato em Contratos & Propostas antes de excluir o cadastro.',
  projects_client_id_fkey:
    'Este cliente tem projeto. Exclua ou transfira o projeto em Projetos antes de excluir o cadastro.',
  negotiations_client_id_fkey:
    'Este cliente tem negociação no Pipeline. Exclua ou transfira a negociação antes de excluir o cadastro.',
  accounts_receivable_client_id_fkey:
    'Este cliente tem parcelas em Contas a Receber. Dinheiro a receber não é excluído junto — resolva as parcelas antes.',
  activities_client_id_fkey:
    'Este cliente tem atividades vinculadas. Exclua ou desvincule as atividades antes de excluir o cadastro.',
  budget_checklists_client_id_fkey:
    'Este cliente tem checklist em Orçamento por Cliente. Exclua o checklist antes de excluir o cadastro.',
  client_intakes_client_id_fkey:
    'Este cliente tem briefing recebido. O briefing é histórico do escritório e não é excluído junto.',
  /*
    Só chega aqui quando a consulta de quem já ocupa o valor não devolveu nada
    (linha de outro escritório é invisível para a RLS, ou corrida entre duas
    gravações). Com o cliente em mão, quem fala é DuplicateClientError.
  */
  /*
    POR NOME DE CONSTRAINT. `map_properties.client_id` não tem cascade (migration
    0057): apagar um cliente não pode apagar em silêncio o pino que a equipe
    posicionou no mapa. Sem esta frase, a recusa chegaria à tela como o `23503`
    genérico, que descreve o caso contrário.
  */
  map_properties_client_id_fkey:
    'Este cliente tem propriedade marcada no Mapa, e ela não é excluída junto. Remova ou desvincule a propriedade no Mapa antes de excluir o cliente.',

  /*
    Teto de 200 caracteres em "quem indicou" (migration 0082). O schema Zod
    recusa antes, e o campo tem `maxLength` — esta frase é a terceira barreira,
    para o caso de a gravação chegar por outro caminho. Sem ela o usuário veria
    o nome da constraint.
  */
  clients_referrer_name_length_check:
    'O nome de quem indicou é longo demais (máximo de 200 caracteres). Use só o nome da pessoa.',

  /*
    Os dois checks da 0087. O formulário não deixa chegar a nenhum deles — a
    lista de indicadores exclui o cadastro em edição, e o ponteiro só é gravado
    junto com o nome —, mas gravação por outro caminho veria o nome da
    constraint sem estas frases.
  */
  /*
    Tetos dos campos de empresa (0091). O schema Zod e o `maxLength` do campo
    recusam antes; estas frases são a terceira barreira, para uma gravação por
    outro caminho não mostrar o nome da constraint.
  */
  clients_company_legal_name_length_check:
    'A razão social é longa demais (máximo de 200 caracteres).',
  clients_company_trade_name_length_check:
    'O nome fantasia é longo demais (máximo de 200 caracteres).',
  clients_company_state_registration_length_check:
    'A inscrição estadual é longa demais (máximo de 30 caracteres).',
  clients_company_address_state_length_check:
    'A UF da sede tem duas letras (ex.: GO).',

  clients_referrer_not_self_check:
    'Um cliente não pode ser indicado por ele mesmo. Escolha outro cliente ou digite o nome de quem indicou.',
  clients_referrer_client_needs_name_check:
    'Escolha o cliente que indicou ou digite o nome — o registro da indicação precisa do nome.',

  clients_tenant_id_phone_digits_key:
    'Outro cliente deste escritório já usa este telefone. Abra o cadastro que já tem o número em vez de criar um segundo.',

  '23505': 'Já existe um cliente cadastrado com este CPF/CNPJ, e-mail ou telefone.',
  '23502': 'Falta um campo obrigatório: nome, telefone, cidade, estado ou país.',
  '23514': 'Algum campo está fora do formato aceito. Confira o e-mail e os campos obrigatórios.',
}

export function describeDatabaseError(error: unknown): string {
  return describeError(error, CRM_ERROR_MESSAGES)
}

/*
  DECISÃO DO USUÁRIO, e é o ponto principal desta tela: não basta recusar a
  duplicata — a tela mostra QUEM já ocupa o documento, com link para abrir.

  O motivo está em docs/SCHEMA-PLAN.md: o erro quase nunca significa "quis criar
  duplicata". Significa "procurei e não achei" — porque o CPF foi digitado com
  outra pontuação, ou porque o cliente está gravado com outro nome. Devolver só
  "CPF já cadastrado" deixa a pessoa exatamente onde ela já estava: sem achar o
  cliente. Por isso o erro carrega a linha existente, e não só a frase.
*/
const DUPLICATE_LABEL: Record<DuplicateField, string> = {
  tax_id: 'este CPF/CNPJ',
  email: 'este e-mail',
  phone: 'este telefone',
}

export class DuplicateClientError extends Error {
  field: DuplicateField
  existing: Client | null

  constructor(field: DuplicateField, existing: Client | null) {
    const what = DUPLICATE_LABEL[field]
    super(
      existing
        ? `Já existe um cliente cadastrado com ${what}: ${existing.name}.`
        : `Já existe um cliente cadastrado com ${what}.`,
    )
    this.name = 'DuplicateClientError'
    this.field = field
    this.existing = existing
  }
}

/*
  Traduz 23505 no cliente que ocupa o valor.

  QUAL CAMPO COLIDIU VEM DO NOME DA RESTRIÇÃO, e não de um palpite. Enquanto as
  chaves eram documento e e-mail, dava para deduzir pela precedência do
  `client_key` (documento manda; sem documento, sobrou o e-mail). O telefone
  (migration 0076) quebra essa dedução: um cliente COM CPF pode colidir por
  telefone, e o palpite antigo diria "CPF já cadastrado" — mandando a pessoa
  conferir um campo que está certo, enquanto o que colidiu fica invisível.

  O banco já diz qual foi: o nome do índice está na mensagem do 23505, e o
  trigger `clients_reject_key_collision` levanta o erro com esse mesmo nome de
  propósito, justamente para a tela não precisar adivinhar.

  A busca é por coluna indexada e não por `search_text`: aqui não é busca livre,
  é procurar um valor exato. Falha nesta consulta não vira erro novo — o usuário
  já está vendo uma recusa, e trocá-la por outra mensagem só perderia informação.
*/

/*
  O ESPELHO EM TYPESCRIPT DA COLUNA GERADA `phone_digits` (migration 0076).

  É uma segunda cópia da regra, e ela é deliberada: o banco calcula a coluna para
  GRAVAR, e a tela precisa da mesma conta para PROCURAR quem já ocupa o número.
  Não há como consultar a coluna sem reproduzir a normalização deste lado.

  Se as duas discordarem, o sintoma é discreto: o banco recusa a gravação e a tela
  não acha o cadastro existente — a pessoa vê "já existe" sem o link para abrir,
  que é justamente o que a mensagem foi desenhada para evitar. Por isso a regra
  está escrita aqui do mesmo jeito que na migration: o DDI sai só com 12 ou 13
  dígitos, porque com 11 o `55` é o DDD de Santa Maria/RS.
*/
function normalizePhoneForLookup(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    return digits.slice(2)
  }
  return digits
}

const CONSTRAINT_FIELD: Record<string, DuplicateField> = {
  clients_tenant_id_tax_id_digits_key: 'tax_id',
  clients_tenant_id_client_key_key: 'tax_id',
  clients_tenant_id_email_normalized_key: 'email',
  clients_tenant_id_phone_digits_key: 'phone',
}

function collidedField(
  error: unknown,
  parsed: { tax_id: string | null; email: string | null },
): DuplicateField {
  const message = (error as { message?: string } | null)?.message ?? ''
  for (const [constraint, field] of Object.entries(CONSTRAINT_FIELD)) {
    if (message.includes(constraint)) {
      /*
        `client_key` é documento OU e-mail, na precedência da migration 0015 — o
        nome sozinho não distingue os dois, então aqui a dedução antiga continua
        valendo, e só aqui.
      */
      return constraint === 'clients_tenant_id_client_key_key'
        ? (parsed.tax_id?.replace(/\D/g, '') ? 'tax_id' : 'email')
        : field
    }
  }

  /* Restrição não reconhecida: cai na precedência antiga em vez de escolher um
     campo ao acaso. */
  return parsed.tax_id?.replace(/\D/g, '') ? 'tax_id' : 'email'
}

async function findConflictingClient(
  error: unknown,
  parsed: { tax_id: string | null; email: string | null; phone: string },
  excludeId?: string,
): Promise<DuplicateClientError> {
  const field = collidedField(error, parsed)

  let query = supabase.from('clients').select('*')
  if (field === 'tax_id') {
    const digits = parsed.tax_id?.replace(/\D/g, '') ?? ''
    if (!digits) return new DuplicateClientError(field, null)
    query = query.eq('tax_id_digits', digits)
  } else if (field === 'email') {
    if (!parsed.email) return new DuplicateClientError(field, null)
    query = query.eq('email_normalized', parsed.email)
  } else {
    const digits = normalizePhoneForLookup(parsed.phone)
    if (!digits) return new DuplicateClientError(field, null)
    query = query.eq('phone_digits', digits)
  }
  if (excludeId) query = query.neq('id', excludeId)

  const { data } = await query.limit(1).maybeSingle()
  return new DuplicateClientError(field, data ?? null)
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505'
}

function useTenantId() {
  const { data } = useCurrentCollaborator()
  return data?.tenant_id
}

/* ── Leitura ───────────────────────────────────────────────────────────── */

/*
  Busca livre em UM `ilike` sobre `search_text` (migrations 0015 e 0016), que já
  cobre nome, e-mail, telefone, documento em dígitos e cidade. O original monta
  cinco comparações em memória, e uma delas nunca funcionou (`client.city`, campo
  que não existe na entidade). Repetir o predicado em cada tela, cada uma de uma
  forma, é o caminho garantido para perder o índice de trigrama.

  Leitura larga por decisão da policy `clients_select_active_collaborator`:
  qualquer colaborador ativo do escritório lê. A lista não é escondida de ninguém
  — quem esconde o menu CRM de quem não deve vê-lo é a permissão de menu.

  `search_text` grava o documento nas DUAS formas, como digitado e só dígitos
  (migration 0020), além de nome, e-mail, telefone e cidade. Então tanto
  "81624739025" quanto "816.247.390-25" encontram o cliente, e o telefone
  formatado continua encontrando. Os dois gestos são comuns e legítimos:
  digitar só números, e colar o documento de uma planilha.
*/

/*
  Colunas explícitas, e não `select('*')`.

  A tabela exibe oito campos. `select('*')` mandava também CPF, data de
  nascimento, os dois endereços completos, observações e as quatro colunas
  derivadas de deduplicação — de TODOS os clientes, para qualquer colaborador
  ativo. A leitura larga é o recorte aprovado e a policy autoriza, então isso
  não atravessa autorização nenhuma. Mas o redirecionamento de rota que manda
  Arquiteto para fora do CRM é cosmético: a API não redireciona ninguém, e um
  único GET entregava o cadastro inteiro de todo mundo a quem a tela nem deixa
  entrar.

  `search_text`, `client_key`, `tax_id_digits` e `email_normalized` não têm
  motivo para chegar ao navegador em nenhuma tela — existem para o banco
  comparar e indexar. `select('*')` continua no detalhe, onde o cadastro
  inteiro é justamente o que se está olhando.
*/
const CLIENTS_LIST_COLUMNS =
  'id, name, client_type, email, phone, address_city, address_state, address_country, lead_source'

/*
  A LISTA DE CLIENTES — e ela alimenta DUAS coisas diferentes.

  A tela do CRM quer ver também quem está vinculado ao cadastro (cônjuge, sócio),
  porque o escritório pediu para não ter de abrir o cliente para enxergá-los
  (0102). Todo o resto do sistema — os seletores de cliente da negociação, do
  projeto, do contrato, do recebível — quer só os CADASTROS.

  Isso já quebrou em produção: as pessoas vinculadas apareciam no seletor de
  cliente da negociação, e como a linha de uma pessoa carrega o id do TITULAR,
  o seletor marcava várias linhas ao mesmo tempo e trocar de cliente virava
  adivinhação. Por isso vir junto é opção de quem chama, e o padrão é não vir.
*/
export function useClients(search: string, opcoes?: { comVinculados?: boolean }) {
  const term = search.trim()
  const comVinculados = opcoes?.comVinculados ?? false

  return useQuery({
    queryKey: [...crmKeys.clients(term), comVinculados ? 'com-vinculados' : 'so-cadastros'] as const,
    /* Mantém a tabela anterior na tela enquanto a busca nova não volta. */
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ClientListRow[]> => {
      let query = supabase
        .from('clients')
        .select(CLIENTS_LIST_COLUMNS)
        .order('name', { ascending: true })
        .limit(CLIENTS_LIST_LIMIT)

      /* `search_plain` guarda o mesmo conteúdo sem acento (0105), e o termo vai
         pelo mesmo tratamento: assim "Junior" acha "Júnior" e vice-versa. */
      if (term) query = query.ilike('search_plain', `%${escapeLikePattern(semAcento(term))}%`)

      const { data, error } = await query
      if (error) throw error
      const encontrados = data ?? []
      if (!comVinculados) return encontrados
      if (!term) return comVinculos(encontrados)

      /*
        A BUSCA TAMBÉM ACHA PELO CÔNJUGE (migration 0102). `search_text` é uma
        coluna gerada de `clients` e não enxerga linha filha; então quem responde
        por essa parte é uma segunda consulta, em `client_people`, e o resultado
        entra na mesma lista.

        Duas consultas em vez de um `or(...)`: o termo é texto digitado, e
        vírgula ou parêntese dentro dele quebraria a sintaxe do filtro composto
        do PostgREST.
      */
      const digitos = term.replace(/\D/g, '')
      const porNome = supabase
        .from('client_people')
        .select('client_id')
        .ilike('name_plain', `%${escapeLikePattern(semAcento(term))}%`)
        .limit(CLIENTS_LIST_LIMIT)

      const consultas = [porNome]
      if (digitos.length >= 3) {
        consultas.push(
          supabase
            .from('client_people')
            .select('client_id')
            .ilike('tax_id_digits', `%${digitos}%`)
            .limit(CLIENTS_LIST_LIMIT),
        )
      }

      const respostas = await Promise.all(consultas)
      for (const resposta of respostas) if (resposta.error) throw resposta.error

      const jaNaLista = new Set(encontrados.map((cliente) => cliente.id))
      const faltando = [
        ...new Set(respostas.flatMap((resposta) => (resposta.data ?? []).map((linha) => linha.client_id))),
      ].filter((id) => !jaNaLista.has(id))

      if (faltando.length === 0) return encontrados

      const { data: extras, error: erroExtras } = await supabase
        .from('clients')
        .select(CLIENTS_LIST_COLUMNS)
        .in('id', faltando)

      if (erroExtras) throw erroExtras

      return comVinculos(
        [...encontrados, ...(extras ?? [])]
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, CLIENTS_LIST_LIMIT),
      )
    },
  })
}

/*
  A LISTA MOSTRA O TITULAR E QUEM ESTÁ VINCULADO A ELE (0102), e marca quem tem
  contrato.

  Pedido do escritório: "não quero ter que entrar no cliente para ver os usuários
  vinculados; ambos devem ser considerados leads, só deve ser sinalizado que tem
  contrato associado". A linha da pessoa aponta para o cadastro do titular — é
  ele que se abre — e leva o contato dela, que é o que se procura numa lista.

  Duas consultas a mais, sobre os ids que já estão na tela: não é uma por linha.
*/
async function comVinculos(clientes: ClientListRow[]): Promise<ClientListRow[]> {
  if (clientes.length === 0) return clientes

  const ids = clientes.map((cliente) => cliente.id)

  /* Em lotes: sem o teto de 500, a lista inteira do escritório cabe aqui, e
     mil ids num `in(...)` estouram o tamanho de URL do GET. */
  const lotes = emLotes(ids, ID_BATCH)
  const [pessoas, contratos] = await Promise.all([
    Promise.all(
      lotes.map((lote) =>
        supabase
          .from('client_people')
          .select('id, client_id, name, relationship, email, phone')
          .in('client_id', lote),
      ),
    ),
    Promise.all(
      lotes.map((lote) => supabase.from('contracts').select('client_id').in('client_id', lote)),
    ),
  ])

  for (const resposta of [...pessoas, ...contratos]) if (resposta.error) throw resposta.error

  const comContrato = new Set(
    contratos.flatMap((r) => (r.data ?? []).flatMap((c) => (c.client_id ? [c.client_id] : []))),
  )
  const porId = new Map(clientes.map((cliente) => [cliente.id, cliente]))

  const linhasDePessoa: ClientListRow[] = pessoas.flatMap((r) => r.data ?? []).flatMap((pessoa) => {
    const titular = porId.get(pessoa.client_id)
    if (!titular) return []
    return [
      {
        ...titular,
        name: pessoa.name,
        /* O contato é o DELA; cidade, estado e origem continuam do cadastro. */
        email: pessoa.email,
        phone: pessoa.phone ?? '',
        person: { id: pessoa.id, relationship: pessoa.relationship, titularName: titular.name },
        hasContract: comContrato.has(titular.id),
      },
    ]
  })

  return [
    ...clientes.map((cliente) => ({ ...cliente, hasContract: comContrato.has(cliente.id) })),
    ...linhasDePessoa,
  ].sort((a, b) => a.name.localeCompare(b.name))
}

const ID_BATCH = 150

function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < lista.length; i += tamanho) out.push(lista.slice(i, i + tamanho))
  return out
}

/*
  A LISTA DA TELA DO CRM NO PADRÃO DE FILTRO (prototypes/filtros.html): busca,
  período por data de cadastro, Cidade e Origem, tudo no BANCO, e sem o teto de
  500 linhas de `useClients` — a lista vem inteira, em páginas (`fetchAllPages`).

  `useClients` continua como está: é ele que alimenta os seletores de cliente do
  resto do sistema, e mexer no recorte dele mudaria quatro telas.

  - BUSCA: a mesma de `useClients` — `search_plain` (0105, sem acento, cobre
    nome, e-mail, telefone, cidade e CPF/CNPJ) e as pessoas vinculadas em
    `client_people` (0102). O cadastro que entra pela pessoa passa pelos mesmos
    filtros de período, cidade e origem.
  - PERÍODO: `created_at`, dia local (`instantRangeOf`).
  - CIDADE: a mesma cidade escrita com ou sem acento, em qualquer caixa, é uma
    cidade só ("Goiania" e "Goiânia") — o filtro é a expressão sem acento
    ancorada nas duas pontas, e não um `eq`.
*/
export type ClientListFilters = {
  search: string
  range: DateRange | null
  city: string
  origin: string
}

function clientListQuery(filters: ClientListFilters) {
  let query = supabase.from('clients').select(CLIENTS_LIST_COLUMNS)
  if (filters.range) {
    const { gte, lt } = instantRangeOf(filters.range)
    query = query.gte('created_at', gte).lt('created_at', lt)
  }
  if (filters.city) query = query.filter('address_city', 'imatch', cityPattern(filters.city))
  if (filters.origin) query = query.eq('lead_source', filters.origin as Client['lead_source'] & string)
  return query
}

function cityPattern(city: string): string {
  return `^ *${accentInsensitivePattern(city)} *$`
}

export function useClientList(filters: ClientListFilters) {
  return useQuery({
    queryKey: [...crmKeys.all, 'client-list', filters] as const,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ClientListRow[]> => {
      const term = filters.search.trim()
      const plain = term ? `%${escapeLikePattern(semAcento(term))}%` : ''

      const encontrados = await fetchAllPages<ClientListRow>((from, to) => {
        let query = clientListQuery(filters)
        if (plain) query = query.ilike('search_plain', plain)
        return query.order('name', { ascending: true }).order('id').range(from, to)
      })
      if (!term) return comVinculos(encontrados)

      const digitos = term.replace(/\D/g, '')
      const consultas = [
        fetchAllPages<{ client_id: string }>((from, to) =>
          supabase.from('client_people').select('client_id').ilike('name_plain', plain).order('id').range(from, to),
        ),
      ]
      if (digitos.length >= 3) {
        consultas.push(
          fetchAllPages<{ client_id: string }>((from, to) =>
            supabase
              .from('client_people')
              .select('client_id')
              .ilike('tax_id_digits', `%${digitos}%`)
              .order('id')
              .range(from, to),
          ),
        )
      }
      const respostas = await Promise.all(consultas)

      const jaNaLista = new Set(encontrados.map((cliente) => cliente.id))
      const faltando = [...new Set(respostas.flat().map((linha) => linha.client_id))].filter(
        (id) => !jaNaLista.has(id),
      )
      if (faltando.length === 0) return comVinculos(encontrados)

      const extras = await Promise.all(
        emLotes(faltando, ID_BATCH).map(async (lote) => {
          const { data, error } = await clientListQuery(filters).in('id', lote)
          if (error) throw error
          return data ?? []
        }),
      )

      return comVinculos(
        [...encontrados, ...extras.flat()].sort((a, b) => a.name.localeCompare(b.name)),
      )
    },
  })
}

/*
  O "DE M" DA LINHA DE CONTAGEM DO CRM (prototypes/contagens.html): quantos
  cadastros há no período escolhido, sem busca e sem Filtros. `head: true` — a
  contagem viaja no cabeçalho e nenhuma linha desce. Mesma tabela e mesma RLS
  da lista; só sai quando a busca ou os Filtros estreitam.
*/
export function useClientCount(range: DateRange | null, enabled: boolean) {
  return useQuery({
    queryKey: [...crmKeys.all, 'client-count', range] as const,
    enabled,
    queryFn: async (): Promise<number> => {
      let query = supabase.from('clients').select('id', { count: 'exact', head: true })
      if (range) {
        const { gte, lt } = instantRangeOf(range)
        query = query.gte('created_at', gte).lt('created_at', lt)
      }
      const { count, error } = await query
      if (error) throw error
      return count ?? 0
    },
  })
}

/*
  AS CIDADES DO FILTRO: as que existem no cadastro, uma por grafia sem acento e
  sem caixa. A grafia mostrada é a mais usada ("Goiânia" ganha de "goiania" se
  aparecer mais vezes).
*/
export function useClientCities() {
  return useQuery({
    queryKey: [...crmKeys.all, 'client-cities'] as const,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string[]> => {
      const rows = await fetchAllPages<{ address_city: string | null }>((from, to) =>
        supabase.from('clients').select('address_city, id').order('id').range(from, to),
      )
      const porChave = new Map<string, Map<string, number>>()
      for (const row of rows) {
        const city = row.address_city?.trim()
        if (!city) continue
        const key = foldText(city)
        const grafias = porChave.get(key) ?? new Map<string, number>()
        grafias.set(city, (grafias.get(city) ?? 0) + 1)
        porChave.set(key, grafias)
      }
      return [...porChave.values()]
        .map((grafias) => [...grafias.entries()].sort((a, b) => b[1] - a[1])[0][0])
        .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    },
  })
}

/*
  Curinga digitado é texto que a pessoa quer encontrar, não instrução de busca.

  `%`, `_` e `\` são os curingas do LIKE do Postgres. `*` entra na lista porque
  o PostgREST traduz `*` em `%` nos operadores `like`/`ilike` antes de chegar ao
  banco — sem ele na lista, digitar "*" listava o escritório inteiro, medido.
  É custo e confusão, não falha de confidencialidade: o filtro de escritório
  vive na policy, não no padrão, e nenhum termo escapa dele.
*/
function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_*]/g, (character) => `\\${character}`)
}

/*
  O original lê a lista inteira e faz `find` no cliente para achar um id
  (ClientDetail.jsx:25). Aqui é consulta por chave primária: mesmo resultado, sem
  trazer 500 linhas para exibir uma.
*/
/*
  Carrega o cadastro inteiro de um cliente, sob demanda.

  Existe porque a LISTAGEM lê só as oito colunas que exibe (ver
  CLIENTS_LIST_COLUMNS). Editar a partir da lista precisa do resto — endereços,
  documento, observações — e buscar isso no clique é melhor que mandar o
  cadastro completo de 500 clientes para toda pessoa que abre a tela. Um pedido
  a mais, no momento em que ele é de fato necessário.
*/
export async function fetchClient(id: string): Promise<Client> {
  const { data, error } = await supabase.from('clients').select('*').eq('id', id).single()
  if (error) throw error
  return data
}

/* `null` além de `undefined` desde a migration 0064: `client_intakes.client_id`
   virou anulável, e quem chama passa a coluna direto. O `enabled` já trata os
   dois — a consulta simplesmente não sai. */
export function useClient(id: string | null | undefined) {
  return useQuery({
    queryKey: crmKeys.client(id),
    enabled: Boolean(id),
    queryFn: async (): Promise<Client | null> => {
      const { data, error } = await supabase.from('clients').select('*').eq('id', id!).maybeSingle()
      if (error) throw error
      return data
    },
  })
}

/*
  Os cadastros COMPLETOS de uma lista curta de ids.

  Existe porque `useClients` devolve `ClientListRow`, que é um `Pick` de oito
  colunas — o que a listagem desenha. Comparar um briefing contra ele apontaria
  divergência em CPF, nascimento e endereço só porque essas colunas não foram
  carregadas: o aviso do Pipeline diria "há o que aplicar" sobre campo nenhum.

  O recorte é por id e não por busca: quem chama tem em mãos os poucos clientes
  que mandaram briefing, e trazer a carteira inteira em `select *` para conferir
  três linhas seria pagar caro pela mesma resposta.
*/
export function useClientsByIds(ids: string[]) {
  const unicos = [...new Set(ids)].filter(Boolean)

  return useQuery({
    queryKey: crmKeys.clientsByIds(unicos),
    enabled: unicos.length > 0,
    queryFn: async (): Promise<Client[]> => {
      const { data, error } = await supabase.from('clients').select('*').in('id', unicos)
      if (error) throw error
      return data ?? []
    },
  })
}

/*
  O HISTÓRICO DO CLIENTE: os projetos dele e o que já foi faturado.

  Porta de projeto-original/src/components/clients/ClientHistory.jsx, que ficou
  de fora do módulo 2 com o motivo escrito em ClientDetail.tsx: as duas tabelas
  ainda não existiam. Elas subiram nos módulos 5 e 7 e ninguém voltou aqui.

  DUAS CONSULTAS RECORTADAS, e não duas listagens inteiras. O original baixa
  `Project.list()` e `AccountReceivable.list()` — o escritório todo — e filtra no
  navegador (linhas 11-19). São 74 projetos e 325 parcelas hoje, trazidos para
  mostrar os de UM cliente.

  A REGRA DE QUAIS PARCELAS CONTAM É A DO ORIGINAL, incluindo a parte estranha
  (24-34): entram as do cliente, e as que apontam para um projeto dele SEM
  cliente próprio. Parcela num projeto deste cliente mas registrada no nome de
  OUTRO cliente fica de fora — é o que `!r.client_id` faz lá, e mexer nisso
  mudaria o faturamento que o escritório enxerga hoje.

  Leitura larga por policy (`projects_select_active_collaborator` e a irmã de
  accounts_receivable): qualquer colaborador ativo do escritório lê as duas.
  Nenhuma porta de menu no meio — então este painel não corre o risco de mostrar
  "R$ 0 faturado" por falta de permissão, que seria mentira com cara de fato.
*/
export type ClientProjectHistory = {
  id: string
  name: string
  status: ProjectStatus
  city: string | null
  state: string | null
  revenue: number
  lastActivity: string
}

export type ClientHistory = {
  projects: ClientProjectHistory[]
  totalProjects: number
  totalRevenue: number
  /*
    O que está no total e NÃO aparece na coluna da tabela: parcela paga do
    cliente que não aponta para projeto nenhum.

    O original não expõe isso, e o resultado é um painel onde o total diz R$ 60
    mil sobre uma tabela cuja coluna soma R$ 55 mil — medido no dado real. Os
    dois números estão certos; o que falta é a frase que explica a diferença,
    sem a qual ela é lida como erro de conta.
  */
  unassignedRevenue: number
  averageTicket: number
  relationship: 'new' | 'active' | 'recurring' | 'inactive'
}

type HistoryReceivable = {
  id: string
  value: number
  status: string
  payment_date: string | null
  created_at: string
  client_id: string | null
  project_id: string | null
}

/*
  O ESTADO DO RELACIONAMENTO, na regra do original (43-80): sem projeto é Novo;
  dois ou mais é Recorrente; com um só, Ativo quando o projeto está em
  desenvolvimento ou em aprovação, e Inativo quando o último pagamento passou de
  180 dias. Sem pagamento nenhum, o original usa 999 dias — ou seja, Inativo.
*/
function relationshipOf(
  projects: { status: ProjectStatus }[],
  paid: HistoryReceivable[],
): ClientHistory['relationship'] {
  if (projects.length === 0) return 'new'
  if (projects.length >= 2) return 'recurring'

  if (projects.some((p) => p.status === 'in_development' || p.status === 'in_approval')) {
    return 'active'
  }

  const lastPayment = paid.reduce((latest, receivable) => {
    const when = new Date(receivable.payment_date ?? receivable.created_at).getTime()
    return when > latest ? when : latest
  }, 0)

  if (lastPayment === 0) return 'inactive'

  const days = (Date.now() - lastPayment) / (1000 * 60 * 60 * 24)
  return days > 180 ? 'inactive' : 'active'
}

export function useClientHistory(clientId: string | null | undefined) {
  return useQuery({
    queryKey: crmKeys.history(clientId ?? ''),
    enabled: Boolean(clientId),
    queryFn: async (): Promise<ClientHistory> => {
      const { data: projectRows, error: projectsError } = await supabase
        .from('projects')
        .select('id, name, status, city, state, created_at, updated_at')
        .eq('client_id', clientId!)

      if (projectsError) throw projectsError
      const projects = projectRows ?? []
      const projectIds = projects.map((project) => project.id)

      /*
        `or` numa consulta só, e não duas: são as MESMAS linhas que alimentam o
        faturamento total e o de cada projeto, e buscá-las em dois momentos
        deixaria as duas contas discordarem quando alguém dá baixa no meio.
      */
      const { data: receivableRows, error: receivablesError } = await supabase
        .from('accounts_receivable')
        .select('id, value, status, payment_date, created_at, client_id, project_id')
        .or(clientReceivablesOrFilter(clientId!, projectIds))

      if (receivablesError) throw receivablesError

      /* A régua do recorte `cli.recebido.<cliente>` que o cartão abre
         (financial/recortes.ts): o total e a lista são a mesma conta. */
      const receivables = (receivableRows ?? []).filter((receivable) =>
        belongsToClient(receivable, clientId!, projectIds),
      ) as HistoryReceivable[]

      const paid = receivables.filter((receivable) => receivable.status === 'paid')
      /* EM CENTAVOS INTEIROS. Somar reais em ponto flutuante deixava resíduo
         (0,1 + 0,2 ≠ 0,3): o "não vinculado a projeto" virava R$ 0,00 > 0 e a
         frase aparecia sem motivo. */
      const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100)
      const totalCents = paid.reduce((sum, receivable) => sum + cents(receivable.value), 0)
      const totalRevenue = totalCents / 100

      const withRevenue: ClientProjectHistory[] = projects
        .map((project) => {
          const paidHere = paid.filter((receivable) => receivable.project_id === project.id)

          /* Sem pagamento no projeto, a "última atividade" é a última mexida
             nele — é o que o original faz com updated_date (102). */
          const lastActivity = paidHere.reduce(
            (latest, receivable) => {
              const when = receivable.payment_date ?? receivable.created_at
              return when > latest ? when : latest
            },
            project.updated_at ?? project.created_at,
          )

          return {
            id: project.id,
            name: project.name,
            status: project.status,
            city: project.city,
            state: project.state,
            revenue: paidHere.reduce((sum, receivable) => sum + cents(receivable.value), 0) / 100,
            lastActivity,
          }
        })
        .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity))

      const assignedCents = withRevenue.reduce((sum, project) => sum + cents(project.revenue), 0)

      return {
        projects: withRevenue,
        totalProjects: projects.length,
        totalRevenue,
        unassignedRevenue: (totalCents - assignedCents) / 100,
        /* Divisão por projeto, como no original (41). Sem projeto, zero — e não
           uma divisão por zero virando NaN na tela. */
        averageTicket: projects.length > 0 ? totalRevenue / projects.length : 0,
        relationship: relationshipOf(projects, paid),
      }
    },
  })
}

/* ── Escrita ───────────────────────────────────────────────────────────── */

export function useCreateClient() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async (input: ClientInput) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      const parsed = clientInputSchema.parse(input)

      const { data, error } = await supabase
        .from('clients')
        .insert({ ...parsed, tenant_id: tenantId })
        .select('*')
        .single()

      if (error) {
        if (isUniqueViolation(error)) throw await findConflictingClient(error, parsed)
        throw error
      }
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: crmKeys.all })
    },
  })
}

export function useUpdateClient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: ClientInput }) => {
      const parsed = clientInputSchema.parse(input)

      const { data, error } = await supabase.from('clients').update(parsed).eq('id', id).select('*')

      if (error) {
        /* Editar para um documento que já é de outro cliente cai no mesmo 23505. */
        if (isUniqueViolation(error)) throw await findConflictingClient(error, parsed, id)
        throw error
      }
      /*
        `clients_update_crm_editor` filtra por USING: sem can_edit no menu `crm`
        (nem ser Diretor), nenhuma linha é alcançada e o PostgREST devolve zero
        linhas, sem erro. Sem esta conferência a tela diria "atualizado com
        sucesso" e nada teria mudado.
      */
      assertRowAffected(
        data,
        'Nenhum cliente foi alterado. É preciso permissão de edição no CRM.',
      )
      return data![0]
    },
    /* `crmKeys.all` é prefixo de listagem E de detalhe: uma invalidação cobre as duas. */
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: crmKeys.all })
    },
  })
}

export function useDeleteClient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('clients').delete().eq('id', id).select('id')
      if (error) throw error
      assertRowAffected(
        data,
        'Nenhum cliente foi excluído. É preciso permissão de edição no CRM.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: crmKeys.all })
    },
  })
}

/* ── CEP ───────────────────────────────────────────────────────────────── */

/*
  CONSULTA DE CNPJ — pedido do usuário, e não existe no original.

  BrasilAPI (`brasilapi.com.br/api/cnpj/v1/<cnpj>`): pública, sem chave, sem
  limite declarado para uso desta ordem, e com CORS liberado — o que importa
  porque quem chama é o navegador de quem cadastra, não um servidor nosso.
  Testada com um CNPJ real do escritório antes de entrar.

  Mesma disciplina do ViaCEP logo abaixo: a resposta passa por Zod antes de
  encostar no formulário. É entrada externa, e a tela vai escrever o que vier
  dela dentro de um cadastro de cliente.

  O QUE ELA NÃO FAZ: gravar. A consulta devolve valores para o formulário, e
  quem grava é quem clicar em salvar. Preencher e salvar sozinho transformaria
  um erro de digitação de CNPJ numa troca silenciosa de razão social.

  Falha de rede, CNPJ inexistente e resposta fora do formato devolvem null, e o
  formulário não muda — a tela avisa.
*/
export function useLookupCnpj() {
  return useMutation({
    mutationFn: async (cnpj: string): Promise<CompanyLookup | null> => {
      const digits = cnpj.replace(/\D/g, '')
      if (digits.length !== 14) return null

      try {
        const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`)
        if (!response.ok) return null

        const parsed = brasilApiCnpjResponseSchema.safeParse(await response.json())
        if (!parsed.success) return null

        const d = parsed.data
        return {
          legalName: d.razao_social ?? '',
          tradeName: d.nome_fantasia ?? '',
          /* A API devolve o CEP sem pontuação; a máscara da tela formata. */
          zipcode: d.cep ?? '',
          street: d.logradouro ?? '',
          number: d.numero ?? '',
          complement: d.complemento ?? '',
          district: d.bairro ?? '',
          city: d.municipio ?? '',
          state: d.uf ?? '',
          status: d.descricao_situacao_cadastral ?? '',
          mainActivity: d.cnae_fiscal_descricao ?? '',
        }
      } catch {
        return null
      }
    },
  })
}

/*
  Consulta de CEP do ClientForm.jsx original (ViaCEP, no `onBlur` do campo).

  Está aqui, e não no componente, pela regra do CLAUDE.md: acesso a dado sai de
  hook. E a resposta passa por Zod antes de encostar no formulário — é entrada
  externa, e o original a espalha direto no estado sem conferir nada.

  Falha de rede, CEP inexistente e resposta fora do formato devolvem null e o
  formulário não muda, como no original (que só escreve no console).
*/
export function useLookupZipcode() {
  return useMutation({
    mutationFn: async (zipcode: string): Promise<ZipcodeAddress | null> => {
      const digits = zipcode.replace(/\D/g, '')
      if (digits.length !== 8) return null

      try {
        const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
        if (!response.ok) return null

        const parsed = viaCepResponseSchema.safeParse(await response.json())
        if (!parsed.success || parsed.data.erro) return null

        return {
          street: parsed.data.logradouro ?? '',
          district: parsed.data.bairro ?? '',
          city: parsed.data.localidade ?? '',
          state: parsed.data.uf ?? '',
        }
      } catch {
        return null
      }
    },
  })
}

/*
  OS ENDEREÇOS DE OBRA DO CLIENTE, um por projeto — o "histórico" pedido pelo
  escritório (0101).

  O cadastro guarda UMA obra, e o cliente com dois projetos tem duas. A lista sai
  de onde cada obra de fato mora: o CONTRATO, que é o retrato gravado dela; e,
  para a negociação que ainda não tem contrato deste cliente, o BRIEFING enviado.
*/
export type ClientSiteAddress = {
  key: string
  source: 'contract' | 'briefing'
  title: string
  detail: string
  address: string
  city: string | null
  state: string | null
  date: string
  /*
    Para onde a linha leva. Contrato: o PROJETO dele quando há exatamente um
    (`projects.contract_id`, lado único da ligação — um contrato pode gerar mais
    de um, e aí não há escolha certa; mesma regra da 0045), senão a ficha do
    contrato. Briefing: a negociação dele.
  */
  contractId: string | null
  projectId: string | null
  negotiationId: string | null
}

export function useClientSiteAddresses(clientId: string | null | undefined) {
  return useQuery({
    queryKey: [...crmKeys.all, 'site-addresses', clientId ?? ''] as const,
    enabled: Boolean(clientId),
    queryFn: async (): Promise<ClientSiteAddress[]> => {
      const [contratos, briefings] = await Promise.all([
        supabase
          .from('contracts')
          .select(
            'id, contract_number, project_name, negotiation_id, created_at, site_zipcode, site_street, site_number, site_complement, site_city, site_state',
          )
          .eq('client_id', clientId!),
        supabase
          .from('client_intakes')
          .select(
            'id, negotiation_id, submitted_at, created_at, site_zipcode, site_street, site_number, site_complement, site_district, site_city, site_state',
          )
          .eq('client_id', clientId!)
          .eq('status', 'submitted'),
      ])

      if (contratos.error) throw contratos.error
      if (briefings.error) throw briefings.error

      const comContrato = new Set(
        (contratos.data ?? []).flatMap((contrato) => (contrato.negotiation_id ? [contrato.negotiation_id] : [])),
      )
      const semContrato = (briefings.data ?? []).filter(
        (briefing) => !briefing.negotiation_id || !comContrato.has(briefing.negotiation_id),
      )

      const negociacaoIds = [
        ...new Set(semContrato.flatMap((briefing) => (briefing.negotiation_id ? [briefing.negotiation_id] : []))),
      ]
      const contratoIds = (contratos.data ?? []).map((contrato) => contrato.id)
      const projetosPorContrato = new Map<string, string[]>()
      if (contratoIds.length > 0) {
        const { data, error } = await supabase.from('projects').select('id, contract_id').in('contract_id', contratoIds)
        if (error) throw error
        for (const projeto of data ?? []) {
          if (!projeto.contract_id) continue
          projetosPorContrato.set(projeto.contract_id, [...(projetosPorContrato.get(projeto.contract_id) ?? []), projeto.id])
        }
      }
      const projetoDoContrato = (contratoId: string) => {
        const projetos = projetosPorContrato.get(contratoId) ?? []
        return projetos.length === 1 ? projetos[0] : null
      }

      const nomes = new Map<string, string>()
      if (negociacaoIds.length > 0) {
        const { data, error } = await supabase.from('negotiations').select('id, name').in('id', negociacaoIds)
        if (error) throw error
        for (const negociacao of data ?? []) nomes.set(negociacao.id, negociacao.name)
      }

      const lista: ClientSiteAddress[] = [
        ...(contratos.data ?? []).map((contrato) => ({
          key: `contract:${contrato.id}`,
          source: 'contract' as const,
          title: contrato.project_name?.trim() || `Contrato ${contrato.contract_number}`,
          detail: `Contrato ${contrato.contract_number}`,
          address: formatAddress({
            street: contrato.site_street,
            number: contrato.site_number,
            complement: contrato.site_complement,
            city: contrato.site_city,
            state: contrato.site_state,
            zipcode: contrato.site_zipcode,
          }),
          city: contrato.site_city,
          state: contrato.site_state,
          date: contrato.created_at,
          contractId: contrato.id,
          projectId: projetoDoContrato(contrato.id),
          negotiationId: contrato.negotiation_id,
        })),
        ...semContrato.map((briefing) => ({
          key: `briefing:${briefing.id}`,
          source: 'briefing' as const,
          title: (briefing.negotiation_id && nomes.get(briefing.negotiation_id)) || 'Briefing',
          detail: 'Briefing, ainda sem contrato',
          address: formatAddress({
            street: briefing.site_street,
            number: briefing.site_number,
            complement: briefing.site_complement,
            district: briefing.site_district,
            city: briefing.site_city,
            state: briefing.site_state,
            zipcode: briefing.site_zipcode,
          }),
          city: briefing.site_city,
          state: briefing.site_state,
          date: briefing.submitted_at ?? briefing.created_at,
          contractId: null,
          projectId: null,
          negotiationId: briefing.negotiation_id,
        })),
      ]

      return lista
        .filter((item) => item.address !== '')
        .sort((a, b) => b.date.localeCompare(a.date))
    },
  })
}

/* ── Pessoas do cadastro (migration 0102) ──────────────────────────────── */

export function useClientPeople(clientId: string | null | undefined) {
  return useQuery({
    queryKey: crmKeys.people(clientId),
    enabled: Boolean(clientId),
    queryFn: async (): Promise<ClientPerson[]> => {
      const { data, error } = await supabase
        .from('client_people')
        .select('*')
        .eq('client_id', clientId!)
        .order('display_order', { ascending: true })
        .order('name', { ascending: true })

      if (error) throw error
      return data ?? []
    },
  })
}

export type ClientPersonInput = {
  name: string
  relationship: string
  tax_id: string | null
  birth_date: string | null
  email: string | null
  phone: string | null
  notes: string | null
  is_contract_signer: boolean
}

/*
  Grava uma pessoa do cadastro. `id` nulo é pessoa nova.

  A permissão é a do CRM (`client_people_*_crm_editor`), a mesma de editar o
  cliente: quem confere o briefing no Pipeline e não edita o CRM consegue ver,
  não gravar — e a tela diz isso em vez de deixar o banco recusar calado.
*/
export function useSaveClientPerson() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async ({
      id,
      clientId,
      input,
    }: {
      id: string | null
      clientId: string
      input: ClientPersonInput
    }) => {
      const semPermissao = 'Não foi possível salvar. É preciso permissão de edição no CRM.'

      if (id) {
        const { data, error } = await supabase
          .from('client_people')
          .update(input)
          .eq('id', id)
          .select('id')

        if (error) throw error
        assertRowAffected(data, semPermissao)
        return id
      }

      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')

      const { data, error } = await supabase
        .from('client_people')
        .insert({ ...input, tenant_id: tenantId, client_id: clientId })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: crmKeys.all })
    },
  })
}

export function useDeleteClientPerson() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('client_people').delete().eq('id', id).select('id')
      if (error) throw error
      assertRowAffected(data, 'Não foi possível remover. É preciso permissão de edição no CRM.')
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: crmKeys.all })
    },
  })
}
