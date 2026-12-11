import { UserRound } from 'lucide-react'
import { EntityRow, IconLead } from '@/components/shared/detail-window'
import { Sig } from '@/components/shared/Sigilo'
import { privateName, privateText } from '@/lib/privacy'

/*
  O cliente como LINHA de outra ficha (protótipo, `clientRow`): nome, "Pessoa
  física · telefone". Sem nada à direita.
*/
export type ClientRowData = { id: string; name: string; client_type: string | null; phone: string }

/* As palavras do protótipo, em caixa de frase (o rótulo do formulário é
   "Pessoa Física"). */
export function clientKindText(type: string | null): string | null {
  if (type === 'individual') return 'Pessoa física'
  if (type === 'company') return 'Pessoa jurídica'
  return null
}

export default function ClientEntityRow({ client, first = false }: { client: ClientRowData; first?: boolean }) {
  const meta = [clientKindText(client.client_type), privateText('phone', client.phone) || null].filter(Boolean).join(' · ')
  const name = privateName('client', client.id, client.name)
  return (
    <EntityRow
      to={{ kind: 'cliente', id: client.id }}
      label={`Abrir cliente ${name}`}
      card
      first={first}
      lead={<IconLead icon={UserRound} title={<Sig>{name}</Sig>} meta={meta} />}
    />
  )
}
