import { useMemo } from 'react'
import { toast } from 'sonner'
import { useClients } from '@/features/crm/hooks'
import { useContracts } from '@/features/contracts/hooks'
import { useProjects } from '@/features/projects/hooks'
import { describeDatabaseError, useUpdatePayable, useUpdateReceivable } from '../hooks'
import type { PayableRow, PayableInput, ReceivableRow } from '../types'
import AccountPayableForm, { toFormValues as payableFormValues } from './AccountPayableForm'
import AccountReceivableForm, {
  toFormValues as receivableFormValues,
  type ReceivableSubmit,
} from './AccountReceivableForm'

/*
  "EDITAR" DE DENTRO DA FICHA (janela de detalhe): o formulário de hoje, por
  cima da janela, com a mesma gravação e as mesmas mensagens das telas de
  Recebíveis e Pagamentos. Montado só quando aberto — as três listas que o
  formulário de recebível pede (clientes, projetos, contratos) não descem para
  quem só está lendo a ficha.
*/
export function EditarParcela({ parcela, onClose }: { parcela: ReceivableRow; onClose: () => void }) {
  const clientsQuery = useClients('')
  const projectsQuery = useProjects()
  const contractsQuery = useContracts()
  const updateMutation = useUpdateReceivable()
  const initialData = useMemo(() => receivableFormValues(parcela), [parcela])

  const handleSubmit = (submit: ReceivableSubmit) => {
    /* Editar nunca parcela: o bloco de parcelamento só aparece na criação. */
    if (submit.kind !== 'single') return
    updateMutation.mutate(
      { id: parcela.id, input: submit.input },
      {
        onSuccess: () => {
          onClose()
          toast.success('Conta atualizada com sucesso!')
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <AccountReceivableForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      isLoading={updateMutation.isPending}
      clients={clientsQuery.data ?? []}
      projects={projectsQuery.data ?? []}
      contracts={contractsQuery.data ?? []}
    />
  )
}

export function EditarContaPagar({ conta, onClose }: { conta: PayableRow; onClose: () => void }) {
  const projectsQuery = useProjects()
  const updateMutation = useUpdatePayable()
  const initialData = useMemo(() => payableFormValues(conta), [conta])

  const handleSubmit = (input: PayableInput, updateAll: boolean) => {
    updateMutation.mutate(
      { id: conta.id, input, current: conta, updateAll },
      {
        onSuccess: (result) => {
          onClose()
          toast.success(
            result.updatedCount > 1
              ? `${result.updatedCount} pagamentos recorrentes atualizados!`
              : 'Conta atualizada com sucesso!',
          )
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <AccountPayableForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      isLoading={updateMutation.isPending}
      projects={projectsQuery.data ?? []}
    />
  )
}
