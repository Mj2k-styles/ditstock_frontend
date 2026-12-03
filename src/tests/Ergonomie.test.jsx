import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '../auth/AuthContext'
import Modal from '../components/Modal'
import Pagination from '../components/Pagination'
import DataTable from '../components/DataTable'
import { Alert, Spinner } from '../components/ui'
import AppLayout from '../layouts/AppLayout'
import Login from '../pages/Login'

vi.mock('../api/resources', () => ({
  alerts: { list: vi.fn(() => Promise.resolve({ total: 3, items: [] })) },
}))

describe('Alert', () => {
  it('n’affiche rien sans message', () => {
    const { container } = render(<Alert>{''}</Alert>)
    expect(container).toBeEmptyDOMElement()
  })

  it('utilise role="alert" pour une erreur et role="status" pour un succès', () => {
    const { rerender } = render(<Alert>Échec</Alert>)
    expect(screen.getByRole('alert')).toHaveTextContent('Échec')
    rerender(<Alert tone="ok">Enregistré</Alert>)
    expect(screen.getByRole('status')).toHaveTextContent('Enregistré')
  })

  it('propose « Réessayer » seulement si onRetry est fourni', async () => {
    const onRetry = vi.fn()
    const { rerender } = render(<Alert>Échec</Alert>)
    expect(screen.queryByRole('button', { name: /réessayer/i })).not.toBeInTheDocument()
    rerender(<Alert onRetry={onRetry}>Échec</Alert>)
    await userEvent.click(screen.getByRole('button', { name: /réessayer/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('Spinner', () => {
  it('est annoncé aux lecteurs d’écran', () => {
    render(<Spinner />)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement')
  })
})

describe('DataTable et Pagination', () => {
  it('associe les en-têtes aux colonnes (scope="col")', () => {
    render(<DataTable columns={[{ key: 'name', label: 'Nom' }]} rows={[{ id: 1, name: 'Riz' }]} />)
    expect(screen.getByRole('columnheader', { name: 'Nom' })).toHaveAttribute('scope', 'col')
  })

  it('expose la pagination comme une zone de navigation nommée', async () => {
    const onChange = vi.fn()
    render(<Pagination page={1} pages={3} total={25} onChange={onChange} />)
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Suivant' }))
    expect(onChange).toHaveBeenCalledWith(2)
  })
})

describe('Modal', () => {
  function Ouvrable({ onClose = () => {} }) {
    return (
      <Modal title="Nouveau produit" onClose={onClose}>
        <input aria-label="Nom" />
        <button>Enregistrer</button>
      </Modal>
    )
  }

  it('est nommée par son titre (aria-labelledby) et déplace le focus sur le premier champ', () => {
    render(<Ouvrable />)
    expect(screen.getByRole('dialog', { name: 'Nouveau produit' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nom')).toHaveFocus()
  })

  it('se ferme avec Échap', async () => {
    const onClose = vi.fn()
    render(<Ouvrable onClose={onClose} />)
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('garde le focus à l’intérieur (Tab et Maj+Tab)', async () => {
    render(<Ouvrable />)
    // Ordre : Nom -> Enregistrer -> Fermer ✕ ; Tab sur le dernier revient au premier
    const fermer = screen.getByRole('button', { name: 'Fermer' })
    const nom = screen.getByLabelText('Nom')
    fermer.focus()
    await userEvent.tab()
    expect(nom).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(fermer).toHaveFocus()
  })

  it('rend le focus au bouton d’origine à la fermeture', async () => {
    function Page() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Ouvrir</button>
          {open && <Ouvrable onClose={() => setOpen(false)} />}
        </>
      )
    }
    render(<Page />)
    const ouvrir = screen.getByRole('button', { name: 'Ouvrir' })
    await userEvent.click(ouvrir)
    await userEvent.keyboard('{Escape}')
    expect(ouvrir).toHaveFocus()
  })
})

describe('Page de connexion', () => {
  it('permet d’afficher puis de masquer le mot de passe', async () => {
    const value = { user: null, login: vi.fn(), hasRole: () => false }
    render(
      <AuthContext.Provider value={value}>
        <MemoryRouter>
          <Login />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    const champ = screen.getByLabelText('Mot de passe')
    expect(champ).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Afficher' }))
    expect(champ).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Masquer' }))
    expect(champ).toHaveAttribute('type', 'password')
  })
})

describe('AppLayout', () => {
  // Le menu charge le nombre d'alertes au montage : on attend ce chargement pour que le test
  // se termine après la mise à jour de l'état (sinon React avertit d'un update hors act()).
  async function renderLayout(role, path = '/alertes') {
    const user = { full_name: 'Awa Diop', role }
    const value = { user, logout: vi.fn(), hasRole: (...r) => r.includes(role) }
    render(
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[path]}>
          <AppLayout />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    await screen.findByLabelText('3 alertes')
  }

  it('propose un lien d’évitement vers le contenu principal', async () => {
    await renderLayout('admin')
    expect(screen.getByRole('link', { name: /aller au contenu/i })).toHaveAttribute('href', '#contenu')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'contenu')
  })

  it('met le titre de l’onglet à jour selon la page', async () => {
    await renderLayout('admin', '/alertes')
    expect(document.title).toBe('Alertes · Gestion de stock')
  })

  it('n’affiche que les entrées de menu autorisées pour le rôle', async () => {
    await renderLayout('magasinier')
    expect(screen.getByRole('link', { name: /produits/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /utilisateurs/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /journal d'audit/i })).not.toBeInTheDocument()
  })

  it('affiche le nombre d’alertes sur le menu Alertes', async () => {
    await renderLayout('gestionnaire')
    expect(screen.getByLabelText('3 alertes')).toBeInTheDocument()
  })
})
