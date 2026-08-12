import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/audio-latency-detector/',
  plugins: [react()],
})
