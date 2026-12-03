import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthContext, SidebarProvider, ThemeProvider } from '@tdn/shared';
import type { AuthContextType } from '@tdn/shared';
import Showcase from './Showcase';
import './showcase.css';

const showcaseAuth = {
  status: 'anonymous',
  authenticated: false,
  userId: null,
  error: null,
  config: {},
  request: async () => new Response(null, { status: 501 }),
  login: () => undefined,
  logout: async () => undefined,
  refreshSession: async () => undefined,
} as unknown as AuthContextType;

const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <AuthContext.Provider value={showcaseAuth}>
      <ThemeProvider>
        <SidebarProvider>
          <BrowserRouter>
            <Showcase />
          </BrowserRouter>
        </SidebarProvider>
      </ThemeProvider>
    </AuthContext.Provider>,
  );
}
