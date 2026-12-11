import { SigNote } from '@/components/shared/Sigilo'
import { privateName } from '@/lib/privacy'
import { useState } from 'react'
import { FolderOpen, ListPlus, Pencil, User } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  DescText,
  EmptyLine,
  EntityLink,
  EntityList,
  Field,
  Fields,
  FilteredSection,
  FooterButton,
  MetaItem,
  Money,
  NoteBox,
  ProgressBar,
  Section,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  useListFilter,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import { useReceivablesOf } from '@/features/financial/hooks'
import { describeInstallmentTimes, describeInstallmentValue, splitInstallments } from '@/features/financial/installments'
import { ReceivableEntityRow } from '@/features/financial/components/fichas/rows'
import { useContractProjectSummaries } from '@/features/projects/hooks'
import ProjectEntityRow from '@/features/projects/components/fichas/ProjectEntityRow'
import {
  BILLING_TYPE,
  CONTRACT_STATUS,
  CONTRACT_TYPE,
  INSTALLMENT_FREQUENCY,
  LEAD_ORIGIN,
  PAYMENT_METHOD,
  labelOf,
} from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR } from '@/lib/format'
import { cmpDate } from '@/lib/list-filter'
import { todayLocal } from '@/lib/period'
import { useContractDetail } from '../../hooks'
import type { ReceivableRow } from '@/features/financial/types'
import type { ContractRow } from '../../types'
import EditarContrato from '../EditarContrato'
import GerarParcelasDialog from '../GerarParcelasDialog'
import { useAprovarProposta } from '../useAprovarProposta'

/*
  FICHA DO CONTRATO (prototypes/janelas.html, `vContrato`).

  Resumo · Parcelas (as geradas, cada uma abrindo a ficha da parcela; ou a nota
  de que ainda não foram geradas) · Projeto vinculado · Observações. Rodapé:
  Editar (ContractForm), Aprovar Proposta (só em negociação) e Gerar Parcelas
  (só sem parcelas geradas) — os mesmos gestos e a mesma condição do menu da
  lista de Contratos, para quem edita o menu `contracts`.

  O PROJETO VINCULADO é quem aponta para o contrato (`projects.contract_id`). O
  contrato pode não ter nenhum (proposta ainda não aprovada): aí a seção diz
  isso, na frase que o protótipo usa para o caso inverso na ficha do projeto.
*/
export function useContratoLabel(id: string): DetailLabel | null {
  const { data } = useContractDetail(id)
  if (!data) return null
  const name = `Contrato ${data.contract_number}`
  return { crumb: name, title: name }
}

function parcelamento(contract: ContractRow) {
  const n = contract.installment_count
  if (!n || !contract.first_due_date) return null
  return (
    <>
      {describeInstallmentTimes(splitInstallments(Number(contract.total_value), n))}
      {contract.installment_frequency ? (
        <small>· {labelOf(INSTALLMENT_FREQUENCY, contract.installment_frequency)}</small>
      ) : null}
    </>
  )
}

/*
  PARCELAS GERADAS com mais de 5 ganham a barra de filtro
  (prototypes/janelas-filtro-v2.html): busca e o menu Status (Em atraso ·
  Previstas · Pagas); ordena por vencimento (padrão) e valor. A barra de
  recebido fica embaixo da barra de filtro, onde estava embaixo do cabeçalho, e
  não muda com o filtro.
*/
function installmentText(row: ReceivableRow): string {
  return row.installment_number && row.installment_total
    ? `Parcela ${row.installment_number}/${row.installment_total}`
    : row.description
}

function Parcelas({ contract }: { contract: ContractRow }) {
  const today = todayLocal()
  const rowsQuery = useReceivablesOf({ contractId: contract.id })
  const filter = useListFilter('parcelas', rowsQuery.data ?? [], {
    noun: ['parcela', 'parcelas'],
    text: (row) => [
      installmentText(row),
      row.description,
      row.payment_method ? labelOf(PAYMENT_METHOD, row.payment_method) : null,
    ],
    money: (row) => Number(row.value),
    dims: [
      {
        key: 'status',
        label: 'Status',
        many: 'status',
        get: (row) => (row.is_overdue ? 'atraso' : row.status === 'paid' ? 'recebido' : 'previsto'),
        options: [
          { value: 'atraso', label: 'Em atraso', tone: 'rose' },
          { value: 'previsto', label: 'Previstas', tone: 'blue' },
          { value: 'recebido', label: 'Pagas', tone: 'emerald' },
        ],
      },
    ],
    sorts: [
      {
        key: 'vencimento',
        label: 'Vencimento',
        dir: 'mais antigo primeiro',
        cmp: (a, b) => cmpDate(a.due_date, b.due_date),
      },
      { key: 'valor', label: 'Valor', dir: 'maior primeiro', cmp: (a, b) => Number(b.value) - Number(a.value) },
    ],
  })

  if (!contract.installments_generated) {
    const n = contract.installment_count
    const split = splitInstallments(Number(contract.total_value), n)
    /* O valor que o banco vai gravar (`splitInstallments`): o resto em centavos
       vai na 1ª parcela, e a frase diz as duas quando elas diferem. */
    const each = split
      ? split.isUniform
        ? `de ${describeInstallmentValue(split)}`
        : `(${describeInstallmentValue(split)})`
      : ''
    return (
      <Section title="Parcelas" aside={<StatusBadge tone="amber" status="Pendentes" />}>
        <NoteBox>
          As parcelas deste contrato ainda não foram geradas.
          {n && contract.first_due_date
            ? ` Gerar Parcelas cria ${n} recebíveis ${each}, o primeiro em ${formatDateBR(contract.first_due_date)}.`
            : ' Gerar Parcelas pede o número de parcelas e o primeiro vencimento.'}
        </NoteBox>
      </Section>
    )
  }

  const rows = rowsQuery.data ?? []
  const total = Number(contract.total_value)
  const got = rows.filter((row) => row.status === 'paid').reduce((acc, row) => acc + Number(row.value), 0)
  const label = `${formatCurrencyWhole(got)} de ${formatCurrencyWhole(total)} recebidos`

  return (
    <FilteredSection
      filter={filter}
      label="Parcelas geradas"
      searchIn="parcela, descrição, forma de pagamento"
      subtitle={`Contrato ${contract.contract_number}`}
      aside={
        <>
          <StatusBadge tone="emerald" status="Geradas" />
          <span>{label}</span>
        </>
      }
      lead={
        <div className="mb-3">
          <ProgressBar thin percent={total > 0 ? (got / total) * 100 : 0} label={label} />
        </div>
      }
      fallback={
        rowsQuery.isLoading ? (
          <EmptyLine>Carregando parcelas…</EmptyLine>
        ) : rowsQuery.isError ? (
          <EmptyLine>Não foi possível carregar as parcelas.</EmptyLine>
        ) : rows.length === 0 ? (
          <EmptyLine>Nenhuma parcela deste contrato em Recebíveis.</EmptyLine>
        ) : null
      }
    >
      {(shown, highlight, noteOf) => (
        <EntityList>
          {shown.map((row, i) => (
            <ReceivableEntityRow
              note={noteOf(row)}
              key={row.id}
              row={row}
              today={today}
              dateBy="due"
              showClient={false}
              showStatus
              first={i === 0}
              highlight={highlight}
            />
          ))}
        </EntityList>
      )}
    </FilteredSection>
  )
}

function Conteudo({ contract }: { contract: ContractRow }) {
  const { canEdit } = useMenuPermissions('contracts')
  const projectsQuery = useContractProjectSummaries(contract.id)
  const { aprovar, pendente: aprovando } = useAprovarProposta()
  const [editando, setEditando] = useState(false)
  const [gerando, setGerando] = useState(false)
  const projects = projectsQuery.data ?? []
  const project = projects[0] ?? null

  return (
    <>
      <WindowHeader
        title={`Contrato ${contract.contract_number}`}
        meta={
          <>
            <StatusBadge status={labelOf(CONTRACT_STATUS, contract.status)} />
            {contract.client ? (
              <MetaItem icon={User}>
                <EntityLink to={{ kind: 'cliente', id: contract.client.id }}>{contract.client.name}</EntityLink>
              </MetaItem>
            ) : null}
            {project ? (
              <MetaItem icon={FolderOpen}>
                <EntityLink to={{ kind: 'projeto', id: project.id }}>{project.name}</EntityLink>
              </MetaItem>
            ) : null}
          </>
        }
      />
      <WindowBody>
        <Section title="Resumo">
          <Fields>
            <Field label="Valor total">
              <Money large>{formatCurrencyWhole(contract.total_value)}</Money>
            </Field>
            <Field label="Tipo de contrato">{labelOf(CONTRACT_TYPE, contract.contract_type)}</Field>
            <Field label="Forma de cobrança">
              {contract.billing_type ? labelOf(BILLING_TYPE, contract.billing_type) : null}
            </Field>
            <Field label="Parcelamento">{parcelamento(contract)}</Field>
            <Field label="1º vencimento">{contract.first_due_date ? formatDateBR(contract.first_due_date) : null}</Field>
            <Field label="Assinatura">{contract.signature_date ? formatDateBR(contract.signature_date) : null}</Field>
            <Field label="Início">{contract.start_date ? formatDateBR(contract.start_date) : null}</Field>
            <Field label="Origem">{contract.origin ? labelOf(LEAD_ORIGIN, contract.origin) : null}</Field>
            <Field label="Indicação">{privateName('person', null, contract.referrer_name?.trim()) || null}</Field>
          </Fields>
        </Section>
        <Parcelas contract={contract} />
        <Section title="Projeto vinculado">
          {projects.length > 0 ? (
            <EntityList card>
              {projects.map((p, i) => (
                <ProjectEntityRow key={p.id} project={p} first={i === 0} />
              ))}
            </EntityList>
          ) : projectsQuery.isLoading ? (
            <EmptyLine>Carregando projeto…</EmptyLine>
          ) : (
            <EmptyLine>Sem projeto vinculado.</EmptyLine>
          )}
        </Section>
        {contract.notes?.trim() ? (
          <Section title="Observações">
            <SigNote>
              <DescText>{contract.notes}</DescText>
            </SigNote>
          </Section>
        ) : null}
      </WindowBody>
      {canEdit ? (
        <WindowFooter>
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
          {contract.status === 'negotiating' ? (
            <FooterButton onClick={() => aprovar(contract.id)} disabled={aprovando}>
              Aprovar Proposta
            </FooterButton>
          ) : null}
          {!contract.installments_generated ? (
            <FooterButton primary onClick={() => setGerando(true)}>
              <ListPlus aria-hidden="true" />
              Gerar Parcelas
            </FooterButton>
          ) : null}
        </WindowFooter>
      ) : null}

      {editando ? <EditarContrato contract={contract} onClose={() => setEditando(false)} /> : null}
      <GerarParcelasDialog contract={gerando ? contract : null} onClose={() => setGerando(false)} />
    </>
  )
}

export default function ContratoFicha({ id }: { id: string }) {
  const query = useContractDetail(id)
  return <WindowQuery query={query}>{(contract) => <Conteudo contract={contract} />}</WindowQuery>
}
