import { privateName } from '@/lib/privacy'
import { Activity, BookOpen, ChevronRight, DollarSign, FolderKanban, TrendingUp, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import {
  ClickableStat,
  EntityLink,
  FICHA_ATTR,
  refKey,
  useOpenDetail,
  type DetailRef,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import { Skeleton } from '@/components/ui/skeleton'
import ErrorState from '@/components/shared/ErrorState'
import StatusBadge from '@/components/shared/StatusBadge'
import { InfoTip, TipLabel, type DicaId } from '@/components/shared/info-tip'
import { PROJECT_STATUS, labelOf } from '@/lib/enums'
import { formatCurrencyBRL, formatDateBR } from '@/lib/format'
import { cn } from '@/lib/utils'
import { clientRecorteId } from '@/features/financial/recortes'
import { todayLocal } from '@/lib/period'
import { useClientHistory, type ClientHistory as ClientHistoryData } from '../hooks'

/*
  Porta de projeto-original/src/components/clients/ClientHistory.jsx — mesmos
  quatro indicadores, mesma tabela, mesmas colunas e mesma ordem (mais recente
  primeiro).

  Ficou de fora do módulo 2 com o motivo escrito no cabeçalho de ClientDetail.tsx:
  `projects` e `accounts_receivable` só chegariam nos módulos 5 e 7, e um painel
  de zeros diria "este cliente não fatura nada", que não é verdade — é dado que
  não existia. As duas tabelas subiram; a dívida é esta entrega.

  O QUE MUDA:

  1. A CONSULTA É RECORTADA. O original baixa a lista inteira de projetos e de
     parcelas do escritório e filtra no navegador. Ver `useClientHistory`.

  2. ESTADO DE ERRO. O original não tem: falha de leitura deixa o painel com
     zeros, indistinguível de "cliente sem projeto". Mesma decisão já registrada
     em ClientDetail.tsx para o cadastro em si.

  3. AS CORES SAEM DO TEMA. O original fixa slate/green/blue/orange do Tailwind
     v3 claro; aqui os pares claro/escuro são os mesmos já usados nos crachás do
     resto do sistema.
*/

const RELATIONSHIP: Record<
  ClientHistoryData['relationship'],
  { label: string; className: string }
> = {
  new: { label: 'Novo', className: 'bg-muted text-soft border-border' },
  active: {
    label: 'Ativo',
    className:
      'bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
  },
  recurring: {
    label: 'Recorrente',
    className:
      'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  },
  inactive: {
    label: 'Inativo',
    className:
      'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900',
  },
}

/*
  O INDICADOR. Com `to` (ficha) ou `onActivate` (ação na página), vira o número
  clicável do protótipo (ClickableStat, `button.kpi`): chevron no canto, fundo e
  borda no hover. O conteúdo ganha `pr-6` para o chevron não cobrir o ícone —
  o mesmo recuo do KPI clicável de Minhas Atividades. Tudo em `span` porque
  dentro de `<button>` não cabe `<p>`.
*/
function Indicator({
  label,
  icon: Icon,
  iconClassName,
  children,
  hint,
  to,
  onActivate,
  actionLabel,
  dica,
}: {
  label: string
  icon: LucideIcon
  iconClassName: string
  children: React.ReactNode
  hint?: string
  to?: DetailRef
  onActivate?: () => void
  actionLabel?: string
  /* A dica "i" depois do rótulo (prototypes/dicas.html). */
  dica: DicaId
}) {
  const clickable = Boolean(to || onActivate)
  const body = (
    <span className="flex items-start justify-between gap-3">
      <span className="block min-w-0">
        <span className="flex items-center gap-1 text-sm text-muted-foreground mb-1">
          <TipLabel dica={dica}>{label}</TipLabel>
          {clickable ? (
            <ChevronRight
              className="size-3.5 shrink-0 text-faint group-stat-hover:text-foreground"
              aria-hidden="true"
            />
          ) : null}
        </span>
        {children}
        {hint && <span className="block text-xs text-faint mt-1">{hint}</span>}
      </span>
      <span className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${iconClassName}`}>
        <Icon className="w-5 h-5" />
      </span>
    </span>
  )
  if (!clickable) return <Card className="p-4">{body}</Card>
  const classes =
    'block rounded-xl border bg-card p-4 text-card-foreground shadow-sm hit-focus:ring-2 hit-focus:ring-ring'
  return to ? (
    <ClickableStat to={to} label={actionLabel ?? label} className={classes} cornerChevron={false}>
      {body}
    </ClickableStat>
  ) : (
    <ClickableStat onClick={onActivate!} label={actionLabel ?? label} className={classes} cornerChevron={false}>
      {body}
    </ClickableStat>
  )
}

/*
  A COLUNA DIÁRIO (prototypes/cliente.html): a última da tabela, com o botão
  que abre o Diário do Projeto direto (`diario:<projeto>`, janela larga). A
  linha continua abrindo a ficha do projeto; o botão fica por cima dela (z-1 e
  stopPropagation, como o EntityLink). No celular a tabela rola de lado e a
  coluna gruda à direita, para o Diário não sumir atrás da rolagem. O `z-[2]`
  põe a coluna grudada por cima do valor faturado que passa por baixo dela (o
  EntityLink do valor tem `z-[1]` e, sem isto, apareceria por cima).
*/
const DIARIO_CELL =
  'w-[1%] pr-3 pl-1 text-right max-md:sticky max-md:right-0 max-md:z-[2] max-md:shadow-[inset_1px_0_0_var(--color-border)]'

function DiarioButton({ project }: { project: { id: string; name: string } }) {
  const openDetail = useOpenDetail()
  const to: DetailRef = { kind: 'diario', id: project.id }
  return (
    <button
      type="button"
      {...{ [FICHA_ATTR]: refKey(to) }}
      aria-label={`Abrir Diário do Projeto ${privateName('project', project.id, project.name)}`}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation()
        openDetail(to)
      }}
      className="relative z-[1] inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-[0.8125rem] font-medium whitespace-nowrap text-soft transition-colors select-none hover:bg-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden max-md:h-10"
    >
      <BookOpen className="size-4 shrink-0" aria-hidden="true" />
      Diário
    </button>
  )
}

/* A seção "Projetos do Cliente": o cartão "Projetos" rola até ela e põe o
   foco no título, para o teclado continuar dali. */
const PROJECTS_SECTION_ID = 'cliente-projetos'

function goToProjects() {
  const heading = document.getElementById(PROJECTS_SECTION_ID)
  if (!heading) return
  heading.scrollIntoView({ behavior: 'smooth', block: 'start' })
  heading.focus({ preventScroll: true })
}

export default function ClientHistory({ clientId }: { clientId: string }) {
  const historyQuery = useClientHistory(clientId)
  const openDetail = useOpenDetail()
  const { canView: canViewReceivables } = useMenuPermissions('receivables')

  if (historyQuery.isLoading) {
    return (
      <div className="space-y-6">
        <h3 className="text-lg font-semibold text-foreground">Histórico do Cliente</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  if (historyQuery.isError) {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-foreground">Histórico do Cliente</h3>
        <ErrorState
          title="Não foi possível carregar o histórico"
          description="Os projetos e o faturamento deste cliente não foram lidos. O que aparece abaixo estaria errado, então não é mostrado."
          error={historyQuery.error}
          onRetry={() => {
            void historyQuery.refetch()
          }}
        />
      </div>
    )
  }

  const history = historyQuery.data
  if (!history) return null

  const relationship = RELATIONSHIP[history.relationship]

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-foreground mb-4">Histórico do Cliente</h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Indicator
            label="Projetos"
            dica="cl-projetos"
            icon={FolderKanban}
            iconClassName="bg-blue-100 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400"
            onActivate={history.projects.length > 0 ? goToProjects : undefined}
            actionLabel={`Projetos: ${history.totalProjects}. Ir para os projetos do cliente`}
          >
            <span className="block text-2xl font-bold text-foreground">{history.totalProjects}</span>
          </Indicator>

          <Indicator
            label="Valor Total Faturado"
            dica="cl-faturado"
            icon={DollarSign}
            iconClassName="bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
            to={
              canViewReceivables && history.totalRevenue > 0
                ? { kind: 'recorte', id: `cli.recebido.${clientId}` }
                : undefined
            }
            actionLabel={`Valor total faturado ${formatCurrencyBRL(history.totalRevenue)}: ver as parcelas pagas`}
          >
            <span className="block text-2xl font-bold text-foreground">
              {formatCurrencyBRL(history.totalRevenue)}
            </span>
          </Indicator>

          <Indicator
            label="Ticket Médio"
            dica="cl-ticket"
            icon={TrendingUp}
            iconClassName="bg-violet-100 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400"
            hint={history.totalProjects > 0 ? 'por projeto' : undefined}
          >
            <span className="block text-2xl font-bold text-foreground">
              {formatCurrencyBRL(history.averageTicket)}
            </span>
          </Indicator>

          <Indicator
            label="Relacionamento"
            dica="cl-relacao"
            icon={Activity}
            iconClassName="bg-muted text-soft"
          >
            <Badge className={`${relationship.className} mt-2 text-sm font-medium px-3 py-1`}>
              {relationship.label}
            </Badge>
          </Indicator>
        </div>
      </div>

      {history.projects.length > 0 ? (
        <div>
          <h4
            id={PROJECTS_SECTION_ID}
            tabIndex={-1}
            className="text-base font-semibold text-foreground mb-3 scroll-mt-4 outline-none"
          >
            Projetos do Cliente
          </h4>
          <Card className="overflow-hidden">
            {/* A tabela rola dentro do próprio container: sem isto a página
                inteira ganha rolagem horizontal no celular. */}
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-elevated border-b border-border">
                  <tr>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Projeto
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Status
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Cidade / UF
                    </th>
                    <th className="text-right text-xs font-medium text-muted-foreground px-4 py-3">
                      <span className="inline-flex items-center gap-1">
                        <InfoTip dica="cl-col-faturado" size="sm" />
                        Valor Faturado
                      </span>
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      <span className="inline-flex items-center gap-1">
                        Última Atividade
                        <InfoTip dica="cl-col-ultima" size="sm" />
                      </span>
                    </th>
                    <th className={cn(DIARIO_CELL, 'py-3 max-md:bg-elevated')}>
                      <span className="sr-only">Diário do Projeto</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.projects.map((project) => (
                    <tr
                      key={project.id}
                      /* A linha abre a ficha do projeto (janela de detalhe); o
                         valor faturado abre as parcelas pagas dele. */
                      onClick={() => openDetail({ kind: 'projeto', id: project.id })}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' || event.target !== event.currentTarget) return
                        event.preventDefault()
                        openDetail({ kind: 'projeto', id: project.id })
                      }}
                      aria-label={`Abrir projeto ${privateName('project', project.id, project.name)}`}
                      className="group hover:bg-elevated transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:bg-elevated focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-foreground">
                          <EntityLink to={{ kind: 'projeto', id: project.id }}>{project.name}</EntityLink>
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={labelOf(PROJECT_STATUS, project.status)} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-muted-foreground">
                          {project.city && project.state
                            ? `${project.city} / ${project.state}`
                            : (project.city ?? project.state ?? '-')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="text-sm font-semibold text-foreground">
                          <EntityLink
                            /* O recorte DO CLIENTE no projeto, e não o do
                               projeto inteiro: o número da coluna conta só as
                               parcelas deste cliente (`belongsToClient`), e a
                               janela tem de somar o mesmo. */
                            to={{
                              kind: 'recorte',
                              id: clientRecorteId(
                                'recebido',
                                clientId,
                                { search: '', scope: { projects: [project.id], contracts: [], methods: [] } },
                                todayLocal(),
                              ),
                            }}
                            enabled={canViewReceivables && project.revenue > 0}
                          >
                            {formatCurrencyBRL(project.revenue)}
                          </EntityLink>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-muted-foreground">
                          {formatDateBR(project.lastActivity.slice(0, 10))}
                        </span>
                      </td>
                      <td className={cn(DIARIO_CELL, 'py-1.5 max-md:bg-card max-md:group-hover:bg-elevated')}>
                        <DiarioButton project={project} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/*
            SÓ APARECE QUANDO OS DOIS NÚMEROS DIVERGEM, e existe para uma pergunta
            que o painel do original provoca e não responde: por que o total
            faturado é maior que a soma da coluna. A resposta é que há parcela
            paga do cliente sem projeto vinculado. Nenhum número muda — muda só a
            chance de isso ser lido como erro de conta.
          */}
          {history.unassignedRevenue > 0 && (
            <p className="text-xs text-muted-foreground mt-3">
              {formatCurrencyBRL(history.unassignedRevenue)} do total faturado não está vinculado a
              um projeto e por isso não aparece na coluna acima.
            </p>
          )}
        </div>
      ) : (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">Nenhum projeto vinculado a este cliente.</p>
        </Card>
      )}
    </div>
  )
}
