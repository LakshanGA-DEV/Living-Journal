import { createRoot } from 'react-dom/client'
import '@fontsource/shippori-mincho/latin-500.css'
import '@fontsource/shippori-mincho/latin-700.css'
import '@fontsource/zen-kaku-gothic-new/latin-400.css'
import '@fontsource/zen-kaku-gothic-new/latin-500.css'
import '@fontsource/zen-kaku-gothic-new/latin-700.css'
import './ui/style.css'
import { App } from './ui/App'
createRoot(document.getElementById('root')!).render(<App />)
