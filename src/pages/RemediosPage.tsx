import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  HeartHandshake,
  Loader2,
  PauseCircle,
  Pill,
  PlayCircle,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAlarm } from '@/contexts/AlarmContext';
import {
  deleteMedicamento,
  fetchAllMedicamentos,
  updateMedicamento,
} from '@/lib/medicamentosService';
import type { Medicamento } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const WEEKDAY_LABELS: Record<string, string> = {
  dom: 'Dom',
  seg: 'Seg',
  ter: 'Ter',
  qua: 'Qua',
  qui: 'Qui',
  sex: 'Sex',
  sab: 'Sáb',
};

function formatDateBR(dateStr: string | null): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function formatFrequencia(med: Medicamento): string {
  if (med.frequencia === 'diario') return 'Todos os dias';
  if (med.frequencia === 'dias_alternados') return 'Dias alternados';
  if (med.frequencia === 'se_necessario') return 'Somente se necessário';
  if (med.frequencia === 'dias_especificos') {
    const days = (med.dias_semana ?? [])
      .map((d) => WEEKDAY_LABELS[d] ?? d)
      .join(', ');
    return days ? `Dias: ${days}` : 'Dias específicos';
  }
  return 'Todos os dias';
}

export function RemediosPage() {
  const { user } = useAuth();
  const { refreshTodayDoses } = useAlarm();
  const location = useLocation();
  const navigate = useNavigate();

  const [medicamentos, setMedicamentos] = useState<Medicamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'ativos' | 'pausados'>('ativos');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteMed, setConfirmDeleteMed] = useState<Medicamento | null>(
    null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(() => {
    const state = location.state as { successMessage?: string } | null;
    return state?.successMessage ?? null;
  });

  // Clear router state after reading once so refresh doesn't re-show stale banner
  useEffect(() => {
    const state = location.state as { successMessage?: string } | null;
    if (state?.successMessage) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const loadMedicamentos = useCallback(async () => {
    try {
      setError(null);
      const rows = await fetchAllMedicamentos();
      setMedicamentos(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar seus remédios.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMedicamentos();
  }, [loadMedicamentos]);

  const ativosCount = useMemo(
    () => medicamentos.filter((m) => m.ativo).length,
    [medicamentos]
  );
  const pausadosCount = useMemo(
    () => medicamentos.filter((m) => !m.ativo).length,
    [medicamentos]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return medicamentos.filter((med) => {
      const matchesTab = activeTab === 'ativos' ? med.ativo : !med.ativo;
      if (!matchesTab) return false;
      if (!term) return true;
      const haystack = [
        med.nome,
        med.motivo,
        med.dosagem,
        med.medico_prescritor,
        med.instrucoes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [medicamentos, activeTab, search]);

  async function handleToggleAtivo(med: Medicamento) {
    if (!user) return;
    setBusyId(med.id);
    setError(null);
    try {
      const updated = await updateMedicamento(user.id, med.id, {
        ativo: !med.ativo,
      });
      setMedicamentos((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      await refreshTodayDoses();
      setSuccessMsg(
        updated.ativo
          ? `${updated.nome} foi reativado e voltou para a sua rotina de hoje.`
          : `${updated.nome} foi pausado. Os alarmes dele foram suspensos.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o status do remédio.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteMed) return;
    setBusyId(confirmDeleteMed.id);
    setError(null);
    try {
      await deleteMedicamento(confirmDeleteMed.id);
      setMedicamentos((prev) =>
        prev.filter((item) => item.id !== confirmDeleteMed.id)
      );
      setSuccessMsg(`${confirmDeleteMed.nome} foi excluído da sua lista.`);
      setConfirmDeleteMed(null);
      await refreshTodayDoses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir este remédio.'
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
            Meus Remédios
          </h1>
          <p className="mt-1 text-base text-slate-600">
            Organize todos os medicamentos que você está tomando e seus horários.
          </p>
        </div>

        <Link to="/remedios/novo" className="shrink-0">
          <Button type="button" size="lg" className="w-full sm:w-auto">
            <Plus className="h-6 w-6" />
            <span>Adicionar Remédio</span>
          </Button>
        </Link>
      </div>

      {/* Success / Error Alerts */}
      {successMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#16A34A]" />
            <p className="text-base font-semibold">{successMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Fechar mensagem"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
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

      {/* Tabs + Search */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Filtro de remédios"
          className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-slate-200 bg-white p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ativos'}
            onClick={() => setActiveTab('ativos')}
            className={cn(
              'min-h-[50px] rounded-xl px-2.5 py-2.5 text-sm font-bold leading-snug transition-colors cursor-pointer sm:px-4 sm:text-base',
              activeTab === 'ativos'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            )}
          >
            Em uso agora ({ativosCount})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pausados'}
            onClick={() => setActiveTab('pausados')}
            className={cn(
              'min-h-[50px] rounded-xl px-2.5 py-2.5 text-sm font-bold leading-snug transition-colors cursor-pointer sm:px-4 sm:text-base',
              activeTab === 'pausados'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            )}
          >
            Pausados / Finalizados ({pausadosCount})
          </button>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome do remédio ou para que serve (ex: pressão, diabetes)..."
            aria-label="Buscar remédios"
            className="pl-12"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-semibold text-slate-600">
            <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
            <span>Carregando seus remédios...</span>
          </CardContent>
        </Card>
      ) : medicamentos.length === 0 ? (
        <Card className="border-dashed border-slate-300">
          <CardContent className="flex flex-col items-center space-y-5 p-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
              <Pill className="h-9 w-9" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">
                Nenhum remédio cadastrado ainda
              </h2>
              <p className="max-w-md text-base text-slate-600">
                Nenhum remédio cadastrado ainda. Toque em &ldquo;Adicionar
                Remédio&rdquo; para começar.
              </p>
            </div>
            <Link to="/remedios/novo">
              <Button type="button" size="lg">
                <Plus className="h-6 w-6" />
                <span>Adicionar Remédio</span>
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-base font-medium text-slate-600">
            {search.trim()
              ? `Nenhum remédio encontrado para "${search}".`
              : activeTab === 'ativos'
                ? 'Você não tem remédios em uso nesta aba no momento.'
                : 'Nenhum remédio pausado ou finalizado.'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((med) => {
            const isBusy = busyId === med.id;
            const sortedTimes = [...(med.horarios ?? [])].sort();

            return (
              <Card
                key={med.id}
                className={cn(
                  'overflow-hidden border-2',
                  !med.ativo && 'bg-slate-50/80 opacity-90'
                )}
                style={{
                  borderLeftWidth: '10px',
                  borderLeftColor: med.cor_etiqueta || '#0F766E',
                }}
              >
                <CardContent className="space-y-4 p-5">
                  {/* Top Info Row */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-2xl font-extrabold text-slate-900">
                          {med.nome}
                        </h2>
                        {med.dosagem && (
                          <span className="rounded-xl bg-slate-100 px-3 py-1 text-base font-bold text-slate-800">
                            {med.dosagem}
                          </span>
                        )}
                        {med.forma && (
                          <span className="rounded-xl bg-teal-50 px-3 py-1 text-sm font-bold text-[#0F766E]">
                            {med.forma}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-sm font-bold">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                          <CalendarClock className="h-4 w-4 text-[#0F766E]" />
                          {formatFrequencia(med)}
                        </span>

                        {med.uso_continuo ? (
                          <span className="inline-flex items-center rounded-lg bg-emerald-50 px-2.5 py-1 text-[#16A34A]">
                            Uso contínuo
                          </span>
                        ) : med.data_fim ? (
                          <span className="inline-flex items-center rounded-lg bg-amber-50 px-2.5 py-1 text-[#B45309]">
                            Até {formatDateBR(med.data_fim)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-lg bg-amber-50 px-2.5 py-1 text-[#B45309]">
                            Tratamento temporário
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Scheduled Times */}
                  {sortedTimes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-600">
                        Horários:
                      </span>
                      {sortedTimes.map((time) => (
                        <span
                          key={time}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-base font-extrabold text-white"
                        >
                          <Clock className="h-4 w-4" />
                          {time}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Extra Details */}
                  {(med.instrucoes || med.motivo || med.medico_prescritor) && (
                    <div className="grid gap-2 rounded-2xl bg-slate-50 p-4 text-base text-slate-700">
                      {med.instrucoes && (
                        <p>
                          <strong className="text-slate-900">Como tomar:</strong>{' '}
                          {med.instrucoes}
                        </p>
                      )}
                      {med.motivo && (
                        <p className="flex items-start gap-2">
                          <HeartHandshake className="mt-1 h-5 w-5 shrink-0 text-[#0F766E]" />
                          <span>
                            <strong className="text-slate-900">
                              Para que serve:
                            </strong>{' '}
                            {med.motivo}
                          </span>
                        </p>
                      )}
                      {med.medico_prescritor && (
                        <p className="flex items-start gap-2">
                          <Stethoscope className="mt-1 h-5 w-5 shrink-0 text-[#0F766E]" />
                          <span>
                            <strong className="text-slate-900">Médico:</strong>{' '}
                            {med.medico_prescritor}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
                    <Link to={`/remedios/${med.id}/editar`}>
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
                      onClick={() => void handleToggleAtivo(med)}
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : med.ativo ? (
                        <PauseCircle className="h-4 w-4 text-[#D97706]" />
                      ) : (
                        <PlayCircle className="h-4 w-4 text-[#16A34A]" />
                      )}
                      <span>{med.ativo ? 'Pausar' : 'Reativar'}</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteMed(med)}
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

      {/* Delete Confirmation Modal */}
      {confirmDeleteMed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-med-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
        >
          <Card className="modal-max-h w-full max-w-md overflow-y-auto border-2 border-red-200 shadow-2xl">
            <CardContent className="space-y-5 p-6">
              <div className="space-y-2">
                <h2
                  id="delete-med-title"
                  className="text-2xl font-extrabold text-slate-900"
                >
                  Tem certeza que deseja excluir este remédio?
                </h2>
                <p className="text-base text-slate-700">
                  O remédio <strong>{confirmDeleteMed.nome}</strong> e seu
                  histórico de doses serão removidos permanentemente. Se quiser
                  apenas interromper o uso sem apagar o histórico, escolha{' '}
                  <strong>Pausar</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmDeleteMed(null)}
                  disabled={busyId === confirmDeleteMed.id}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleConfirmDelete()}
                  disabled={busyId === confirmDeleteMed.id}
                >
                  {busyId === confirmDeleteMed.id ? (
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
