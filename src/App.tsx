import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AlarmProvider } from '@/contexts/AlarmContext';
import { BrandLogo } from '@/components/BrandLogo';
import { AppLayout } from '@/components/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { CadastroPage } from '@/pages/CadastroPage';
import { AgendaPage } from '@/pages/AgendaPage';
import { FinanceiroPage } from '@/pages/FinanceiroPage';
import { HojePage } from '@/pages/HojePage';
import { RemediosPage } from '@/pages/RemediosPage';
import { RemedioFormPage } from '@/pages/RemedioFormPage';
import { ConsultasPage } from '@/pages/ConsultasPage';
import { ConsultaFormPage } from '@/pages/ConsultaFormPage';
import { ReceitasPage } from '@/pages/ReceitasPage';
import { ModoMedicoPage } from '@/pages/ModoMedicoPage';

function LoadingScreen() {
  return (
    <div className="min-h-screen-safe flex flex-col items-center justify-center gap-5 bg-[#F8FAFC] px-4">
      <BrandLogo size="lg" />
      <div className="flex items-center gap-3 text-lg font-semibold text-slate-700">
        <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
        <span>Carregando sua conta...</span>
      </div>
    </div>
  );
}

function ProtectedShell({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <AppLayout>{children}</AppLayout>;
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <AlarmProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/login"
              element={
                <PublicOnlyRoute>
                  <LoginPage />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/cadastro"
              element={
                <PublicOnlyRoute>
                  <CadastroPage />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedShell>
                  <AgendaPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/financeiro"
              element={
                <ProtectedShell>
                  <FinanceiroPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/hoje"
              element={
                <ProtectedShell>
                  <HojePage />
                </ProtectedShell>
              }
            />
            <Route
              path="/remedios"
              element={
                <ProtectedShell>
                  <RemediosPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/remedios/novo"
              element={
                <ProtectedShell>
                  <RemedioFormPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/remedios/:id/editar"
              element={
                <ProtectedShell>
                  <RemedioFormPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/consultas"
              element={
                <ProtectedShell>
                  <ConsultasPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/consultas/nova"
              element={
                <ProtectedShell>
                  <ConsultaFormPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/consultas/:id/editar"
              element={
                <ProtectedShell>
                  <ConsultaFormPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/receitas"
              element={
                <ProtectedShell>
                  <ReceitasPage />
                </ProtectedShell>
              }
            />
            <Route
              path="/modo-medico"
              element={
                <ProtectedShell>
                  <ModoMedicoPage />
                </ProtectedShell>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AlarmProvider>
    </AuthProvider>
  );
}

export default App;
