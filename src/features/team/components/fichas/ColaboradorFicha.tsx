import { useMemo, useState } from 'react'
import { Lock, Mail, Pencil } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  EmptyLine,
  EntityList,
  Field,
  Fields,
  FilteredSection,
  FinDoor,
  FinDoors,
  FooterButton,
  MetaItem,
  Pill,
  Section,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useListFilter,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useActivityRecorteRows } from '@/features/activities/hooks'
import { parseAtvRecorte, rowInAtvRecorte } from '@/features/activities/recortes'
import ActivityEntityRow from '@/features/activities/components/fichas/ActivityEntityRow'
import { useCurrentCollaborator } from '@/features/auth/hooks'
import { useExecutiveProjectsRecorte } from '@/features/dashboards/hooks'
import { plural } from '@/features/financial/components/fichas/rows'
import { usePhaseLabel, usePhaseOptions } from '@/features/kanban/hooks'
import { useCollaboratorProjectSummaries } from '@/features/projects/hooks'
import ProjectEntityRow from '@/features/projects/components/fichas/ProjectEntityRow'
import { projectDims, projectText } from '@/features/projects/list-filter'
import { COLLABORATOR_AREA, COLLABORATOR_ROLE, COLLABORATOR_STATUS, labelOf } from '@/lib/enums'
import { todayLocal } from '@/lib/period'
import { useCollaboratorDetail } from '../../hooks'
import type { Collaborator } from '../../types'
import EditarColaborador from '../EditarColaborador'
import PermissoesManager from '../PermissoesManager'

/*
  FICHA DO COLABORADOR — no molde das fichas do protótipo (prototypes/
  janelas.html). O protótipo não desenha esta ficha; ela usa as mesmas peças.

  Dados (função, área, e-mail, carga horária, login) · Atividades (duas portas
  para os recortes de atividades da pessoa — abertas e em atraso — e as abertas
  por prazo, cada uma abrindo a própria ficha) · Projetos em que é responsável
  (comercial ou operacional, qualquer status), com a porta "Ativos no Fluxo":
  a mesma conta da linha dela na Capacidade do time do Painel Executivo, que é
  outra régua (só ativos, responsável no card do Fluxo do Projeto).

  As atividades que aparecem são as que a RLS deixa quem está olhando ler
  (migration 0059): quem não tem o menu Atividades vê só as próprias e as de
  quem coordena. A ficha não promete mais do que isso.

  RODAPÉ — Editar e Permissões, os gestos da tela Equipe, que é só do Diretor.
  Para os demais a ficha é leitura.
*/
export function useColaboradorLabel(id: string): DetailLabel | null {
  const { data } = useCollaboratorDetail(id)
  return data ? { crumb: data.name, title: data.name } : null
}

const SHOWN = 8

function Atividades({ collaborator }: { collaborator: Collaborator }) {
  const today = todayLocal()
  const abertasDef = useMemo(() => parseAtvRecorte(`atividades.abertas.de.${collaborator.id}`), [collaborator.id])
  const atrasadasDef = useMemo(() => parseAtvRecorte(`atividades.atrasadas.de.${collaborator.id}`), [collaborator.id])
  const doneDef = useMemo(() => parseAtvRecorte(`atividades.concluidas.d30.de.${collaborator.id}`), [collaborator.id])
  const openQuery = useActivityRecorteRows(abertasDef, today)
  const doneQuery = useActivityRecorteRows(doneDef, today)
  const done = doneQuery.data?.length ?? 0
  const rows = openQuery.data ?? []
  const late = atrasadasDef ? rows.filter((row) => rowInAtvRecorte(row, atrasadasDef, today)) : []
  const loading = openQuery.isLoading

  return (
    <Section title="Atividades" dica="jf-colab" aside={rows.length ? plural(rows.length, 'aberta', 'abertas') : undefined}>
      {openQuery.isError ? (
        <EmptyLine>Não foi possível carregar as atividades.</EmptyLine>
      ) : (
        <>
          <FinDoors>
            <FinDoor
              to={{ kind: 'recorte', id: `atividades.abertas.de.${collaborator.id}` }}
              label="Abertas"
              value={loading ? '…' : String(rows.length)}
              sub="não iniciadas e em andamento"
              ariaLabel={`${rows.length} atividades abertas: ver a lista`}
            />
            <FinDoor
              to={{ kind: 'recorte', id: `atividades.atrasadas.de.${collaborator.id}` }}
              label="Em atraso"
              value={loading ? '…' : String(late.length)}
              sub="prazo antes de hoje"
              crit={late.length > 0}
              ariaLabel={`${late.length} atividades em atraso: ver a lista`}
            />
            <FinDoor
              to={{ kind: 'recorte', id: `atividades.concluidas.d30.de.${collaborator.id}` }}
              label="Concluídas"
              value={doneQuery.isLoading ? '…' : String(done)}
              sub="nos últimos 30 dias"
              ariaLabel={`${done} atividades concluídas nos últimos 30 dias: ver a lista`}
            />
          </FinDoors>
          {rows.length ? (
            <div className="mt-3">
              <EntityList>
                {rows.slice(0, SHOWN).map((row, i) => (
                  <ActivityEntityRow key={row.id} activity={row} first={i === 0} showPerson={false} />
                ))}
              </EntityList>
              {rows.length > SHOWN ? (
                <EmptyLine>
                  E mais {plural(rows.length - SHOWN, 'atividade aberta', 'atividades abertas')} em "Abertas".
                </EmptyLine>
              ) : null}
            </div>
          ) : loading ? null : (
            <div className="mt-3">
              <EmptyLine>Nenhuma atividade aberta.</EmptyLine>
            </div>
          )}
        </>
      )}
    </Section>
  )
}

/*
  PROJETOS EM QUE É RESPONSÁVEL com mais de 5 ganham a barra de filtro
  (prototypes/janelas-filtro-v2.html): Fase · Status · Cliente, sem ordenar. A
  porta "Ativos no Fluxo" fica embaixo da barra, onde estava embaixo do
  cabeçalho.
*/
function Projetos({ collaboratorId, collaboratorName }: { collaboratorId: string; collaboratorName: string }) {
  const projectsQuery = useCollaboratorProjectSummaries(collaboratorId)
  const phaseLabel = usePhaseLabel()
  const phaseOptions = usePhaseOptions()
  const projects = projectsQuery.data ?? []
  const dims = projectDims(phaseLabel, phaseOptions)
  const filter = useListFilter('projetos', projects, {
    noun: ['projeto', 'projetos'],
    text: projectText(phaseLabel),
    dims: [dims.fase, dims.status, dims.cliente],
  })
  const fluxoId = `projetos.fluxo.c-${collaboratorId}`
  const fluxo = useExecutiveProjectsRecorte({ k: 'fluxo', scopeProjectId: null, collaboratorId })
  const fluxoCount = fluxo.data?.rows.length ?? 0
  return (
    <FilteredSection
      filter={filter}
      label="Projetos em que é responsável"
      searchIn="projeto, fase, responsável"
      subtitle={collaboratorName}
      aside={projects.length || undefined}
      lead={
        fluxo.isError ? null : (
          <div className="mb-3">
            <FinDoors>
              <FinDoor
                to={{ kind: 'recorte', id: fluxoId }}
                label="Ativos no Fluxo"
                value={fluxo.isLoading ? '…' : String(fluxoCount)}
                sub="responsável no card do Fluxo do Projeto"
                ariaLabel={`${fluxoCount} projetos ativos no Fluxo do Projeto: ver a lista`}
              />
            </FinDoors>
          </div>
        )
      }
      fallback={
        projectsQuery.isLoading ? (
          <EmptyLine>Carregando projetos…</EmptyLine>
        ) : projectsQuery.isError ? (
          <EmptyLine>Não foi possível carregar os projetos.</EmptyLine>
        ) : projects.length ? null : (
          <EmptyLine>Não é responsável por nenhum projeto.</EmptyLine>
        )
      }
    >
      {(shown, highlight) => (
        <EntityList card>
          {shown.map((project, i) => (
            <ProjectEntityRow key={project.id} project={project} first={i === 0} highlight={highlight} />
          ))}
        </EntityList>
      )}
    </FilteredSection>
  )
}

function Conteudo({ collaborator }: { collaborator: Collaborator }) {
  const { data: me } = useCurrentCollaborator()
  const isDirector = me?.role === 'director'
  const [editando, setEditando] = useState(false)
  const [permissoes, setPermissoes] = useState(false)

  return (
    <>
      <WindowHeader
        title={collaborator.name}
        meta={
          <>
            <StatusBadge status={labelOf(COLLABORATOR_STATUS, collaborator.status)} />
            <Pill>{labelOf(COLLABORATOR_ROLE, collaborator.role)}</Pill>
            {collaborator.email ? <MetaItem icon={Mail}>{collaborator.email}</MetaItem> : null}
          </>
        }
      />
      <WindowBody>
        <Section title="Dados">
          <Fields>
            <Field label="Função">{labelOf(COLLABORATOR_ROLE, collaborator.role)}</Field>
            <Field label="Área">{collaborator.area ? labelOf(COLLABORATOR_AREA, collaborator.area) : null}</Field>
            <Field label="Carga horária">
              {collaborator.weekly_hours != null ? `${collaborator.weekly_hours}h/semana` : null}
            </Field>
            <Field label="Status">{labelOf(COLLABORATOR_STATUS, collaborator.status)}</Field>
            <Field label="Acesso ao sistema">{collaborator.user_id ? 'Com login' : 'Sem login'}</Field>
          </Fields>
        </Section>
        <Atividades collaborator={collaborator} />
        <Projetos collaboratorId={collaborator.id} collaboratorName={collaborator.name} />
      </WindowBody>
      {isDirector ? (
        <WindowFooter>
          <FooterButton onClick={() => setPermissoes(true)}>
            <Lock aria-hidden="true" />
            Permissões
          </FooterButton>
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
        </WindowFooter>
      ) : null}

      {editando ? <EditarColaborador collaborator={collaborator} onClose={() => setEditando(false)} /> : null}
      <Dialog open={permissoes} onOpenChange={setPermissoes}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Permissões de {collaborator.name}</DialogTitle>
          </DialogHeader>
          {permissoes ? (
            <PermissoesManager collaborator={collaborator} isDirector={isDirector} onClose={() => setPermissoes(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

export default function ColaboradorFicha({ id }: { id: string }) {
  const query = useCollaboratorDetail(id)
  return <WindowQuery query={query}>{(collaborator) => <Conteudo collaborator={collaborator} />}</WindowQuery>
}
