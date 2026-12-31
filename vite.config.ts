import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The screens are built into dist. In development, /api goes to the local Worker started by `npm run dev`.
export default defineConfig({ plugins: [react(), tailwind()], server: { proxy: { '/api': 'http://127.0.0.1:8787' } } })
