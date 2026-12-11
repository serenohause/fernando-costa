import { useState } from 'react'
import {
  ArrowRightLeft,
  CheckCircle,
  CircleDot,
  History,
  Pencil,
  Trophy,
  User,
  UserRound,
  XCircle,
} from 'lucide-react'
import StatusBadge, { type StatusBadgeTone } from '@/components/shared/StatusBadge'
import {
  EmptyLine,
  EntityLink,
  EntityList,
  Field,
  Fields,
  FooterButton,
  LateText,
  MetaItem,
  Money,
  MutedText,
  People,
  Person,
  Pill,
  Section,
  DescText,
  Timeline,
  TimelineStep,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  initialsOf,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import { useNegotiationContracts } from '@/features/contracts/hooks'
import ContractEntityRow from '@/features/contracts/components/fichas/ContractEntityRow'
import { useContractProjectSummaries } from '@/features/projects/hooks'
import ProjectEntityRow from '@/features/projects/components/fichas/ProjectEntityRow'
import {
  FUNNEL_STAGE,
  LEAD_ORIGIN,
  LOSS_REASON,
  NEGOTIATION_STATUS,
  labelOf,
  type NegotiationStatus,
} from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR } from '@/lib/format'
import { todayLocal } from '@/lib/period'
import { useNegotiationDetail, useNegotiationHistory, type NegotiationStageEvent } from '../../hooks'
import type { NegotiationRow } from '../../types'
import EditarNegociacao from '../EditarNegociacao'
import { useGanharNegociacao } from '../useGanharNegociacao'

/*
  FICHA DA NEGOCIAÇÃO — no molde das fichas do protótipo (prototypes/janelas.html:
  cabeçalho com tipo, título e crachás; seções; ações no rodapé). O protótipo
  não desenha esta ficha; ela usa as mesmas peças da ficha do contrato.

  Resumo (valor, probabilidade, previsão, etapa, entrada, origem, fechamento e,
  se perdida, o motivo) · Serviços · Responsável (com as trocas, de
  `negotiation_owner_history`) · Contrato gerado e o projeto dele (a ligação é
  `contracts.negotiation_id`) · Histórico de etapas (`negotiation_stage_history`).

  RODAPÉ, para quem edita o Pipeline (a regra da tela): Editar (o
  NegociacaoForm); e, enquanto ATIVA, os dois gestos da aba Ativas — Marcar como
  perdida (o formulário já com status Perdida e a data de hoje) e Marcar como
  ganha (encerra, cria o briefing e copia o link, com "Desfazer").
*/
export function useNegociacaoLabel(id: string): DetailLabel | null {
  const { data } = useNegotiationDetail(id)
  return data ? { crumb: data.name, title: data.name } : null
}

const STATUS_TONE: Record<NegotiationStatus, StatusBadgeTone> = {
  active: 'blue',
  won: 'emerald',
  lost: 'rose',
}

function stageEventTitle(event: NegotiationStageEvent): string {
  if (event.is_backfill) return `Entrou no funil em ${FUNNEL_STAGE[event.funnel_stage]}`
  if (event.previous_status && event.status !== event.previous_status) {
    if (event.status === 'won') return 'Marcada como ganha'
    if (event.status === 'lost') return 'Marcada como perdida'
    return 'Voltou ao funil'
  }
  if (!event.previous_funnel_stage) return `Entrou no funil em ${FUNNEL_STAGE[event.funnel_stage]}`
  return `${FUNNEL_STAGE[event.previous_funnel_stage]} → ${FUNNEL_STAGE[event.funnel_stage]}`
}

function when(instant: string): string {
  const at = new Date(instant)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()}`
}

function ContratoGerado({ negotiationId }: { negotiationId: string }) {
  const contractsQuery = useNegotiationContracts(negotiationId)
  const contracts = contractsQuery.data ?? []
  const first = contracts[0] ?? null
  const projectsQuery = useContractProjectSummaries(first?.id)
  const projects = projectsQuery.data ?? []

  if (contractsQuery.isLoading) return <EmptyLine>Carregando contrato…</EmptyLine>
  if (contractsQuery.isError) return <EmptyLine>Não foi possível carregar o contrato.</EmptyLine>
  if (contracts.length === 0) return <EmptyLine>Nenhum contrato gerado a partir desta negociação.</EmptyLine>
  return (
    <EntityList card>
      {contracts.map((contract, i) => (
        <ContractEntityRow key={contract.id} contract={contract} first={i === 0} />
      ))}
      {projects.map((project) => (
        <ProjectEntityRow key={project.id} project={project} />
      ))}
    </EntityList>
  )
}

function Historico({ negotiation }: { negotiation: NegotiationRow }) {
  const historyQuery = useNegotiationHistory(negotiation.id)
  const stages = historyQuery.data?.stages ?? []
  return (
    <Section title="Histórico de etapas" aside={stages.length || undefined}>
      {historyQuery.isLoading ? (
        <EmptyLine>Carregando histórico…</EmptyLine>
      ) : historyQuery.isError ? (
        <EmptyLine>Não foi possível carregar o histórico.</EmptyLine>
      ) : stages.length === 0 ? (
        <EmptyLine icon={History}>Nenhuma passagem de etapa registrada.</EmptyLine>
      ) : (
        <Timeline>
          {stages.map((event) => (
            <TimelineStep
              key={event.id}
              icon={event.status === 'won' ? Trophy : event.status === 'lost' ? XCircle : CircleDot}
              tone={event.status === 'won' ? 'ok' : event.status === 'lost' ? 'crit' : 'neutral'}
              title={stageEventTitle(event)}
              sub={event.is_backfill ? 'Reconstruído pela data de entrada no funil' : (event.changed_by?.name ?? undefined)}
              when={when(event.changed_at)}
            />
          ))}
        </Timeline>
      )}
    </Section>
  )
}

function Responsavel({ negotiation }: { negotiation: NegotiationRow }) {
  const historyQuery = useNegotiationHistory(negotiation.id)
  /* A primeira linha do histórico é a atribuição de quando a negociação nasceu
     (sem responsável anterior): não é troca. */
  const trocas = (historyQuery.data?.owners ?? []).filter((event) => event.previous_owner)
  return (
    <Section title="Responsável">
      {negotiation.owner ? (
        <People>
          <Person
            initials={initialsOf(negotiation.owner.name)}
            name={
              <EntityLink to={{ kind: 'colaborador', id: negotiation.owner.id }}>{negotiation.owner.name}</EntityLink>
            }
            role="Responsável comercial"
          />
        </People>
      ) : (
        <EmptyLine icon={UserRound}>Sem responsável cadastrado.</EmptyLine>
      )}
      {trocas.length > 0 ? (
        <div className="mt-4">
          <Timeline>
            {trocas.map((event) => (
              <TimelineStep
                key={event.id}
                icon={ArrowRightLeft}
                title={`${event.previous_owner?.name ?? '—'} → ${event.new_owner?.name ?? '—'}`}
                sub={event.changed_by ? `por ${event.changed_by.name}` : undefined}
                when={when(event.changed_at)}
              />
            ))}
          </Timeline>
        </div>
      ) : null}
    </Section>
  )
}

function Conteudo({ negotiation }: { negotiation: NegotiationRow }) {
  const { canEdit } = useMenuPermissions('pipeline')
  const ganhar = useGanharNegociacao()
  const [editando, setEditando] = useState<'edit' | 'lost' | null>(null)
  const today = todayLocal()
  const previsaoVencida =
    negotiation.status === 'active' && Boolean(negotiation.expected_close_date && negotiation.expected_close_date < today)

  return (
    <>
      <WindowHeader
        title={negotiation.name}
        meta={
          <>
            <StatusBadge status={labelOf(NEGOTIATION_STATUS, negotiation.status)} tone={STATUS_TONE[negotiation.status]} />
            <Pill>Etapa: {labelOf(FUNNEL_STAGE, negotiation.funnel_stage)}</Pill>
            {negotiation.client ? (
              <MetaItem icon={User}>
                <EntityLink to={{ kind: 'cliente', id: negotiation.client.id }}>{negotiation.client.name}</EntityLink>
              </MetaItem>
            ) : (
              <MutedText>Sem cliente vinculado</MutedText>
            )}
          </>
        }
      />
      <WindowBody>
        <Section title="Resumo">
          <Fields>
            <Field label="Valor estimado">
              {negotiation.estimated_value != null ? <Money large>{formatCurrencyWhole(negotiation.estimated_value)}</Money> : null}
            </Field>
            <Field label="Probabilidade">
              {negotiation.close_probability != null ? `${negotiation.close_probability}%` : null}
            </Field>
            <Field label="Previsão de fechamento">
              {negotiation.expected_close_date ? (
                previsaoVencida ? (
                  <LateText>{formatDateBR(negotiation.expected_close_date)} · vencida</LateText>
                ) : (
                  formatDateBR(negotiation.expected_close_date)
                )
              ) : null}
            </Field>
            <Field label="Etapa">{labelOf(FUNNEL_STAGE, negotiation.funnel_stage)}</Field>
            <Field label="Entrada no funil">
              {negotiation.funnel_entry_date ? formatDateBR(negotiation.funnel_entry_date) : null}
            </Field>
            <Field label="Origem">
              {negotiation.origin ? (
                <>
                  {labelOf(LEAD_ORIGIN, negotiation.origin)}
                  {negotiation.origin === 'referral' && negotiation.referrer_name ? (
                    <small>por {negotiation.referrer_name}</small>
                  ) : null}
                </>
              ) : null}
            </Field>
            {negotiation.status !== 'active' ? (
              <Field label="Data de fechamento">{negotiation.closed_at ? formatDateBR(negotiation.closed_at) : null}</Field>
            ) : null}
            {negotiation.status === 'lost' ? (
              <Field label="Motivo da perda">
                {negotiation.loss_reason ? labelOf(LOSS_REASON, negotiation.loss_reason) : null}
              </Field>
            ) : null}
            <Field label="Gera contrato">{negotiation.generates_contract ? 'Sim' : 'Não'}</Field>
          </Fields>
          {negotiation.status === 'lost' && negotiation.loss_notes?.trim() ? (
            <div className="mt-4">
              <DescText>{negotiation.loss_notes}</DescText>
            </div>
          ) : null}
        </Section>
        <Section title="Serviços">
          {negotiation.services.length ? (
            <div className="flex flex-wrap gap-1.5">
              {negotiation.services.map((service) => (
                <Pill key={service.service_type_id}>{service.type?.label ?? '—'}</Pill>
              ))}
            </div>
          ) : (
            <EmptyLine>Nenhum serviço marcado.</EmptyLine>
          )}
        </Section>
        <Responsavel negotiation={negotiation} />
        <Section title="Contrato gerado">
          <ContratoGerado negotiationId={negotiation.id} />
        </Section>
        <Historico negotiation={negotiation} />
      </WindowBody>
      {canEdit ? (
        <WindowFooter>
          <FooterButton onClick={() => setEditando('edit')}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
          {negotiation.status === 'active' ? (
            <>
              <FooterButton onClick={() => setEditando('lost')}>
                <XCircle aria-hidden="true" />
                Marcar como perdida
              </FooterButton>
              <FooterButton primary onClick={() => ganhar(negotiation)}>
                <CheckCircle aria-hidden="true" />
                Marcar como ganha
              </FooterButton>
            </>
          ) : null}
        </WindowFooter>
      ) : null}

      {editando ? (
        <EditarNegociacao negotiation={negotiation} lost={editando === 'lost'} onClose={() => setEditando(null)} />
      ) : null}
    </>
  )
}

export default function NegociacaoFicha({ id }: { id: string }) {
  const query = useNegotiationDetail(id)
  return <WindowQuery query={query}>{(negotiation) => <Conteudo negotiation={negotiation} />}</WindowQuery>
}
