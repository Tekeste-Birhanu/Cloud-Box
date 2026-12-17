import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AutoDismissStatus } from '../../components/AutoDismissStatus'
import {
  ClockIcon,
  FolderIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
} from '../../components/icons'
import { request } from '../../lib/api'
import type { Account } from '../../types/cloudbox'
import { DriveActionContext } from './DriveActionContext'
import { MotionSurface } from '../../components/MotionSurface'

export function DriveShell({
  account,
  dark,
  onAppearanceChange,
  children,
}: {
  account: Account
  dark: boolean
  onAppearanceChange: (appearance: 'light' | 'dark') => Promise<void>
  children: ReactNode
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const isTrash = location.pathname === '/trash'
  const searchText = new URLSearchParams(location.search).get('q') ?? ''
  const [navOpen, setNavOpen] = useState(false)
  const [accountMenu, setAccountMenu] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [appearanceError, setAppearanceError] = useState('')
  const [appearanceBusy, setAppearanceBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [openNewMenu, setOpenNewMenu] = useState<(() => void) | null>(null)
  const registerNewMenuHandler = useCallback((handler: (() => void) | null) => {
    setOpenNewMenu(() => handler)
  }, [])
  const driveActionContext = useMemo(
    () => ({ registerNewMenuHandler, openNewMenu }),
    [registerNewMenuHandler, openNewMenu],
  )
  const logoutInFlight = useRef(false)
  const appearanceInFlight = useRef(false)
  const sidebarRef = useRef<HTMLElement>(null)
  const accountControlRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = document.documentElement
    const main = mainRef.current
    if (!main) return

    const updateGutters = () => {
      const usesMainScroll = window.matchMedia('(max-width: 760px)').matches
      const scrollTarget = usesMainScroll ? main : root
      const hasOverflow = scrollTarget.scrollHeight > scrollTarget.clientHeight + 1
      root.style.scrollbarGutter = !usesMainScroll && hasOverflow ? 'stable' : ''
      main.style.scrollbarGutter = usesMainScroll && hasOverflow ? 'stable' : ''

      main
        .querySelectorAll<HTMLElement>('.folder-destination-list, .drive-folder-list')
        .forEach((list) => {
          list.style.scrollbarGutter = list.scrollHeight > list.clientHeight + 1 ? 'stable' : ''
        })
    }

    const observer = new ResizeObserver(updateGutters)
    observer.observe(root)
    observer.observe(main)
    const mutations = new MutationObserver(updateGutters)
    mutations.observe(main, { childList: true, subtree: true, characterData: true })
    window.addEventListener('resize', updateGutters)
    updateGutters()

    return () => {
      observer.disconnect()
      mutations.disconnect()
      window.removeEventListener('resize', updateGutters)
      root.style.scrollbarGutter = ''
      main.style.scrollbarGutter = ''
      main
        .querySelectorAll<HTMLElement>('.folder-destination-list, .drive-folder-list')
        .forEach((list) => {
          list.style.scrollbarGutter = ''
        })
    }
  }, [])
  useEffect(() => {
    if (!navOpen) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const controls = () =>
      Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [],
      )
    controls()[0]?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false)
      if (event.key === 'Tab') {
        const items = controls()
        if (event.shiftKey && document.activeElement === items[0]) {
          event.preventDefault()
          items[items.length - 1]?.focus()
        } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
          event.preventDefault()
          items[0]?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [navOpen])
  useEffect(() => {
    if (!accountMenu) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountControlRef.current?.contains(event.target)) {
        setAccountMenu(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenu(false)
    }
    const closeWhenHidden = () => {
      if (document.hidden) setAccountMenu(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('visibilitychange', closeWhenHidden)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('visibilitychange', closeWhenHidden)
    }
  }, [accountMenu])
  async function logout() {
    if (logoutInFlight.current) return
    logoutInFlight.current = true
    setLogoutError('')
    setBusy(true)
    try {
      await request('/api/auth/logout', { method: 'POST', body: '{}' })
      navigate('/sign-in', { replace: true })
    } catch (requestError) {
      setLogoutError(
        requestError instanceof Error ? requestError.message : 'Could not sign out. Try again.',
      )
    } finally {
      logoutInFlight.current = false
      setBusy(false)
    }
  }
  async function changeAppearance() {
    if (appearanceInFlight.current) return
    appearanceInFlight.current = true
    setAppearanceError('')
    setAppearanceBusy(true)
    try {
      await onAppearanceChange(dark ? 'light' : 'dark')
    } catch {
      setAppearanceError('Could not save your appearance preference. Try again.')
    } finally {
      appearanceInFlight.current = false
      setAppearanceBusy(false)
    }
  }
  return (
    <div
      className={`flex h-dvh min-h-0 w-full overflow-hidden bg-white text-slate-800 dark:bg-neutral-950 dark:text-neutral-200 ${dark ? 'dark' : ''}`}
    >
      <aside
        ref={sidebarRef}
        className={`fixed inset-y-0 left-0 z-[60] flex w-[248px] flex-col border-r border-slate-200 bg-slate-50 px-[18px] pt-7 pb-5 transition-[transform,visibility] duration-[180ms] dark:border-neutral-800 dark:bg-neutral-900 max-[760px]:invisible max-[760px]:-translate-x-full ${navOpen ? 'max-[760px]:visible max-[760px]:translate-x-0' : ''}`}
        aria-label="Main navigation"
        role={navOpen ? 'dialog' : undefined}
        aria-modal={navOpen || undefined}
      >
        <Link
          className="mx-2 mb-4 flex items-center gap-2.5 text-[21px] font-semibold text-inherit no-underline"
          to="/my-files"
        >
          <img className="h-8 w-8 shrink-0" src="/cloudbox-icon.svg" alt="" />
          CloudBox
        </Link>
        <MotionSurface
          open={Boolean(openNewMenu && !isTrash)}
          collapse
          className="motion-slow-enter max-[760px]:hidden"
          panelClassName=""
        >
          <button
            className="flex min-h-11 w-full items-center gap-3 rounded-lg border-0 bg-blue-600 pl-6 pr-3.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            aria-label="New"
            aria-haspopup="menu"
            disabled={!openNewMenu}
            onClick={() => openNewMenu?.()}
          >
            <PlusIcon className="h-5 w-5 shrink-0" />
            New
          </button>
        </MotionSurface>
        <nav className="grid gap-[7px]" aria-label="Drive views">
          <Link
            className={`relative flex min-h-11 items-center gap-3 rounded-lg px-3.5 text-sm no-underline before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:content-[''] ${location.pathname.startsWith('/my-files') ? 'bg-slate-100 font-medium text-slate-900 before:bg-blue-600 dark:bg-neutral-800 dark:text-neutral-100 dark:before:bg-blue-300' : 'text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
            to="/my-files"
            aria-current={location.pathname.startsWith('/my-files') ? 'page' : undefined}
            onClick={() => setNavOpen(false)}
          >
            <FolderIcon className="h-5 w-5 shrink-0" />
            My Files
          </Link>
          <Link
            className={`relative flex min-h-11 items-center gap-3 rounded-lg px-3.5 text-left text-sm no-underline before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:content-[''] ${location.pathname === '/recent' ? 'bg-slate-100 font-medium text-slate-900 before:bg-blue-600 dark:bg-neutral-800 dark:text-neutral-100 dark:before:bg-blue-300' : 'text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
            to="/recent"
            aria-current={location.pathname === '/recent' ? 'page' : undefined}
            onClick={() => setNavOpen(false)}
          >
            <ClockIcon className="h-5 w-5 shrink-0" />
            Recent
          </Link>
          <Link
            className={`relative flex min-h-11 items-center gap-3 rounded-lg px-3.5 text-left text-sm no-underline before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:content-[''] ${location.pathname === '/favorites' ? 'bg-slate-100 font-medium text-slate-900 before:bg-blue-600 dark:bg-neutral-800 dark:text-neutral-100 dark:before:bg-blue-300' : 'text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
            to="/favorites"
            aria-current={location.pathname === '/favorites' ? 'page' : undefined}
            onClick={() => setNavOpen(false)}
          >
            <StarIcon className="h-5 w-5 shrink-0" />
            Favorites
          </Link>
          <span className="mx-[3px] my-2 h-px bg-slate-200 dark:bg-neutral-800" />
          <Link
            className={`relative flex min-h-11 items-center gap-3 rounded-lg px-3.5 text-sm no-underline before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:content-[''] ${location.pathname === '/trash' ? 'bg-slate-100 font-medium text-slate-900 before:bg-blue-600 dark:bg-neutral-800 dark:text-neutral-100 dark:before:bg-blue-300' : 'text-slate-500 hover:bg-slate-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
            to="/trash"
            aria-current={location.pathname === '/trash' ? 'page' : undefined}
            onClick={() => setNavOpen(false)}
          >
            <TrashIcon className="h-5 w-5 shrink-0" />
            Trash
          </Link>
        </nav>
        <StorageUsage />
      </aside>
      <MotionSurface
        open={navOpen}
        className="fixed inset-0 z-50 hidden max-[760px]:block"
        panelClassName="motion-no-transform h-full w-full"
      >
        <button
          className="h-full w-full border-0 bg-slate-900/40"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={() => setNavOpen(false)}
        />
      </MotionSurface>
      <section className="ml-[248px] flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden max-[760px]:ml-0">
        <header className="z-20 flex h-[72px] shrink-0 items-center border-b border-slate-200 bg-white/[0.94] p-0 backdrop-blur-xl dark:border-neutral-800 dark:bg-neutral-950/[0.94] max-[760px]:h-16">
          <div className="mx-auto flex h-full w-full max-w-[1200px] items-center gap-5 px-11 max-[760px]:gap-[13px] max-[760px]:px-[17px]">
            <button
              className="hidden h-[38px] w-[38px] place-items-center rounded-lg border-0 bg-transparent text-inherit max-[760px]:grid"
              aria-label="Open navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen(true)}
            >
              <MenuIcon className="h-[21px] w-[21px]" />
            </button>
            <form
              key={location.search}
              className="relative mr-auto flex w-full min-w-0 max-w-[560px] flex-1 items-center text-slate-500 dark:text-neutral-400"
              onSubmit={(event) => {
                event.preventDefault()
                const q = new FormData(event.currentTarget).get('q')?.toString().trim() ?? ''
                navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/my-files')
              }}
            >
              <SearchIcon className="pointer-events-none absolute left-[13px] h-[18px] w-[18px]" />
              <input
                type="search"
                className="h-11 w-full rounded-[9px] border border-transparent bg-slate-100 px-[14px] pl-[42px] text-sm text-slate-700 placeholder:text-slate-600 disabled:cursor-not-allowed dark:bg-neutral-900 dark:text-neutral-200 dark:placeholder:text-neutral-400"
                aria-label="Search in CloudBox"
                placeholder="Search in CloudBox"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.currentTarget.value = ''
                    navigate('/my-files')
                  }
                }}
                name="q"
                defaultValue={searchText}
              />
            </form>
            <div className="relative" ref={accountControlRef}>
              <button
                className="h-[38px] w-[38px] rounded-full border border-slate-300 bg-blue-100 font-semibold text-blue-700 dark:border-neutral-700 dark:bg-blue-950 dark:text-blue-200"
                aria-label="Account menu"
                aria-expanded={accountMenu}
                onClick={() => setAccountMenu((value) => !value)}
              >
                {account.email.slice(0, 1).toUpperCase()}
              </button>
              <MotionSurface
                open={accountMenu}
                className="absolute top-12 right-0 z-[35] w-[230px]"
                panelClassName=""
              >
                <div className="flex flex-col gap-[3px] rounded-xl border border-slate-200 bg-white p-2 shadow-[0_10px_28px_rgba(15,23,42,0.12)] dark:border-neutral-700 dark:bg-neutral-900">
                  <span className="overflow-hidden px-2.5 py-[9px] text-xs text-slate-500 text-ellipsis dark:text-neutral-400">
                    {account.email}
                  </span>
                  <button
                    className="min-h-[38px] rounded-[7px] border-0 bg-transparent px-2.5 text-left text-[13px] text-inherit hover:bg-slate-100 dark:hover:bg-neutral-800"
                    onClick={() => {
                      setAccountMenu(false)
                      navigate('/account')
                    }}
                  >
                    Account settings
                  </button>
                  <button
                    className="min-h-[38px] rounded-[7px] border-0 bg-transparent px-2.5 text-left text-[13px] text-inherit hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-neutral-800"
                    disabled={appearanceBusy}
                    onClick={() => void changeAppearance()}
                  >
                    {appearanceBusy
                      ? 'Saving appearance…'
                      : dark
                        ? 'Light appearance'
                        : 'Dark appearance'}
                  </button>
                  {appearanceError && (
                    <AutoDismissStatus
                      message={appearanceError}
                      className="h-auto min-h-[38px] whitespace-normal rounded-[7px] px-2.5 py-2 text-[13px] text-red-700 dark:text-red-300"
                      role="alert"
                      onDismiss={() => setAppearanceError('')}
                    />
                  )}
                  <button
                    className="min-h-[38px] rounded-[7px] border-0 bg-transparent px-2.5 text-left text-[13px] text-inherit hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-neutral-800"
                    disabled={busy}
                    onClick={() => void logout()}
                  >
                    {busy ? 'Signing out…' : 'Sign out'}
                  </button>
                  {logoutError && (
                    <AutoDismissStatus
                      message={logoutError}
                      className="h-auto min-h-[38px] whitespace-normal rounded-[7px] px-2.5 py-2 text-[13px] text-red-700 dark:text-red-300"
                      role="alert"
                      onDismiss={() => setLogoutError('')}
                    />
                  )}
                </div>
              </MotionSurface>
            </div>
          </div>
        </header>
        <main
          ref={mainRef}
          className={`mx-auto min-h-0 w-full max-w-[1200px] flex-1 px-11 max-[760px]:overflow-x-hidden max-[760px]:px-[18px] max-[760px]:pb-24 ${location.pathname.startsWith('/my-files') ? 'overflow-hidden pt-3 pb-0 max-[760px]:pt-3' : 'overflow-y-auto pt-7 pb-20'}`}
        >
          <DriveActionContext.Provider value={driveActionContext}>
            {children}
          </DriveActionContext.Provider>
        </main>
      </section>
      <nav
        className="fixed inset-x-0 bottom-0 z-40 hidden h-[68px] items-stretch justify-around border-t border-slate-200 bg-white px-[10px] pt-[6px] pb-[max(6px,env(safe-area-inset-bottom))] dark:border-neutral-800 dark:bg-[#141414] max-[760px]:flex"
        aria-label="Mobile navigation"
      >
        <Link
          className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-lg text-xs no-underline before:absolute before:top-0 before:inset-x-8 before:h-0.5 before:rounded-full before:content-[''] ${location.pathname.startsWith('/my-files') ? 'bg-slate-100 font-medium text-slate-900 before:bg-blue-600 dark:bg-neutral-800 dark:text-neutral-100 dark:before:bg-blue-300' : 'text-slate-500 dark:text-neutral-400'}`}
          to="/my-files"
          aria-current={location.pathname.startsWith('/my-files') ? 'page' : undefined}
        >
          <FolderIcon className="h-[21px] w-[21px]" />
          <span>My Files</span>
        </Link>
        <Link
          className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-lg border-0 text-xs before:absolute before:top-0 before:inset-x-8 before:h-0.5 before:rounded-full before:content-[''] ${location.pathname === '/favorites' ? 'bg-slate-100 font-medium text-slate-900 before:bg-blue-600 dark:bg-neutral-800 dark:text-neutral-100 dark:before:bg-blue-300' : 'text-slate-500 dark:text-neutral-400'}`}
          to="/favorites"
          aria-current={location.pathname === '/favorites' ? 'page' : undefined}
        >
          <StarIcon className="h-[21px] w-[21px]" />
          <span>Favorites</span>
        </Link>
      </nav>
    </div>
  )
}

function StorageUsage() {
  const [usage, setUsage] = useState<{
    usedBytes: string
    availableBytes: string
    quotaBytes: string
  } | null>(null)
  useEffect(() => {
    let active = true
    const load = () => {
      void request<{ usage: { usedBytes: string; availableBytes: string; quotaBytes: string } }>(
        '/api/storage/usage',
      )
        .then(({ usage: result }) => {
          if (active) setUsage(result)
        })
        .catch(() => {
          if (active) setUsage(null)
        })
    }
    load()
    window.addEventListener('cloudbox:storage-changed', load)
    return () => {
      active = false
      window.removeEventListener('cloudbox:storage-changed', load)
    }
  }, [])
  if (!usage) return null
  const used = BigInt(usage.usedBytes)
  const quota = BigInt(usage.quotaBytes)
  const percent = quota === 0n ? 0 : Math.min(100, Number((used * 10000n) / quota) / 100)
  const format = (bytes: bigint, compact = false) =>
    bytes >= 1_000_000_000n
      ? `${(Number(bytes) / 1_000_000_000).toFixed(compact ? 0 : 1)} GB`
      : `${(Number(bytes) / 1_000_000).toFixed(compact ? 0 : 1)} MB`
  return (
    <div
      className="mt-auto px-1 pt-5 text-xs text-slate-500 dark:text-neutral-400"
      aria-label="Storage usage"
    >
      <div
        className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-neutral-700"
        role="progressbar"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <div className="h-full rounded-full bg-blue-600" style={{ width: `${percent}%` }} />
      </div>
      <p className="m-0 text-center">
        {format(used)} of {format(quota, true)} used
      </p>
    </div>
  )
}
