import { isPrivate } from '@/lib/privacy'
import { useState } from 'react'
import { CalendarX, Check, Clock, FolderOpen, Landmark, Link2, Pencil, User } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  EmptyLine,
  EntityLink,
  EntityList,
  Field,
  Fields,
  FooterButton,
  MetaItem,
  Money,
  NoteBox,
  Section,
  Timeline,
  TimelineStep,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  LateText,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import { situacaoDaCobranca, useCobrancasPorParcela, type CobrancaDaParcela } from '@/features/asaas/cobranca'
import PainelDaCobranca from '@/features/asaas/components/PainelDaCobranca'
import ContractEntityRow from '@/features/contracts/components/fichas/ContractEntityRow'
import ClientEntityRow from '@/features/crm/components/fichas/ClientEntityRow'
import { useProjectSummary } from '@/features/projects/hooks'
import ProjectEntityRow from '@/features/projects/components/fichas/ProjectEntityRow'
import { PAYMENT_METHOD, labelOf } from '@/lib/enums'
import { formatCurrencyBRL, formatCurrencyWhole, formatDateBR } from '@/lib/format'
import { todayLocal } from '@/lib/period'
import { useReceivableDetail, type ReceivableDetail } from '../../hooks'
import { useBaixaDeParcela } from '../BaixaDeParcela'
import { EditarParcela } from '../EditarConta'
import { lateDays, plural, receivableStatusLabel } from './rows'

/*
  FICHA DA PARCELA (prototypes/janelas.html, `vParcela`).

  Dados · Origem (contrato, projeto e cliente, cada um abrindo a própria ficha
  na mesma janela) · Histórico de cobrança. Rodapé: Editar (o formulário de
  hoje), Ver cobrança / Gerar cobrança (o PainelDaCobranca de hoje, por cima) e
  Marcar como Pago (o gesto de hoje, com a pergunta da cobrança aberta).

  PERMISSÕES, as da tela de Recebíveis: Editar, Gerar cobrança e Marcar como
  Pago só para quem edita o menu `receivables` (ou Diretor). "Ver cobrança"
  fica para todos — o painel é leitura, e emitir lá dentro continua barrado por
  `podeEmitir`.

  O HISTÓRICO DE COBRANÇA é a cobrança viva da parcela no Asaas
  (`useCobrancasPorParcela`, a mesma leitura que o painel faz), contada como
  linha do tempo: gerada → paga pelo cliente → crédito na conta, ou vencida, ou
  aguardando. Sem cobrança, a frase da baixa manual.
*/

const nome = (d: ReceivableDetail) =>
  d.installment_number && d.installment_total ? `Parcela ${d.installment_number}/${d.installment_total}` : 'Parcela'

export function useParcelaLabel(id: string): DetailLabel | null {
  const { data } = useReceivableDetail(id)
  return data ? { crumb: nome(data), title: data.description } : null
}

const BILLING_TYPE_LABEL: Record<string, string> = {
  UNDEFINED: 'Boleto + PIX',
  BOLETO: 'Boleto',
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão',
}

function Historico({ parcela, cobranca }: { parcela: ReceivableDetail; cobranca: CobrancaDaParcela | undefined }) {
  if (!cobranca) {
    const method = parcela.payment_method ? labelOf(PAYMENT_METHOD, parcela.payment_method) : null
    return (
      <NoteBox>
        {parcela.status === 'paid'
          ? `Baixa manual${method ? ` (${method})` : ''} em ${formatDateBR(parcela.payment_date)}. Nenhuma cobrança no Asaas para esta parcela.`
          : 'Nenhuma cobrança gerada no Asaas para esta parcela.'}
      </NoteBox>
    )
  }
  const situacao = situacaoDaCobranca(cobranca)
  const billing = BILLING_TYPE_LABEL[cobranca.billing_type] ?? cobranca.billing_type
  return (
    <Timeline>
      <TimelineStep
        icon={Link2}
        title="Cobrança gerada no Asaas"
        sub={[billing, cobranca.invoice_number ? `fatura nº ${isPrivate() ? '••••' : cobranca.invoice_number}` : null]
          .filter(Boolean)
          .join(' · ')}
        when={formatDateBR(cobranca.created_at.slice(0, 10))}
      />
      {situacao.desfecho === 'paga' ? (
        <>
          <TimelineStep
            icon={Check}
            tone="ok"
            title="Pago pelo cliente"
            sub={situacao.linha}
            when={formatDateBR(cobranca.client_payment_date ?? cobranca.payment_date) || '—'}
          />
          {cobranca.credit_date ? (
            <TimelineStep
              icon={Landmark}
              tone="ok"
              title="Crédito na conta"
              sub={cobranca.net_value !== null ? `Valor líquido ${formatCurrencyBRL(cobranca.net_value)}` : undefined}
              when={formatDateBR(cobranca.credit_date)}
            />
          ) : null}
        </>
      ) : cobranca.status === 'OVERDUE' ? (
        <TimelineStep
          icon={CalendarX}
          tone="crit"
          title="Cobrança vencida no Asaas"
          sub="Sem pagamento até hoje"
          when={formatDateBR(cobranca.due_date)}
        />
      ) : situacao.desfecho === 'aberta' ? (
        <TimelineStep
          icon={Clock}
          title="Aguardando pagamento"
          sub={`Vence em ${formatDateBR(cobranca.due_date)}`}
          when="—"
        />
      ) : (
        <TimelineStep icon={Clock} title={situacao.rotulo} sub={situacao.linha} when="—" />
      )}
    </Timeline>
  )
}

function Conteudo({ parcela }: { parcela: ReceivableDetail }) {
  const today = todayLocal()
  const { canEdit } = useMenuPermissions('receivables')
  const cobrancasQuery = useCobrancasPorParcela()
  const projectQuery = useProjectSummary(parcela.project_id)
  const baixa = useBaixaDeParcela()
  const [editando, setEditando] = useState(false)
  const [painel, setPainel] = useState(false)

  const cobranca = cobrancasQuery.data?.get(parcela.id)
  const situacao = cobranca ? situacaoDaCobranca(cobranca) : null
  const aberta = parcela.status !== 'paid'

  const origem = [
    parcela.contract ? <ContractEntityRow key="k" contract={parcela.contract} /> : null,
    projectQuery.data ? <ProjectEntityRow key="p" project={projectQuery.data} /> : null,
    parcela.client ? <ClientEntityRow key="c" client={parcela.client} /> : null,
  ].filter(Boolean)

  return (
    <>
      <WindowHeader
        title={parcela.description}
        meta={
          <>
            <StatusBadge status={receivableStatusLabel(parcela)} />
            {parcela.client ? (
              <MetaItem icon={User}>
                <EntityLink to={{ kind: 'cliente', id: parcela.client.id }}>{parcela.client.name}</EntityLink>
              </MetaItem>
            ) : null}
            {parcela.project ? (
              <MetaItem icon={FolderOpen}>
                <EntityLink to={{ kind: 'projeto', id: parcela.project.id }}>{parcela.project.name}</EntityLink>
              </MetaItem>
            ) : null}
          </>
        }
      />
      <WindowBody>
        <Section title="Dados">
          <Fields>
            <Field label="Valor">
              <Money large>{formatCurrencyWhole(parcela.value)}</Money>
            </Field>
            <Field label="Vencimento">
              {formatDateBR(parcela.due_date)}
              {parcela.is_overdue ? (
                <small>
                  <LateText>há {plural(lateDays(parcela.due_date, today), 'dia', 'dias')}</LateText>
                </small>
              ) : null}
            </Field>
            <Field label="Pagamento">{parcela.payment_date ? formatDateBR(parcela.payment_date) : null}</Field>
            <Field label="Forma de pagamento">
              {parcela.payment_method ? labelOf(PAYMENT_METHOD, parcela.payment_method) : null}
            </Field>
            <Field label="Parcela">
              {parcela.installment_number && parcela.installment_total
                ? `${parcela.installment_number} de ${parcela.installment_total}`
                : null}
            </Field>
            <Field label="Emissão">{parcela.issue_date ? formatDateBR(parcela.issue_date) : null}</Field>
          </Fields>
        </Section>
        <Section title="Origem">
          {origem.length ? (
            <EntityList card>{origem}</EntityList>
          ) : (
            <EmptyLine>Parcela avulsa: sem contrato, projeto ou cliente.</EmptyLine>
          )}
        </Section>
        <Section
          title="Histórico de cobrança"
          aside={situacao ? <StatusBadge status={situacao.rotulo} tone={situacao.familia} /> : null}
        >
          <Historico parcela={parcela} cobranca={cobranca} />
        </Section>
      </WindowBody>
      <WindowFooter>
        {canEdit ? (
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
        ) : null}
        {cobranca ? (
          <FooterButton onClick={() => setPainel(true)}>
            <Link2 aria-hidden="true" />
            Ver cobrança
          </FooterButton>
        ) : aberta && canEdit ? (
          <FooterButton onClick={() => setPainel(true)}>
            <Link2 aria-hidden="true" />
            Gerar cobrança
          </FooterButton>
        ) : null}
        {aberta && canEdit ? (
          <FooterButton primary disabled={baixa.pendente} onClick={() => baixa.marcar(parcela)}>
            <Check aria-hidden="true" />
            Marcar como Pago
          </FooterButton>
        ) : null}
      </WindowFooter>

      {editando ? <EditarParcela parcela={parcela} onClose={() => setEditando(false)} /> : null}
      <PainelDaCobranca parcela={parcela} aberto={painel} onFechar={() => setPainel(false)} podeEmitir={canEdit} />
      {baixa.dialogo}
    </>
  )
}

export default function ParcelaFicha({ id }: { id: string }) {
  const query = useReceivableDetail(id)
  return <WindowQuery query={query}>{(parcela) => <Conteudo parcela={parcela} />}</WindowQuery>
}
