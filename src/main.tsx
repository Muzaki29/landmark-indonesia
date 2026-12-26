import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from './i18n'
import Root from './Root'
import './styles.css'
import './experience.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider><Root /></I18nProvider>
  </StrictMode>,
)
