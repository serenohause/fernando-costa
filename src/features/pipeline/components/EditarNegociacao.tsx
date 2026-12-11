import { useMemo } from 'react'
import { toast } from 'sonner'
import { useClients } from '@/features/crm/hooks'
import { useCollaborators } from '@/features/team/hooks'
import { todayLocal } from '@/lib/period'
import { describeDatabaseError, useUpdateNegotiation } from '../hooks'
import type { NegotiationInput, NegotiationRow } from '../types'
import NegociacaoForm, { toFormValues } from './NegociacaoForm'

/*
  "EDITAR" (e "Marcar como perdida") DE DENTRO DA FICHA DA NEGOCIAÇÃO: o
  NegociacaoForm de hoje, por cima da janela, com a mesma gravação e as mesmas
  mensagens do Pipeline. Montado só quando aberto — a lista de clientes e de
  colaboradores que o formulário pede não desce para quem só está lendo.

  `lost` abre o formulário como o Pipeline abre ao marcar como perdida: status
  Perdida e a data de hoje já preenchidos (o original monta esse objeto e abre o
  formulário com ele).
*/
export default function EditarNegociacao({
  negotiation,
  lost = false,
  askValue = false,
  onClose,
}: {
  negotiation: NegotiationRow
  lost?: boolean
  /* Veio de "Marcar como ganha" sem valor: o campo abre marcado. */
  askValue?: boolean
  onClose: () => void
}) {
  const clientsQuery = useClients('')
  const collaboratorsQuery = useCollaborators()
  const updateMutation = useUpdateNegotiation()
  const initialData = useMemo(
    () =>
      lost
        ? { ...toFormValues(negotiation), status: 'lost' as const, closed_at: todayLocal() }
        : toFormValues(negotiation),
    [negotiation, lost],
  )

  const handleSubmit = (data: NegotiationInput) => {
    updateMutation.mutate(
      { id: negotiation.id, input: data, previousOwnerId: negotiation.commercial_owner_id },
      {
        onSuccess: () => {
          onClose()
          toast.success('Negociação atualizada com sucesso')
        },
        onError: (error) => toast.error('Erro ao atualizar: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <NegociacaoForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      isLoading={updateMutation.isPending}
      clients={clientsQuery.data ?? []}
      collaborators={collaboratorsQuery.data ?? []}
      askValue={askValue}
    />
  )
}
