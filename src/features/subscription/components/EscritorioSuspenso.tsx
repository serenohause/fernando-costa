import { useEffect } from 'react'
import { Archive, ExternalLink, Lock, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import LoadingPage from '@/components/shared/LoadingPage'
import { useSignOut } from '@/features/auth/hooks'
import {
  describeSubscriptionError,
  openPortalInNewTab,
  useBillingPortal,
  useMyTenantAccess,
  useRefreshTenantAccess,
} from '../hooks'
import { addDays, DATA_RETENTION_DAYS, fullDate } from '../model'

/*
  ESCRITÓRIO SUSPENSO (prototypes/assinatura.html, tela 8).

  O AppLayout mostra esta tela no lugar do app quando o token traz
  `tenant_access = suspended` (0134). Sem tenant_id no token a RLS nega tudo,
  e uma casca vazia pareceria defeito: por isso é o cartão de
  AcessoPendente.tsx, sem barra e sem menu, com o círculo rosa de
  AcessoIndisponivel.tsx. O que a tela diz (nome, motivo, datas, se é Diretor)
  sai de my_tenant_access(), que funciona sem tenant_id.

  "BASTA RECARREGAR A PÁGINA" PRECISA SER VERDADE. O token só muda na próxima
  emissão; então esta tela renova a sessão ao abrir (recarregar = abrir de
  novo) e quando a janela volta ao foco (a pessoa volta da aba do portal). Se
  o pagamento entrou, o claim vira `ok` e o AppLayout abre o sistema sozinho.

  ASSINATURA ENCERRADA: O PORTAL NÃO REATIVA ASSINATURA CANCELADA. O protótipo
  tem "Reativar assinatura" abrindo o portal, mas o portal do Stripe só
  desfaz cancelamento AGENDADO; depois de efetivado, assinar de novo é uma
  assinatura nova, e o formulário da LP recusa e-mail que já tem conta. No
  lugar do botão vai uma instrução. PENDENTE DE DECISÃO DO USUÁRIO: qual é o
  caminho de volta (canal de contato, ou um fluxo de reassinatura para o
  mesmo escritório).
*/
export default function EscritorioSuspenso({ userEmail }: { userEmail: string | undefined }) {
  const signOut = useSignOut()
  const accessQuery = useMyTenantAccess(true)
  const portal = useBillingPortal()
  const { mutate: refresh } = useRefreshTenantAccess()

  useEffect(() => {
    refresh()
    const onFocus = () => refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  if (accessQuery.isLoading) return <LoadingPage />

  const access = accessQuery.data ?? null
  const office = access?.tenant_name ?? 'escritório'
  const encerrada = access?.reason === 'canceled'
  const isDirector = access?.is_director === true

  const sair = (
    <Button
      onClick={() => signOut.mutate()}
      variant={isDirector && !encerrada ? 'outline' : 'default'}
      className={isDirector && !encerrada ? 'w-full' : 'w-full bg-primary text-primary-foreground hover:bg-primary/90'}
    >
      <LogOut className="w-4 h-4 mr-2" />
      Sair
    </Button>
  )

  let icon = <Lock className="w-8 h-8 text-rose-600 dark:text-rose-400" />
  let iconBg = 'bg-rose-100 dark:bg-rose-950/40'
  let title = 'Escritório suspenso'
  let text: string
  let boxTitle: string
  let boxItems: string[]
  let actions = sair
  let foot: string | null = null

  if (encerrada) {
    icon = <Archive className="w-8 h-8 text-amber-600 dark:text-amber-400" />
    iconBg = 'bg-amber-100 dark:bg-amber-950/40'
    title = 'Assinatura encerrada'
    const retained = access?.data_retained_until ? new Date(access.data_retained_until) : null
    const ended = retained ? addDays(retained, -DATA_RETENTION_DAYS) : null
    text =
      retained && ended
        ? `A assinatura do ${office} terminou em ${fullDate(ended)}. Os dados ficam guardados até ${fullDate(retained)} e depois são apagados.`
        : `A assinatura do ${office} terminou. Os dados ficam guardados por ${DATA_RETENTION_DAYS} dias e depois são apagados.`
    boxTitle = retained ? `Até ${fullDate(retained)} você pode:` : 'Enquanto os dados estiverem guardados, você pode:'
    boxItems = ['Assinar de novo e voltar com tudo como estava', 'Depois dessa data, não há como recuperar']
    foot = 'Para assinar de novo, fale com a equipe do HausOne.'
  } else if (isDirector) {
    const graceUntil = access?.grace_until ? new Date(access.grace_until) : null
    text = graceUntil
      ? `O pagamento da assinatura não foi regularizado até ${fullDate(graceUntil)}, e o acesso do ${office} está suspenso para toda a equipe. Nenhum dado foi apagado.`
      : `O pagamento da assinatura não foi regularizado, e o acesso do ${office} está suspenso para toda a equipe. Nenhum dado foi apagado.`
    boxTitle = 'Para voltar a usar:'
    boxItems = [
      'Atualize o cartão no portal do Stripe',
      'A cobrança em aberto é feita na hora',
      'Depois de aprovada, basta recarregar a página',
    ]
    actions = (
      <>
        <Button
          disabled={portal.isPending}
          onClick={() =>
            openPortalInNewTab(() => portal.mutateAsync()).catch((error) =>
              toast.error(describeSubscriptionError(error)),
            )
          }
          className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <ExternalLink className="w-4 h-4 mr-2" />
          Regularizar pagamento
        </Button>
        {sair}
      </>
    )
  } else {
    text = `O acesso do ${office} está suspenso por uma pendência na assinatura. Nenhum dado foi apagado.`
    boxTitle = 'O que fazer:'
    boxItems = [
      'Avise o Diretor do escritório',
      'Só ele consegue regularizar a assinatura',
      'Depois de regularizada, basta recarregar a página',
    ]
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-muted flex items-center justify-center p-4">
      <Card className="max-w-lg w-full p-8">
        <div className="flex items-center justify-center mb-6">
          <div className={`w-16 h-16 ${iconBg} rounded-full flex items-center justify-center`}>{icon}</div>
        </div>

        <h1 className="text-2xl font-bold text-foreground text-center mb-3">{title}</h1>

        <p className="text-soft text-center mb-6">{text}</p>

        <div className="bg-blue-50 dark:bg-blue-950/40 rounded-lg p-4 mb-6 border border-blue-200 dark:border-blue-900 text-sm text-blue-700 dark:text-blue-400">
          <p>
            <strong>{boxTitle}</strong>
          </p>
          <ul className="list-disc pl-5 mt-2 space-y-1">
            {boxItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        {foot && <p className="text-sm text-soft text-center mb-6">{foot}</p>}

        <div className="space-y-3">{actions}</div>

        <p className="text-xs text-center text-muted-foreground mt-6">
          E-mail conectado: <strong>{userEmail}</strong>
        </p>
      </Card>
    </div>
  )
}
