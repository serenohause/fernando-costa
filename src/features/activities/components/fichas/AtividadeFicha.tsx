import { useState } from 'react'
import { differenceInMinutes, format, parseISO } from 'date-fns'
import { CheckCircle, FolderOpen, Pencil, Play, User } from 'lucide-react'
import { toast } from 'sonner'
import StatusBadge, { type StatusBadgeTone } from '@/components/shared/StatusBadge'
import {
  DescText,
  EntityLink,
  Field,
  Fields,
  FooterButton,
  LateText,
  MetaItem,
  NoteBox,
  Section,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useCurrentCollaborator, useMenuPermissions } from '@/features/auth/hooks'
import { PRIORITY_LEVEL, WORK_STATUS, labelOf, type PriorityLevel } from '@/lib/enums'
import { formatDateBR } from '@/lib/format'
import { canEditActivity } from '../../execution'
import { describeDatabaseError, useActivityDetail, useCompleteActivity, useStartActivity } from '../../hooks'
import { isOverdue } from '../../list'
import type { ActivityRow } from '../../types'
import EditarAtividade from '../EditarAtividade'

/*
  FICHA DA ATIVIDADE — no molde das fichas do protótipo (prototypes/janelas.html).
  O protótipo não desenha esta ficha; ela usa as mesmas peças.

  Prazos e pessoas · Execução (início, conclusão e o tempo, que é coluna gerada
  pelo banco) · Observações. Projeto, cliente e as pessoas são links para as
  fichas deles.

  RODAPÉ — os gestos que a tela de Atividades já oferece, com a mesma regra:
  quem pode EDITAR a linha (o predicado da policy de UPDATE, `canEditActivity`)
  vê Começar agora / Concluir e Editar. Quem só lê vê a ficha sem rodapé.
*/
export function useAtividadeLabel(id: string): DetailLabel | null {
  const { data } = useActivityDetail(id)
  return data ? { crumb: 'Atividade', title: data.description } : null
}

const PRIORITY_TONE: Record<PriorityLevel, StatusBadgeTone> = {
  low: 'neutral',
  medium: 'amber',
  high: 'rose',
  urgent: 'rose',
}

function minutes(total: number): string {
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`
}

function dateTime(instant: string | null): string | null {
  return instant ? format(parseISO(instant), "dd/MM/yyyy 'às' HH:mm") : null
}

function Conteudo({ activity }: { activity: ActivityRow }) {
  const { canEdit } = useMenuPermissions('activities')
  const { data: me } = useCurrentCollaborator()
  const startMutation = useStartActivity()
  const completeMutation = useCompleteActivity()
  const [editando, setEditando] = useState(false)

  const deleted = Boolean(activity.deleted_at)
  const podeEditar = !deleted && canEditActivity(activity, { canEditMenu: canEdit, collaboratorId: me?.id })
  const late = isOverdue(activity)
  const running =
    activity.status === 'in_progress' && activity.started_at
      ? differenceInMinutes(new Date(), parseISO(activity.started_at))
      : null

  const start = () =>
    startMutation.mutate(activity, {
      onError: (error) => toast.error('Erro ao iniciar: ' + describeDatabaseError(error)),
    })
  const complete = () =>
    completeMutation.mutate(activity, {
      onError: (error) => toast.error('Erro ao concluir: ' + describeDatabaseError(error)),
    })

  return (
    <>
      <WindowHeader
        title={activity.description}
        meta={
          <>
            <StatusBadge status={labelOf(WORK_STATUS, activity.status)} />
            <StatusBadge status={labelOf(PRIORITY_LEVEL, activity.priority)} tone={PRIORITY_TONE[activity.priority]} />
            {activity.collaborator ? (
              <MetaItem icon={User}>
                <EntityLink to={{ kind: 'colaborador', id: activity.collaborator.id }}>
                  {activity.collaborator.name}
                </EntityLink>
              </MetaItem>
            ) : null}
            {activity.project ? (
              <MetaItem icon={FolderOpen}>
                <EntityLink to={{ kind: 'projeto', id: activity.project.id }}>{activity.project.name}</EntityLink>
              </MetaItem>
            ) : null}
          </>
        }
      />
      <WindowBody>
        {deleted ? (
          <NoteBox>
            Esta atividade foi excluída em {formatDateBR(activity.deleted_at)}. Ela continua no Relatório de
            Produtividade porque o trabalho foi feito.
          </NoteBox>
        ) : null}
        <Section title="Prazos e pessoas">
          <Fields>
            <Field label="Início">{formatDateBR(activity.start_date)}</Field>
            <Field label="Prazo">
              {late ? <LateText>{formatDateBR(activity.end_date)} · em atraso</LateText> : formatDateBR(activity.end_date)}
            </Field>
            <Field label="Posição na fila">{activity.execution_order ? `${activity.execution_order}º` : null}</Field>
            <Field label="Responsável">
              {activity.collaborator ? (
                <EntityLink to={{ kind: 'colaborador', id: activity.collaborator.id }}>
                  {activity.collaborator.name}
                </EntityLink>
              ) : null}
            </Field>
            <Field label="Coordenador">
              {activity.coordinator ? (
                <EntityLink to={{ kind: 'colaborador', id: activity.coordinator.id }}>
                  {activity.coordinator.name}
                </EntityLink>
              ) : null}
            </Field>
            <Field label="Prioridade">{labelOf(PRIORITY_LEVEL, activity.priority)}</Field>
            <Field label="Projeto">
              {activity.project ? (
                <EntityLink to={{ kind: 'projeto', id: activity.project.id }}>{activity.project.name}</EntityLink>
              ) : null}
            </Field>
            <Field label="Cliente">
              {activity.client ? (
                <EntityLink to={{ kind: 'cliente', id: activity.client.id }}>{activity.client.name}</EntityLink>
              ) : null}
            </Field>
          </Fields>
        </Section>
        <Section title="Execução">
          <Fields>
            <Field label="Começou em">{dateTime(activity.started_at)}</Field>
            <Field label="Concluída em">{dateTime(activity.completed_at)}</Field>
            <Field label={running !== null ? 'Em execução há' : 'Tempo total'}>
              {running !== null ? minutes(running) : activity.total_minutes ? minutes(activity.total_minutes) : null}
            </Field>
          </Fields>
        </Section>
        {activity.notes?.trim() ? (
          <Section title="Observações">
            <DescText>{activity.notes}</DescText>
          </Section>
        ) : null}
      </WindowBody>
      {podeEditar ? (
        <WindowFooter>
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
          {activity.status === 'not_started' ? (
            <FooterButton primary onClick={start} disabled={startMutation.isPending}>
              <Play aria-hidden="true" />
              Começar agora
            </FooterButton>
          ) : activity.status === 'in_progress' ? (
            <FooterButton primary onClick={complete} disabled={completeMutation.isPending}>
              <CheckCircle aria-hidden="true" />
              Concluir
            </FooterButton>
          ) : null}
        </WindowFooter>
      ) : null}

      {editando ? <EditarAtividade activity={activity} onClose={() => setEditando(false)} /> : null}
    </>
  )
}

export default function AtividadeFicha({ id }: { id: string }) {
  const query = useActivityDetail(id)
  return <WindowQuery query={query}>{(activity) => <Conteudo activity={activity} />}</WindowQuery>
}
