import { useEffect, useState } from 'react'
import { PrivacyFormGate } from '@/components/shared/Sigilo'
import { ArrowRight, Check, ClipboardCheck, MapPin, UserPlus, UserX } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import { useClient } from '@/features/crm/hooks'
import { useMenuPermissions } from '@/features/auth/hooks'
import { formatDateBR } from '@/lib/format'
import { relationshipFromIntake, relationshipLabel } from '@/features/crm/people'
import {
  briefingSiteAddress,
  buildBriefingDiff,
  intakeFilledByOther,
  intakeNameDiffers,
} from '../briefing-diff'
import {
  describeContractError,
  describeDatabaseError,
  useApplyBriefingField,
  useDismissBriefingField,
  useSaveIntakePerson,
  useGenerateContractFromBriefing,
} from '../hooks'
import type { ClientIntake } from '../types'

/*
  TELA NOVA — não existe no original.

  Ela ocupa o lugar do `Client.update(intake.cliente_crm_id, updateCRM)` que o
  formulário público executava ao ser enviado (FormularioCliente.jsx:148): lá o
  briefing sobrescrevia o cadastro do CRM sozinho, sem sessão, sem histórico e
  sem autor. Decisão do usuário: o dado continua chegando, a substituição
  automática deixa de existir, e alguém da equipe decide o que aplicar.

  Como não há original para copiar, a linguagem visual é a das telas que existem:
  o Dialog do ClientForm, o EmptyState e o ErrorState compartilhados, e o par
  emerald/rose que o resto do módulo já usa para "aplicado" e "problema".

  AUTORIZAÇÃO — e aqui há uma sutileza que a tela precisa dizer em voz alta: o
  botão "Aplicar" escreve em `clients`, não em `client_intakes`. Quem autoriza é
  `clients_update_crm_editor` (migration 0017), ou seja, `can_edit` no menu
  **crm** — não no `pipeline`, que é a página onde este diálogo mora. Quem edita
  o Pipeline e não edita o CRM consegue LER a conferência e não consegue aplicar,
  e a tela diz isso em vez de deixar o banco recusar em silêncio.
*/
export default function BriefingReview({
  open,
  onClose,
  intakes,
  negotiationNames,
}: {
  open: boolean
  onClose: () => void
  /* Só os briefings já enviados — os outros não têm o que comparar. */
  intakes: ClientIntake[]
  /*
    O NOME DA NEGOCIAÇÃO de cada briefing, por id. Sem ele, dois briefings do
    mesmo cliente apareciam idênticos na lista ("Fernando — 09/09/2026" duas
    vezes), e não havia como saber qual era de qual projeto (0101).
  */
  negotiationNames: ReadonlyMap<string, string>
}) {
  const [selectedId, setSelectedId] = useState<string>('')

  useEffect(() => {
    if (!open) return
    setSelectedId((previous) =>
      intakes.some((intake) => intake.id === previous) ? previous : (intakes[0]?.id ?? ''),
    )
  }, [open, intakes])

  const selected = intakes.find((intake) => intake.id === selectedId) ?? null

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Briefings recebidos</DialogTitle>
          <DialogDescription>
            O cliente preencheu o formulário. Nada foi gravado no cadastro: confira campo a campo e
            aplique o que estiver certo.
          </DialogDescription>
        </DialogHeader>

        {/* Modo privacidade: briefing e respostas do cliente ficam sob a capa (decisão 4). */}
        <PrivacyFormGate onCancel={onClose}>
          {intakes.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title="Nenhum briefing enviado"
              description="Quando um cliente preencher o formulário, ele aparece aqui para conferência."
            />
          ) : (
            <div className="space-y-6 mt-2">
              {intakes.length > 1 && (
                <Select value={selectedId} onValueChange={setSelectedId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o briefing" />
                  </SelectTrigger>
                  <SelectContent>
                    {intakes.map((intake) => (
                      <SelectItem key={intake.id} value={intake.id}>
                        {intake.full_name ?? 'Sem nome informado'}
                        {intake.negotiation_id && negotiationNames.get(intake.negotiation_id)
                          ? ` — ${negotiationNames.get(intake.negotiation_id)}`
                          : ''}
                        {intake.submitted_at ? ` — ${formatDateBR(intake.submitted_at.slice(0, 10))}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {selected && (
                <BriefingComparison
                  intake={selected}
                  negotiationName={
                    selected.negotiation_id ? (negotiationNames.get(selected.negotiation_id) ?? null) : null
                  }
                />
              )}
            </div>
          )}
        </PrivacyFormGate>
      </DialogContent>
    </Dialog>
  )
}

function BriefingComparison({
  intake,
  negotiationName,
}: {
  intake: ClientIntake
  negotiationName: string | null
}) {
  const clientQuery = useClient(intake.client_id)
  const applyMutation = useApplyBriefingField()
  const dismissMutation = useDismissBriefingField()
  const savePerson = useSaveIntakePerson()
  const [personSaved, setPersonSaved] = useState(false)
  const generateContract = useGenerateContractFromBriefing()
  const { canEdit: canEditCrm } = useMenuPermissions('crm')
  const { canEdit: canEditPipeline } = useMenuPermissions('pipeline')

  /* Campos já aplicados nesta sessão do diálogo. A comparação some sozinha
     quando o cadastro é relido, mas o retorno da consulta demora — sem isto a
     linha fica na tela com o botão parecendo não ter feito nada. */
  const [applied, setApplied] = useState<string[]>([])

  /*
    `client_id` virou anulável na migration 0064: 18 briefings do base44 foram
    gerados para clientes que depois saíram do CRM. O briefing continua no
    histórico do escritório — é onde ele tem valor — mas não há cadastro do outro
    lado, e conferir campo a campo é comparar com nada.

    Este ramo vem ANTES de `isLoading`: com `client_id` nulo a consulta nem sai
    (`enabled: Boolean(id)`), e o estado de consulta desligada cairia no
    "Cadastro não encontrado" logo abaixo — que diz outra coisa ("não está mais
    visível para o SEU ACESSO", ou seja, é questão de permissão). São dois fatos
    diferentes e a tela precisa dizer o certo.
  */
  if (intake.client_id == null) {
    return (
      <EmptyState
        icon={UserX}
        title="Cliente não cadastrado"
        description="Este briefing foi preenchido para um cliente que não está mais no CRM. Ele fica no histórico, mas não há cadastro com o que comparar."
      />
    )
  }

  if (clientQuery.isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(4)].map((_, index) => (
          <Skeleton key={index} className="h-14 w-full" />
        ))}
      </div>
    )
  }

  if (clientQuery.isError) {
    return (
      <ErrorState
        title="Não foi possível carregar o cadastro"
        description="Sem o cadastro atual não há com o que comparar o briefing."
        error={clientQuery.error}
        onRetry={() => {
          void clientQuery.refetch()
        }}
      />
    )
  }

  const client = clientQuery.data
  if (!client) {
    return (
      <ErrorState
        title="Cadastro não encontrado"
        description="O cliente deste briefing não está mais visível para o seu acesso."
      />
    )
  }

  const diffs = buildBriefingDiff(intake, client).filter((diff) => !applied.includes(diff.field))
  const obraDoProjeto = briefingSiteAddress(intake)

  /*
    QUEM RESPONDEU NÃO É O TITULAR (0102). Duas situações caem aqui: o briefing
    diz que quem preencheu é cônjuge ou representante, e o briefing antigo, sem
    a pergunta, cujo nome veio diferente do cadastro — o caso que chegou de
    produção. Nos dois, a saída é guardar a pessoa ao lado do titular em vez de
    substituí-lo.
  */
  const respondidoPorOutro = intakeFilledByOther(intake)
  const nomeDiferente = intakeNameDiffers(intake, client)
  const dadosDaPessoa = respondidoPorOutro && nomeDiferente
  const nomeDaPessoa = (intake.filled_by_name ?? '').trim() || (nomeDiferente ? (intake.full_name ?? '').trim() : '')

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-elevated p-4">
        <p className="text-xs text-muted-foreground">Cadastro no CRM</p>
        <p className="font-semibold text-foreground">{client.name}</p>
        {negotiationName && (
          <p className="text-sm text-soft mt-0.5">Negociação: {negotiationName}</p>
        )}
        {intake.submitted_at && (
          <p className="text-xs text-muted-foreground mt-1">
            Briefing enviado em {formatDateBR(intake.submitted_at.slice(0, 10))}
          </p>
        )}
      </div>

      {/*
        A OBRA DESTE PROJETO, só para ler (0101). Não é mais comparada com o
        cadastro: o cliente pode ter outras obras, e o contrato desta negociação
        copia esta daqui.
      */}
      {obraDoProjeto && (
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs font-semibold text-soft uppercase tracking-wider mb-1">
            Endereço da obra deste projeto
          </p>
          <div className="flex items-start gap-2 text-sm text-foreground">
            <MapPin className="w-4 h-4 text-faint mt-0.5 shrink-0" />
            <span>{obraDoProjeto}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Vai para o contrato desta negociação e não altera o cadastro do cliente, que pode ter
            outras obras.
          </p>
        </div>
      )}

      {(respondidoPorOutro || nomeDiferente) && nomeDaPessoa !== '' && (
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs font-semibold text-soft uppercase tracking-wider mb-1">
            {respondidoPorOutro ? 'Quem preencheu' : 'O nome do briefing é diferente do cadastro'}
          </p>
          <p className="text-sm text-foreground">
            {nomeDaPessoa}
            {respondidoPorOutro && (
              <span className="text-muted-foreground">
                {' '}
                · {relationshipLabel(relationshipFromIntake(intake.filled_by_relationship))}
              </span>
            )}
          </p>
          {dadosDaPessoa && (
            <p className="text-xs text-muted-foreground mt-1">
              Nome, CPF, nascimento, telefone e e-mail do briefing são desta pessoa, então não
              são oferecidos para trocar o titular.
            </p>
          )}
          <div className="mt-3 flex items-center gap-2">
            {personSaved ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                Salvo em Titulares e contatos, no cadastro do cliente.
              </p>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={!canEditCrm || savePerson.isPending}
                title={canEditCrm ? undefined : 'Exige permissão de edição no CRM'}
                onClick={() => {
                  savePerson.mutate(
                    {
                      intake,
                      name: nomeDaPessoa,
                      relationship: relationshipFromIntake(intake.filled_by_relationship),
                      withPersonalData: dadosDaPessoa,
                    },
                    {
                      onSuccess: ({ alreadySaved }) => {
                        setPersonSaved(true)
                        toast.success(
                          alreadySaved
                            ? `${nomeDaPessoa} já estava no cadastro do cliente.`
                            : `${nomeDaPessoa} salvo no cadastro do cliente.`,
                        )
                      },
                      onError: (error) =>
                        toast.error('Não foi possível salvar: ' + describeDatabaseError(error)),
                    },
                  )
                }}
              >
                <UserPlus className="w-4 h-4 mr-2" />
                Salvar como segundo titular
              </Button>
            )}
          </div>
        </div>
      )}

      {!canEditCrm && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          Você pode conferir o briefing, mas aplicar um campo altera o cadastro do cliente — e isso
          exige permissão de edição no CRM.
        </p>
      )}

      {diffs.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            icon={Check}
            title="Nada a aplicar"
            description={
              dadosDaPessoa
                ? 'Os dados pessoais deste briefing são de quem preencheu, não do titular — guarde-os acima. O resto já é o que está no cadastro.'
                : 'O que o cliente preencheu já é o que está no cadastro.'
            }
          />

          {/*
            O CONTRATO SÓ NASCE POR CLIQUE, e isso não é cerimônia.

            "Nada a aplicar" também é o estado de quem acabou de ABRIR um briefing
            que já batia com o cadastro — gerar sozinho ao chegar aqui criaria
            contrato para todo briefing que alguém abrisse para olhar. O botão faz
            do gesto uma decisão.

            Apertar duas vezes é seguro: `mark_negotiation_won` devolve
            `already_exists` em vez de criar um segundo contrato para a mesma
            negociação.
          */}
          {intake.negotiation_id == null ? (
            <p className="text-sm text-muted-foreground">
              Este briefing não está ligado a uma negociação, então não há de onde tirar os dados do
              contrato.
            </p>
          ) : (
            <div className="rounded-lg border border-border bg-elevated p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">
                  Briefing conferido. Gerar o contrato?
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  O contrato nasce em Contratos &amp; Propostas, com os dados da negociação, a
                  obra deste briefing e o cadastro do cliente como está agora.
                </p>
              </div>
              <Button
                size="sm"
                disabled={!canEditPipeline || generateContract.isPending}
                onClick={() => {
                  generateContract.mutate(intake.negotiation_id!, {
                    onSuccess: (result) => {
                      if (result.outcome === 'created') {
                        toast.success(`Contrato ${result.contractNumber} criado em Contratos & Propostas.`)
                      } else if (result.outcome === 'already_exists') {
                        toast.info(
                          `Esta negociação já tem o contrato ${result.contractNumber}. Nenhum segundo contrato foi criado.`,
                        )
                      } else {
                        /* generates_contract desmarcado na negociação. Não é
                           erro, e a tela precisa distinguir isso de "criei". */
                        toast.info(
                          'Esta negociação está marcada para não gerar contrato. Mude isso no formulário da negociação, se for o caso.',
                        )
                      }
                    },
                    onError: (error) => toast.error(describeContractError(error)),
                  })
                }}
              >
                {generateContract.isPending ? 'Gerando...' : 'Gerar contrato'}
              </Button>
            </div>
          )}

          {!canEditPipeline && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Gerar o contrato exige permissão de edição no Pipeline.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {diffs.map((diff) => (
            <div
              key={diff.field}
              className="rounded-lg border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center gap-3"
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-soft uppercase tracking-wider mb-1">
                  {diff.label}
                </p>
                {/*
                  OS DOIS LADOS APARECEM INTEIROS, e é o ponto desta tela: ela
                  existe para alguém conferir campo a campo antes de gravar, e
                  conferir endereço cortado em "Alphaville Cear..." não é
                  conferir. Complemento e logradouro passam folgado dos 40
                  caracteres que cabem numa linha aqui — `line-clamp-1`
                  escondia justamente a parte que distingue uma quadra da outra.

                  A SETA ALINHA PELO TOPO porque o valor agora ocupa quantas
                  linhas precisar: centrada, ela flutuaria no meio de um bloco
                  de três linhas, longe das duas primeiras linhas que ela
                  liga. O `mt-0.5` a põe na altura da primeira linha de texto.
                */}
                <div className="flex items-start gap-2 text-sm min-w-0">
                  <span className="text-muted-foreground break-words">{diff.currentText}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 mt-0.5 text-faint" />
                  <span className="text-foreground font-medium break-words">
                    {diff.briefingText}
                  </span>
                </div>
                {/*
                  O formulário perguntou cidade e estado duas vezes (passo 1 e
                  passo 2) e recebeu respostas diferentes. O original resolvia
                  isso escrevendo as duas no mesmo campo, a última por cima, e
                  ninguém via. Aqui vale a mesma precedência — mas a resposta
                  descartada aparece, porque é justamente a divergência que esta
                  tela existe para mostrar.
                */}
                {diff.supersededText && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                    No passo anterior respondeu {diff.supersededText}.
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
              {/* O cadastro é que está certo: a diferença deixa de ser
                  acusada, e nada é gravado no cliente (0101). */}
              <Button
                size="sm"
                variant="ghost"
                disabled={!canEditPipeline || dismissMutation.isPending}
                title={canEditPipeline ? undefined : 'Exige permissão de edição no Pipeline'}
                onClick={() => {
                  dismissMutation.mutate(
                    { intake, column: diff.column },
                    {
                      onSuccess: () => {
                        setApplied((previous) => [...previous, diff.field])
                        toast.success(`${diff.label}: mantido o que está no cadastro.`)
                      },
                      onError: (error) => {
                        toast.error('Não foi possível dispensar: ' + describeDatabaseError(error))
                      },
                    },
                  )
                }}
              >
                Manter cadastro
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canEditCrm || applyMutation.isPending}
                onClick={() => {
                  applyMutation.mutate(
                    { clientId: client.id, column: diff.column, value: diff.value },
                    {
                      onSuccess: () => {
                        setApplied((previous) => [...previous, diff.field])
                        toast.success(`${diff.label} aplicado ao cadastro.`)
                      },
                      onError: (error) => {
                        toast.error('Não foi possível aplicar: ' + describeDatabaseError(error))
                      },
                    },
                  )
                }}
              >
                Aplicar
              </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
