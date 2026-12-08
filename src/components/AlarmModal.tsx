import { BellRing, CheckCircle2, Clock, Loader2, Pill } from 'lucide-react';
import { useAlarm } from '@/contexts/AlarmContext';
import { Button } from '@/components/ui/button';

export function AlarmModal() {
  const {
    activeAlarm,
    isTestAlarm,
    busyDoseId,
    confirmTaken,
    snooze10Minutes,
  } = useAlarm();

  if (!activeAlarm) return null;

  const { dose, medicamento } = activeAlarm;
  const isBusy = busyDoseId === dose.id;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-modal-title"
      aria-describedby="alarm-modal-desc"
      className="backdrop-blur-compat fixed inset-0 z-50 flex items-center justify-center bg-slate-900/85 p-3 sm:p-4"
    >
      <div className="modal-max-h w-full max-w-lg overflow-y-auto rounded-3xl border-4 border-[#0F766E] bg-white shadow-2xl">
        {/* Top Banner */}
        <div className="flex flex-col items-center gap-2.5 bg-[#0F766E] px-5 py-5 text-center text-white sm:gap-3 sm:px-6 sm:py-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20 ring-8 ring-white/15 sm:h-20 sm:w-20">
            <BellRing className="h-9 w-9 animate-bounce text-white sm:h-11 sm:w-11" />
          </div>
          <div>
            {isTestAlarm && (
              <span className="mb-1 inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                Simulação de Alarme
              </span>
            )}
            <h2
              id="alarm-modal-title"
              className="text-2xl font-extrabold tracking-tight sm:text-3xl"
            >
              Hora do seu remédio!
            </h2>
            <p className="mt-1 text-base font-semibold text-teal-100 sm:text-lg">
              Horário previsto: {dose.horario_previsto}
            </p>
          </div>
        </div>

        {/* Medication Info */}
        <div id="alarm-modal-desc" className="space-y-4 p-4 sm:space-y-5 sm:p-6">
          <div
            className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-5"
            style={{
              borderLeftWidth: '10px',
              borderLeftColor: medicamento.cor_etiqueta || '#0F766E',
            }}
          >
            <div className="flex items-start gap-3">
              <Pill className="mt-1 h-7 w-7 shrink-0 text-[#0F766E]" />
              <div className="space-y-1">
                <p className="text-2xl font-extrabold leading-tight text-slate-900">
                  {medicamento.nome}
                </p>
                {(medicamento.dosagem || medicamento.forma) && (
                  <p className="text-lg font-semibold text-slate-700">
                    {[medicamento.dosagem, medicamento.forma]
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                )}
              </div>
            </div>

            {medicamento.instrucoes && (
              <p className="mt-4 rounded-xl bg-teal-50 px-4 py-3 text-base font-semibold text-teal-900">
                Como tomar: {medicamento.instrucoes}
              </p>
            )}

            {dose.vezes_adiado > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm font-bold text-[#B45309]">
                Lembrete adiado anteriormente ({dose.vezes_adiado}×)
              </p>
            )}
          </div>

          {/* Giant Accessible Action Buttons */}
          <div className="grid gap-4">
            <Button
              type="button"
              variant="success"
              size="lg"
              disabled={isBusy}
              onClick={() => void confirmTaken(activeAlarm)}
              className="min-h-[64px] w-full whitespace-normal text-center text-lg font-extrabold shadow-md sm:min-h-[68px] sm:text-xl"
            >
              {isBusy ? (
                <Loader2 className="h-7 w-7 shrink-0 animate-spin" />
              ) : (
                <CheckCircle2 className="h-7 w-7 shrink-0" />
              )}
              <span>Já tomei</span>
            </Button>

            <Button
              type="button"
              variant="warning"
              size="lg"
              disabled={isBusy}
              onClick={() => void snooze10Minutes(activeAlarm)}
              className="min-h-[64px] w-full whitespace-normal text-center text-lg font-extrabold shadow-md sm:min-h-[68px] sm:text-xl"
            >
              {isBusy ? (
                <Loader2 className="h-7 w-7 shrink-0 animate-spin" />
              ) : (
                <Clock className="h-7 w-7 shrink-0" />
              )}
              <span>Ainda não (Adiar 10 minutos)</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
