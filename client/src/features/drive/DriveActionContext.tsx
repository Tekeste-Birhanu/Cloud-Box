import { createContext } from 'react'

export type DriveActionContextValue = {
  registerNewMenuHandler: (handler: (() => void) | null) => void
  openNewMenu: (() => void) | null
}

export const DriveActionContext = createContext<DriveActionContextValue>({
  registerNewMenuHandler: () => {},
  openNewMenu: null,
})
