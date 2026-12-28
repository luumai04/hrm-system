import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { loginLanguage } from '@/components/shell/language';
import { Toaster } from '@/components/ui/sonner';
import { api } from '@/lib/api';
import { AuthProvider, type Me } from '@/lib/auth';
import { configureI18n } from '@i18n';
import './index.css';

const client = new QueryClient({ defaultOptions: { queries: { retry: 0, refetchOnWindowFocus: false, staleTime: 15_000 } } });

// Biết ngôn ngữ trước khi nạp các màn hình, vì menu và nhãn dịch một lần lúc nạp trang. Đổi ngôn ngữ thì tải lại trang.
async function start() {
  const me = await api.get<Me | null>('/auth/me').catch(() => undefined);
  if (me !== undefined) client.setQueryData(['me'], me);
  const language = me?.language ?? loginLanguage();
  // Từ điển tiếng Anh tải riêng, người dùng tiếng Việt không phải tải.
  configureI18n(() => language, language === 'en' ? (await import('@i18n/en')).en : {});
  document.documentElement.lang = language;
  const { App } = await import('./App');

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <BrowserRouter>
            <App />
            <Toaster />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void start();
