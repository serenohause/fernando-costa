import { ChevronRight, FileText, MapPin } from 'lucide-react'
import { EntityLink, RowHit, type DetailRef } from '@/components/shared/detail-window'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import ErrorState from '@/components/shared/ErrorState'
import { formatDateBR } from '@/lib/format'
import { useClientSiteAddresses, type ClientSiteAddress } from '../hooks'
import { Sig } from '@/components/shared/Sigilo'
import { privateAddress, privateName } from '@/lib/privacy'

/* O título da obra é nome de projeto ou de negociação: mascara pelo registro. */
function titleOf(item: ClientSiteAddress): string {
  if (!item.projectId && item.negotiationId) return privateName('negotiation', item.negotiationId, item.title)
  return privateName('project', item.projectId ?? item.contractId ?? item.key, item.title)
}

/*
  A LINHA ABRE A OBRA: o projeto do contrato (quando há exatamente um), senão o
  próprio contrato; o briefing sem contrato abre a negociação. "Contrato Nº" é
  link próprio, por cima da linha, para a ficha do contrato.
*/
function destinationOf(item: ClientSiteAddress): { to: DetailRef; label: string } | null {
  if (item.projectId) return { to: { kind: 'projeto', id: item.projectId }, label: `Abrir projeto ${titleOf(item)}` }
  if (item.contractId) return { to: { kind: 'contrato', id: item.contractId }, label: `Abrir ${item.detail}` }
  if (item.negotiationId) {
    return { to: { kind: 'negociacao', id: item.negotiationId }, label: `Abrir negociação ${titleOf(item)}` }
  }
  return null
}

/*
  ENDEREÇOS DE OBRA — uma linha por projeto do cliente (migration 0101).

  Pedido do escritório: "um único CRM ter um histórico com os endereços de obra
  do cliente". O cadastro continua com o seu "Endereço da Obra" único; esta lista
  é a que conta a verdade para quem tem mais de um projeto, lida dos contratos e
  dos briefings (ver `useClientSiteAddresses`).
*/
export default function ClientSiteAddresses({ clientId }: { clientId: string }) {
  const query = useClientSiteAddresses(clientId)

  return (
    <Card className="p-6">
      <h2 className="text-lg font-semibold text-foreground">Endereços de obra</h2>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        Uma obra por projeto: do contrato, ou do briefing enquanto não há contrato.
      </p>

      {query.isError ? (
        <ErrorState
          title="Não foi possível carregar os endereços de obra"
          description="Os contratos e briefings deste cliente não puderam ser lidos agora."
          error={query.error}
          onRetry={() => {
            void query.refetch()
          }}
        />
      ) : query.isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : (query.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum endereço de obra nos contratos e briefings deste cliente.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {(query.data ?? []).map((item) => {
            const target = destinationOf(item)
            return (
              <li key={item.key} className="group relative flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <MapPin className="w-4 h-4 text-faint mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    <Sig>{titleOf(item)}</Sig>
                  </p>
                  <p className="text-sm text-soft">
                    <Sig>{privateAddress(item.address, item.city, item.state)}</Sig>
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                    <FileText className="w-3 h-3" />
                    <span>
                      <EntityLink
                        to={{ kind: 'contrato', id: item.contractId ?? '' }}
                        enabled={item.contractId !== null}
                      >
                        {item.detail}
                      </EntityLink>{' '}
                      · {formatDateBR(item.date.slice(0, 10))}
                    </span>
                  </p>
                </div>
                {target ? (
                  <>
                    <ChevronRight
                      className="size-4 shrink-0 self-center text-faint group-hover:text-foreground"
                      aria-hidden="true"
                    />
                    <RowHit to={target.to} label={target.label} />
                  </>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
