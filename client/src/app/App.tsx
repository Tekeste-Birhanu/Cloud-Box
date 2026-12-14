import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { AuthPage } from '../features/auth/AuthPage'
import { ResetCompletePage, ResetRequestPage } from '../features/auth/PasswordRecovery'
import { ProtectedApp } from '../features/drive/ProtectedApp'

export function App() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('cloudbox-appearance') === 'dark'
    } catch {
      return false
    }
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('cloudbox-appearance', dark ? 'dark' : 'light')
    } catch {
      /* Keep the current appearance for this visit. */
    }
  }, [dark])

  const appearance = { dark, toggle: () => setDark((value) => !value) }
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/my-files" replace />} />
      <Route path="/sign-in" element={<AuthPage mode="signin" {...appearance} />} />
      <Route path="/register" element={<AuthPage mode="register" {...appearance} />} />
      <Route path="/forgot-password" element={<ResetRequestPage {...appearance} />} />
      <Route path="/reset-password" element={<ResetCompletePage {...appearance} />} />
      <Route path="/my-files/:folderId?" element={<ProtectedApp dark={dark} setDark={setDark} />} />
      <Route path="/trash" element={<ProtectedApp dark={dark} setDark={setDark} />} />
      <Route path="/recent" element={<ProtectedApp dark={dark} setDark={setDark} />} />
      <Route path="/favorites" element={<ProtectedApp dark={dark} setDark={setDark} />} />
      <Route path="/search" element={<ProtectedApp dark={dark} setDark={setDark} />} />
      <Route path="/account" element={<ProtectedApp dark={dark} setDark={setDark} />} />
      <Route path="*" element={<Navigate to="/my-files" replace />} />
    </Routes>
  )
}
