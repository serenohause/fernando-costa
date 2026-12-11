import { Link, useSearchParams } from 'react-router'
import { z } from 'zod'
import { BookOpen, Info } from 'lucide-react'
import PageHeader from '@/components/shared/PageHeader'
import { countPhrase, joinCount } from '@/components/shared/CountLine'
import {
  FilterBar,
  FilterEmptyState,
  Highlight,
  SearchInput,
  useFilterParams,
} from '@/components/shared/filter-bar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Meter } from '@/components/ui/meter'
import { createPageUrl } from '@/lib/page-url'
import { describeActiveFilters, searchBit } from '@/lib/filter-text'
import { buildTrails, guideAccessKind, guideVisible, isFullGuide, searchTrails } from '../access'
import { GUIDES } from '../guides/index.ts'
import { useHelp } from '../help-context'
import AccessBadge from './AccessBadge'
import GuidePage from './GuidePage'
import ReadCheckbox from './ReadCheckbox'
import ShowOnScreenButton from './ShowOnScreenButton'

/*
  CENTRAL DE AJUDA (`/Ajuda`), fora de `menus`, como `/Perfil`: todo mundo tem,
  e não há permissão a consultar. A trilha é montada pelo acesso da pessoa —
  trilha sem nenhuma tela dela não aparece, e uma linha no rodapé diz quantas
  ficaram de fora.

  Sem estado de carregando/erro próprio: o acesso vem do que o AppLayout já
  carregou, e ele só desenha a página depois disso (ou mostra a tela de erro
  dele). E nunca fica vazia: "Primeiros passos" vale para todo mundo.

  A BUSCA do padrão de filtro (prototypes/filtros.html) fica na linha do título:
  título do guia, trilha e texto dos passos (`searchTrails`). Sem período e sem
  "Filtros" — guia não tem data nem campo a escolher. O termo mora na URL (`q`),
  ao lado de `?guia=`, e o "Sua trilha" continua contando o acesso inteiro: a
  busca recorta o que se vê, não o progresso.
*/
const FILTER_SCHEMA = z.object({ q: z.string() })
const FILTER_DEFAULTS = { q: '' }

export default function HelpCenter() {
  const help = useHelp()
  const [params] = useSearchParams()
  const guideParam = params.get('guia')

  /* `?guia=<chave>`: a página do guia, só se ele é completo e é da pessoa. */
  if (
    guideParam &&
    GUIDES[guideParam] &&
    isFullGuide(GUIDES[guideParam]) &&
    guideVisible(help.access, guideParam)
  ) {
    return <GuidePage key={guideParam} guideKey={guideParam} />
  }

  return <HelpCenterTrails />
}

function HelpCenterTrails() {
  const help = useHelp()
  const filter = useFilterParams(FILTER_SCHEMA, FILTER_DEFAULTS)
  const search = filter.values.q
  const { trails, hiddenTrails } = buildTrails(help.access)
  const shownTrails = searchTrails(trails, search)

  const fullGuides = trails.flatMap((t) => t.full)
  const readCount = fullGuides.filter((k) => help.read.has(k)).length
  const allGuides = trails.reduce((sum, t) => sum + t.visible.length, 0)
  const pct = fullGuides.length ? Math.round((readCount / fullGuides.length) * 100) : 0
  /* A linha de contagem (prototypes/contagens.html): a busca estreita ("3 de 14
     guias"). Local, sem consulta — e por isso sem carregando nem erro. */
  const shownGuides = shownTrails.reduce((sum, t) => sum + t.visible.length, 0)
  const searching = Boolean(search.trim())

  return (
    <div>
      <PageHeader
        title="Central de ajuda"
        count={{
          line: searching
            ? countPhrase(shownGuides, allGuides, ['guia', 'guias'])
            : joinCount(
                countPhrase(allGuides, null, ['guia', 'guias']),
                countPhrase(readCount, null, ['lido', 'lidos']),
              ),
        }}
        tools={
          <FilterBar label="Buscar na ajuda">
            <SearchInput
              value={search}
              onChange={(q) => filter.set({ q })}
              searchIn="guia, trilha, passos"
              dataTour="help-search"
            />
          </FilterBar>
        }
      />

      {/* A frase que era o subtítulo desce para o corpo: a linha sob o título
          passou a ser a contagem (prototypes/contagens.html, decisão 4). */}
      <p className="mb-4 text-sm text-muted-foreground">
        Os guias das telas que você usa, na ordem do caminho do cliente. Leia quando quiser: nada
        aqui é obrigatório.
      </p>

      <Card className="border-0 shadow-xs p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            Sua trilha
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Montada pelo seu acesso: {trails.length} trilhas, {allGuides} guias. Marcar como lido
            é só para você se orientar.
          </p>
        </div>
        <div className="min-w-56">
          <Meter value={pct} size={6} label="Guias lidos" />
          <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
            {readCount} de {fullGuides.length} guias prontos lidos
          </p>
        </div>
      </Card>

      {shownTrails.length === 0 ? (
        <div className="mt-6">
          <FilterEmptyState
            description={describeActiveFilters([searchBit(search)])}
            onReset={filter.reset}
            withPeriod={false}
          />
        </div>
      ) : null}

      {shownTrails.map((trail) => {
        const read = trail.full.filter((k) => help.read.has(k)).length
        const headingId = `trail-${trail.n}`
        return (
          <section
            key={trail.n}
            aria-labelledby={headingId}
            className="rounded-xl bg-card text-card-foreground shadow-xs p-6 mt-6"
          >
            <div className="flex items-start gap-4 mb-4">
              <span
                aria-hidden="true"
                className="w-10 h-10 rounded-2xl bg-muted text-soft flex items-center justify-center font-semibold tabular-nums shrink-0"
              >
                {trail.n}
              </span>
              <div className="flex-1 min-w-0">
                <h2 id={headingId} className="text-lg font-semibold text-foreground">
                  <Highlight text={trail.title} query={search} />
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{trail.desc}</p>
              </div>
              <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums pt-1">
                {trail.full.length ? `${read} de ${trail.full.length} lidos` : 'em breve'}
              </span>
            </div>
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
              {trail.visible.map((key) => (
                <GuideCard key={key} guideKey={key} search={search} />
              ))}
            </div>
          </section>
        )
      })}

      {hiddenTrails > 0 && (
        <p className="mt-6 text-[0.8125rem] text-muted-foreground flex gap-2 items-start">
          <Info className="w-4 h-4 mt-0.5 text-faint shrink-0" />
          <span>
            {hiddenTrails} {hiddenTrails === 1 ? 'trilha não aparece' : 'trilhas não aparecem'}{' '}
            porque {hiddenTrails === 1 ? 'depende' : 'dependem'} de telas que você não tem. Elas
            entram aqui quando o Diretor liberar o menu, em Equipe.
          </span>
        </p>
      )}
    </div>
  )
}

function GuideCard({ guideKey, search }: { guideKey: string; search: string }) {
  const help = useHelp()
  const guide = GUIDES[guideKey]
  const isRead = help.read.has(guideKey)
  const Icon = guide.icon

  return (
    <article className="p-4 rounded-lg border border-border bg-elevated flex flex-col gap-2">
      <div className="flex items-center gap-2.5">
        <span className="w-8 h-8 rounded-lg bg-card border border-border flex items-center justify-center text-soft shrink-0">
          <Icon className="w-4 h-4" />
        </span>
        <h3
          className={`flex-1 min-w-0 text-sm font-medium ${isRead ? 'text-muted-foreground' : 'text-foreground'}`}
        >
          <Highlight text={guide.title} query={search} />
        </h3>
      </div>
      <p className="text-[0.8125rem] text-muted-foreground flex-1">{guide.purpose}</p>
      <div className="flex items-center justify-between gap-2 flex-wrap mt-1">
        {isFullGuide(guide) ? (
          <>
            <span className="flex items-center gap-1 flex-wrap">
              <ShowOnScreenButton guideKey={guideKey} />
              <Button asChild variant="ghost" size="sm" className="text-soft">
                <Link to={`${createPageUrl('Ajuda')}?guia=${guideKey}`}>
                  <BookOpen />
                  Ler guia
                </Link>
              </Button>
            </span>
            <ReadCheckbox
              checked={isRead}
              onChange={(value) => help.setRead(guideKey, value)}
              label="Lido"
            />
          </>
        ) : (
          <>
            <Badge variant="outline" className="whitespace-nowrap bg-elevated text-soft border-border">
              Guia em breve
            </Badge>
            <AccessBadge kind={guideAccessKind(help.access, guide)} />
          </>
        )}
      </div>
    </article>
  )
}
