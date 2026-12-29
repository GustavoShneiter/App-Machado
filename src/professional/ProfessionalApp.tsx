import {BusinessHoursPage} from "../BusinessHoursPage"
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Home, ChartNoAxesCombined, CalendarDays, Download, KeyRound, Menu, Plus, Smartphone, WalletCards } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'
import { apiRequest, backend } from '../dataClient'
import { CatalogProvider, useCatalog } from '../CatalogStore'
import { RefreshGesture } from '../RefreshGesture'
import { OperationsProvider, useOperations } from '../OperationsStore'
import { ApprovedHome } from '../ApprovedHome'
import { useAgendaView } from '../useAgendaView'
import { Agenda, Orders } from '../ManagementPages'
import { dismissTopLayer } from '../dismissibleLayers'
import { androidDownloadsAvailable, professionalApkUrl } from '../runtime'
import { ProfessionalCash } from './ProfessionalCash'
import { ProfessionalAccountModal } from './ProfessionalAccount'
import { ProfessionalMenu } from './ProfessionalMenu'
import type { ProfessionalAccess } from './types'

export default function ProfessionalApp() {
  return <Routes>
    <Route path="/profissional/p/:legacyId/*" element={<LegacyAccess />} />
    <Route path="/profissional/instalar" element={<ProfessionalInstall />} />
    <Route path="/profissional/*" element={<ProfessionalGate />} />
    <Route path="*" element={<Navigate to="/profissional" replace />} />
  </Routes>
}
function LegacyAccess() {
  const { pathname } = useLocation()
  const section = pathname.endsWith('/instalar') ? 'instalar' : pathname.endsWith('/caixa') ? 'caixa' : 'agenda'
  return <Navigate to={'/profissional/' + section} replace />
}
function ProfessionalGate() {
  const [access, setAccess] = useState<ProfessionalAccess | null>(null)
  const [checking, setChecking] = useState(true), [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!access) return
    const expire = () => { setAccess(null); setChecking(false); setError('Sua sessão terminou. Entre novamente.') }
    window.addEventListener('professional:session-expired', expire)
    return () => window.removeEventListener('professional:session-expired', expire)
  }, [access])
  useEffect(() => {
    let alive = true
    setChecking(true); setAccess(null); setError('')
    void apiRequest<{ data: ProfessionalAccess }>('/professional/access')
      .then(result => { if (alive) setAccess(result.data) })
      .catch(cause => { if (alive && cause.status !== 401) setError(cause.message) })
      .finally(() => { if (alive) setChecking(false) })
    return () => { alive = false }
  }, [attempt])
  if (checking) return <main className="auth-shell machado-ui professional-login"><p role="status">Abrindo Machado Profissional…</p></main>
  if (!access) return <main className="auth-shell machado-ui professional-login"><div className="pro-login-wrap">
    <form className="auth-card" onSubmit={async event => {
      event.preventDefault(); if (busy) return; setError(''); setBusy(true)
      try {
        const result = await backend.auth.signInWithPassword({ email: email.trim(), password })
        if (result.error) {
          setError([400, 401].includes(result.error.status ?? 0) ? 'E-mail ou senha inválidos.' : result.error.status === 429 ? 'Muitas tentativas. Aguarde um minuto.' : result.error.message)
          return
        }
        setPassword(''); setAttempt(value => value + 1)
      } finally { setBusy(false) }
    }}>
      <div className="pro-login-brand"><img className="pro-login-icon" src="/professional-icon-192.png" alt="" /><span><small>Barbearia Machado</small><strong>Área do profissional</strong></span></div>
      <h1>Entre na sua conta</h1>
      <label className="field"><span>E-mail de acesso</span><input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label className="field"><span>Senha</span><input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>

    </form>
    {!Capacitor.isNativePlatform() && <div className="pro-install-links">{androidDownloadsAvailable && <a href={professionalApkUrl}><Download size={17} /><span>Baixar para Android</span></a>}<Link to="/profissional/instalar"><Smartphone size={17} /><span>Instalar no iPhone</span></Link></div>}
    <p className="pro-login-footer">Esqueceu seu acesso? Peça à administração para definir uma nova senha.</p>
  </div></main>
  return <CatalogProvider professionalId={access.profile.id} key={access.profile.id}><OperationsProvider professionalId={access.profile.id}><ProfessionalLayout access={access} signedOut={() => setAttempt(value => value + 1)} photoUpdated={url => setAccess(previous => previous?.profile.id === access.profile.id ? { ...previous, profile: { ...previous.profile, photo_url: url } } : previous)} /></OperationsProvider></CatalogProvider>
}
function ProfessionalLayout({ access, signedOut, photoUpdated }: { access: ProfessionalAccess; signedOut: () => void; photoUpdated: (url: string | null) => void }) {
  const { profile } = access
  const { busy, loading, error, refresh, clearError } = useOperations()
  const { refresh: refreshCatalog } = useCatalog()
  const refreshTarget = useRef<HTMLElement>(null)
  const refreshAll = async () => { await Promise.all([refresh(), refreshCatalog?.()]) }
  const agendaView = useAgendaView('professional:' + profile.id)
  const location = useLocation(), navigate = useNavigate()
  const cash = location.pathname.endsWith('/caixa')
  const report = location.pathname.endsWith('/relatorios')
  const menu = (location.pathname.endsWith('/menu')||location.pathname.endsWith('/horarios'))
  const home = location.pathname.endsWith('/inicio')
  const section = cash ? 'cash' : menu ? 'menu' : report ? 'report' : home ? 'home' : 'agenda'
  const [accountOpen, setAccountOpen] = useState(false)
  const locationRef = useRef(location); locationRef.current = location
  useEffect(() => { clearError() }, [location.pathname, clearError])
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let disposed = false
    let remove: (() => Promise<void>) | undefined
    void CapacitorApp.addListener('backButton', () => {
      if (dismissTopLayer()) return
      if (!locationRef.current.pathname.endsWith('/agenda')) navigate('/profissional/agenda', { replace: true })
      else void CapacitorApp.exitApp()
    }).then(handle => { if (disposed) void handle.remove(); else remove = () => handle.remove() })
    return () => { disposed = true; if (remove) void remove() }
  }, [navigate])
  return <div className="app-shell machado-ui professional-app">
    <main className="main" ref={refreshTarget}>
      <RefreshGesture target={refreshTarget} refresh={refreshAll} disabled={busy || loading} />
      <header className="topbar"><div className="pro-header-identity"><span className="pro-header-avatar">{profile.photo_url ? <img src={profile.photo_url} alt="" /> : profile.name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('')}</span><div><strong>{profile.name}</strong><span className="eyebrow">Machado Profissional</span></div></div><div className="top-actions"><button className="icon-btn" aria-label="Minha conta" title="Minha conta" onClick={() => setAccountOpen(true)}><KeyRound size={18} /></button></div></header>
      {error && <div className="pro-load-error" role="alert">{error}<button className="outline small" onClick={() => void refresh()}>Tentar novamente</button></div>}
      {loading ? <p className="pro-loading" role="status">Carregando seus dados…</p> : <div className="section-transition" key={section}><Routes><Route path="inicio" element={<ApprovedHome professional professionalId={profile.id}/>}/><Route path="agenda" element={<Agenda calendar={agendaView} professionalOnly />} /><Route path="atendimentos" element={<Orders professionalOnly />} /><Route path="caixa" element={<ProfessionalCash professionalId={profile.id} />} /><Route path="relatorios" element={<ProfessionalCash key="report" professionalId={profile.id} reportOnly/>}/><Route path="horarios" element={<BusinessHoursPage professional/>}/><Route path="menu" element={<ProfessionalMenu profile={profile} photoUpdated={photoUpdated} account={() => setAccountOpen(true)} />} /><Route path="*" element={<Navigate to="/profissional/inicio" replace />} /></Routes></div>}
    </main>
    <nav className="mobile-nav mobile-nav-animated pro-nav" aria-label="Navegação do profissional" style={{ '--nav-index': cash ? 1 : menu ? 4 : home ? 2 : report ? 3 : 0, '--nav-visible': 1 } as CSSProperties}><span className="mobile-nav-highlight" aria-hidden="true" /><NavLink to="/profissional/agenda"><CalendarDays size={22}/><span>Agenda</span></NavLink><NavLink to="/profissional/caixa"><WalletCards size={22}/><span>Caixa</span></NavLink><NavLink to="/profissional/inicio"><Home size={22}/><span>Início</span></NavLink><NavLink to="/profissional/relatorios"><ChartNoAxesCombined size={22}/><span>Relatórios</span></NavLink><NavLink to="/profissional/menu" className={menu?'active':undefined}><Menu size={22}/><span>Menu</span></NavLink></nav>
    {!cash && !menu && !home && !report && <button className="mobile-create agenda-create-fab" aria-label="Novo agendamento, encaixe ou bloqueio" onClick={() => window.dispatchEvent(new Event('agenda:create'))}><Plus size={24} /></button>}
    {accountOpen && <ProfessionalAccountModal profile={profile} close={() => setAccountOpen(false)} signedOut={signedOut} />}
  </div>
}
function ProfessionalInstall() {
  return <main className="app-install-shell machado-ui"><section className="app-install-card"><img src="/professional-icon-192.png" alt="" width="64" height="64" /><span className="eyebrow">Aplicativo da equipe</span><h1>Machado Profissional</h1><p>Todos usam o mesmo aplicativo. Entre com o e-mail e a senha definidos pela administração para abrir sua própria agenda e suas comissões.</p>{androidDownloadsAvailable ? <a className="primary" href={professionalApkUrl}><Download size={17} />Baixar para Android</a> : <p className="form-error" role="status">Download Android temporariamente suspenso para análise de segurança. Não instale as versões 1.21.0 e 1.3.0 nem ignore alertas do antivírus.</p>}<h2 className="pro-install-subtitle">No iPhone</h2><ol><li>Abra este site no <strong>Safari</strong>.</li><li>Toque em <strong>Compartilhar → Adicionar à Tela de Início</strong>.</li><li>Se aparecer, ative <strong>Abrir como App da Web</strong> e confirme em Adicionar.</li><li>Abra pelo ícone e entre com sua conta.</li></ol><Link className="outline" to="/profissional">Abrir sistema no navegador</Link><p className="app-install-note">É necessário ter internet. Para recuperar o acesso, fale com a administração.</p></section></main>
}
