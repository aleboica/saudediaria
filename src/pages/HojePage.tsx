import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  BellRing,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Moon,
  Pill,
  Plus,
  Stethoscope,
  Sun,
  Sunrise,
  Undo2,
  Volume2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAlarm } from '@/contexts/AlarmContext';
import {
  fetchUpcomingConsultas,
  formatTimeHHMM,
  getPeriodoDoDia,
  getSaudacaoPorHorario,
  parseScheduledDateTime,
  type DoseComMedicamento,
} from '@/lib/saudeService';
import type { Consulta } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const PERIODO_META = {
  manha: { label: 'Manhã', icon: Sunrise, color: 'text-amber-600' },
  tarde: { label: 'Tarde', icon: Sun, color: 'text-orange-600' },
  noite: { label: 'Noite', icon: Moon, color: 'text-indigo-600' },
} as const;

function formatConsultaDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function HojePage() {
  const { user, perfil } = useAuth();
  const {
    doses,
    loadingDoses,
    dosesError,
    busyDoseId,
    alarmEnabled,
    notificationPermission,
    refreshTodayDoses,
    confirmTaken,
    snooze10Minutes,
    undoTaken,
    enableAlarmAndNotifications,
    testAlarmSound,
    triggerTestAlarmModal,
  } = useAlarm();

  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [loadingConsultas, setLoadingConsultas] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadConsultas() {
      if (!user) return;
      try {
        setLoadingConsultas(true);
        const upcoming = await fetchUpcomingConsultas(3);
        if (active) setConsultas(upcoming);
      } catch (err) {
        console.error('Erro ao carregar próximas consultas:', err);
      } finally {
        if (active) setLoadingConsultas(false);
      }
    }

    void loadConsultas();
    return () => {
      active = false;
    };
  }, [user]);

  const firstName = useMemo(() => {
    const full = (perfil?.nome || user?.name || 'Usuário').trim();
    return full.split(/\s+/)[0] || full;
  }, [perfil?.nome, user?.name]);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date()),
    []
  );

  const greeting = getSaudacaoPorHorario();

  const totalDoses = doses.length;
  const takenDoses = doses.filter((d) => d.dose.status === 'tomado').length;
  const progressPercent =
    totalDoses > 0 ? Math.round((takenDoses / totalDoses) * 100) : 0;

  const groupedDoses = useMemo(() => {
    const groups: Record<'manha' | 'tarde' | 'noite', DoseComMedicamento[]> = {
      manha: [],
      tarde: [],
      noite: [],
    };
    for (const item of doses) {
      const period = getPeriodoDoDia(item.dose.horario_previsto);
      groups[period].push(item);
    }
    return groups;
  }, [doses]);

  const showEnableAlarmBanner =
    !alarmEnabled || notificationPermission === 'default';

  return (
    <div className="space-y-6">
      {/* Greeting & Date */}
      <section className="space-y-1">
        <p className="text-base font-semibold capitalize text-[#0F766E]">
          {todayFormatted}
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          {greeting}, {firstName}!
        </h1>
      </section>

      {/* Big Quick Shortcuts */}
      <section
        aria-label="Atalhos rápidos"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <Link to="/receitas" className="block">
          <Button
            type="button"
            variant="default"
            size="lg"
            className="h-full min-h-[64px] w-full justify-start gap-3.5 rounded-2xl px-5 text-left text-base sm:text-lg"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <Camera className="h-6 w-6" />
            </div>
            <span className="leading-snug">
              Tirar Foto de Receita ou Pedido
            </span>
          </Button>
        </Link>

        <Link to="/modo-medico" className="block">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-full min-h-[64px] w-full justify-start gap-3.5 rounded-2xl border-2 border-[#0F766E] bg-white px-5 text-left text-base text-[#0F766E] hover:bg-teal-50 sm:text-lg"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50">
              <Stethoscope className="h-6 w-6 text-[#0F766E]" />
            </div>
            <span className="leading-snug">
              Vou ao Médico (Ver Resumo)
            </span>
          </Button>
        </Link>
      </section>

      {/* Alarm Sound & Notifications Banner */}
      <Card className="border-2 border-teal-200 bg-teal-50/70">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0F766E] text-white">
              <BellRing className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900">
                {showEnableAlarmBanner
                  ? 'Ative o som e os avisos de alarme'
                  : 'Alarme de remédios pronto para tocar'}
              </h2>
              <p className="text-sm text-slate-700">
                {showEnableAlarmBanner
                  ? 'Toque no botão ao lado para permitir que o celular avise na hora exata de cada remédio.'
                  : 'Quando chegar o horário, o alarme toca automaticamente com opção de "Já tomei" ou "Ainda não (Adiar 10 min)".'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {showEnableAlarmBanner && (
              <Button
                type="button"
                size="sm"
                onClick={() => void enableAlarmAndNotifications()}
              >
                <Bell className="h-5 w-5" />
                <span>Ativar som e avisos</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void testAlarmSound()}
            >
              <Volume2 className="h-5 w-5" />
              <span>Testar som</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void triggerTestAlarmModal()}
            >
              <BellRing className="h-5 w-5" />
              <span>Testar tela do alarme</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Main Section: Today's Medications */}
      <section aria-labelledby="remedios-hoje-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="remedios-hoje-heading"
              className="text-2xl font-extrabold text-slate-900"
            >
              Meus Remédios de Hoje
            </h2>
            {totalDoses > 0 && (
              <p className="mt-0.5 text-base font-semibold text-slate-600">
                {takenDoses} de {totalDoses}{' '}
                {totalDoses === 1 ? 'remédio tomado' : 'remédios tomados'} hoje
              </p>
            )}
          </div>

          <Link to="/remedios">
            <Button type="button" variant="outline" size="sm">
              <Plus className="h-5 w-5" />
              <span>Gerenciar remédios</span>
            </Button>
          </Link>
        </div>

        {/* Green Progress Bar */}
        {totalDoses > 0 && (
          <div className="rounded-2xl border-2 border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between text-sm font-bold">
              <span className="text-slate-700">Progresso do dia</span>
              <span className="text-[#16A34A]">{progressPercent}%</span>
            </div>
            <div
              className="h-4 w-full overflow-hidden rounded-full bg-slate-200"
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-[#16A34A] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Loading / Error / Empty / List */}
        {loadingDoses ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-3 p-8 text-base font-semibold text-slate-600">
              <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
              <span>Carregando seus remédios de hoje...</span>
            </CardContent>
          </Card>
        ) : dosesError ? (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="flex flex-col gap-3 p-6 text-[#DC2626] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
                <p className="text-base font-semibold">{dosesError}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshTodayDoses()}
              >
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : totalDoses === 0 ? (
          <Card className="border-dashed border-slate-300">
            <CardContent className="flex flex-col items-center space-y-4 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                <Pill className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-slate-900">
                  Nenhum remédio programado para hoje
                </h3>
                <p className="max-w-md text-base text-slate-600">
                  Cadastre seus remédios na aba <strong>Remédios</strong> para
                  acompanhar os horários aqui e receber alarmes na hora certa.
                </p>
              </div>
              <Link to="/remedios">
                <Button type="button" size="default">
                  <Plus className="h-5 w-5" />
                  <span>Ir para Remédios</span>
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {(['manha', 'tarde', 'noite'] as const).map((periodKey) => {
              const items = groupedDoses[periodKey];
              if (items.length === 0) return null;
              const meta = PERIODO_META[periodKey];
              const PeriodIcon = meta.icon;

              return (
                <div key={periodKey} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <PeriodIcon className={cn('h-6 w-6', meta.color)} />
                    <h3 className="text-lg font-extrabold text-slate-800">
                      {meta.label}
                    </h3>
                  </div>

                  <div className="space-y-3">
                    {items.map((item) => {
                      const { dose, medicamento } = item;
                      const isTaken = dose.status === 'tomado';
                      const isSnoozed = dose.status === 'adiado';
                      const isBusy = busyDoseId === dose.id;
                      const scheduledMs = parseScheduledDateTime(
                        dose.data_dose,
                        dose.horario_previsto
                      ).getTime();
                      const isBeforeScheduled = nowMs < scheduledMs;
                      const isDueOrLate = !isTaken && nowMs >= scheduledMs;

                      return (
                        <Card
                          key={dose.id}
                          className={cn(
                            'overflow-hidden border-2 transition-all',
                            isTaken && 'border-emerald-200 bg-emerald-50/40',
                            isSnoozed && 'border-amber-300 bg-amber-50/50',
                            !isTaken &&
                              !isSnoozed &&
                              isDueOrLate &&
                              'border-[#0F766E] bg-white shadow-md'
                          )}
                          style={{
                            borderLeftWidth: '8px',
                            borderLeftColor:
                              medicamento.cor_etiqueta || '#0F766E',
                          }}
                        >
                          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1 text-lg font-extrabold text-white">
                                  <Clock className="h-4 w-4" />
                                  {dose.horario_previsto}
                                </span>

                                {isTaken && (
                                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-1 text-sm font-bold text-[#16A34A]">
                                    <CheckCircle2 className="h-4 w-4" />
                                    Tomado
                                    {dose.tomado_em
                                      ? ` às ${formatTimeHHMM(dose.tomado_em)}`
                                      : ''}
                                  </span>
                                )}

                                {isTaken && dose.tomado_antes && (
                                  <span className="inline-flex items-center rounded-xl bg-teal-100 px-3 py-1 text-xs font-bold text-[#0F766E]">
                                    Tomado antes do horário
                                  </span>
                                )}

                                {isSnoozed && dose.adiado_ate && (
                                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-1 text-sm font-bold text-[#B45309]">
                                    <BellRing className="h-4 w-4" />
                                    Adiado — tocará às{' '}
                                    {formatTimeHHMM(dose.adiado_ate)}
                                  </span>
                                )}

                                {!isTaken && !isSnoozed && (
                                  <span
                                    className={cn(
                                      'inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-sm font-bold',
                                      isDueOrLate
                                        ? 'bg-teal-100 text-[#0F766E]'
                                        : 'bg-slate-100 text-slate-700'
                                    )}
                                  >
                                    <Clock className="h-4 w-4" />
                                    {isDueOrLate
                                      ? 'Horário chegou'
                                      : 'Aguardando horário'}
                                  </span>
                                )}
                              </div>

                              <div>
                                <p
                                  className={cn(
                                    'text-xl font-extrabold text-slate-900',
                                    isTaken && 'line-through decoration-2 text-slate-600'
                                  )}
                                >
                                  {medicamento.nome}
                                </p>
                                {(medicamento.dosagem || medicamento.forma) && (
                                  <p className="text-base font-semibold text-slate-700">
                                    {[medicamento.dosagem, medicamento.forma]
                                      .filter(Boolean)
                                      .join(' • ')}
                                  </p>
                                )}
                              </div>

                              {medicamento.instrucoes && (
                                <p className="text-sm font-medium text-slate-600">
                                  {medicamento.instrucoes}
                                </p>
                              )}
                            </div>

                            {/* Actions */}
                            <div className="flex flex-wrap items-center gap-2.5 sm:flex-col sm:items-stretch sm:min-w-[190px]">
                              {!isTaken ? (
                                <>
                                  <Button
                                    type="button"
                                    variant="success"
                                    size="default"
                                    disabled={isBusy}
                                    onClick={() => void confirmTaken(item)}
                                    className="flex-1 sm:w-full"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="h-5 w-5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="h-5 w-5" />
                                    )}
                                    <span>Já tomei</span>
                                  </Button>

                                  {isBeforeScheduled ? (
                                    <p className="w-full text-center text-xs font-medium text-slate-500">
                                      Tomou antes? Toque acima para cancelar o
                                      alarme.
                                    </p>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="warning"
                                      size="sm"
                                      disabled={isBusy}
                                      onClick={() => void snooze10Minutes(item)}
                                      className="flex-1 sm:w-full"
                                    >
                                      <Clock className="h-4 w-4" />
                                      <span>Adiar 10 min</span>
                                    </Button>
                                  )}
                                </>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => void undoTaken(dose.id)}
                                  className="sm:w-full"
                                >
                                  <Undo2 className="h-4 w-4" />
                                  <span>Desfazer</span>
                                </Button>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Secondary Section: Upcoming Appointments & Exams */}
      <section aria-labelledby="proximas-consultas-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="proximas-consultas-heading"
            className="text-2xl font-extrabold text-slate-900"
          >
            Próximas Consultas e Exames
          </h2>
          <Link to="/consultas">
            <Button type="button" variant="outline" size="sm">
              <CalendarDays className="h-5 w-5" />
              <span>Ver todas</span>
            </Button>
          </Link>
        </div>

        {loadingConsultas ? (
          <Card>
            <CardContent className="flex items-center gap-3 p-6 text-base text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin text-[#0F766E]" />
              <span>Carregando agenda de consultas...</span>
            </CardContent>
          </Card>
        ) : consultas.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <CalendarDays className="h-6 w-6" />
                </div>
                <p className="text-base font-medium text-slate-700">
                  Nenhuma consulta ou exame agendado nos próximos dias
                </p>
              </div>
              <Link to="/consultas">
                <Button type="button" size="sm">
                  <Plus className="h-5 w-5" />
                  <span>Agendar consulta</span>
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {consultas.map((consulta) => (
              <Card key={consulta.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <span className="inline-flex w-fit rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-[#0F766E]">
                    {consulta.tipo}
                  </span>
                  <CardTitle className="mt-2 text-lg">
                    {consulta.especialidade}
                  </CardTitle>
                  {consulta.nome_medico && (
                    <p className="text-sm font-semibold text-slate-600">
                      {consulta.nome_medico}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-slate-700">
                  <p className="flex items-center gap-2 font-bold text-slate-900 capitalize">
                    <CalendarDays className="h-4 w-4 shrink-0 text-[#0F766E]" />
                    <span>{formatConsultaDateTime(consulta.data_hora)}</span>
                  </p>
                  {consulta.local_clinica && (
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <span>{consulta.local_clinica}</span>
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
