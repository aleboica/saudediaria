import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  createConsulta,
  deleteConsulta,
  downloadConsultaIcs,
  fetchAllConsultas,
  getConsultaGoogleCalendarUrl,
  updateConsulta,
} from '@/lib/consultasService';
import { buildGoogleMapsUrl } from '@/lib/googleCalendar';
import type { Consulta } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const TIPO_FILTERS = ['Todos', 'Consulta', 'Exame', 'Retorno', 'Vacina'] as const;

const TIPO_STYLES: Record<Consulta['tipo'], string> = {
  Consulta: 'bg-teal-100 text-[#0F766E]',
  Exame: 'bg-sky-100 text-sky-800',
  Retorno: 'bg-purple-100 text-purple-800',
  Vacina: 'bg-emerald-100 text-emerald-800',
};

function formatFullDateTime(iso: string): string {
  const date = new Date(iso);
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(
    date
  );
  const dayMonthYear = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  const capWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capWeekday}, ${dayMonthYear} às ${time}`;
}

function formatDateBR(dateStr: string | null): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function getRelativeDayLabel(iso: string): { text: string; urgent: boolean } | null {
  const target = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  const diffDays = Math.round(
    (startTarget.getTime() - startToday.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (diffDays === 0) return { text: 'Hoje', urgent: true };
  if (diffDays === 1) return { text: 'Amanhã', urgent: true };
  if (diffDays > 1 && diffDays <= 30) {
    return { text: `Em ${diffDays} dias`, urgent: false };
  }
  if (diffDays < 0) {
    return {
      text: diffDays === -1 ? 'Ontem' : `Há ${Math.abs(diffDays)} dias`,
      urgent: false,
    };
  }
  return null;
}

export function ConsultasPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'proximas' | 'historico'>(
    'proximas'
  );
  const [tipoFilter, setTipoFilter] =
    useState<(typeof TIPO_FILTERS)[number]>('Todos');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<Consulta | null>(
    null
  );

  // Modal "Marcar como realizada"
  const [completingItem, setCompletingItem] = useState<Consulta | null>(null);
  const [postNotes, setPostNotes] = useState('');
  const [nextReturnDate, setNextReturnDate] = useState('');
  const [createReturnRecord, setCreateReturnRecord] = useState(true);

  const [successMsg, setSuccessMsg] = useState<string | null>(() => {
    const state = location.state as {
      successMessage?: string;
      calendarFallbackUrl?: string;
    } | null;
    return state?.successMessage ?? null;
  });
  const [calendarFallbackUrl, setCalendarFallbackUrl] = useState<string | null>(
    () => {
      const state = location.state as { calendarFallbackUrl?: string } | null;
      return state?.calendarFallbackUrl ?? null;
    }
  );

  useEffect(() => {
    const state = location.state as { successMessage?: string } | null;
    if (state?.successMessage) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const loadConsultas = useCallback(async () => {
    try {
      setError(null);
      const rows = await fetchAllConsultas();
      setConsultas(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar suas consultas.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConsultas();
  }, [loadConsultas]);

  const proximasCount = useMemo(
    () => consultas.filter((c) => c.status === 'agendada').length,
    [consultas]
  );
  const historicoCount = useMemo(
    () => consultas.filter((c) => c.status !== 'agendada').length,
    [consultas]
  );

  const filtered = useMemo(() => {
    const byTab = consultas.filter((c) =>
      activeTab === 'proximas'
        ? c.status === 'agendada'
        : c.status !== 'agendada'
    );

    const byType =
      tipoFilter === 'Todos'
        ? byTab
        : byTab.filter((c) => c.tipo === tipoFilter);

    return [...byType].sort((a, b) => {
      const timeA = new Date(a.data_hora).getTime();
      const timeB = new Date(b.data_hora).getTime();
      return activeTab === 'proximas' ? timeA - timeB : timeB - timeA;
    });
  }, [consultas, activeTab, tipoFilter]);

  async function handleSendToGoogleCalendar(consulta: Consulta) {
    const url = getConsultaGoogleCalendarUrl(consulta);
    window.open(url, '_blank', 'noopener,noreferrer');

    if (!consulta.adicionado_google_agenda) {
      setBusyId(consulta.id);
      try {
        const updated = await updateConsulta(consulta.id, {
          adicionado_google_agenda: true,
        });
        setConsultas((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        setSuccessMsg(
          'Google Agenda aberto! Basta tocar em "Salvar" no Google Agenda para confirmar o lembrete.'
        );
      } catch (err) {
        console.error('Erro ao marcar Google Agenda:', err);
      } finally {
        setBusyId(null);
      }
    }
  }

  function openCompleteModal(consulta: Consulta) {
    setCompletingItem(consulta);
    setPostNotes(consulta.observacoes ?? '');
    setNextReturnDate(consulta.proximo_retorno ?? '');
    setCreateReturnRecord(true);
  }

  async function handleCompleteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!completingItem || !user) return;

    setBusyId(completingItem.id);
    setError(null);
    try {
      const updated = await updateConsulta(completingItem.id, {
        status: 'realizada',
        observacoes: postNotes.trim() || null,
        proximo_retorno: nextReturnDate || null,
      });

      let newReturnConsulta: Consulta | null = null;
      if (nextReturnDate && createReturnRecord) {
        const [y, m, d] = nextReturnDate.split('-').map(Number);
        const returnDateObj = new Date(y, (m || 1) - 1, d || 1, 9, 0, 0);
        newReturnConsulta = await createConsulta(user.id, {
          tipo: 'Retorno',
          especialidade: completingItem.especialidade,
          nome_medico: completingItem.nome_medico,
          local_clinica: completingItem.local_clinica,
          endereco: completingItem.endereco,
          telefone_local: completingItem.telefone_local,
          data_hora: returnDateObj.toISOString(),
          preparacao: 'Levar resultados de exames e lista de remédios',
          observacoes: `Retorno da consulta de ${formatDateBR(
            completingItem.data_hora.slice(0, 10)
          )}.`,
          proximo_retorno: null,
          status: 'agendada',
          adicionado_google_agenda: false,
        });
      }

      setConsultas((prev) => {
        const mapped = prev.map((c) => (c.id === updated.id ? updated : c));
        return newReturnConsulta ? [...mapped, newReturnConsulta] : mapped;
      });

      setSuccessMsg(
        newReturnConsulta
          ? 'Consulta marcada como realizada e o próximo retorno já foi adicionado em "Próximas"!'
          : 'Consulta marcada como realizada e anotações salvas no histórico!'
      );
      setCompletingItem(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a consulta.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteItem) return;
    setBusyId(confirmDeleteItem.id);
    setError(null);
    try {
      await deleteConsulta(confirmDeleteItem.id);
      setConsultas((prev) =>
        prev.filter((item) => item.id !== confirmDeleteItem.id)
      );
      setSuccessMsg(
        `${confirmDeleteItem.tipo} de ${confirmDeleteItem.especialidade} foi excluída.`
      );
      setConfirmDeleteItem(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir este agendamento.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Consultas e Exames
          </h1>
          <p className="mt-1 text-base text-slate-600">
            Organize sua agenda médica e envie lembretes direto para o Google
            Agenda.
          </p>
        </div>

        <Link to="/consultas/nova" className="shrink-0">
          <Button type="button" size="lg" className="w-full sm:w-auto">
            <Plus className="h-6 w-6" />
            <span>Nova Consulta ou Exame</span>
          </Button>
        </Link>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#16A34A]" />
            <p className="text-base font-semibold">{successMsg}</p>
          </div>
          <div className="flex items-center gap-2">
            {calendarFallbackUrl && (
              <a
                href={calendarFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 text-sm font-bold text-white hover:bg-[#115E59]"
              >
                <CalendarPlus className="h-4 w-4" />
                <span>Abrir Google Agenda</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setSuccessMsg(null);
                setCalendarFallbackUrl(null);
              }}
              aria-label="Fechar mensagem"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
          <p className="text-base font-semibold">{error}</p>
        </div>
      )}

      {/* Tabs + Type Filters */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Status das consultas"
          className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-slate-200 bg-white p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'proximas'}
            onClick={() => setActiveTab('proximas')}
            className={cn(
              'min-h-[50px] rounded-xl px-2.5 py-2.5 text-sm font-bold leading-snug transition-colors cursor-pointer sm:px-4 sm:text-base',
              activeTab === 'proximas'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            )}
          >
            Próximas ({proximasCount})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'historico'}
            onClick={() => setActiveTab('historico')}
            className={cn(
              'min-h-[50px] rounded-xl px-2.5 py-2.5 text-sm font-bold leading-snug transition-colors cursor-pointer sm:px-4 sm:text-base',
              activeTab === 'historico'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            )}
          >
            Histórico / Realizadas ({historicoCount})
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
          {TIPO_FILTERS.map((tipo) => (
            <button
              key={tipo}
              type="button"
              onClick={() => setTipoFilter(tipo)}
              className={cn(
                'min-h-[44px] rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer',
                tipoFilter === tipo
                  ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              )}
            >
              {tipo}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-semibold text-slate-600">
            <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
            <span>Carregando suas consultas e exames...</span>
          </CardContent>
        </Card>
      ) : consultas.length === 0 ? (
        <Card className="border-dashed border-slate-300">
          <CardContent className="flex flex-col items-center space-y-5 p-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
              <CalendarDays className="h-9 w-9" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">
                Nenhuma consulta ou exame cadastrado ainda.
              </h2>
              <p className="max-w-md text-base text-slate-600">
                Cadastre suas consultas, retornos, exames e vacinas para lembrar
                da preparação e enviar direto para o Google Agenda.
              </p>
            </div>
            <Link to="/consultas/nova">
              <Button type="button" size="lg">
                <Plus className="h-6 w-6" />
                <span>Nova Consulta ou Exame</span>
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-base font-medium text-slate-600">
            {activeTab === 'proximas'
              ? 'Nenhuma consulta ou exame agendado neste filtro.'
              : 'Nenhuma consulta realizada registrada neste filtro.'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((consulta) => {
            const isBusy = busyId === consulta.id;
            const relative =
              consulta.status === 'agendada'
                ? getRelativeDayLabel(consulta.data_hora)
                : null;
            const fullAddress = [consulta.local_clinica, consulta.endereco]
              .filter(Boolean)
              .join(', ');
            const cleanPhone = consulta.telefone_local?.replace(/[^\d+]/g, '');

            return (
              <Card
                key={consulta.id}
                className={cn(
                  'border-2',
                  consulta.status === 'realizada' && 'bg-slate-50/70'
                )}
              >
                <CardContent className="space-y-4 p-5">
                  {/* Badges Row */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'rounded-xl px-3 py-1 text-sm font-extrabold',
                        TIPO_STYLES[consulta.tipo]
                      )}
                    >
                      {consulta.tipo}
                    </span>

                    {relative && (
                      <span
                        className={cn(
                          'rounded-xl px-3 py-1 text-sm font-extrabold',
                          relative.urgent
                            ? 'bg-amber-100 text-[#B45309]'
                            : 'bg-slate-100 text-slate-700'
                        )}
                      >
                        {relative.text}
                      </span>
                    )}

                    {consulta.status === 'realizada' && (
                      <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-100 px-3 py-1 text-sm font-bold text-[#16A34A]">
                        <CheckCircle2 className="h-4 w-4" />
                        Realizada
                      </span>
                    )}

                    {consulta.adicionado_google_agenda && (
                      <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1 text-sm font-bold text-[#16A34A]">
                        <CalendarCheck2 className="h-4 w-4" />
                        No Google Agenda
                      </span>
                    )}
                  </div>

                  {/* Date/Time & Title */}
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-2 text-lg font-extrabold text-[#0F766E]">
                      <CalendarDays className="h-5 w-5 shrink-0" />
                      <span>{formatFullDateTime(consulta.data_hora)}</span>
                    </p>

                    <h2 className="text-2xl font-extrabold text-slate-900">
                      {consulta.especialidade}
                    </h2>

                    {consulta.nome_medico && (
                      <p className="flex items-center gap-2 text-base font-semibold text-slate-700">
                        <Stethoscope className="h-5 w-5 shrink-0 text-slate-500" />
                        <span>{consulta.nome_medico}</span>
                      </p>
                    )}
                  </div>

                  {/* Location & Phone */}
                  {(fullAddress || consulta.telefone_local) && (
                    <div className="space-y-2.5 rounded-2xl bg-slate-50 p-4">
                      {fullAddress && (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-2 text-base text-slate-800">
                            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
                            <div>
                              {consulta.local_clinica && (
                                <p className="font-bold">
                                  {consulta.local_clinica}
                                </p>
                              )}
                              {consulta.endereco && (
                                <p className="text-sm text-slate-600">
                                  {consulta.endereco}
                                </p>
                              )}
                            </div>
                          </div>

                          <a
                            href={buildGoogleMapsUrl(fullAddress)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3.5 text-sm font-bold text-slate-800 hover:bg-slate-100"
                          >
                            <MapPin className="h-4 w-4 text-[#0F766E]" />
                            <span>Abrir no Mapa</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}

                      {consulta.telefone_local && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                          <p className="flex items-center gap-2 text-base font-semibold text-slate-800">
                            <Phone className="h-5 w-5 text-[#0F766E]" />
                            <span>{consulta.telefone_local}</span>
                          </p>
                          {cleanPhone && (
                            <a
                              href={`tel:${cleanPhone}`}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-50 px-4 text-sm font-extrabold text-[#0F766E] hover:bg-teal-100"
                            >
                              <Phone className="h-4 w-4" />
                              <span>Ligar</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Preparation Highlight */}
                  {consulta.preparacao && (
                    <div className="flex items-start gap-3 rounded-2xl border-2 border-amber-200 bg-amber-50 p-4 text-amber-950">
                      <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#D97706]" />
                      <div>
                        <p className="text-sm font-extrabold uppercase tracking-wide text-[#B45309]">
                          Preparação importante
                        </p>
                        <p className="text-base font-semibold">
                          {consulta.preparacao}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Notes & Next Return */}
                  {(consulta.observacoes || consulta.proximo_retorno) && (
                    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-base text-slate-700">
                      {consulta.observacoes && (
                        <div className="flex items-start gap-2.5">
                          <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
                          <div>
                            <p className="text-sm font-bold text-slate-900">
                              {consulta.status === 'realizada'
                                ? 'Orientações do médico / Anotações:'
                                : 'Observações:'}
                            </p>
                            <p className="whitespace-pre-line">
                              {consulta.observacoes}
                            </p>
                          </div>
                        </div>
                      )}

                      {consulta.proximo_retorno && (
                        <p className="text-sm font-bold text-[#0F766E]">
                          Próximo retorno previsto:{' '}
                          {formatDateBR(consulta.proximo_retorno)}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleSendToGoogleCalendar(consulta)}
                    >
                      <CalendarPlus className="h-5 w-5" />
                      <span>Colocar no Google Agenda</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => downloadConsultaIcs(consulta)}
                    >
                      <Download className="h-4 w-4" />
                      <span>Baixar lembrete (.ics)</span>
                    </Button>

                    {consulta.status === 'agendada' && (
                      <Button
                        type="button"
                        variant="success"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => openCompleteModal(consulta)}
                      >
                        <CheckCircle2 className="h-5 w-5" />
                        <span>Marcar como realizada</span>
                      </Button>
                    )}

                    <Link to={`/consultas/${consulta.id}/editar`}>
                      <Button type="button" variant="outline" size="sm">
                        <Edit3 className="h-4 w-4" />
                        <span>Editar</span>
                      </Button>
                    </Link>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteItem(consulta)}
                      className="text-[#DC2626] hover:border-red-300 hover:bg-red-50 hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Excluir</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal: Marcar como Realizada + Anotações pós-consulta */}
      {completingItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="complete-consulta-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
        >
          <Card className="modal-max-h w-full max-w-lg overflow-y-auto border-2 border-teal-200 shadow-2xl">
            <form onSubmit={handleCompleteSubmit}>
              <CardContent className="space-y-5 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2
                      id="complete-consulta-title"
                      className="text-2xl font-extrabold text-slate-900"
                    >
                      Registrar consulta realizada
                    </h2>
                    <p className="mt-1 text-base text-slate-600">
                      {completingItem.especialidade}
                      {completingItem.nome_medico
                        ? ` — ${completingItem.nome_medico}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompletingItem(null)}
                    aria-label="Fechar"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="post-notes">
                    O que o médico orientou? (anotações pós-consulta)
                  </Label>
                  <textarea
                    id="post-notes"
                    rows={4}
                    value={postNotes}
                    onChange={(e) => setPostNotes(e.target.value)}
                    placeholder="Ex: Pressão controlada, manter Losartana 50mg e repetir exame de sangue em 3 meses..."
                    className="flex w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/25"
                  />
                </div>

                <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="next-return-date">
                      Data do próximo retorno (opcional)
                    </Label>
                    <Input
                      id="next-return-date"
                      type="date"
                      value={nextReturnDate}
                      onChange={(e) => setNextReturnDate(e.target.value)}
                    />
                  </div>

                  {nextReturnDate && (
                    <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={createReturnRecord}
                        onChange={(e) => setCreateReturnRecord(e.target.checked)}
                        className="h-5 w-5 rounded accent-[#0F766E]"
                      />
                      <span>
                        Já criar este retorno automaticamente na aba
                        &ldquo;Próximas&rdquo;
                      </span>
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCompletingItem(null)}
                    disabled={busyId === completingItem.id}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    variant="success"
                    disabled={busyId === completingItem.id}
                  >
                    {busyId === completingItem.id ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5" />
                    )}
                    <span>Salvar e concluir</span>
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão */}
      {confirmDeleteItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-consulta-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
        >
          <Card className="modal-max-h w-full max-w-md overflow-y-auto border-2 border-red-200 shadow-2xl">
            <CardContent className="space-y-5 p-6">
              <div className="space-y-2">
                <h2
                  id="delete-consulta-title"
                  className="text-2xl font-extrabold text-slate-900"
                >
                  Excluir este agendamento?
                </h2>
                <p className="text-base text-slate-700">
                  Tem certeza que deseja excluir{' '}
                  <strong>
                    {confirmDeleteItem.tipo}: {confirmDeleteItem.especialidade}
                  </strong>
                  ? Esta ação não pode ser desfeita.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmDeleteItem(null)}
                  disabled={busyId === confirmDeleteItem.id}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleConfirmDelete()}
                  disabled={busyId === confirmDeleteItem.id}
                >
                  {busyId === confirmDeleteItem.id ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Trash2 className="h-5 w-5" />
                  )}
                  <span>Sim, excluir</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
