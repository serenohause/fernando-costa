import { Sig } from '@/components/shared/Sigilo'
import { privateDescription, privateName } from '@/lib/privacy'
import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Pencil, Store } from 'lucide-react'
import StatusBadge from '@/components/shared/StatusBadge'
import {
  EntityLink,
  Field,
  Fields,
  FooterButton,
  MetaItem,
  Money,
  Section,
  WindowBody,
  WindowFooter,
  WindowHeader,
  WindowQuery,
  type DetailLabel,
} from '@/components/shared/detail-window'
import { useMenuPermissions } from '@/features/auth/hooks'
import {
  EXPENSE_CATEGORY,
  PAYMENT_METHOD,
  RECURRENCE_FREQUENCY,
  RECURRENCE_STATUS,
  labelOf,
  type PayablePaymentMethod,
} from '@/lib/enums'
import { formatCurrencyWhole, formatDateBR } from '@/lib/format'
import { MES_LONGO } from '@/lib/period'
import { describeDatabaseError, useMarkPayablePaid, usePayableDetail } from '../../hooks'
import type { PayableRow } from '../../types'
import { EditarContaPagar } from '../EditarConta'
import MarkAsPaidDialog from '../MarkAsPaidDialog'
import { receivableStatusLabel } from './rows'

/*
  FICHA DA CONTA A PAGAR (prototypes/janelas.html, `vConta`).

  Dados e o projeto (link para a ficha dele). Rodapé: Editar (AccountPayableForm
  de hoje) e Marcar como Pago (o MarkAsPaidDialog de hoje), os dois só para
  quem edita o menu `payables` — a regra da tela de Pagamentos.

  "RECORRÊNCIA" é campo a mais em relação ao protótipo, pedido na entrega da
  janela: aparece só em conta recorrente (a linha-mãe ou uma ocorrência dela),
  e diz a periodicidade e a situação do plano.
*/
export function useContaPagarLabel(id: string): DetailLabel | null {
  const { data } = usePayableDetail(id)
  return data ? { crumb: 'Conta a pagar', title: privateDescription(data.description) } : null
}

function competencia(value: string | null): string | null {
  if (!value) return null
  return `${MES_LONGO[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}`
}

function recorrencia(conta: PayableRow): string | null {
  if (conta.is_recurring) {
    return [
      conta.recurrence_frequency ? labelOf(RECURRENCE_FREQUENCY, conta.recurrence_frequency) : null,
      conta.recurrence_status ? labelOf(RECURRENCE_STATUS, conta.recurrence_status) : null,
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (conta.recurrence_parent_id) return 'Lançamento de uma recorrência'
  return null
}

function Conteudo({ conta }: { conta: PayableRow }) {
  const { canEdit } = useMenuPermissions('payables')
  const markPaid = useMarkPayablePaid()
  const [editando, setEditando] = useState(false)
  const [pagando, setPagando] = useState(false)
  const recorrente = recorrencia(conta)

  const confirmar = (paymentMethod?: PayablePaymentMethod) => {
    markPaid.mutate(
      { account: conta, paymentMethod },
      {
        onSuccess: () => {
          setPagando(false)
          toast.success('Pagamento marcado como pago com sucesso!')
        },
        onError: (error) => toast.error('Erro ao marcar como pago: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <>
      <WindowHeader
        title={<Sig>{privateDescription(conta.description)}</Sig>}
        meta={
          <>
            <StatusBadge status={receivableStatusLabel(conta)} />
            <MetaItem icon={Store}>{privateName('supplier', null, conta.supplier_name)}</MetaItem>
          </>
        }
      />
      <WindowBody>
        <Section title="Dados">
          <Fields>
            <Field label="Valor">
              <Money large>{formatCurrencyWhole(conta.value)}</Money>
            </Field>
            <Field label="Vencimento">{formatDateBR(conta.due_date)}</Field>
            <Field label="Pagamento">{conta.payment_date ? formatDateBR(conta.payment_date) : null}</Field>
            <Field label="Forma de pagamento">
              {conta.payment_method ? labelOf(PAYMENT_METHOD, conta.payment_method) : null}
            </Field>
            <Field label="Categoria">{labelOf(EXPENSE_CATEGORY, conta.category)}</Field>
            <Field label="Competência">{competencia(conta.competence_month)}</Field>
            <Field label="Fornecedor">{privateName('supplier', null, conta.supplier_name)}</Field>
            <Field label="Projeto">
              {conta.project ? (
                <EntityLink to={{ kind: 'projeto', id: conta.project.id }}>{conta.project.name}</EntityLink>
              ) : null}
            </Field>
            {recorrente ? <Field label="Recorrência">{recorrente}</Field> : null}
          </Fields>
        </Section>
      </WindowBody>
      {canEdit ? (
        <WindowFooter>
          <FooterButton onClick={() => setEditando(true)}>
            <Pencil aria-hidden="true" />
            Editar
          </FooterButton>
          {conta.status !== 'paid' ? (
            <FooterButton primary onClick={() => setPagando(true)}>
              <Check aria-hidden="true" />
              Marcar como Pago
            </FooterButton>
          ) : null}
        </WindowFooter>
      ) : null}

      {editando ? <EditarContaPagar conta={conta} onClose={() => setEditando(false)} /> : null}
      <MarkAsPaidDialog
        open={pagando}
        onClose={() => setPagando(false)}
        onConfirm={confirmar}
        account={pagando ? conta : null}
        isLoading={markPaid.isPending}
      />
    </>
  )
}

export default function ContaPagarFicha({ id }: { id: string }) {
  const query = usePayableDetail(id)
  return <WindowQuery query={query}>{(conta) => <Conteudo conta={conta} />}</WindowQuery>
}
