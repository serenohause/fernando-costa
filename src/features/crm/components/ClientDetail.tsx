import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { ArrowLeft, Calendar, FileText, Mail, MapPin, Pencil, Phone, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import ErrorState from '@/components/shared/ErrorState'
import CountLine, { N, countPhrase, joinCount } from '@/components/shared/CountLine'
import LoadingPage from '@/components/shared/LoadingPage'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PlainLink } from '@/components/shared/detail-window'
import { mailtoHref } from '@/lib/contact-href'
import { useMenuPermissions } from '@/features/auth/hooks'
import { CLIENT_TYPE, LEAD_SOURCE, labelOf } from '@/lib/enums'
import { formatDateBR, formatMonthYearShort } from '@/lib/format'
import { formatBRLShort } from '@/features/dashboards/overview'
import { createPageUrl } from '@/lib/page-url'
import { useCollaborators } from '@/features/team/hooks'
import NegociacaoForm, { emptyValues as emptyNegotiation } from '@/features/pipeline/components/NegociacaoForm'
import {
  describeDatabaseError as describePipelineError,
  useCreateNegotiation,
} from '@/features/pipeline/hooks'
import ClientForm, { toFormValues } from './ClientForm'
import ClientHistory from './ClientHistory'
import ClientPayments from './ClientPayments'
import ClientPeople from './ClientPeople'
import PhoneText from './PhoneText'
import { Sig, SigNote } from '@/components/shared/Sigilo'
import { isPrivate, privateAddress, privateDoc, privateName, privateText } from '@/lib/privacy'
import ClientSiteAddresses from './ClientSiteAddresses'
import {
  DuplicateClientError,
  describeDatabaseError,
  useClient,
  useClientHistory,
  useUpdateClient,
} from '../hooks'
import type { Client, ClientInput } from '../types'
import { formatAddress } from '../address'

/*
  Porta de projeto-original/src/pages/ClientDetail.jsx. Mesma leitura por
  `?id=`, mesmos blocos, mesma ordem, mesmos rótulos.

  O QUE NÃO VEIO, e por quê:

  - O painel de histórico (`<ClientHistory clientId={clientId} />`, última linha
    do original) ficou de fora enquanto `projects` e `accounts_receivable` não
    existiam: um painel de zeros diria "este cliente não fatura nada", que não é
    verdade — era dado que ainda não existia. As duas tabelas subiram nos módulos
    5 e 7, e o painel VOLTOU: ver ClientHistory.tsx.

  O QUE FOI ACRESCENTADO: estado de erro de leitura. O original só distingue
  "carregando" de "não encontrado", então falha de rede ou recusa da RLS aparece
  como "Cliente não encontrado" — que manda a pessoa procurar um cadastro que
  está lá. Mesma decisão já registrada em src/components/shared/ErrorState.tsx.
*/
export default function ClientDetail() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const clientId = searchParams.get('id') ?? undefined
  const [formOpen, setFormOpen] = useState(false)
  const [duplicate, setDuplicate] = useState<DuplicateClientError | null>(null)

  const { canEdit } = useMenuPermissions('crm')
  const { canEdit: canEditPipeline } = useMenuPermissions('pipeline')
  const [negotiationOpen, setNegotiationOpen] = useState(false)
  const collaboratorsQuery = useCollaborators()
  const createNegotiation = useCreateNegotiation()
  const clientQuery = useClient(clientId)
  const client = clientQuery.data ?? null
  const updateMutation = useUpdateClient()
  /* A mesma chave de cache do ClientHistory, mais abaixo: sem consulta nova. */
  const historyQuery = useClientHistory(clientId)

  const formInitialData = useMemo(() => (client ? toFormValues(client) : null), [client])

  const closeForm = () => {
    setFormOpen(false)
    setDuplicate(null)
  }

  const handleSubmit = (data: ClientInput) => {
    if (!clientId) return
    setDuplicate(null)

    updateMutation.mutate(
      { id: clientId, input: data },
      {
        onSuccess: () => {
          closeForm()
          toast.success('Cliente atualizado com sucesso!')
        },
        onError: (error) => {
          if (error instanceof DuplicateClientError) setDuplicate(error)
          toast.error('Erro ao atualizar: ' + describeDatabaseError(error))
        },
      },
    )
  }

  const openClient = (other: Client) => {
    navigate(createPageUrl('ClientDetail') + `?id=${other.id}`)
  }

  const backToList = () => {
    navigate(createPageUrl('Clients'))
  }

  if (clientQuery.isLoading) {
    return <LoadingPage />
  }

  if (clientQuery.isError) {
    return (
      <ErrorState
        title="Não foi possível carregar o cliente"
        description="O cadastro existe, mas não pôde ser lido agora."
        error={clientQuery.error}
        onRetry={() => {
          void clientQuery.refetch()
        }}
      />
    )
  }

  if (!client) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <p className="text-soft mb-4">Cliente não encontrado</p>
        <Button variant="outline" onClick={backToList}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar para CRM
        </Button>
      </div>
    )
  }

  /*
    A composição do original (logradouro e número juntos, depois bairro, cidade,
    estado, CEP e país), agora COM o complemento logo depois do número — ver
    src/features/crm/address.ts.
  */
  const location = formatAddress({
    street: client.address_street,
    number: client.address_number,
    complement: client.address_complement,
    district: client.address_district,
    city: client.address_city,
    state: client.address_state,
    zipcode: client.address_zipcode,
    country: client.address_country,
  })

  const siteLocation = formatAddress({
    street: client.site_street,
    number: client.site_number,
    complement: client.site_complement,
    district: client.site_district,
    city: client.site_city,
    state: client.site_state,
    zipcode: client.site_zipcode,
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Button variant="ghost" size="icon" onClick={backToList}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-foreground">
              <Sig>{privateName('client', client.id, client.name)}</Sig>
            </h1>
            {/* A linha de contagem (prototypes/contagens.html): desde quando é
                cliente, quantos projetos e quanto já foi recebido. Sem filtro,
                a linha não muda. */}
            <CountLine
              className="text-sm text-soft"
              count={{
                loading: historyQuery.isLoading,
                error: historyQuery.isError,
                line: joinCount(
                  `Cliente desde ${formatMonthYearShort(client.created_at)}`,
                  countPhrase(historyQuery.data?.totalProjects ?? 0, null, ['projeto', 'projetos']),
                  historyQuery.data?.totalRevenue ? (
                    <>
                      <N>{formatBRLShort(historyQuery.data.totalRevenue)}</N> recebidos
                    </>
                  ) : null,
                ),
              }}
            />
          </div>
        </div>
        {/* O original mostra o botão para todo mundo, porque lá a autorização de
            escrita nunca existiu no banco. Aqui ele segue o mesmo `canEdit` que
            governa a listagem — prometer "Editar Cliente" a quem o banco recusa
            é o pior dos dois mundos. */}
        <div className="flex flex-wrap items-center gap-2">
          {/*
            LEVAR O CLIENTE PARA O FUNIL, sem sair da tela dele.

            O caminho antigo era ir ao Pipeline, abrir "Nova Negociação" e
            procurar o cliente numa lista de 130 — e quem está lendo o cadastro
            dele já sabe qual é. Aqui o formulário abre com o cliente e o nome da
            negociação preenchidos.

            A PERMISSÃO É A DO PIPELINE, e não a do CRM: o que este botão cria é
            uma negociação. Quem só edita cliente não vê o botão, porque a
            gravação seria recusada pela policy `negotiations_insert_pipeline_editor`
            e a pessoa descobriria isso depois de preencher o formulário.
          */}
          {canEditPipeline && (
            <Button variant="outline" onClick={() => setNegotiationOpen(true)}>
              <TrendingUp className="w-4 h-4 mr-2" />
              Adicionar ao Pipeline
            </Button>
          )}

          {/* O original mostra o botão para todo mundo, porque lá a autorização de
              escrita nunca existiu no banco. Aqui ele segue o mesmo `canEdit` que
              governa a listagem — prometer "Editar Cliente" a quem o banco recusa
              é o pior dos dois mundos. */}
          {canEdit && (
            <Button
              onClick={() => {
                setDuplicate(null)
                setFormOpen(true)
              }}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Pencil className="w-4 h-4 mr-2" />
              Editar Cliente
            </Button>
          )}
        </div>
      </div>

      {/* Dados principais */}
      <Card className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Tipo */}
          <div>
            <p className="text-xs text-muted-foreground mb-1">Tipo</p>
            <Badge variant="outline" className="bg-elevated">
              {labelOf(CLIENT_TYPE, client.client_type)}
            </Badge>
          </div>

          {/* Email */}
          {client.email && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">E-mail</p>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-faint" />
                <span className="text-sm text-foreground">
                  {isPrivate() ? (
                    <Sig>{privateText('email', client.email)}</Sig>
                  ) : (
                    <PlainLink href={mailtoHref(client.email)}>{client.email}</PlainLink>
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Telefone */}
          {client.phone && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Telefone</p>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-faint" />
                <span className="text-sm text-foreground">
                  <PhoneText phone={client.phone} />
                </span>
              </div>
            </div>
          )}

          {/* CPF/CNPJ */}
          {client.tax_id && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">CPF/CNPJ</p>
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-faint" />
                <span className="text-sm text-foreground">
                  <Sig>{privateDoc(client.tax_id)}</Sig>
                </span>
              </div>
            </div>
          )}

          {/* Data de Nascimento */}
          {client.birth_date && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Data de Nascimento</p>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-faint" />
                <span className="text-sm text-foreground">
                  <Sig>{privateText('date', formatDateBR(client.birth_date))}</Sig>
                </span>
              </div>
            </div>
          )}

          {/* Origem */}
          {client.lead_source && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">Origem do Lead</p>
              <Badge
                variant="outline"
                className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-900"
              >
                {labelOf(LEAD_SOURCE, client.lead_source)}
              </Badge>

              {/*
                QUEM INDICOU, e o nome vira link quando o indicador é cliente do
                escritório (migration 0087). Sem o ponteiro é só texto — quem
                indicou pode ser um parceiro que não tem cadastro.
              */}
              {client.referrer_name && (
                <p className="text-xs text-muted-foreground mt-1.5">
                  Indicado por{' '}
                  {isPrivate() ? (
                    <span className="font-medium">
                      <Sig>{privateName('client', client.referrer_client_id, client.referrer_name)}</Sig>
                    </span>
                  ) : client.referrer_client_id ? (
                    <span className="font-medium text-foreground">
                      <PlainLink
                        href={createPageUrl('ClientDetail') + `?id=${client.referrer_client_id}`}
                        onClick={(event) => {
                          event.preventDefault()
                          navigate(createPageUrl('ClientDetail') + `?id=${client.referrer_client_id}`)
                        }}
                      >
                        {client.referrer_name}
                      </PlainLink>
                    </span>
                  ) : (
                    <span className="font-medium text-foreground">{client.referrer_name}</span>
                  )}
                </p>
              )}
            </div>
          )}

          {/*
            APARECE QUANDO HÁ QUALQUER PARTE DO ENDEREÇO, e não só com cidade ou
            estado. A condição antiga escondia o bloco inteiro do cliente que
            tinha rua, número e complemento mas não tinha cidade — o endereço
            existia no cadastro e sumia da ficha.
          */}
          {location && (
            <div className="col-span-full">
              <p className="text-xs text-muted-foreground mb-1">Localização</p>
              {/* `items-start` e o ícone descido meio ponto: com o complemento
                  a linha quebra em duas, e o ícone centralizado ficaria no meio
                  do texto em vez de ao lado da primeira linha. */}
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-faint mt-0.5 shrink-0" />
                <span className="text-sm text-foreground">
                  <Sig>{privateAddress(location, client.address_city, client.address_state)}</Sig>
                </span>
              </div>
            </div>
          )}

          {/* Endereço da Obra — mesma condição, pelo mesmo motivo. */}
          {siteLocation && (
            <div className="col-span-full">
              <p className="text-xs text-muted-foreground mb-1">Endereço da Obra</p>
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-faint mt-0.5 shrink-0" />
                <span className="text-sm text-foreground">
                  <Sig>{privateAddress(siteLocation, client.site_city, client.site_state)}</Sig>
                </span>
              </div>
            </div>
          )}

          {/* Observações */}
          {client.notes && (
            <div className="col-span-full">
              <p className="text-xs text-muted-foreground mb-1">Observações</p>
              <SigNote>
                <p className="text-sm text-soft whitespace-pre-line">{client.notes}</p>
              </SigNote>
            </div>
          )}
        </div>
      </Card>

      {/* Quem mais está neste cadastro (0102): o cônjuge que preenche o
          formulário público não substitui mais o titular. */}
      <ClientPeople clientId={client.id} />

      {/* Uma obra por projeto (0101): o cadastro acima guarda uma só. */}
      <ClientSiteAddresses clientId={client.id} />

      {/* Era a última coisa da página, como no original. */}
      <ClientHistory clientId={client.id} />

      {/* Pagamentos (prototypes/cliente.html): o detalhe do "Valor Total
          Faturado" logo acima. Some sem acesso a Recebíveis. */}
      <ClientPayments client={client} />

      {/*
        O MESMO formulário do Pipeline, e não uma cópia reduzida: negociação tem
        regra própria (responsável obrigatório, indicador quando a origem é
        Indicação, serviços) e uma segunda tela que grava a mesma tabela seria
        uma segunda chance de as duas discordarem.

        `clients` recebe SÓ este cliente. O seletor com busca existe para achar
        um entre 130 — aqui não há o que procurar, e oferecer a lista inteira
        convidaria a trocar de cliente numa tela que é sobre este.
      */}
      {negotiationOpen && (
        <NegociacaoForm
          open={negotiationOpen}
          onClose={() => setNegotiationOpen(false)}
          isLoading={createNegotiation.isPending}
          clients={[
            {
              id: client.id,
              name: client.name,
              client_type: client.client_type,
              email: client.email,
              phone: client.phone,
              address_city: client.address_city,
              address_state: client.address_state,
              address_country: client.address_country,
              lead_source: client.lead_source,
            },
          ]}
          collaborators={collaboratorsQuery.data ?? []}
          initialData={{
            ...emptyNegotiation(),
            client_id: client.id,
            name: client.name,
            /*
              A ORIGEM E O INDICADOR VIAJAM DO CADASTRO, quando existem. As duas
              listas compartilham a grafia dos valores comuns de propósito
              (migration 0021), então `referral` do CRM é `referral` no funil —
              e o nome de quem indicou, que a 0082 passou a guardar no cliente,
              não precisa ser digitado de novo.
            */
            origin: client.lead_source === 'referral' ? 'referral' : '',
            referrer_name: client.referrer_name ?? '',
          }}
          onSubmit={(input) =>
            createNegotiation.mutate(input, {
              onSuccess: () => {
                setNegotiationOpen(false)
                toast.success(`${privateName('client', client.id, client.name)} entrou no Pipeline.`)
              },
              onError: (error) =>
                toast.error('Erro ao criar a negociação: ' + describePipelineError(error)),
            })
          }
        />
      )}

      {/* Modal de Edição */}
      <ClientForm
        open={formOpen}
        onClose={closeForm}
        onSubmit={handleSubmit}
        initialData={formInitialData}
        editingClientId={client?.id ?? null}
        isLoading={updateMutation.isPending}
        duplicate={duplicate}
        onOpenDuplicate={(other) => {
          closeForm()
          openClient(other)
        }}
      />
    </div>
  )
}
