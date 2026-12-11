import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import WhatsAppWidget from './components/WhatsAppWidget'
import CurrencyFromProfile from './components/CurrencyFromProfile'
import './index.css'

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <WhatsAppWidget />
      <CurrencyFromProfile />
    </QueryClientProvider>
  </StrictMode>
)