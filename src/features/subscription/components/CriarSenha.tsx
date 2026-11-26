import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { Clock, Eye, EyeOff, KeyRound, LogOut, Send } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import LoadingPage from '@/components/shared/LoadingPage'
import { describeDatabaseError } from '@/lib/db-errors'
import {
  useCurrentTenant,
  useSession,
  useSignOut,
  useTrocarSenhaProvisoria,
} from '@/features/auth/hooks'
import { describeSubscriptionError, useResendSetupLink } from '../hooks'

/*
  CRIE SUA SENHA — /criar-senha (prototypes/assinatura.html, tela 5).

  É para onde o link do e-mail leva o Diretor que nasceu por assinatura
  (`resetPasswordForEmail` com redirect para cá, em _shared/setup-link.ts). O
  link traz a sessão no fragmento da URL, que o supabase-js consome sozinho
  (detectSessionInUrl): quando esta tela monta, a pessoa já está logada, só
  não tem senha.

  Literal de TrocarSenhaProvisoria.tsx, como o protótipo manda: mesmo cartão,
  mesmo círculo, mesmos campos, mesmo "Salvar e entrar", mesmo "Sair". Muda só
  o parágrafo de cima. E a gravação é a MESMA (useTrocarSenhaProvisoria): a
  conta nasce com `user_metadata.senha_provisoria = true`, e é essa marca que
  a troca apaga — a mesma que tira a pessoa da parede de senha provisória do
  AppLayout e que o reenvio do link consulta (0140).

  FORA DO AppLayout: o layout mostraria a parede de senha provisória com o
  texto de quem recebeu senha do Diretor, que não é o caso de quem assinou.

  LINK VENCIDO. O Auth devolve o erro no fragmento (`#error=...`); e sem
  sessão nenhuma a tela também não tem o que salvar. Os dois casos caem no
  cartão âmbar do protótipo, que pede o e-mail e chama `resend-setup-link`. O
  rodapé não confirma se o e-mail existe, de propósito.
*/

/* O fragmento é lido UMA vez, ao carregar o módulo: o supabase-js o limpa da
   barra de endereço logo depois de consumir. */
const HASH_INICIAL = typeof window === 'undefined' ? '' : window.location.hash

function linkComErro(hash: string): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  return params.has('error') || params.has('error_code')
}

export default function CriarSenha() {
  const sessionQuery = useSession()
  const session = sessionQuery.data ?? null

  if (sessionQuery.isLoading) return <LoadingPage />
  if (!session || linkComErro(HASH_INICIAL)) return <LinkVencido />
  return <FormularioSenha userEmail={session.user.email} />
}

function FormularioSenha({ userEmail }: { userEmail: string | undefined }) {
  const navigate = useNavigate()
  const signOut = useSignOut()
  const trocar = useTrocarSenhaProvisoria()
  const tenantName = useCurrentTenant().data?.name ?? null

  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [visivel, setVisivel] = useState(false)
  const [erroLocal, setErroLocal] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErroLocal(null)

    if (senha.length < 8) {
      setErroLocal('A senha precisa ter pelo menos 8 caracteres.')
      return
    }
    if (senha !== confirmacao) {
      setErroLocal('As duas senhas não são iguais.')
      return
    }

    trocar.mutate(senha, { onSuccess: () => navigate('/', { replace: true }) })
  }

  const mensagemDeErro = erroLocal ?? (trocar.error ? describeDatabaseError(trocar.error) : null)

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-muted flex items-center justify-center p-4">
      <Card className="max-w-lg w-full p-8">
        <div className="flex items-center justify-center mb-6">
          <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
            <KeyRound className="w-8 h-8 text-primary" />
          </div>
        </div>

        <h1 className="text-2xl font-bold text-foreground text-center mb-3">Crie sua senha</h1>

        {/* O nome sai do tenant quando ele chega; até lá, a frase não inventa um. */}
        <p className="text-soft text-center mb-6">
          {tenantName ? `O ${tenantName}` : 'O seu escritório'} está pronto e você é o Diretor
          dele. Escolha a senha que vai usar para entrar.
        </p>

        {userEmail && (
          <p className="text-sm text-muted-foreground text-center mb-6">
            Conta: <span className="font-medium text-soft">{userEmail}</span>
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="nova-senha">Nova senha</Label>
            <div className="relative">
              <Input
                id="nova-senha"
                type={visivel ? 'text' : 'password'}
                value={senha}
                onChange={(event) => setSenha(event.target.value)}
                autoComplete="new-password"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setVisivel((atual) => !atual)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {visivel ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">Pelo menos 8 caracteres.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmar-senha">Repita a nova senha</Label>
            <Input
              id="confirmar-senha"
              type={visivel ? 'text' : 'password'}
              value={confirmacao}
              onChange={(event) => setConfirmacao(event.target.value)}
              autoComplete="new-password"
            />
          </div>

          {mensagemDeErro && (
            <p className="text-sm text-destructive" role="alert">
              {mensagemDeErro}
            </p>
          )}

          <Button
            type="submit"
            disabled={trocar.isPending}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {trocar.isPending ? 'Salvando...' : 'Salvar e entrar'}
          </Button>
        </form>

        <Button
          variant="ghost"
          onClick={() => signOut.mutate(undefined, { onSuccess: () => navigate('/login', { replace: true }) })}
          className="w-full mt-4 text-muted-foreground"
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sair
        </Button>
      </Card>
    </div>
  )
}

function LinkVencido() {
  const reenviar = useResendSetupLink()
  const [email, setEmail] = useState('')

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Digite um e-mail válido.')
      return
    }
    reenviar.mutate(email, {
      onSuccess: () => toast.success('Pedido feito. Confira o seu e-mail em alguns minutos.'),
      onError: (error) => toast.error(describeSubscriptionError(error)),
    })
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-muted flex items-center justify-center p-4">
      <Card className="max-w-lg w-full p-8">
        <div className="flex items-center justify-center mb-6">
          <div className="w-16 h-16 bg-amber-100 dark:bg-amber-950/40 rounded-full flex items-center justify-center">
            <Clock className="w-8 h-8 text-amber-600 dark:text-amber-400" />
          </div>
        </div>

        <h1 className="text-2xl font-bold text-foreground text-center mb-3">Este link venceu</h1>

        <p className="text-soft text-center mb-6">
          Por segurança, o link de criar senha vale por pouco tempo. Digite o e-mail da assinatura e
          mandamos um novo.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="email-novo-link">E-mail</Label>
            <Input
              id="email-novo-link"
              type="email"
              autoComplete="email"
              placeholder="seu@email.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            disabled={reenviar.isPending}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Send className="w-4 h-4 mr-2" />
            {reenviar.isPending ? 'Enviando...' : 'Mandar novo link'}
          </Button>
        </form>

        <p className="text-xs text-center text-muted-foreground mt-6">
          Se o e-mail tiver conta no HausOne, o link chega em alguns minutos.
        </p>
      </Card>
    </div>
  )
}
