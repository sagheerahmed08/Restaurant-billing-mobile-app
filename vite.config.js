import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  // GitHub Pages needs the repo sub-path; the Android WebView serves from the
  // root, so mobile builds use relative asset URLs instead.
  //
  // Selected by `--mode capacitor` rather than an env var: `CAP_BUILD=1 vite
  // build` is shell-specific and fails on Windows, where npm runs scripts
  // through cmd.exe and the prefix is read as a command name.
  base: mode === 'capacitor' || process.env.CAP_BUILD === '1' ? './' : '/Restaurant-billing-mobile-app/',
  plugins: [react()],
  server: {
    cors: true,
    headers: {
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
    allowedHosts: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) return 'vendor-react';
          if (id.includes('/@supabase/')) return 'vendor-supabase';
          if (id.includes('/@tanstack/')) return 'vendor-query';
          if (id.includes('/motion/') || id.includes('/motion-dom/') || id.includes('/motion-utils/') || id.includes('/framer-motion/')) return 'vendor-motion';
          if (id.includes('/@radix-ui/')) return 'vendor-radix';
        },
      },
    },
  },
  resolve: {
    extensions: ['.jsx', '.js', '.tsx', '.ts', '.json'],
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}));
