import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { fetchAllPages, mergeById } from '@/lib/fetch-all'
import { accentInsensitivePattern } from '@/lib/search-pattern'
import {
  assertRowAffected,
  describeDatabaseError as describeError,
  WriteError,
  type DatabaseErrorMessages,
} from '@/lib/db-errors'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import { projectKeys } from '@/features/projects/hooks'
import { buildSiteAddress, geocodeAddress, reverseGeocodePin, searchPlaces } from './geocoding'
import {
  describeRejectedPhoto,
  MAP_PHOTOS_BUCKET,
  mapPhotoPath,
  MAX_PHOTOS_PER_PROPERTY,
  SIGNED_URL_TTL_SECONDS,
} from './photos'
import { buildMapPropertyFacets, enrichMapProperties } from './list'
import {
  mapPropertyInputSchema,
  movedPinPositionSchema,
  newPinLocationSchema,
  type MapPropertyInputParsed,
} from './schemas'
import type {
  MapFacetSource,
  MapPropertyPhoto,
  MapPinLocation,
  MapPinPosition,
  MapPropertyFilters,
  MapPropertyInput,
  MapPropertyRow,
  PlaceSearchResult,
  ProjectSiteLocation,
  ReverseGeocodedPin,
} from './types'

export const mapKeys = {
  all: ['map'] as const,
  list: (filters: MapPropertyFilters) => [...mapKeys.all, 'list', filters] as const,
  facets: () => [...mapKeys.all, 'facets'] as const,
  siteLocations: () => [...mapKeys.all, 'site-locations'] as const,
  places: (query: string) => [...mapKeys.all, 'places', query] as const,
  photos: (propertyId: string) => [...mapKeys.all, 'photos', propertyId] as const,
}

/* `PropriedadeMapa.list()` é como o original carrega a tela — a lista inteira. O
   teto é folga para o mapa de um escritório. */
const LIST_LIMIT = 500

const MAP_ERROR_MESSAGES: DatabaseErrorMessages = {
  /*
    O NOME DA CONSTRAINT ANTES DO CÓDIGO, porque `23514` cobre cinco regras
    diferentes nesta tabela e a frase genérica manda procurar no lugar errado.
  */
  map_properties_project_link_exclusive_check:
    'Escolha um projeto da lista OU digite um nome livre — não os dois.',
  map_properties_client_link_exclusive_check:
    'Escolha um cliente da lista OU digite um nome livre — não os dois.',
  map_properties_not_null_island_check:
    'Localização inválida. Reposicione o pin no mapa.',
  map_properties_lat_range_check: 'Localização inválida. Reposicione o pin no mapa.',
  map_properties_lng_range_check: 'Localização inválida. Reposicione o pin no mapa.',
  map_properties_areas_positive_check: 'As áreas informadas precisam ser maiores que zero.',

  /* As FK são COMPOSTAS com `tenant_id` (migration 0057): o projeto ou o cliente
     escolhido não existe mais, ou não é deste escritório. */
  map_properties_project_id_fkey:
    'O projeto escolhido não existe mais neste escritório.',
  map_properties_client_id_fkey: 'O cliente escolhido não existe mais neste escritório.',

  /* Os dois unique de tag. O schema já remove repetidas antes de gravar, então
     chegar aqui significa gravação vinda de outro caminho. */
  map_property_land_types_property_id_land_type_key:
    'Essa propriedade já tem esse tipo de terreno.',
  map_property_purposes_property_id_purpose_key:
    'Essa propriedade já tem essa finalidade.',

  '23502': 'Falta a coordenada do pino. Clique no mapa para marcar o ponto.',
  '23505': 'Já existe um registro com esses dados neste escritório.',
  '23503': 'O projeto ou o cliente escolhido não existe mais neste escritório.',
  '23514':
    'A propriedade está num estado que o sistema não aceita. Confira a localização, as áreas e o vínculo com projeto e cliente.',
}

export function describeDatabaseError(error: unknown): string {
  return describeError(error, MAP_ERROR_MESSAGES)
}

function useTenantId() {
  const { data } = useCurrentCollaborator()
  return data?.tenant_id
}

/* ── Leitura ───────────────────────────────────────────────────────────── */

/*
  UMA consulta traz o pino com tudo o que a tela desenha.

  Os quatro embeds substituem o que o original faz em memória: dois `lookup` por
  id construídos a partir de `Project.filter()` e `Client.list()`
  (MapaProjetos.jsx:257-272) e dois arrays que viraram tabela filha
  (migration 0057).

  O NOME DO RELACIONAMENTO É O DA CONSTRAINT, e aqui não é preferência: as FK
  deste módulo são compostas, e a de projeto alcança DUAS relações — a tabela
  `projects` e a view `project_progress`, que compartilham `(id, tenant_id)`.
  Sem a dica, o PostgREST não escolhe sozinho.

  `visible_in_list` vem junto de propósito — quem decide o que fazer com ele é
  `enrichMapProperties` (list.ts), e o motivo está lá.

  Leitura larga por decisão da policy `map_properties_select_active_collaborator`
  (migration 0058): qualquer colaborador ativo do escritório lê os pinos. Quem
  esconde o item Mapa da sidebar é a permissão de menu, não a RLS.
*/
const MAP_PROPERTIES_SELECT = `
  *,
  project:projects!map_properties_project_id_fkey(id, name, status, project_type, visible_in_list),
  client:clients!map_properties_client_id_fkey(id, name),
  land_types:map_property_land_types!map_property_land_types_map_property_id_fkey(id, land_type),
  purposes:map_property_purposes!map_property_purposes_map_property_id_fkey(id, purpose)
`

/*
  O FILTRO DE FINALIDADE PRECISA DE UM SEGUNDO EMBED, e não do primeiro.

  Recortar direto em `purposes` com `!inner` filtraria as linhas certas E também
  a lista devolvida em cada linha — o pino com três finalidades voltaria com uma,
  e o resumo (PropertySummaryModal.jsx:87) passaria a mostrar só a que foi
  filtrada. Um embed serve para EXIBIR, o outro só para RECORTAR; os dois saem da
  mesma FK e o Postgres resolve pelo índice
  `map_property_purposes_tenant_id_purpose_idx`.
*/
const PURPOSE_MATCH_EMBED = `
  purpose_match:map_property_purposes!map_property_purposes_map_property_id_fkey!inner(map_property_id)
`

/*
  Devolve as linhas JÁ ENRIQUECIDAS (`displayName`, `clientName`, `statusLabel`,
  `cleanAddress`), que é como a tela as usa do começo ao fim — o
  `enrichedProperties` do original (MapaProjetos.jsx:275).

  Pelo `select` do React Query, e não por `useMemo` no componente: a função é
  pura e importada, então a derivação roda uma vez por resposta e não a cada
  render. Os dois filtros que sobraram para o navegador (`filterMapProperties`)
  dependem de estado da tela e continuam lá.
*/
/*
  A BUSCA (padrão de filtro) é em cliente, projeto e endereço, e o nome de cada
  um mora num lugar: o pino tem `project_label`, `client_label` e `address`; o
  projeto e o cliente vinculados têm `name`. Um `or` do PostgREST não atravessa
  embed, então são TRÊS leituras do mesmo recorte — as colunas da linha, o nome
  do projeto (embed `!inner` só para filtrar) e o nome do cliente (idem) —,
  juntas sem repetir. Sem acento, por `accentInsensitivePattern`.

  Vem inteiro, em páginas, sem o teto de 500.
*/
const PROJECT_MATCH_EMBED = `project_match:projects!map_properties_project_id_fkey!inner(id)`
const CLIENT_MATCH_EMBED = `client_match:clients!map_properties_client_id_fkey!inner(id)`

export function useMapProperties(filters: MapPropertyFilters) {
  return useQuery({
    queryKey: mapKeys.list(filters),
    select: enrichMapProperties,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<MapPropertyRow[]> => {
      const needsPurpose = filters.purpose !== 'all'
      const term = filters.search.trim()
      const pattern = term ? accentInsensitivePattern(term) : ''

      const read = (by: 'own' | 'project' | 'client' | null) =>
        fetchAllPages<MapPropertyRow>((from, to) => {
          const embeds = [
            MAP_PROPERTIES_SELECT,
            ...(needsPurpose ? [PURPOSE_MATCH_EMBED] : []),
            ...(by === 'project' ? [PROJECT_MATCH_EMBED] : []),
            ...(by === 'client' ? [CLIENT_MATCH_EMBED] : []),
          ]
          let query = supabase.from('map_properties').select(embeds.join(', '))

          if (filters.city !== 'all') query = query.eq('city', filters.city)
          if (needsPurpose) query = query.eq('purpose_match.purpose', filters.purpose)
          if (by === 'own') {
            query = query.or(
              `project_label.imatch."${pattern}",client_label.imatch."${pattern}",address.imatch."${pattern}"`,
            )
          }
          if (by === 'project') query = query.filter('project_match.name', 'imatch', pattern)
          if (by === 'client') query = query.filter('client_match.name', 'imatch', pattern)

          /*
            A ordem é por criação, decrescente, como o índice
            `map_properties_tenant_id_created_at_idx` prevê. O original não ordena
            nada (desenha o que o `list()` devolver), e a ordem só se vê na lista
            lateral — no mapa, pino não tem ordem.
          */
          return query
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: MapPropertyRow[] | null; error: unknown }>
        })

      if (!pattern) return read(null)
      const rows = mergeById(...(await Promise.all([read('own'), read('project'), read('client')])))
      return rows
        .map(
          ({
            project_match: _p,
            client_match: _c,
            ...row
          }: MapPropertyRow & { project_match?: unknown; client_match?: unknown }) => row as MapPropertyRow,
        )
        .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    },
  })
}

/*
  AS OPÇÕES DOS TRÊS SELECTS, sobre TODAS as propriedades — e por isso uma
  consulta própria.

  No original os dropdowns e as contagens são calculados sobre
  `enrichedProperties`, que é a lista completa (MapaProjetos.jsx:314-332): o
  contador ao lado de "Goiânia (7)" não muda quando outro filtro é aplicado.
  Como aqui a lista já desce recortada, ela não responde mais essa pergunta —
  quem responde é isto.

  Traz só as colunas que as três contagens usam. É a mesma quantidade de LINHAS
  da tabela, e não de dados: sem coordenada, sem endereço, sem loteamento.
*/
const MAP_FACETS_SELECT = `
  id,
  city,
  visual_status,
  project:projects!map_properties_project_id_fkey(id, status, visible_in_list),
  purposes:map_property_purposes!map_property_purposes_map_property_id_fkey(purpose)
`

export function useMapPropertyFacets() {
  return useQuery({
    queryKey: mapKeys.facets(),
    select: buildMapPropertyFacets,
    /* Inteira, em páginas: a contagem de "Goiânia (7)" não pode parar em 500. */
    queryFn: (): Promise<MapFacetSource[]> =>
      fetchAllPages<MapFacetSource>(
        (from, to) =>
          supabase
            .from('map_properties')
            .select(MAP_FACETS_SELECT)
            .order('id')
            .range(from, to) as unknown as PromiseLike<{ data: MapFacetSource[] | null; error: unknown }>,
      ),
  })
}

/*
  A GEOLOCALIZAÇÃO DA OBRA dos projetos — as oito colunas `site_*` (migration
  0057).

  NÃO É O QUE O MAPA DESENHA, e este hook não alimenta a tela de mapa: quem
  desenha é `useMapProperties`. Existe porque a tela de projeto mostra a
  coordenada abaixo do endereço da obra (ProjectForm.jsx:666) e porque o ajuste
  de pino e a geocodificação precisam ler o estado atual antes de gravar.

  Devolve Map por id, como `useProjectProgress` (módulo 5): o cruzamento é por
  `project_id` na tela.

  Só projeto visível, como todas as leituras de projeto do sistema
  (`useProjects`, migration 0032 e o `visivel_em_projetos` das telas do
  original).
*/
const PROJECT_SITE_COLUMNS =
  'id, name, site_address_text, site_lat, site_lng, site_place_id, site_geocode_status, site_geocode_updated_at, site_pin_manual, site_pin_updated_by, site_pin_updated_at'

export function useProjectSiteLocations() {
  return useQuery({
    queryKey: mapKeys.siteLocations(),
    queryFn: async (): Promise<Map<string, ProjectSiteLocation>> => {
      const { data, error } = await supabase
        .from('projects')
        .select(PROJECT_SITE_COLUMNS)
        .eq('visible_in_list', true)
        .limit(LIST_LIMIT)

      if (error) throw error

      const byProject = new Map<string, ProjectSiteLocation>()
      for (const row of data ?? []) byProject.set(row.id, row)
      return byProject
    },
  })
}

/* ── Geocodificação (rede, não banco) ──────────────────────────────────── */

/*
  Os dois provedores externos ficam em hook pela mesma regra do CLAUDE.md que
  tira o Supabase do componente, e com o mesmo desenho de `useLookupZipcode`
  (módulo 2): o `fetch` mora em geocoding.ts, a resposta passa por Zod, e o
  componente só recebe o que já foi conferido.
*/

/* O clique no mapa em modo "Nova Propriedade" (MapaProjetos.jsx:469). Devolve
   null quando o Google não responde — e a tela abre o formulário só com a
   coordenada, como no original (:511). */
export function useReverseGeocodePin() {
  return useMutation({
    mutationFn: async (position: MapPinPosition): Promise<ReverseGeocodedPin | null> =>
      reverseGeocodePin(position.lat, position.lng),
  })
}

/*
  A caixa "Buscar Localização" (MapaProjetos.jsx:565).

  Query e não mutation: a mesma busca repetida devolve o mesmo resultado, e o
  cache poupa CHAMADA COBRADA — o Geocoding do Google custa por consulta, e o
  mesmo termo digitado duas vezes na mesma sessão sai do cache. O DEBOUNCE de
  300ms continua no componente, como no original: ele é sobre a digitação, não
  sobre a consulta.
*/
export function useSearchPlaces(query: string) {
  const term = query.trim()

  return useQuery({
    queryKey: mapKeys.places(term),
    enabled: term.length >= 3,
    queryFn: async (): Promise<PlaceSearchResult[]> => searchPlaces(term),
    /* A única falha que `searchPlaces` levanta é a chave recusada, e ela não
       melhora na terceira tentativa — repetir só gastaria chamada. */
    retry: false,
  })
}

/* ── Escrita: o pino ───────────────────────────────────────────────────── */

/*
  Sincroniza as tags de uma propriedade com o que o formulário deixou na lista.

  No original os dois campos são arrays dentro da própria linha, reescritos
  inteiros a cada gravação. Aqui são linhas: só o que mudou é tocado, o unique
  `(map_property_id, tag)` impede repetição, e remover uma tag é um DELETE — que
  exige a mesma permissão de editar a propriedade (`can_edit_menu('map')`,
  migration 0058).

  Mesmo desenho de `syncBrands` (módulo 8) e `syncServices` (módulo 3), e pelo
  mesmo motivo: apagar tudo e reinserir trocaria o id de tags que ninguém tocou.

  DUAS FUNÇÕES E NÃO UMA GENÉRICA: a diferença entre elas é o nome da tabela e o
  da coluna, e os dois são literais que o tipo gerado do Supabase precisa
  conhecer em tempo de compilação. Uma função parametrizada trocaria a conferência
  de tipo do cliente por um `as` — o que é caro justamente aqui, onde a coluna
  errada gravaria finalidade dentro de tipo de terreno.
*/
function partitionTags(existing: { id: string; value: string }[], desired: string[]) {
  const wanted = new Set(desired)
  const present = new Set(existing.map((row) => row.value))

  return {
    toRemove: existing.filter((row) => !wanted.has(row.value)).map((row) => row.id),
    toAdd: desired.filter((tag) => !present.has(tag)),
  }
}

async function syncLandTypes(
  propertyId: string,
  tenantId: string,
  desired: string[],
): Promise<void> {
  const { data, error: readError } = await supabase
    .from('map_property_land_types')
    .select('id, land_type')
    .eq('map_property_id', propertyId)

  if (readError) throw readError

  const { toRemove, toAdd } = partitionTags(
    (data ?? []).map((row) => ({ id: row.id, value: row.land_type })),
    desired,
  )

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from('map_property_land_types')
      .delete()
      .in('id', toRemove)
    if (error) throw error
  }

  if (toAdd.length > 0) {
    const { error } = await supabase.from('map_property_land_types').insert(
      toAdd.map((land_type) => ({
        tenant_id: tenantId,
        map_property_id: propertyId,
        land_type,
      })),
    )
    if (error) throw error
  }
}

async function syncPurposes(
  propertyId: string,
  tenantId: string,
  desired: string[],
): Promise<void> {
  const { data, error: readError } = await supabase
    .from('map_property_purposes')
    .select('id, purpose')
    .eq('map_property_id', propertyId)

  if (readError) throw readError

  const { toRemove, toAdd } = partitionTags(
    (data ?? []).map((row) => ({ id: row.id, value: row.purpose })),
    desired,
  )

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from('map_property_purposes')
      .delete()
      .in('id', toRemove)
    if (error) throw error
  }

  if (toAdd.length > 0) {
    const { error } = await supabase.from('map_property_purposes').insert(
      toAdd.map((purpose) => ({
        tenant_id: tenantId,
        map_property_id: propertyId,
        purpose,
      })),
    )
    if (error) throw error
  }
}

/*
  `visual_status` DESCREVE PINO SEM PROJETO, e por isso só é gravado nesse caso.

  O original manda o campo em toda gravação, vinculada ou não (MapaProjetos.jsx:
  556 e :763). Em pino vinculado o formulário esconde o seletor
  (ProjectForm.jsx:355) e a tela lê o status do PROJETO (list.ts,
  `resolveStatusLabel`): o valor gravado ali nunca aparece para ninguém, e mente
  para quem for depurar ou tirar relatório da coluna.

  Omitir a coluna é o que dá para fazer sem migration. Consequências, as duas
  desejadas: no INSERT vinculado o banco aplica o default 'not_started' (a coluna
  é NOT NULL, migration 0057) e no UPDATE o valor anterior fica intacto — o que
  preserva o status visual de um pino que foi vinculado a projeto e um dia for
  desvinculado. Tornar a coluna nullable, que seria o remédio completo, é
  mudança de schema e está reportada, não feita.
*/
function visualStatusColumn(parsed: MapPropertyInputParsed) {
  return parsed.project_id ? {} : { visual_status: parsed.visual_status }
}

/*
  Criar o pino (MapaProjetos.jsx:527), no MODO NÃO-INTRUSIVO que o próprio
  original descreve: "apenas criar registro de pin. Sem criar projeto, sem
  alterar projeto, sem alterar cliente" (:537). Vincular um pino a um projeto
  grava `project_id` aqui e não encosta em `projects`.

  AS COLUNAS SÃO LISTADAS UMA A UMA, e não espalhadas do formulário, por causa de
  três campos que NÃO vêm dele:

  - `lat`/`lng`, `city` e `state` vêm do clique e do reverse geocoding
    (`MapPinLocation`), não do formulário.
  - `address` vem do FORMULÁRIO, e aqui está uma correção. O original mostra o
    endereço detectado num input editável (ProjectForm.jsx:421-425) e grava
    `modalData.address`, o valor de ANTES da edição (MapaProjetos.jsx:546): o
    que a pessoa digitou é descartado sem aviso, embora o mesmo campo funcione
    na EDIÇÃO (:762). Agora os dois modos gravam o que está no campo. Quando
    ninguém edita nada, `parsed.address` é o próprio endereço do clique, que é o
    valor com que o formulário abre — o caso comum não muda.
  - `visual_status` SÓ É GRAVADO EM PINO SEM PROJETO, e isso também é correção.
    O original grava o campo em toda criação, inclusive nas vinculadas (:556),
    onde o formulário nem mostra o seletor (ProjectForm.jsx:355) e a LEITURA
    ignora o valor (list.ts, `resolveStatusLabel`) — coluna com valor que ninguém
    lê em metade das linhas, e que engana quem for depurar. Omitir a coluna é o
    máximo que dá para fazer sem migration: ela é NOT NULL com default
    'not_started' (0057), então no INSERT vinculado o banco ainda escreve o
    default. Deixá-la nula exigiria mudar o schema, e isso não foi feito aqui.
*/
export function useCreateMapProperty() {
  const queryClient = useQueryClient()
  const tenantId = useTenantId()

  return useMutation({
    mutationFn: async ({
      location,
      input,
    }: {
      location: MapPinLocation
      input: MapPropertyInput
    }) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')

      const pin = newPinLocationSchema.parse(location)
      const parsed = mapPropertyInputSchema.parse(input)

      const { data, error } = await supabase
        .from('map_properties')
        .insert({
          tenant_id: tenantId,
          lat: pin.lat,
          lng: pin.lng,

          project_id: parsed.project_id,
          project_label: parsed.project_label,
          client_id: parsed.client_id,
          client_label: parsed.client_label,

          address: parsed.address,
          city: pin.city,
          state: pin.state,

          land_area_m2: parsed.land_area_m2,
          project_area_m2: parsed.project_area_m2,

          subdivision_name: parsed.subdivision_name,
          subdivision_block: parsed.subdivision_block,
          subdivision_lot: parsed.subdivision_lot,

          ...visualStatusColumn(parsed),
        })
        .select('id')
        .single()

      if (error) throw error

      await syncLandTypes(data.id, tenantId, parsed.land_types)
      await syncPurposes(data.id, tenantId, parsed.purposes)
      return data.id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.all })
    },
  })
}

/*
  "Editar Informações" (MapaProjetos.jsx:744).

  NÃO TOCA em `lat`, `lng`, `city` nem `state`: a lista de campos é a do original
  (:752-764), e lá `city`/`state` ficam congelados no que o reverse geocoding
  gravou na criação. Mover o pino é `useMoveMapPropertyPin`.
*/
export function useUpdateMapProperty() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: MapPropertyInput }) => {
      const parsed = mapPropertyInputSchema.parse(input)
      /* `visual_status` sai do resto das colunas e volta só quando a regra de
         `visualStatusColumn` deixa. */
      const { land_types, purposes, visual_status: _visualStatus, ...columns } = parsed

      const { data, error } = await supabase
        .from('map_properties')
        .update({ ...columns, ...visualStatusColumn(parsed) })
        .eq('id', id)
        .select('id, tenant_id')

      if (error) throw error
      /*
        Escrita negada pela RLS em UPDATE não vira erro: a linha só não é
        alcançada e o PostgREST devolve zero linhas. Sem esta conferência a tela
        diria "Informações atualizadas" e nada teria mudado.
      */
      assertRowAffected(
        data,
        'Nenhuma propriedade foi alterada. É preciso permissão de edição em Mapa de Projetos.',
      )

      /* O `tenant_id` das tags sai da LINHA alcançada, e não do claim da sessão:
         é o mesmo que a FK composta vai cobrar. */
      await syncLandTypes(id, data[0].tenant_id, land_types)
      await syncPurposes(id, data[0].tenant_id, purposes)
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.all })
    },
  })
}

/*
  "Ajustar Localização": arrastar o pino e salvar (MapaProjetos.jsx:380-398).

  DUAS COLUNAS, e não a linha inteira — é exatamente o que o original manda
  (:393-396), e é o que evita que salvar uma posição reescreva vínculo, tags e
  áreas com a cópia que o navegador tinha em mãos.

  Este é o pino de `map_properties`. O pino da OBRA (`projects.site_lat`) é
  outro dado, com outro provedor, e NÃO tem mutation de ajuste manual: o
  original não tem essa tela. Ver `useGeocodeProjectSite`.
*/
export function useMoveMapPropertyPin() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, position }: { id: string; position: MapPinPosition }) => {
      const { lat, lng } = movedPinPositionSchema.parse(position)

      const { data, error } = await supabase
        .from('map_properties')
        .update({ lat, lng })
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A localização não foi alterada. É preciso permissão de edição em Mapa de Projetos.',
      )
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.all })
    },
  })
}

/*
  "Remover do Mapa" (MapaProjetos.jsx:1267).

  As tags somem junto, por cascade — elas são parte do pino. O projeto e o
  cliente vinculados NÃO somem, que é o que o próprio diálogo do original promete
  ("O projeto vinculado continuará existindo normalmente", :1328).

  AS FOTOS SOMEM EM DOIS TEMPOS, e é por isso que os caminhos são colhidos ANTES
  do DELETE: a linha de `map_property_photos` vai junto por cascade, mas o
  OBJETO no bucket não — Storage não tem FK (migration 0130). Depois do DELETE
  não há mais como saber quais eram. A varredura é best-effort, como nos módulos
  8 e 11: falhar nela deixa arquivo órfão, e não desfaz a remoção do pino.
*/
export function useDeleteMapProperty() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const paths = await collectPhotoPaths(id)

      const { data, error } = await supabase
        .from('map_properties')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'Nenhuma propriedade foi removida. É preciso permissão de edição em Mapa de Projetos.',
      )

      await removePhotoObjects(paths)
      return id
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.all })
    },
  })
}

/* ── Escrita: a geolocalização da obra ─────────────────────────────────── */

/*
  Porta de `updateProjectGeolocation` (geocoding.jsx:67).

  A PARTE QUE FALA COM O BANCO MORA AQUI, e não em geocoding.ts, pela regra do
  CLAUDE.md: a função do original faz `Project.filter`, decide e faz
  `Project.update`; aqui a decisão e as duas idas ao banco viram mutation, e
  geocoding.ts fica com o que é só rede e texto.

  No original quem chama isto é a tela de CONTRATOS, ao aprovar um contrato que
  gerou projeto (Contracts.jsx:205 e :594) — não o mapa. Vive na feature de mapa
  porque o dado que ela grava é geolocalização, e é aqui que a geolocalização
  deste sistema está descrita inteira.

  O `site_pin_manual` É CONFERIDO, e a conferência é código morto — aqui e no
  original. O campo nunca vira `true` lá (as três escritas o põem em `false`:
  ProjectForm.jsx:63 e :127, geocoding.jsx:109), e aqui também não, porque
  ninguém escreve nessa coluna. A proteção existe escrita e nunca liga.

  Houve uma mutation que a ligava (`useAdjustProjectSitePin`), pedida por engano
  no briefing deste módulo e apagada em seguida: ajustar o pino da OBRA é tela
  que o original não tem, e gravar `site_pin_manual = true` faria este
  recálculo passar a ser recusado — mudança de comportamento, não migração. A
  conferência fica porque descreve a coluna corretamente; o que não existe é
  quem ligue o interruptor.

  Devolve o mesmo formato do original — `{ success }` e não exceção — porque a
  tela de contratos ignora a falha de propósito: contrato aprovado não deixa de
  ser aprovado porque o endereço não geocodificou.
*/
export function useGeocodeProjectSite() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      contractId,
      forceRecalculate = false,
    }: {
      contractId: string
      forceRecalculate?: boolean
    }): Promise<{ success: boolean; error?: string }> => {
      const { data: contract, error: contractError } = await supabase
        .from('contracts')
        .select('id, site_street, site_number, site_complement, site_city, site_state, site_zipcode')
        .eq('id', contractId)
        .maybeSingle()

      if (contractError) throw contractError
      if (!contract) return { success: false, error: 'Contrato não encontrado' }

      /*
        O ORIGINAL VAI NA DIREÇÃO CONTRÁRIA: lá `contract.project_id` aponta para
        o projeto (geocoding.jsx:68). Aqui a FK é `projects.contract_id`
        (migration 0032, "lado único da ligação") — mesma relação, do outro lado.

        `limit(1)` porque a coluna NÃO é única: o fluxo cria um projeto por
        contrato, mas nada no schema impede dois. O mais antigo é o que nasceu
        com o contrato. O original não passa por isso — ele já chega com o id.
      */
      const { data: project, error: projectError } = await supabase
        .from('projects')
        .select('id, site_pin_manual')
        .eq('contract_id', contract.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (projectError) throw projectError
      if (!project) return { success: false, error: 'Projeto não vinculado' }

      if (project.site_pin_manual && !forceRecalculate) {
        return { success: false, error: 'Pin manual - recalculo não permitido' }
      }

      const siteAddress = buildSiteAddress(contract)
      if (!siteAddress) return { success: false, error: 'Endereço vazio' }

      const result = await geocodeAddress(siteAddress)
      const geocodedAt = new Date().toISOString()

      const { data, error } = await supabase
        .from('projects')
        .update(
          result.success
            ? {
                site_address_text: siteAddress,
                site_lat: result.lat,
                site_lng: result.lng,
                site_place_id: result.place_id,
                site_geocode_status: 'ok' as const,
                site_geocode_updated_at: geocodedAt,
                /* Só no recálculo forçado, como no original (geocoding.jsx:109). */
                ...(forceRecalculate ? { site_pin_manual: false } : {}),
              }
            : {
                site_address_text: siteAddress,
                site_geocode_status: 'failed' as const,
                site_geocode_updated_at: geocodedAt,
              },
        )
        .eq('id', project.id)
        .select('id')

      if (error) throw error
      /*
        Gravar geolocalização de obra passa pela policy de `projects` (menu
        `projects`, migration 0033), e NÃO pela do mapa: quem só tem `map` move
        pino do mapa e não escreve isto. É a consequência que a 0058 registra.
      */
      assertRowAffected(
        data,
        'A localização da obra não foi gravada. É preciso permissão de edição em Projetos.',
      )

      return result.success ? { success: true } : { success: false, error: result.error }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.siteLocations() })
      /* A gravação é em `projects`: quem lê a tela de Projetos precisa saber. */
      void queryClient.invalidateQueries({ queryKey: projectKeys.all })
    },
  })
}

/* ── As fotos da propriedade: bucket privado `map-property-photos` ─────── */

/*
  AS FOTOS DE UM PINO, JÁ COM O ENDEREÇO ASSINADO.

  UMA consulta ao banco e UMA assinatura em lote (`createSignedUrls`), e não uma
  assinatura por foto: um terreno com dez fotos seriam dez requisições para
  desenhar um carrossel.

  A CONSULTA SÓ ACONTECE COM O BALÃO ABERTO (`enabled`). As fotos NÃO vêm no
  embed da lista de propriedades de propósito: a tela carrega até 500 pinos de
  uma vez (`LIST_LIMIT`), e pendurar a lista de fotos em cada um faria toda
  abertura do mapa pagar por um carrossel que quase nunca é aberto.

  O CACHE VALE MENOS QUE A ASSINATURA. `staleTime` é o TTL menos um minuto:
  guardar a resposta por mais tempo que isso serviria endereço vencido, e o
  quadro quebraria sem motivo visível. É a mesma conta do módulo 11.

  FOTO QUE NÃO ASSINA FICA NA LISTA com `url` nulo, em vez de sumir — a foto
  existe, o que faltou foi o endereço. Ver o comentário do tipo
  `MapPropertyPhoto`.
*/
export function useMapPropertyPhotos(propertyId: string | null) {
  const id = propertyId ?? ''

  return useQuery({
    queryKey: mapKeys.photos(id),
    enabled: id !== '',
    staleTime: (SIGNED_URL_TTL_SECONDS - 60) * 1000,
    gcTime: (SIGNED_URL_TTL_SECONDS - 60) * 1000,
    queryFn: async (): Promise<MapPropertyPhoto[]> => {
      const { data, error } = await supabase
        .from('map_property_photos')
        .select('*')
        .eq('map_property_id', id)
        /* `display_order` empata de propósito (migration 0130); `created_at`
           desempata, então duas fotos enviadas juntas saem na ordem em que
           entraram. */
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true })

      if (error) throw error

      const rows = data ?? []
      if (rows.length === 0) return []

      const { data: signed, error: signError } = await supabase.storage
        .from(MAP_PHOTOS_BUCKET)
        .createSignedUrls(
          rows.map((row) => row.file_path),
          SIGNED_URL_TTL_SECONDS,
        )

      /*
        Falhar a assinatura NÃO derruba a consulta: o carrossel desenha os
        quadros de "foto indisponível", que dizem a verdade, em vez de a tela
        inteira virar erro.
      */
      if (signError) {
        console.error('[map] falha ao assinar as fotos da propriedade:', signError)
        return rows.map((row) => ({ ...row, url: null }))
      }

      const urlByPath = new Map<string, string>()
      for (const item of signed ?? []) {
        if (item.error || !item.signedUrl || !item.path) continue
        urlByPath.set(item.path, item.signedUrl)
      }

      return rows.map((row) => ({ ...row, url: urlByPath.get(row.file_path) ?? null }))
    },
  })
}

/*
  ENVIAR FOTOS.

  A ORDEM DOS PASSOS É O QUE IMPEDE ARQUIVO ÓRFÃO, e é a mesma dos módulos 8 e
  11: sobe o objeto, grava a linha, e se a gravação falhar APAGA o objeto que
  acabou de subir e levanta o erro — senão sobraria um arquivo pago que ninguém
  alcança.

  UM DE CADA VEZ, e não `Promise.all`: em série a primeira recusa (formato,
  tamanho, permissão) interrompe o resto, em vez de subir cinco fotos para
  descobrir que nenhuma podia ser gravada.

  O TETO DE FOTOS É CONFERIDO AQUI E SÓ AQUI. Não existe constraint no banco
  para ele: `MAX_PHOTOS_PER_PROPERTY` é limite de tela — o carrossel fica
  impraticável muito antes disso — e não regra de negócio. Quem chamar por fora
  passa, e isso está certo.

  `display_order` CONTINUA DE ONDE A ÚLTIMA PAROU, e por isso a contagem atual é
  lida antes. Duas pessoas enviando ao mesmo tempo podem gravar o mesmo número:
  o banco aceita (não há unique no par), e a leitura desempata por `created_at`.
  Trocar isso por um número garantido custaria uma trava por propriedade para
  ordenar uma fita de imagens.
*/
export function useUploadMapPropertyPhotos() {
  const queryClient = useQueryClient()
  const { data: collaborator } = useCurrentCollaborator()
  const tenantId = collaborator?.tenant_id
  const uploadedById = collaborator?.id ?? null

  return useMutation({
    mutationFn: async ({ propertyId, files }: { propertyId: string; files: File[] }) => {
      if (!tenantId) throw new WriteError('Escritório não identificado na sua sessão.')
      if (files.length === 0) return propertyId

      /* UMA consulta responde as DUAS perguntas do envio: quantas fotos já
         existem (o teto) e qual o maior `display_order` (a próxima posição). A
         coluna é um smallint por linha, então trazer todas custa menos que uma
         segunda ida ao banco. */
      const { data: existing, error: existingError } = await supabase
        .from('map_property_photos')
        .select('display_order')
        .eq('map_property_id', propertyId)

      if (existingError) throw existingError

      const rows = existing ?? []

      if (rows.length + files.length > MAX_PHOTOS_PER_PROPERTY) {
        throw new WriteError(
          `Esta propriedade aceita no máximo ${MAX_PHOTOS_PER_PROPERTY} fotos.`,
        )
      }

      let nextOrder = rows.reduce((maior, row) => Math.max(maior, row.display_order), -1) + 1

      for (const file of files) {
        const rejected = describeRejectedPhoto(file)
        if (rejected) throw new WriteError(rejected)

        const path = mapPhotoPath(tenantId, propertyId, file)

        const { error: uploadError } = await supabase.storage
          .from(MAP_PHOTOS_BUCKET)
          .upload(path, file, { contentType: file.type, upsert: false })

        if (uploadError) throw uploadError

        const { error } = await supabase.from('map_property_photos').insert({
          tenant_id: tenantId,
          map_property_id: propertyId,
          file_path: path,
          file_name: file.name,
          mime_type: file.type,
          /* Arquivo de zero byte é legítimo do ponto de vista de quem envia, e a
             coluna tem `byte_size is null or byte_size > 0` (migration 0130).
             Nulo diz "não há tamanho a registrar", que é a verdade. */
          byte_size: file.size > 0 ? file.size : null,
          display_order: nextOrder,
          uploaded_by_id: uploadedById,
        })

        if (error) {
          await removePhotoObjects([path])
          throw error
        }

        nextOrder += 1
      }

      return propertyId
    },
    onSuccess: (propertyId) => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.photos(propertyId) })
    },
  })
}

/*
  REMOVER UMA FOTO: a linha primeiro, o objeto depois.

  Banco antes do Storage, como nos módulos 8 e 11, e pelo mesmo motivo: remoção
  negada pela RLS não alcança linha nenhuma, e aí o arquivo continua lá — que é
  a verdade que a tela segue mostrando. Se o Storage falhar depois, sobra um
  órfão, que é o estado que a migration 0130 registra como pendência declarada.
*/
export function useDeleteMapPropertyPhoto() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, propertyId }: { id: string; propertyId: string }) => {
      const { data: existing, error: readError } = await supabase
        .from('map_property_photos')
        .select('file_path')
        .eq('id', id)
        .maybeSingle()

      if (readError) throw readError

      const { data, error } = await supabase
        .from('map_property_photos')
        .delete()
        .eq('id', id)
        .select('id')

      if (error) throw error
      assertRowAffected(
        data,
        'A foto não foi removida. É preciso permissão de edição em Mapa de Projetos.',
      )

      const arquivoRemovido = existing?.file_path
        ? await removePhotoObjects([existing.file_path])
        : true

      return { propertyId, arquivoRemovido }
    },
    onSuccess: ({ propertyId }) => {
      void queryClient.invalidateQueries({ queryKey: mapKeys.photos(propertyId) })
    },
  })
}

/*
  Os caminhos de todas as fotos de um pino, colhidos ANTES de ele ser apagado —
  é a única hora em que ainda dá para saber quais eram.
*/
async function collectPhotoPaths(propertyId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('map_property_photos')
    .select('file_path')
    .eq('map_property_id', propertyId)

  if (error) throw error
  /* `file_path` é NOT NULL: a linha só existe porque há arquivo. */
  return (data ?? []).map((row) => row.file_path)
}

/*
  Apagar objeto do bucket é sempre EFEITO SECUNDÁRIO: quando isto roda, a linha
  do banco já sumiu. Falhar aqui deixa um arquivo órfão e não pode desfazer o
  que já aconteceu no banco. Por isso não levanta exceção.

  MAS DEVOLVE SE DEU CERTO, e a tela usa isso. A frase do diálogo promete que a
  foto "sai da propriedade e do armazenamento"; quando a segunda metade falha, o
  arquivo continua lá, legível por quem souber o caminho DENTRO do próprio
  escritório. Dizer "Foto removida" nesse caso seria a tela afirmando o que não
  aconteceu.

  A única remoção que NÃO passa por aqui é o passo de compensação do upload, que
  precisa falhar junto com a gravação.
*/
async function removePhotoObjects(paths: string[]): Promise<boolean> {
  if (paths.length === 0) return true

  const { error } = await supabase.storage.from(MAP_PHOTOS_BUCKET).remove(paths)
  if (error) {
    console.error('[map] falha ao remover foto do Storage:', error)
    return false
  }
  return true
}
