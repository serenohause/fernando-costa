import { useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  AlertCircle,
  BookOpen,
  CheckCircle,
  ChevronRight,
  Clock,
  FileDown,
  FileText,
  HardHat,
  Image,
  RefreshCw,
  TrendingUp,
  Users,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import ClientLink from '@/features/crm/components/ClientLink'
import { Button } from '@/components/ui/button'
import { PeriodPicker } from '@/components/shared/filter-bar'
import { rangeOf, todayLocal, type Period } from '@/lib/period'
import ErrorState from '@/components/shared/ErrorState'
import { Meter } from '@/components/ui/meter'
import { BarList, BarListRow, ChartLegend } from '@/features/dashboards/components/chart-parts'
import { TipRow, TipTitle, usePanelTip } from '@/features/dashboards/components/PanelTip'
import { formatDateBR } from '@/lib/format'
import { PROJECT_STATUS, labelOf } from '@/lib/enums'
import { buildDiarySummary, hasPeriodFilter } from '../resumo'
import RelatorioPDFModal from './RelatorioPDFModal'
import { RESUMO_STAT_CARD, type ResumoStatColor } from './diary-styles'
import type {
  DiaryEntryRow,
  DiaryPeriod,
  DiaryProject,
  IssueStatusSlice,
  ProjectIssueRow,
  SiteVisitRow,
} from '../types'
import { usePhaseLabel } from '@/features/kanban/hooks'

/*
  Porta de nova-versao/src/components/diary/resumo/ResumoTab.jsx.

  O filtro de período com os dois campos e o aviso amarelo, o painel de
  informações do projeto, os seis indicadores, o bloco de pendências com os
  quatro contadores, a taxa de resolução com a barrinha, o tempo médio, o gráfico
  de pizza, o bloco de obra, o histórico de revisões, o gráfico de barras das
  principais solicitações, a linha do tempo executiva com o "Ver histórico
  completo", o "Tempo por Etapa" e o botão fixo de gerar relatório são os da
  versão nova, na mesma ordem e com o mesmo microcopy.

  ═══ O QUE MUDA EM RELAÇÃO À VERSÃO NOVA, E POR QUÊ ═══

  1. AS CONTAS SAÍRAM DO COMPONENTE para `../resumo`. Lá são oito `useMemo`
     dentro do JSX; aqui a tela recebe o resumo pronto. Mesmo resultado, e a
     regra deixa de morar na tela que a desenha.
  2. DEFEITO 10 DO PLANO: "Histórico de Revisões", "Tempo por Etapa" e a linha
     "Entrada em Obra" deixam de ser adivinhação sobre o TEXTO do título e passam
     a sair das colunas `system_event`, `to_phase` e `operational_tag`. O motivo
     inteiro está em `../resumo`; o efeito visível é que uma anotação manual
     chamada "Revisão do memorial" não entra mais na conta de revisões do
     projeto. ⚠ As 36 linhas importadas do base44 não têm `from_phase`/`to_phase`
     (de propósito, ver a migration 0069), então as duas seções derivadas contam
     dos eventos novos em diante — e não quebram nem contam errado por causa
     delas.
  3. AS TRÊS CONSULTAS chegam por prop, feitas uma vez pela gaveta. Lá esta aba
     refaz as três que as outras já fizeram.
  4. TRÊS ESTADOS, e não dois: a versão nova só distingue carregando e vazio, e
     falha de leitura deixa a aba com todos os indicadores em zero — que é a
     mesma tela de um projeto sem nenhum registro.
  5. OS GRÁFICOS seguem prototypes/graficos.html (aprovado): a rosca virou
     barra segmentada reta de 28px com o número em cada bloco, a taxa de
     resolução usa o medidor único, e as solicitações viraram barra-lista.
     Cores só por token do tema (`--chart-*` em src/index.css).
  6. QUEM GERA RELATÓRIO é `useCanWriteProjectDiary()`, que a gaveta já leu e
     passa por prop — a mesma regra de `is_project_diary_writer()` (migration
     0070), e não uma segunda regra escrita aqui.
*/

/* ── Os dois blocos de apoio, como no original ─────────────────────────── */

function StatCard({
  label,
  value,
  sub,
  color = 'slate',
  icon: Icon,
}: {
  label: string
  value: number | string | null
  sub?: string
  color?: ResumoStatColor
  icon?: ComponentType<{ className?: string }>
}) {
  return (
    <div className={`rounded-xl border p-3 ${RESUMO_STAT_CARD[color]}`}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70 leading-tight">
          {label}
        </span>
        {Icon && <Icon className="w-3.5 h-3.5 opacity-50" />}
      </div>
      <div className="text-2xl font-bold leading-none">{value ?? '—'}</div>
      {sub && <div className="text-[10px] mt-1 opacity-70 leading-tight">{sub}</div>}
    </div>
  )
}

function SectionTitle({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <div className="h-px flex-1 bg-border" />
      <span className="text-[10px] font-bold tracking-widest text-faint uppercase whitespace-nowrap">
        {children}
      </span>
      <div className="h-px flex-1 bg-border" />
    </div>
  )
}

/*
  A BARRA "Distribuição por status" (`.tall` de prototypes/graficos.html):
  blocos retos de 28px com 2px de vão, o número dentro de cada um só quando o
  bloco tem largura de sobra (24px) — número cortado nunca. Balão por bloco.
*/
function IssueStatusBar({ slices }: { slices: IssueStatusSlice[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState<boolean[]>([])
  const { bind, node } = usePanelTip()
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () =>
      setNarrow(Array.from(el.children, (child) => child.getBoundingClientRect().width < 24))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [slices])

  return (
    <>
      <div
        ref={ref}
        className="flex h-7 gap-[2px]"
        role="img"
        aria-label={slices.map((slice) => `${slice.name} ${slice.value}`).join(', ')}
      >
        {slices.map((slice, i) => (
          <span
            key={slice.name}
            className={`flex h-full cursor-default items-center overflow-hidden px-2 text-xs font-semibold tabular-nums ${slice.fill} ${slice.ink}`}
            style={{ flex: slice.value }}
            {...bind(() => (
              <>
                <TipTitle>{slice.name}</TipTitle>
                <TipRow swatch={slice.fill} label="Pendências" value={`${slice.value} de ${total}`} />
              </>
            ))}
          >
            {narrow[i] ? null : slice.value}
          </span>
        ))}
      </div>
      <div className="mt-2.5">
        <ChartLegend items={slices.map((slice) => ({ label: slice.name, swatch: slice.fill }))} />
      </div>
      {node}
    </>
  )
}

/* "Principais Solicitações / Alterações" — a barra-lista, sem clique. */
function TopRequestsList({ rows }: { rows: { name: string; count: number }[] }) {
  const { bind, node } = usePanelTip()
  const max = Math.max(0, ...rows.map((row) => row.count))
  return (
    <>
      <BarList>
        {rows.map((row) => (
          <BarListRow
            key={row.name}
            label={row.name}
            value={row.count}
            ratio={max > 0 ? row.count / max : 0}
            clickable={false}
            tabIndex={0}
            aria-label={`${row.name}: ${row.count}`}
            {...bind(() => (
              <>
                <TipTitle>{row.name}</TipTitle>
                <TipRow swatch="bg-chart-accent" label="Solicitações" value={row.count} />
              </>
            ))}
          />
        ))}
      </BarList>
      {node}
    </>
  )
}

const RESUMO_PERIOD_DEFAULT: Period = { k: 'all' }
const RESUMO_PERIOD_OPTIONS = { future: false, all: true }

export default function ResumoTab({
  project,
  entries,
  visits,
  issues,
  isLoading,
  error,
  onRetry,
  canEdit,
  onSwitchTab,
}: {
  project: DiaryProject
  entries: DiaryEntryRow[]
  visits: SiteVisitRow[]
  issues: ProjectIssueRow[]
  isLoading: boolean
  error: unknown
  onRetry: () => void
  canEdit: boolean
  onSwitchTab: (tab: 'timeline') => void
}) {
  const phaseLabel = usePhaseLabel()
  /*
    O PERÍODO DO PADRÃO DE FILTRO (prototypes/filtros.html) no lugar dos dois
    campos De/Até. O recorte continua o mesmo (`isInPeriod`, resumo.ts): o que
    tem data fora sai, o que não tem data fica. "Todo o período" é o padrão,
    que é o "sem filtro" de antes; sem os "Próximos", porque o resumo olha o
    que já aconteceu. Estado da gaveta, não da URL (ver ProjectDiaryDrawer).
  */
  const today = todayLocal()
  const [periodPick, setPeriodPick] = useState<Period>(RESUMO_PERIOD_DEFAULT)
  const range = rangeOf(periodPick, today)
  const period: DiaryPeriod = range ? { from: range.from, to: range.to } : { from: '', to: '' }
  const [reportOpen, setReportOpen] = useState(false)

  const summary = useMemo(
    () => buildDiarySummary({ entries, visits, issues, period }),
    [entries, visits, issues, period],
  )

  const filtered = hasPeriodFilter(period)

  if (error) {
    return (
      <ErrorState
        title="Não foi possível carregar o resumo"
        description="Os registros, as visitas e as pendências deste projeto não puderam ser lidos agora."
        error={error}
        onRetry={onRetry}
      />
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3, 4].map((placeholder) => (
          <div key={placeholder} className="h-20 animate-pulse bg-muted rounded-xl" />
        ))}
      </div>
    )
  }

  /* As seis linhas do painel, e cada uma some quando não há o que mostrar —
     como no original (ResumoTab.jsx:261).

     O valor é um nó, e não texto, por causa de uma linha só: o nome do cliente
     abre o cadastro dele, como em todo o resto do sistema. As outras cinco
     continuam sendo texto. */
  const info: [string, ReactNode | null][] = [
    [
      'Cliente',
      project.client ? (
        <ClientLink clientId={project.client.id} name={project.client.name} />
      ) : null,
    ],
    ['Responsável', project.responsible?.name ?? null],
    ['Etapa atual', project.current_phase ? phaseLabel(project.current_phase) : null],
    ['Data de início', project.start_date ? formatDateBR(project.start_date) : null],
    [
      'Entrada em Obra',
      summary.constructionStartDate ? formatDateBR(summary.constructionStartDate) : null,
    ],
    ['Status', project.status ? labelOf(PROJECT_STATUS, project.status) : null],
  ]

  return (
    <div className="space-y-6">
      {/* ── Filtro de período ── */}
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 max-sm:flex-col max-sm:items-stretch">
        {filtered && (
          <p className="mr-auto text-[10px] text-amber-600 dark:text-amber-400">
            ⚠️ Indicadores refletem somente o período filtrado.
          </p>
        )}
        <div role="search" aria-label="Período do resumo">
          <PeriodPicker
            value={periodPick}
            onChange={setPeriodPick}
            options={RESUMO_PERIOD_OPTIONS}
            dateBy="por data do registro"
            today={today}
          />
        </div>
      </div>

      {/* ── Info do projeto ── */}
      <div>
        <SectionTitle>Informações do Projeto</SectionTitle>
        <div className="bg-card rounded-xl border border-border divide-y divide-border text-sm">
          {info.map(([label, value]) =>
            value ? (
              <div key={label} className="flex items-center justify-between px-4 py-2.5">
                <span className="text-xs text-muted-foreground">{label}</span>
                <span className="text-xs font-medium text-foreground">{value}</span>
              </div>
            ) : null,
          )}
        </div>
      </div>

      {/* ── Indicadores gerais ── */}
      <div>
        <SectionTitle>Indicadores</SectionTitle>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <StatCard
            label="Total de registros"
            value={summary.entries.length}
            color="slate"
            icon={BookOpen}
          />
          <StatCard
            label="Solicitações cliente"
            value={summary.requests.length}
            sub={`${
              summary.requests.filter((entry) => entry.status === 'completed').length
            } concluídas`}
            color="amber"
            icon={Users}
          />
          <StatCard
            label="Alterações"
            value={summary.changes.length}
            sub={`${
              summary.changes.filter((entry) => entry.status === 'completed').length
            } concluídas`}
            color="violet"
            icon={RefreshCw}
          />
          <StatCard
            label="Aprovações"
            value={summary.approvals.length}
            color="emerald"
            icon={CheckCircle}
          />
          <StatCard
            label="Revisões"
            value={summary.revisions.length}
            color="sky"
            icon={TrendingUp}
          />
          <StatCard
            label="Visitas à obra"
            value={summary.visits.length}
            color="orange"
            icon={HardHat}
          />
        </div>
      </div>

      {/* ── Pendências ── */}
      <div>
        <SectionTitle>Pendências</SectionTitle>
        {summary.issues.length === 0 ? (
          <p className="text-xs text-faint text-center py-4">Sem pendências registradas.</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <StatCard
                label="Abertas"
                value={summary.openIssues}
                color="rose"
                icon={AlertCircle}
              />
              <StatCard
                label="Em andamento"
                value={summary.inProgressIssues}
                color="amber"
                icon={Clock}
              />
              <StatCard
                label="Resolvidas"
                value={summary.resolvedIssues}
                color="emerald"
                icon={CheckCircle}
              />
              <StatCard label="Canceladas" value={summary.cancelledIssues} color="slate" icon={X} />
            </div>

            <div className="flex gap-4">
              <div className="flex-1 bg-card rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground mb-1">Taxa de resolução</p>
                {summary.resolutionRate !== null ? (
                  <>
                    <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                      {summary.resolutionRate}%
                    </p>
                    <Meter className="mt-2" value={summary.resolutionRate} />
                  </>
                ) : (
                  <p className="text-xs text-faint">—</p>
                )}
              </div>
              <div className="flex-1 bg-card rounded-xl border border-border p-3">
                <p className="text-xs text-muted-foreground mb-1">Tempo médio resolução</p>
                {summary.averageResolutionDays !== null ? (
                  <>
                    <p className="text-xl font-bold text-blue-600 dark:text-blue-400">
                      {summary.averageResolutionDays}
                    </p>
                    <p className="text-[10px] text-faint">dias</p>
                  </>
                ) : (
                  <p className="text-xs text-faint">Dados insuficientes</p>
                )}
              </div>
            </div>

            {summary.issueBar.length > 0 && (
              <div className="bg-card rounded-xl border border-border p-3">
                <p className="text-xs font-medium text-muted-foreground mb-3">
                  Distribuição por status
                </p>
                <IssueStatusBar slices={summary.issueBar} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Obra ── */}
      <div>
        <SectionTitle>Obra</SectionTitle>
        {summary.visits.length === 0 && summary.issues.length === 0 ? (
          <p className="text-xs text-faint text-center py-4 bg-elevated rounded-xl border border-border">
            Projeto ainda não entrou em obra.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <StatCard label="Visitas" value={summary.visits.length} color="blue" icon={HardHat} />
            <StatCard label="Total fotos" value={summary.photoCount} color="slate" icon={Image} />
            <StatCard
              label="Arquivos"
              value={summary.attachmentCount}
              color="slate"
              icon={FileText}
            />
          </div>
        )}
      </div>

      {/* ── Histórico de revisões ── */}
      {summary.revisionHistory.length > 0 && (
        <div>
          <SectionTitle>Histórico de Revisões</SectionTitle>
          <div className="space-y-2">
            {summary.revisionHistory.map((entry, index) => (
              <div
                key={entry.id}
                className="bg-sky-50 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900 rounded-xl px-4 py-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                    Revisão #{index + 1}
                  </span>
                  <span className="text-[10px] text-sky-500 dark:text-sky-500">
                    {formatDateBR(entry.occurrence_date)}
                  </span>
                </div>
                <p className="text-xs text-sky-800 dark:text-sky-300 mt-1">{entry.title}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Gráfico: solicitações por título ── */}
      {summary.topRequests.length > 0 && (
        <div>
          <SectionTitle>Principais Solicitações / Alterações</SectionTitle>
          <div className="bg-card rounded-xl border border-border p-3">
            <TopRequestsList rows={summary.topRequests} />
          </div>
        </div>
      )}

      {/* ── Linha do tempo executiva ── */}
      {summary.executiveTimeline.length > 0 && (
        <div>
          <SectionTitle>Linha do Tempo Executiva</SectionTitle>
          <div className="space-y-2">
            {summary.executiveTimeline.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3">
                <div className="shrink-0 w-2 h-2 rounded-full bg-faint mt-1.5" />
                <div className="flex-1 bg-card rounded-lg border border-border px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-foreground leading-tight">
                      {entry.title}
                    </p>
                    <span className="text-[10px] text-faint shrink-0">
                      {formatDateBR(entry.occurrence_date)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <button
            onClick={() => onSwitchTab('timeline')}
            className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-soft transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
            Ver histórico completo
          </button>
        </div>
      )}

      {/* ── Tempo por etapa ── */}
      {summary.phaseTimeline.length > 0 && (
        <div>
          <SectionTitle>Tempo por Etapa</SectionTitle>
          <div className="space-y-1.5">
            {summary.phaseTimeline.map((step) => (
              <div
                key={step.id}
                className="flex items-center justify-between bg-card border border-border rounded-lg px-3 py-2"
              >
                <p className="text-xs text-soft">{step.title}</p>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-faint">{formatDateBR(step.date)}</span>
                  {step.days !== null && (
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-elevated text-muted-foreground border-border"
                    >
                      {step.days}d
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Gerar relatório ── */}
      {/* `bg-linear-to-t` é o `bg-gradient-to-t` do original escrito no nome que
          o Tailwind v4 usa — mesmo degradê. */}
      {canEdit && (
        <div className="sticky bottom-0 bg-linear-to-t from-card via-card to-transparent pt-4 pb-2">
          <Button
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground gap-2"
            onClick={() => setReportOpen(true)}
          >
            <FileDown className="w-4 h-4" />
            Gerar Relatório
          </Button>
        </div>
      )}

      <RelatorioPDFModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        project={project}
        entries={entries}
        visits={visits}
        issues={issues}
      />
    </div>
  )
}
