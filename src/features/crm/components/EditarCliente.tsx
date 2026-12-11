import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useOpenDetail } from '@/components/shared/detail-window'
import { DuplicateClientError, describeDatabaseError, useUpdateClient } from '../hooks'
import type { Client, ClientInput } from '../types'
import ClientForm, { toFormValues } from './ClientForm'

/*
  "EDITAR" DE DENTRO DA FICHA DO CLIENTE: o ClientForm de hoje, por cima da
  janela, com a mesma gravação, as mesmas mensagens e o mesmo aviso de
  duplicado da página do cliente. "Abrir o duplicado" empilha a ficha do outro
  cliente na mesma janela, em vez de trocar de página.
*/
export default function EditarCliente({ client, onClose }: { client: Client; onClose: () => void }) {
  const updateMutation = useUpdateClient()
  const openDetail = useOpenDetail()
  const [duplicate, setDuplicate] = useState<DuplicateClientError | null>(null)
  const initialData = useMemo(() => toFormValues(client), [client])

  const handleSubmit = (data: ClientInput) => {
    setDuplicate(null)
    updateMutation.mutate(
      { id: client.id, input: data },
      {
        onSuccess: () => {
          onClose()
          toast.success('Cliente atualizado com sucesso!')
        },
        onError: (error) => {
          if (error instanceof DuplicateClientError) setDuplicate(error)
          toast.error('Erro ao atualizar: ' + describeDatabaseError(error))
        },
      },
    )
  }

  return (
    <ClientForm
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      initialData={initialData}
      editingClientId={client.id}
      isLoading={updateMutation.isPending}
      duplicate={duplicate}
      onOpenDuplicate={(other) => {
        onClose()
        openDetail({ kind: 'cliente', id: other.id })
      }}
    />
  )
}
