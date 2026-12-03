import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '../auth/AuthContext'
import * as api from '../api/resources'
import * as authApi from '../api/auth'
import Account from '../pages/Account'
import Alerts from '../pages/Alerts'
import Audit from '../pages/Audit'
import Categories from '../pages/Categories'
import Dashboard from '../pages/Dashboard'
import Reports from '../pages/Reports'
import Suppliers from '../pages/Suppliers'
import Users from '../pages/Users'
import Warehouses from '../pages/Warehouses'

vi.mock('../api/auth', () => ({ changePassword: vi.fn() }))
vi.mock('../api/resources', () => {
  const page = (items = []) => Promise.resolve({ items, total: items.length, page: 1, pages: 1 })
  return {
    alerts: { list: vi.fn(() => page()) },
    auditLogs: { list: vi.fn(() => page()) },
    categories: { list: vi.fn(() => page()), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
    users: { list: vi.fn(() => page()), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
    suppliers: {
      list: vi.fn(() => page()),
      history: vi.fn(() => page()),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    warehouses: {
      list: vi.fn(() => page()),
      stock: vi.fn(() => page()),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    products: { list: vi.fn(() => page()) },
    dashboard: {
      stats: vi.fn(),
      movements: vi.fn(() => Promise.resolve([])),
      topExits: vi.fn(() => Promise.resolve([])),
    },
    downloadFile: vi.fn(() => Promise.resolve()),
  }
})

// Recharts mesure son conteneur avec ResizeObserver, absent de jsdom
beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

const pageOf = (items) => Promise.resolve({ items, total: items.length, page: 1, pages: 1 })

function renderAs(role, ui, user = {}) {
  const me = { id: 1, full_name: 'Awa Diop', email: 'awa@ditstock.local', role, ...user }
  const value = { user: me, hasRole: (...r) => r.includes(role), logout: vi.fn() }
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter>{ui}</MemoryRouter>
    </AuthContext.Provider>,
  )
}

// Erreur Axios minimale (réponse du serveur)
const serverError = (status, data) => Object.assign(new Error('boom'), { response: { status, data } })

beforeEach(() => vi.clearAllMocks())

describe('Alertes', () => {
  it('distingue la rupture du simple passage sous le seuil', async () => {
    api.alerts.list.mockReturnValueOnce(
      pageOf([
        { id: 'a', product_name: 'Riz brisé 25 kg', warehouse_name: 'Dakar', quantity: 0, minimum_stock: 10 },
        { id: 'b', product_name: 'Huile 5 L', warehouse_name: 'Thiès', quantity: 3, minimum_stock: 10 },
      ]),
    )
    renderAs('magasinier', <Alerts />)
    expect(await screen.findByText('Riz brisé 25 kg')).toBeInTheDocument()
    const lignes = screen.getAllByRole('row')
    expect(within(lignes[1]).getByText('Rupture')).toBeInTheDocument()
    expect(within(lignes[2]).getByText('Sous le seuil')).toBeInTheDocument()
  })

  it('affiche un message quand aucun produit n’est sous son seuil', async () => {
    renderAs('magasinier', <Alerts />)
    expect(await screen.findByText(/aucun produit sous son seuil minimal/i)).toBeInTheDocument()
  })

  it('propose de réessayer après une erreur serveur', async () => {
    api.alerts.list.mockRejectedValueOnce(serverError(400, { message: 'Requête invalide' }))
    renderAs('magasinier', <Alerts />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Requête invalide')
    await userEvent.click(screen.getByRole('button', { name: /réessayer/i }))
    await waitFor(() => expect(api.alerts.list).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/aucun produit sous son seuil minimal/i)).toBeInTheDocument()
  })
})

describe('Journal d’audit', () => {
  it('liste les actions avec l’utilisateur et l’élément concerné', async () => {
    api.auditLogs.list.mockReturnValueOnce(
      pageOf([
        { id: 1, created_at: '2026-11-20T10:00:00Z', user_name: 'Awa Diop', action: 'UPDATE_PRICE', entity: 'product', entity_id: 7, details: { old: 100, new: 120 } },
      ]),
    )
    renderAs('admin', <Audit />)
    expect(await screen.findByText('UPDATE_PRICE')).toBeInTheDocument()
    expect(screen.getByText('Awa Diop')).toBeInTheDocument()
    expect(screen.getByText('product 7')).toBeInTheDocument()
    expect(screen.getByText('{"old":100,"new":120}')).toBeInTheDocument()
  })

  it('signale une route absente du serveur sans parler d’erreur grave', async () => {
    api.auditLogs.list.mockRejectedValueOnce(serverError(404, { message: 'The requested URL was not found on the server' }))
    renderAs('admin', <Audit />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/pas encore disponible/i)
  })

  it('affiche un message quand le journal est vide', async () => {
    renderAs('admin', <Audit />)
    expect(await screen.findByText(/aucune action enregistrée/i)).toBeInTheDocument()
  })
})

describe('Catégories et droits d’écriture', () => {
  it('le gestionnaire peut ajouter une catégorie', async () => {
    renderAs('gestionnaire', <Categories />)
    expect(await screen.findByRole('button', { name: /ajouter une catégorie/i })).toBeInTheDocument()
  })

  it('le magasinier est en lecture seule', async () => {
    api.categories.list.mockReturnValueOnce(pageOf([{ id: 1, name: 'Céréales', description: 'Riz, mil' }]))
    renderAs('magasinier', <Categories />)
    expect(await screen.findByText('Céréales')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ajouter/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /modifier/i })).not.toBeInTheDocument()
  })

  it('crée une catégorie depuis le formulaire', async () => {
    api.categories.create.mockResolvedValue({ id: 2 })
    renderAs('admin', <Categories />)
    await userEvent.click(await screen.findByRole('button', { name: /ajouter une catégorie/i }))
    await userEvent.type(screen.getByLabelText('Nom'), 'Boissons')
    await userEvent.click(screen.getByRole('button', { name: /enregistrer/i }))
    await waitFor(() => expect(api.categories.create).toHaveBeenCalledTimes(1))
    expect(api.categories.create.mock.calls[0][0]).toMatchObject({ name: 'Boissons' })
  })
})

describe('Utilisateurs', () => {
  const utilisateurs = [
    { id: 1, full_name: 'Awa Diop', email: 'awa@ditstock.local', role: 'admin', is_active: true },
    { id: 2, full_name: 'Moussa Sow', email: 'moussa@ditstock.local', role: 'magasinier', is_active: true },
    { id: 3, full_name: 'Fatou Ba', email: 'fatou@ditstock.local', role: 'gestionnaire', is_active: false },
  ]

  it('affiche les rôles en français et l’état du compte', async () => {
    api.users.list.mockReturnValueOnce(pageOf(utilisateurs))
    renderAs('admin', <Users />, { id: 1 })
    expect(await screen.findByText('Moussa Sow')).toBeInTheDocument()
    expect(screen.getByText('Magasinier')).toBeInTheDocument()
    expect(screen.getByText('Gestionnaire de stock')).toBeInTheDocument()
    expect(screen.getByText('Désactivé')).toBeInTheDocument()
  })

  it('n’autorise pas à se désactiver soi-même ni à désactiver un compte déjà inactif', async () => {
    api.users.list.mockReturnValueOnce(pageOf(utilisateurs))
    renderAs('admin', <Users />, { id: 1 })
    await screen.findByText('Moussa Sow')
    // Un seul bouton « Désactiver » : celui de Moussa (actif et différent de l'utilisateur connecté)
    expect(screen.getAllByRole('button', { name: 'Désactiver' })).toHaveLength(1)
  })
})

describe('Entrepôts', () => {
  const entrepots = [{ id: 5, name: 'Dépôt de Thiès', location: 'Thiès' }]

  it('seul l’administrateur peut créer un entrepôt', async () => {
    api.warehouses.list.mockReturnValue(pageOf(entrepots))
    const { unmount } = renderAs('gestionnaire', <Warehouses />)
    await screen.findByText('Dépôt de Thiès')
    expect(screen.queryByRole('button', { name: /ajouter/i })).not.toBeInTheDocument()
    unmount()
    renderAs('admin', <Warehouses />)
    expect(await screen.findByRole('button', { name: /ajouter un entrepôt/i })).toBeInTheDocument()
  })

  it('ouvre le stock d’un entrepôt dans une fenêtre', async () => {
    api.warehouses.list.mockReturnValue(pageOf(entrepots))
    api.warehouses.stock.mockReturnValueOnce(pageOf([{ id: 1, sku: 'RIZ-25', product_name: 'Riz brisé 25 kg', quantity: 1200 }]))
    renderAs('magasinier', <Warehouses />)
    await userEvent.click(await screen.findByRole('button', { name: /voir le stock/i }))
    const fenetre = await screen.findByRole('dialog', { name: /stock — dépôt de thiès/i })
    expect(api.warehouses.stock).toHaveBeenCalledWith(5)
    expect(await within(fenetre).findByText('RIZ-25')).toBeInTheDocument()
    expect(within(fenetre).getByText('Riz brisé 25 kg')).toBeInTheDocument()
    await userEvent.click(within(fenetre).getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Fournisseurs', () => {
  it('affiche l’historique des approvisionnements d’un fournisseur', async () => {
    api.suppliers.list.mockReturnValue(pageOf([{ id: 9, name: 'Grossiste Sandaga', contact: 'M. Ndiaye' }]))
    api.suppliers.history.mockReturnValueOnce(
      pageOf([
        { id: 1, created_at: '2026-11-18T09:30:00Z', product_sku: 'RIZ-25', product_name: 'Riz brisé 25 kg', warehouse_name: 'Dakar', quantity: 40, reference: 'BL-2041' },
      ]),
    )
    renderAs('gestionnaire', <Suppliers />)
    await userEvent.click(await screen.findByRole('button', { name: /historique/i }))
    const fenetre = await screen.findByRole('dialog', { name: /approvisionnements — grossiste sandaga/i })
    expect(await within(fenetre).findByText('RIZ-25 — Riz brisé 25 kg')).toBeInTheDocument()
    expect(within(fenetre).getByText('BL-2041')).toBeInTheDocument()
    expect(api.suppliers.history).toHaveBeenCalledWith(9, { page: 1, per_page: 10 })
  })

  it('remplace les champs vides par un tiret', async () => {
    api.suppliers.list.mockReturnValue(pageOf([{ id: 9, name: 'Quincaillerie Médina' }]))
    renderAs('magasinier', <Suppliers />)
    await screen.findByText('Quincaillerie Médina')
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
  })
})

describe('Tableau de bord', () => {
  it('affiche les indicateurs formatés en FCFA et le lien vers les alertes', async () => {
    api.dashboard.stats.mockResolvedValueOnce({
      total_products: 128,
      total_stock_value: 2500000,
      alerts_count: 4,
      movements_today: 9,
    })
    renderAs('gestionnaire', <Dashboard />)
    expect(await screen.findByText('Produits en alerte')).toBeInTheDocument()
    expect(screen.getByText('128')).toBeInTheDocument()
    expect(screen.getByText(/2\s?500\s?000/)).toBeInTheDocument()
    expect(screen.getByText(/4 produit\(s\) sous le seuil minimal/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /voir les alertes/i })).toHaveAttribute('href', '/alertes')
    expect(screen.getByText('Mouvements sur 30 jours')).toBeInTheDocument()
  })

  it('se rabat sur le nombre de produits quand les statistiques n’existent pas encore', async () => {
    api.dashboard.stats.mockRejectedValueOnce(serverError(404, { message: 'The requested URL was not found on the server' }))
    api.products.list.mockResolvedValueOnce({ items: [], total: 42, page: 1, pages: 1 })
    renderAs('gestionnaire', <Dashboard />)
    expect(await screen.findByText(/statistiques du tableau de bord ne sont pas disponibles/i)).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
  })

  it('propose de réessayer après une erreur et recharge les données', async () => {
    api.dashboard.stats.mockRejectedValueOnce(serverError(500, { message: 'Erreur' }))
    api.dashboard.stats.mockResolvedValueOnce({ total_products: 7, total_stock_value: 0, alerts_count: 0, movements_today: 0 })
    renderAs('gestionnaire', <Dashboard />)
    await userEvent.click(await screen.findByRole('button', { name: /réessayer/i }))
    expect(await screen.findByText('Produits en alerte')).toBeInTheDocument()
    expect(api.dashboard.stats).toHaveBeenCalledTimes(2)
  })
})

describe('Rapports', () => {
  it('propose les quatre exports et télécharge le fichier choisi', async () => {
    renderAs('gestionnaire', <Reports />)
    expect(screen.getAllByRole('button')).toHaveLength(4)
    await userEvent.click(screen.getByRole('button', { name: /état du stock \(pdf\)/i }))
    expect(api.downloadFile).toHaveBeenCalledWith('/exports/stock/pdf', 'etat-du-stock.pdf')
  })

  it('affiche une erreur lisible quand l’export échoue', async () => {
    api.downloadFile.mockRejectedValueOnce(serverError(403, { message: 'Accès refusé' }))
    renderAs('gestionnaire', <Reports />)
    await userEvent.click(screen.getByRole('button', { name: /historique des mouvements \(csv\)/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Accès refusé')
  })
})

describe('Mon compte', () => {
  it('affiche les informations de l’utilisateur avec le rôle en français', () => {
    renderAs('gestionnaire', <Account />)
    expect(screen.getByText('Awa Diop')).toBeInTheDocument()
    expect(screen.getByText('awa@ditstock.local')).toBeInTheDocument()
    expect(screen.getByText('Gestionnaire de stock')).toBeInTheDocument()
  })

  it('refuse deux nouveaux mots de passe différents sans appeler l’API', async () => {
    renderAs('admin', <Account />)
    await userEvent.type(screen.getByLabelText('Mot de passe actuel'), 'AncienMdp1!')
    await userEvent.type(screen.getByLabelText('Nouveau mot de passe'), 'NouveauMdp1!')
    await userEvent.type(screen.getByLabelText(/confirmer/i), 'AutreChose12!')
    await userEvent.click(screen.getByRole('button', { name: /changer le mot de passe/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ne sont pas identiques/i)
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })

  it('change le mot de passe puis vide le formulaire', async () => {
    authApi.changePassword.mockResolvedValueOnce({ message: 'Mot de passe modifié.' })
    renderAs('admin', <Account />)
    await userEvent.type(screen.getByLabelText('Mot de passe actuel'), 'AncienMdp1!')
    await userEvent.type(screen.getByLabelText('Nouveau mot de passe'), 'NouveauMdp1!')
    await userEvent.type(screen.getByLabelText(/confirmer/i), 'NouveauMdp1!')
    await userEvent.click(screen.getByRole('button', { name: /changer le mot de passe/i }))
    expect(await screen.findByRole('status')).toHaveTextContent('Mot de passe modifié.')
    expect(authApi.changePassword).toHaveBeenCalledWith('AncienMdp1!', 'NouveauMdp1!')
    expect(screen.getByLabelText('Mot de passe actuel')).toHaveValue('')
  })
})
