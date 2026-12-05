import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './i18n';
import './index.css';
import App from './App';
import { AuthProvider } from './auth/AuthContext';

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      // retry twice only when the problem may go away (no internet, server busy); never for 4xx answers
      retry: (n, e) => {
        const status = (e as { status?: number })?.status ?? 0;
        return n < 2 && (status === 0 || status >= 500 || status === 429);
      },
      retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
