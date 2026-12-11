import { ArrowUpRight, Inbox, ListFilter } from 'lucide-react'
import { useLocation } from 'react-router'
import {
  CutNumber,
  CutSummary,
  EmptyLine,
  EntityList,
  FilteredSection,
  FooterButton,
  MetaItem,
  WindowBody,
  WindowError,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useDetailWindow,
  useListFilter,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { usePhaseLabel } from '@/features/kanban/hooks'
import ProjectEntityRow from '@/features/projects/components/fichas/ProjectEntityRow'
import { todayLocal } from '@/lib/period'
import { useExecutiveProjectsRecorte, useStageProjectsRecorte, type ProjetosRecorteData } from '../../hooks'
import {
  parseProjetosRecorte,
  projetosRecorteLabel,
  projetosRecorteScreen,
  projetosRecorteSubtitle,
  projetosRecorteTitle,
  type ProjetosRecorte,
} from '../../recortes'

/*
  RECORTE DE PROJETOS — a lista por trás de um número de projeto nos painéis
  (prototypes/janelas.html, `vRecorte`, no formato do recorte financeiro):
  título do recorte, a régua no subtítulo, o resumo (quantos e o progresso
  médio deles) e as linhas de projeto, cada uma abrindo a ficha do projeto na
  mesma janela. No rodapé, a tela equivalente — omitida quando a janela já está
  sobre ela (o Painel Executivo não manda para o próprio Painel Executivo).

  Substitui a gaveta ExecutiveDrilldownDialog: o conjunto é o mesmo (as mesmas
  funções de executive-projects.ts), agora na janela padrão.

  O id é lido por src/features/dashboards/recortes.ts.

  FILTRO DA LISTA (prototypes/janelas-filtro.html): com mais de 5 linhas, a
  faixa só com a busca (projeto, fase, responsável). O rodapé leva a busca
  quando vai para Projetos; o Painel Executivo não tem busca, e vai sem.
*/
export function useProjetosRecorteLabel(id: string): DetailLabel | null {
  const phaseLabel = usePhaseLabel()
  const def = parseProjetosRecorte(id)
  return def ? projetosRecorteTitle(def, phaseLabel) : null
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function Conteudo({ def, data }: { def: ProjetosRecorte; data: ProjetosRecorteData }) {
  const { goTo } = useDetailWindow()
  const { pathname } = useLocation()
  const phaseLabel = usePhaseLabel()
  const today = todayLocal()
  const title = projetosRecorteTitle(def, phaseLabel)
  const screen = projetosRecorteScreen(def, today)
  const average =
    data.rows.length > 0
      ? Math.round(data.rows.reduce((sum, row) => sum + row.progress_percent, 0) / data.rows.length)
      : 0
  const filter = useListFilter('lista', data.rows, {
    text: (row) => [row.name, phaseLabel(row.current_phase), row.operational_responsible?.name],
  })

  return (
    <>
      <WindowHeader
        title={title.title}
        meta={
          <MetaItem icon={ListFilter}>
            {projetosRecorteSubtitle(def, today, {
              project: data.projectName,
              collaborator: data.collaboratorName,
            })}
          </MetaItem>
        }
      />
      <WindowBody>
        <CutSummary>
          <CutNumber
            label={projetosRecorteLabel(def, phaseLabel)}
            value={plural(data.rows.length, 'projeto', 'projetos')}
          />
          {data.rows.length > 0 ? <CutNumber small label="Progresso médio" value={`${average}%`} /> : null}
        </CutSummary>
        {data.rows.length === 0 ? (
          <EmptyLine icon={Inbox}>Nenhum projeto neste recorte.</EmptyLine>
        ) : (
          <FilteredSection
            filter={filter}
            label="Projetos"
            searchIn="projeto, fase, responsável"
            noun={['projeto', 'projetos']}
          >
            {(shown, highlight) => (
              <EntityList>
                {shown.map((project, i) => (
                  <ProjectEntityRow
                    key={project.id}
                    project={project}
                    card={false}
                    first={i === 0}
                    highlight={highlight}
                  />
                ))}
              </EntityList>
            )}
          </FilteredSection>
        )}
      </WindowBody>
      {pathname === screen.path ? null : (
        <WindowFooter>
          <FooterButton
            onClick={() => goTo(screen.path === '/Projects' ? filter.screenHref(screen.href) : screen.href)}
          >
            {screen.label}
            <ArrowUpRight aria-hidden="true" />
          </FooterButton>
        </WindowFooter>
      )}
    </>
  )
}

function Executivo({ def }: { def: Exclude<ProjetosRecorte, { k: 'etapa' }> }) {
  const query = useExecutiveProjectsRecorte(def)
  return <WindowQuery query={query}>{(data) => <Conteudo def={def} data={data} />}</WindowQuery>
}

function Etapa({ def }: { def: Extract<ProjetosRecorte, { k: 'etapa' }> }) {
  const query = useStageProjectsRecorte(def.stage)
  return <WindowQuery query={query}>{(data) => <Conteudo def={def} data={data} />}</WindowQuery>
}

export default function ProjetosRecorteFicha({ id }: { id: string }) {
  const def = parseProjetosRecorte(id)
  if (!def) return <WindowError onRetry={() => undefined} />
  if (def.k === 'etapa') return <Etapa key={id} def={def} />
  return <Executivo key={id} def={def} />
}
