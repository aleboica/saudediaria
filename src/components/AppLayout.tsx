import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Info,
  LogOut,
  NotebookPen,
  Pill,
  Stethoscope,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAlarm } from '@/contexts/AlarmContext';
import { BrandLogo } from '@/components/BrandLogo';
import { AlarmModal } from '@/components/AlarmModal';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { TamanhoFonte } from '@/types/database';

const NAV_ITEMS = [
  { to: '/', label: 'Agenda', shortLabel: 'Agenda', icon: NotebookPen, end: true },
  { to: '/financeiro', label: 'Financeiro', shortLabel: 'Contas', icon: Wallet, end: false },
  { to: '/remedios', label: 'Remédios', shortLabel: 'Remédios', icon: Pill, end: false },
  { to: '/consultas', label: 'Consultas', shortLabel: 'Consultas', icon: CalendarDays, end: false },
  { to: '/receitas', label: 'Receitas', shortLabel: 'Receitas', icon: Camera, end: false },
  { to: '/modo-medico', label: 'Modo Médico', shortLabel: 'Médico', icon: Stethoscope, end: false },
] as const;

const FONT_ORDER: TamanhoFonte[] = ['normal', 'grande', 'extra_grande'];
const FONT_LABELS: Record<TamanhoFonte, string> = {
  normal: 'Normal',
  grande: 'Grande',
  extra_grande: 'Extra',
};

export function AppLayout({ children }: { children: ReactNode }) {
  const { fontSize, setFontSize, signOut } = useAuth();
  const { feedback, dismissFeedback, undoTaken } = useAlarm();

  const currentIdx = FONT_ORDER.indexOf(fontSize);

  function decreaseFont() {
    if (currentIdx > 0) {
      void setFontSize(FONT_ORDER[currentIdx - 1]);
    }
  }

  function increaseFont() {
    if (currentIdx < FONT_ORDER.length - 1) {
      void setFontSize(FONT_ORDER[currentIdx + 1]);
    }
  }

  return (
    <div className="min-h-screen-safe bg-[#F8FAFC] text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r-2 border-slate-200 bg-white lg:flex print:hidden">
        <div className="border-b border-slate-100 px-6 py-6">
          <BrandLogo size="md" />
        </div>

        <nav className="flex-1 space-y-2 px-4 py-5" aria-label="Menu principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[54px] items-center gap-3.5 rounded-2xl px-4 py-3 text-base font-bold transition-colors',
                    isActive
                      ? 'bg-[#0F766E] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  )
                }
              >
                <Icon className="h-6 w-6 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-slate-200 p-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
              Tamanho da letra: {FONT_LABELS[fontSize]}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={decreaseFont}
                disabled={currentIdx <= 0}
                aria-label="Diminuir tamanho da letra"
              >
                A-
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={increaseFont}
                disabled={currentIdx >= FONT_ORDER.length - 1}
                aria-label="Aumentar tamanho da letra"
              >
                A+
              </Button>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void signOut()}
            className="w-full justify-start text-slate-600 hover:text-[#DC2626]"
          >
            <LogOut className="h-5 w-5" />
            <span>Sair da conta</span>
          </Button>
        </div>
      </aside>

      {/* Mobile / Tablet Top Bar */}
      <header className="pt-safe backdrop-blur-compat sticky top-0 z-30 border-b-2 border-slate-200 bg-white/95 lg:hidden print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:px-5">
          <BrandLogo size="sm" />

          <div className="flex items-center gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-xl border-2 border-slate-200 bg-slate-50 p-1"
              role="group"
              aria-label="Ajustar tamanho da letra"
            >
              <button
                type="button"
                onClick={decreaseFont}
                disabled={currentIdx <= 0}
                aria-label="Diminuir tamanho da letra"
                className="min-h-[38px] min-w-[40px] rounded-lg px-2 text-sm font-extrabold text-slate-800 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
              >
                A-
              </button>
              <button
                type="button"
                onClick={increaseFont}
                disabled={currentIdx >= FONT_ORDER.length - 1}
                aria-label="Aumentar tamanho da letra"
                className="min-h-[38px] min-w-[40px] rounded-lg px-2 text-sm font-extrabold text-slate-800 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sair da conta"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="min-w-0 lg:pl-72">
        <main className="main-bottom-safe mx-auto w-full max-w-5xl px-3.5 pt-5 sm:px-6 lg:px-8 lg:pt-8">
          {feedback && (
            <div
              role="status"
              className={cn(
                'mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4 shadow-sm',
                feedback.type === 'success' &&
                  'border-emerald-300 bg-emerald-50 text-emerald-950',
                feedback.type === 'warning' &&
                  'border-amber-300 bg-amber-50 text-amber-950',
                feedback.type === 'info' &&
                  'border-teal-300 bg-teal-50 text-teal-950'
              )}
            >
              <div className="flex items-start gap-3">
                {feedback.type === 'success' && (
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#16A34A]" />
                )}
                {feedback.type === 'warning' && (
                  <Clock className="mt-0.5 h-6 w-6 shrink-0 text-[#D97706]" />
                )}
                {feedback.type === 'info' && (
                  <Info className="mt-0.5 h-6 w-6 shrink-0 text-[#0F766E]" />
                )}
                <p className="text-base font-semibold leading-snug">
                  {feedback.message}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {feedback.undoDoseId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void undoTaken(feedback.undoDoseId!)}
                  >
                    <Undo2 className="h-4 w-4" />
                    <span>Desfazer</span>
                  </Button>
                )}
                <button
                  type="button"
                  onClick={dismissFeedback}
                  aria-label="Fechar aviso"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}

          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navegação inferior"
        className="pb-safe backdrop-blur-compat fixed inset-x-0 bottom-0 z-30 border-t-2 border-slate-200 bg-white/95 lg:hidden print:hidden"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-6 gap-0.5 px-1 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center transition-colors',
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  )
                }
              >
                <Icon className="h-6 w-6 shrink-0" />
                <span className="text-[11px] font-bold leading-none">
                  {item.shortLabel}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Global Fullscreen Alarm Modal */}
      <AlarmModal />
    </div>
  );
}
