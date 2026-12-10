import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * When the API is on another site (VITE_API_URL, used on Vercel), the browser may only call it if the
 * Content-Security-Policy allows it. nginx sets the policy as a header for the Docker setup; for a static
 * host we add the same policy as a <meta> tag, with the API address added to connect-src.
 * (frame-ancestors cannot go in a meta tag: vercel.json sends it as a header.)
 */
function cspMeta(apiUrl: string): Plugin {
  return {
    name: 'sahana-csp-meta',
    apply: 'build',
    transformIndexHtml() {
      if (!apiUrl) return [];
      let origin: string;
      try {
        const u = new URL(apiUrl);
        if (u.protocol !== 'https:' && u.hostname !== 'localhost') throw new Error('VITE_API_URL must use https');
        origin = u.origin;
      } catch (e) {
        throw new Error(`Invalid VITE_API_URL "${apiUrl}": ${(e as Error).message}`);
      }
      const csp = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",
        `connect-src 'self' ${origin}`,
        "media-src 'self' blob:",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }];
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = (process.env.VITE_API_URL ?? env.VITE_API_URL ?? '').trim();
  return {
    plugins: [react(), tailwindcss(), cspMeta(apiUrl)],
    server: {
      port: 5173,
      proxy: { '/api': 'http://localhost:4000' },
    },
  };
});
