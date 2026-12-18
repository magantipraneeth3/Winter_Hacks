import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppFrame from './layout/AppFrame'
import { AppDataProvider } from './services/AppDataContext'
import './App.css'

function AppRoutes() {
  return (
    <Routes>
      <Route path="/preview" element={<Navigate to="/preview/dashboard" replace />} />
      <Route path="/preview/*" element={<AppFrame preview />} />
      <Route path="/*" element={<AppFrame />} />
    </Routes>
  )
}

function App() {
  return <AppDataProvider><BrowserRouter><AppRoutes /></BrowserRouter></AppDataProvider>
}

export default App
