import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Gift,
  Home,
  LayoutDashboard,
  Menu,
  MessageCircle,
  LogOut,
  Package,
  Scissors,
  Users,
  WalletCards,
  Settings,
  X,
  ClipboardList,
  Plus,
} from "lucide-react";
import { bookingSiteUrl, appVersion, managementSiteUrl } from "./runtime";
import { useCatalog } from './CatalogStore';
import { RefreshGesture } from './RefreshGesture';
import { AdminReports } from './reports/AdminReports';
import './unit-access.css';
import { ServicesV2, ProfessionalsV2 } from "./OperationalPages";
import { AdminAccess } from "./AdminAccess";
import { OperationsProvider, useOperations } from "./OperationsStore";
import {
  Dashboard,
  Agenda,
  Customers,
  CashManagement,
  Products,
  Orders,
  Modal,
  Page,
} from "./ManagementPages";
import { BusinessHoursPage } from "./BusinessHoursPage";
import { CompanySettings, Packages } from "./BusinessPages";
import { backend } from "./dataClient";
import { dismissTopLayer, registerDismissibleLayer } from "./dismissibleLayers";
import { BackupPanel } from './BackupPanel';
import { useAgendaView } from './useAgendaView';
import { AgendaCreateModal } from './AgendaScheduling';
import { copyText } from './deviceTools';
import { isAppExperience } from './appExperience';
import { AgentWhatsApp } from './AgentWhatsApp';

const navItems = [
  { to: "/admin", label: "Início", icon: Home },
  { to: "/admin/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/admin/clientes", label: "Clientes", icon: Users },
  { to: "/admin/caixa", label: "Caixa", icon: WalletCards },
  { to: "/admin/comandas", label: "Comandas", icon: ClipboardList },
  { to: "/admin/relatorios", label: "Relatórios", icon: LayoutDashboard },
  { to: "/admin/pacotes", label: "Pacotes", icon: Gift },
  { to: "/admin/produtos", label: "Produtos", icon: Package },
  { to: "/admin/servicos", label: "Serviços", icon: Scissors },
  { to: "/admin/profissionais", label: "Profissionais", icon: Users },
  { to: "/admin/horarios", label: "Horário de funcionamento", icon: CalendarDays },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings },
];

const mobileSections = [
  { to: '/admin/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/admin/caixa', label: 'Caixa', icon: WalletCards },
  { to: '/admin', label: 'Início', icon: Home },
  { to: '/admin/clientes', label: 'Clientes', icon: Users },
  { to: '/admin/configuracoes', label: 'Menu', icon: Menu },
];

export function AdminLayout({ accountId }: { accountId: string }) {
  const agendaView = useAgendaView("admin:" + accountId);
  const [sidebar, setSidebar] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem('machado:sidebar-collapsed') === 'true');
  const [newAppointment, setNewAppointment] = useState(false);
  const [newManualCommand, setNewManualCommand] = useState(false);
  const [newCustomer, setNewCustomer] = useState(false);
  const [newCashEntry, setNewCashEntry] = useState(false);
  const location = useLocation();
  const sectionIndex = mobileSections.findIndex(item => location.pathname === item.to || (item.to !== '/admin' && location.pathname.startsWith(item.to + '/')));
  const activeSection = sectionIndex >= 0 ? sectionIndex : location.pathname === '/admin' ? -1 : 4;
  const { loading, error, busy, refreshed, refresh, clearError } =
    useOperations();
  const { refresh: refreshCatalog, business } = useCatalog();
  const refreshTarget = useRef<HTMLElement>(null);
  const refreshAll = async () => { await Promise.all([refresh(), refreshCatalog?.()]); };
  const isCommands = location.pathname.endsWith("/comandas");
  const isClients = location.pathname.endsWith("/clientes");
  const isCash = location.pathname.endsWith("/caixa");
  const isAgenda =
    location.pathname.endsWith("/agenda") || location.pathname === "/admin";
  const showCreate = isCommands || isClients || isCash || isAgenda;
  const showTopCreate = showCreate && !isAgenda;
  const createLabel = isCommands
    ? "Nova comanda"
    : isClients
      ? "Novo cliente"
      : isCash
        ? "Novo lançamento"
        : "Novo agendamento";
  const openCreate = () => {
    if (isCommands) setNewManualCommand(true);
    else if (isClients) setNewCustomer(true);
    else if (isCash) setNewCashEntry(true);
    else if (location.pathname.endsWith('/agenda')) window.dispatchEvent(new Event('agenda:create'));
    else setNewAppointment(true);
  };
  useEffect(() => {
    if (!sidebar) return;
    return registerDismissibleLayer(() => setSidebar(false));
  }, [sidebar]);
  useEffect(() => {
    clearError();
  }, [location.pathname, clearError]);
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed(previous => {
      window.localStorage.setItem('machado:sidebar-collapsed', String(!previous));
      return !previous;
    });
  };
  return (
    <div className={`app-shell machado-ui admin-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <aside className={`sidebar ${sidebar ? "open" : ""}`}>
        <div className="brand">
          <img className="approved-brand" src="/logo-machado.png" alt="" />
          <span>
            <strong>Barbearia</strong>
            <small>Machado</small>
          </span>
          <button type="button" className="sidebar-collapse-toggle" onClick={toggleSidebarCollapsed} aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'} title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}>
            <Menu size={20} aria-hidden="true" />
          </button>
          <button
            className="icon-btn close-menu"
            onClick={() => setSidebar(false)}
          >
            <X />
          </button>
        </div>
        <nav>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/admin"}
              title={sidebarCollapsed ? item.label : undefined}
              aria-label={sidebarCollapsed ? item.label : undefined}
              onClick={() => setSidebar(false)}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <button
          className="outline"
          onClick={() => void backend?.auth.signOut()}
        >
          <LogOut size={17} aria-hidden="true" /><span>Sair da conta</span>
        </button>
      </aside>
      {sidebar && <div className="scrim" onClick={() => setSidebar(false)} />}
      <main className="main" ref={refreshTarget}>
        <RefreshGesture target={refreshTarget} refresh={refreshAll} disabled={busy || loading} />
        <header className="topbar">
          <button
            className="icon-btn menu-trigger"
            aria-label="Abrir menu"
            onClick={() => setSidebar(true)}
          >
            <Menu />
          </button>
          <div>
            <p className="shell-business">{business?.name || 'Barbearia Machado'}</p>
            <small>
              {refreshed ? `Atualizado às ${refreshed}` : "Carregando dados…"}
            </small>
          </div>
          <div className="top-actions">
            {showTopCreate && (
              <button className="primary compact" onClick={openCreate}>
                {createLabel}
              </button>
            )}
          </div>
        </header>
        {error && (
          <div className="operation-error" role="alert">
            {error}
          </div>
        )}
        {loading ? (
          <div className="empty">Carregando registros da barbearia…</div>
        ) : (
          <div className="section-transition" key={location.pathname}><Routes>
            <Route index element={<Dashboard />} />
            <Route path="agenda" element={<Agenda calendar={agendaView} />} />
            <Route
              path="clientes"
              element={
                <Customers
                  requestedNew={newCustomer}
                  onRequestedNewHandled={() => setNewCustomer(false)}
                />
              }
            />
            <Route
              path="comandas"
              element={
                <Orders
                  requestedNew={newManualCommand}
                  onRequestedNewHandled={() => setNewManualCommand(false)}
                />
              }
            />
            <Route
              path="caixa"
              element={
                <CashManagement
                  requestedNew={newCashEntry}
                  onRequestedNewHandled={() => setNewCashEntry(false)}
                />
              }
            />
            <Route path="relatorios" element={<AdminReports />} />
            <Route path="agente" element={<AgentWhatsApp />} />
            <Route path="produtos" element={<Products />} />
            <Route path="servicos" element={<ServicesV2 />} />
            <Route path="profissionais" element={<ProfessionalsV2 />} />
            <Route path="pacotes" element={<Packages />} />
            <Route path="empresa" element={<CompanySettings />} />
            <Route path="horarios" element={<BusinessHoursPage />} />
            <Route path="configuracoes" element={<SettingsPage />} />
            <Route
              path="comissoes"
              element={<Navigate to="/admin/caixa" replace />}
            />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes></div>
        )}
      </main>
      <nav className="mobile-nav mobile-nav-animated" aria-label="Navegação principal" style={{ '--nav-index': Math.max(activeSection, 0), '--nav-visible': activeSection < 0 ? 0 : 1 } as CSSProperties}>
        <span className="mobile-nav-highlight" aria-hidden="true" />
        {mobileSections.map((item, index) => <NavLink end={item.to === '/admin'} key={item.to} to={item.to} className={activeSection === index ? 'active' : ''}><item.icon size={22} /><span>{item.label}</span></NavLink>)}
      </nav>
      {isAgenda && location.pathname !== "/admin" && (
        <button
          className={`mobile-create${isAgenda ? ' agenda-create-fab' : ''}`}
          aria-label={createLabel}
          onClick={openCreate}
        >
          <Plus size={24} />
        </button>
      )}
      {newAppointment && (
        <AgendaCreateModal close={() => setNewAppointment(false)} />
      )}
    </div>
  );
}

function NativeBackHandler() {
  const location = useLocation();
  const navigate = useNavigate();
  const locationRef = useRef(location);
  locationRef.current = location;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    void CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      if (dismissTopLayer()) return;

      if (locationRef.current.pathname !== "/admin") {
        if (canGoBack) navigate(-1);
        else navigate("/admin", { replace: true });
        return;
      }

      void CapacitorApp.exitApp();
    }).then((handle) => {
      if (disposed) void handle.remove();
      else removeListener = () => handle.remove();
    });

    return () => {
      disposed = true;
      if (removeListener) void removeListener();
    };
  }, [navigate]);

  return null;
}
function SettingsPage() {
  const appExperience = isAppExperience();
  const [copied, setCopied] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const { run, busy, error } = useOperations();
  const { business } = useCatalog();
  const origin = bookingSiteUrl;
  const bookingLink = origin + '/' + (business?.unit_slug ? '?unidade=' + encodeURIComponent(business.unit_slug) : '');
  return (
    <Page
      title="Menu"
    >
      <section className="menu-shortcuts" aria-label="Cadastros e gestão">
        <Link to="/admin/comandas"><ClipboardList/><span><strong>Comandas</strong></span><ArrowRight/></Link>
        <Link to="/admin/produtos">
          <Package />
          <span>
            <strong>Produtos e estoque</strong>
          </span>
          <ArrowRight />
        </Link>
        <Link to="/admin/servicos">
          <Scissors />
          <span>
            <strong>Serviços</strong>
          </span>
          <ArrowRight />
        </Link>
        <Link to="/admin/profissionais">
          <Users />
          <span>
            <strong>Profissionais</strong>
          </span>
          <ArrowRight />
        </Link>
        <Link to="/admin/pacotes">
          <Gift />
          <span>
            <strong>Pacotes</strong>
          </span>
          <ArrowRight />
        </Link>
        <Link to="/admin/empresa">
          <Building2 />
          <span>
            <strong>Empresa</strong>
          </span>
          <ArrowRight />
        </Link>
        <Link to="/admin/relatorios">
          <LayoutDashboard />
          <span>
            <strong>Relatórios</strong>
          </span>
          <ArrowRight />
        </Link>
        <Link to="/admin/horarios"><CalendarDays/><span><strong>Horário de funcionamento</strong></span><ArrowRight/></Link>
        <Link to="/admin/agente"><MessageCircle/><span><strong>Agente de WhatsApp</strong></span><ArrowRight/></Link>
      </section>
      <section className="panel operation-panel admin-access-panel">
        <h3>Link de agendamento</h3>
        <div className="copy-field">
          <code>{bookingLink}</code>
          <button
            onClick={async () => {
              try {
                await copyText(bookingLink);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Copiado" : "Copiar"}
          </button>
          <a href={bookingLink} target="_blank" rel="noreferrer">
            Abrir
          </a>
        </div>
        <h3>Acesso administrativo</h3>
        <div className="admin-web-versions" aria-label="Versões web da administração">
          <a className="outline" href={`${managementSiteUrl}/admin`} target="_blank" rel="noreferrer"><span><strong>Versão web admin</strong><small>Computador</small></span><ArrowRight size={18} /></a>
          <a className="outline" href={`${managementSiteUrl}/app`} target="_blank" rel="noreferrer"><span><strong>Versão web</strong><small>Celular e iPhone</small></span><ArrowRight size={18} /></a>
        </div>
        <details className="admin-install-help"><summary>Adicionar ao iPhone</summary><p>No Safari, use Compartilhar → Adicionar à Tela de Início. Entre com o e-mail e a senha da sua unidade.</p></details>
        <p className="admin-version">Versão {appVersion}</p>
        <div className="row-actions"><Link className="outline" to="/recuperar-acesso">Recuperar acesso</Link><button
          className="outline"
          onClick={() => void backend?.auth.signOut()}
        >
          Sair da conta
        </button></div>
      </section>
      {appExperience ? <section className="panel operation-panel"><h3>Painel do proprietário</h3><a className="outline" href={`${origin}/admin`} target="_blank" rel="noreferrer">Abrir painel no navegador</a></section> : <details className="admin-owner-tools"><summary>Ferramentas do proprietário</summary><BackupPanel />
      <section className="panel operation-panel danger-zone">
        <h3>Zerar dados operacionais</h3>
        <p>
          Use somente para começar uma operação do zero ou remover testes. Apaga
          permanentemente agenda, clientes, comandas, vendas de pacotes,
          pagamentos, caixa, repasses e relatórios. Cadastros de serviços,
          profissionais, pacotes, produtos e estoque permanecem.
        </p>
        <button
          className="danger"
          disabled={busy}
          onClick={() => {
            setConfirmation("");
            setResetOpen(true);
          }}
        >
          Zerar agenda, caixa e relatórios
        </button>
      </section></details>}
      {!appExperience && resetOpen && (
        <Modal
          title="Zerar dados operacionais"
          close={() => setResetOpen(false)}
        >
          <p>
            <strong>Atenção:</strong> esta ação remove permanentemente todos os
            clientes e registros operacionais. Não há como desfazer.
          </p>
          <p>
            Para confirmar, digite exatamente: <strong>ZERAR OPERAÇÃO</strong>
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("reset_operational_data", { confirmation })) {
                setResetOpen(false);
                setConfirmation("");
              }
            }}
          >
            <label className="field">
              <span>Confirmação</span>
              <input
                autoFocus
                required
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder="ZERAR OPERAÇÃO"
              />
            </label>
            {error && <p className="form-error">{error}</p>}
            <button
              className="danger"
              disabled={busy || confirmation !== "ZERAR OPERAÇÃO"}
            >
              {busy ? "Zerando…" : "Apagar dados operacionais"}
            </button>
          </form>
        </Modal>
      )}
    </Page>
  );
}

export default function AdminApp() { return <AdminAccess>{accountId => <><NativeBackHandler /><OperationsProvider><AdminLayout accountId={accountId} /></OperationsProvider></>}</AdminAccess> }
