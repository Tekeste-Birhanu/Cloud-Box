export type AuthMode = 'signin' | 'register'

export type Account = {
  id: string
  email: string
  googleConnected?: boolean
  googleEmail?: string | null
  appearance?: 'light' | 'dark'
}

export type Folder = {
  id: string
  parentId: string | null
  name: string
  createdAt: string
  updatedAt: string
}

export type DriveItem = {
  id: string
  parentId: string | null
  name: string
  kind: 'FOLDER' | 'FILE'
  createdAt: string
  updatedAt: string
  isFavorite?: boolean
  sizeBytes?: string | null
  mimeType?: string | null
  parentName?: string | null
}

export type ItemDetails = Pick<DriveItem, 'id' | 'name' | 'kind' | 'createdAt' | 'updatedAt' | 'sizeBytes' | 'mimeType'> & {
  location: string[]
  itemCount?: number
  fileCount?: number
  folderCount?: number
}

export type Dialog =
  | { type: 'create' }
  | { type: 'rename'; item: DriveItem }
  | { type: 'move'; item: DriveItem }
  | { type: 'delete-account' }
