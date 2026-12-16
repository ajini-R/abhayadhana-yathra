import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In development the browser talks to Vite (5173); Vite forwards /api and /uploads to the backend (4000).
// This means no CORS trouble and the same URLs work in production behind Nginx.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
      // Step 10: live updates. "ws: true" also forwards the WebSocket "upgrade" request.
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
});
