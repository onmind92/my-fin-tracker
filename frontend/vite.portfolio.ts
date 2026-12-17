import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync } from 'node:fs'

export default defineConfig({
  root: 'portfolio',
  publicDir: false,
  build: { outDir: '../dist-portfolio', emptyOutDir: true },
  plugins: [
    react(),
    {
      name: 'include-study',
      closeBundle() {
        copyFileSync('../output/pdf/expense-anomalies.pdf', 'dist-portfolio/study.pdf')
      },
    },
  ],
})
