import { Route, Routes, useLocation } from 'react-router'
import AppLayout from '@/components/layout/AppLayout'
import Login from '@/features/auth/components/Login'
import Collaborators from '@/features/team/components/Collaborators'
import AprovacoesAcesso from '@/features/team/components/AprovacoesAcesso'
import Clients from '@/features/crm/components/Clients'
import ClientDetail from '@/features/crm/components/ClientDetail'
import Negociacoes from '@/features/pipeline/components/Negociacoes'
import Contracts from '@/features/contracts/components/Contracts'
import Projects from '@/features/projects/components/Projects'
import MapaProjetos from '@/features/map/components/MapaProjetos'
import Tasks from '@/features/projects/components/Tasks'
import Atividades from '@/features/activities/components/Atividades'
import MinhasAtividades from '@/features/activities/components/MinhasAtividades'
import RelatorioProdutividade from '@/features/activities/components/RelatorioProdutividade'
import AccountsPayable from '@/features/financial/components/AccountsPayable'
import FormularioCliente from '@/features/pipeline/components/FormularioCliente'
import AccountsReceivable from '@/features/financial/components/AccountsReceivable'
import Suppliers from '@/features/suppliers/components/Suppliers'
import BudgetChecklists from '@/features/budget/components/BudgetChecklists'
import Dashboard from '@/features/dashboards/components/Dashboard'
import DashboardComercial from '@/features/dashboards/components/DashboardComercial'
import DashboardExecutivo from '@/features/dashboards/components/DashboardExecutivo'
import Home from '@/features/dashboards/components/Home'
import Settings from '@/features/settings/components/Settings'
import Perfil from '@/features/profile/components/Perfil'
import HelpCenter from '@/features/help/components/HelpCenter'
import LeadsShell from '@/features/leads/components/LeadsShell'
import CriarSenha from '@/features/subscription/components/CriarSenha'

/*
  O shell já está de pé; as telas de conteúdo entram módulo a módulo, na ordem
  de docs/ARCHITECTURE.md. Até lá toda rota de página cai no placeholder, e o
  AppLayout continua sendo quem resolve menu, permissão e redirecionamento.

  Os caminhos são os do original (`/<NomeDaPagina>`, ver src/lib/page-url.ts):
  é o que `menus` + MENU_META apontam na sidebar e o que está gravado no
  `ultimo_menu` do localStorage.
*/
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/*
        ROTA PÚBLICA, e a única do sistema: fora do AppLayout, sem sessão, sem
        sidebar. É o formulário de briefing que o cliente final do escritório
        preenche pelo link com validade de 24h — no original ela é registrada com
        `requiresAuth: false`. Fica ANTES do <Route element={<AppLayout />}>
        porque o layout redireciona para /login quem não tem sessão, e quem abre
        este link nunca terá uma.
      */}
      <Route path="/FormularioCliente" element={<FormularioCliente />} />
      {/*
        A FILA DE LEADS DA LANDING PAGE, e a única tela do sistema que não é de
        um escritório: o dado dela é de quem ainda NÃO é cliente, e quem lê é a
        equipe que faz o produto.

        FORA DO AppLayout, e esta é a segunda rota do sistema a ficar fora dele.
        O motivo é parecido com o do formulário acima: o AppLayout exige
        colaborador ATIVO de algum escritório, e quem faz o produto não é
        colaborador de nenhum. Encaixar aqui dentro exigiria pôr a nossa conta
        na equipe do cliente ou inventar um tenant que não é escritório, e as
        duas saídas são piores que uma casca própria. O raciocínio inteiro está
        em LeadsShell.tsx.

        Diferente do formulário, esta rota EXIGE sessão: a casca manda para
        /login quem não tem. Quem nega o DADO continua sendo a policy da
        migration 0112, não esta linha nem a casca.

        Sem item na barra lateral porque barra lateral é coisa de escritório, e
        este acesso não cabe na matriz de permissão de nenhum: não é acesso que
        um Diretor possa conceder, porque não é dele para dar.
      */}
      <Route path="/Leads" element={<LeadsShell />} />
      {/*
        CRIE SUA SENHA, o destino do link do e-mail do Diretor que nasceu por
        assinatura (prototypes/assinatura.html, tela 5). Fora do AppLayout: a
        sessão chega no próprio link, e o layout mostraria a parede de senha
        provisória com o texto de quem recebeu senha do Diretor.
      */}
      <Route path="/criar-senha" element={<CriarSenha />} />
      <Route element={<AppLayout />}>
        {/*
          `pages.config.js` do original declara `mainPage: "Dashboard"`, ou seja:
          a raiz é o painel Geral, e não o roteador de entrada. É a mesma leitura
          que o AppLayout já faz ao traduzir caminho vazio em "Dashboard".
        */}
        <Route index element={<Dashboard />} />
        <Route path="/Dashboard" element={<Dashboard />} />
        {/* O roteador de entrada, em `/Home` como no original: ele não é a
            landing page: é a tela que decide qual dos três painéis abrir. */}
        <Route path="/Home" element={<Home />} />
        <Route path="/DashboardExecutivo" element={<DashboardExecutivo />} />
        <Route path="/DashboardComercial" element={<DashboardComercial />} />
        <Route path="/Clients" element={<Clients />} />
        {/* Detalhe por query string (`?id=`), como no original — ver ClientDetail.jsx:19. */}
        <Route path="/ClientDetail" element={<ClientDetail />} />
        <Route path="/Negociacoes" element={<Negociacoes />} />
        <Route path="/Contracts" element={<Contracts />} />
        <Route path="/Projects" element={<Projects />} />
        {/* "Mapa de Projetos" na sidebar, `/MapaProjetos` na URL (Layout.jsx:339),
            menu `map`. */}
        <Route path="/MapaProjetos" element={<MapaProjetos />} />
        {/* "Fluxo do Projeto" na sidebar, `/Tasks` na URL — o nome da rota é o do
            original, e o menu dela é `project_flow`, separado de `projects`. */}
        <Route path="/Tasks" element={<Tasks />} />
        <Route path="/Atividades" element={<Atividades />} />
        {/* Liberada por FUNÇÃO, nunca por permissão de menu — ela não tem linha
            em `menus` (ver MY_ACTIVITIES_MENU em src/features/auth/navigation.ts).
            É a tela para onde o AppLayout manda Arquiteto e Estagiário. */}
        <Route path="/MinhasAtividades" element={<MinhasAtividades />} />
        {/* Sem item na barra lateral, como no original: a página existe em
            pages.config.js e não em `allNavigation`. Chega-se a ela pela URL. */}
        <Route path="/RelatorioProdutividade" element={<RelatorioProdutividade />} />
        <Route path="/AccountsReceivable" element={<AccountsReceivable />} />
        <Route path="/AccountsPayable" element={<AccountsPayable />} />
        <Route path="/Fornecedores" element={<Suppliers />} />
        {/* "Orçamento por Cliente" na sidebar, `/OrcamentoCliente` na URL — o
            nome da rota é o do original (Layout.jsx:344), e o menu dela é
            `client_budget`. O detalhe do checklist é a MESMA rota, trocada por
            estado, como lá. */}
        <Route path="/OrcamentoCliente" element={<BudgetChecklists />} />
        <Route path="/Collaborators" element={<Collaborators />} />
        <Route path="/AprovacoesAcesso" element={<AprovacoesAcesso />} />
        {/* Módulo sem correspondente no original: é onde o escritório mexe no
            que antes só uma migration mudava. Menu `settings` (0084). */}
        <Route path="/Settings" element={<Settings />} />
        {/* Sem item na barra lateral: chega-se pelo bloco de usuário do rodapé.
            Todo mundo edita o próprio perfil, então não há menu a permissionar
            — e uma entrada na barra seria uma linha a mais para todos. */}
        <Route path="/Perfil" element={<Perfil />} />
        {/* Central de ajuda: fora de `menus`, pelo mesmo motivo de /Perfil.
            Chega-se pelo rodapé da barra lateral e pelo painel "?". */}
        <Route path="/Ajuda" element={<HelpCenter />} />
        <Route path="*" element={<PagePlaceholder />} />
      </Route>
    </Routes>
  )
}

function PagePlaceholder() {
  const location = useLocation()
  const pageName = location.pathname.replace(/^\//, '').split('/')[0] || 'Dashboard'

  return (
    <div className="flex min-h-100 items-center justify-center">
      <p className="text-sm text-muted-foreground">Tela “{pageName}” entra no módulo dela.</p>
    </div>
  )
}
