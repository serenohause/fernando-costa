import { useMemo } from 'react'
import { toast } from 'sonner'
import { useClients } from '@/features/crm/hooks'
import { describeDatabaseError, useUpdateContract } from '../hooks'
import type { ContractInput, ContractRow } from '../types'
import ContractForm, { toFormValues } from './ContractForm'

/*
  "EDITAR" DE DENTRO DA FICHA DO CONTRATO: o ContractForm de hoje, por cima da
  janela, com a mesma gravação e as mesmas mensagens da tela de Contratos.
  Montado só quando aberto — a lista de clientes que o formulário pede não desce
  para quem só está lendo a ficha.

  `initialData` memorizado pelo contrato: o formulário reinicia quando ele muda,
  e recriar o objeto a cada render apagaria o que está sendo digitado.
*/
export default function EditarContrato({ contract, onClose }: { contract: ContractRow; onClose: () => void }) {
  const clientsQuery = useClients('')
  const updateMutation = useUpdateContract()
  const initialData = useMemo(() => toFormValues(contract), [contract])

  const handleSubmit = (data: ContractInput) => {
    updateMutation.mutate(
      { id: contract.id, input: data },
      {
        onSuccess: () => {
          onClose()
          toast.success('Contrato atualizado com sucesso!')
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <ContractForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      isLoading={updateMutation.isPending}
      clients={clientsQuery.data ?? []}
      installmentsGenerated={contract.installments_generated}
    />
  )
}
