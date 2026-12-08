import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  formatTimeHHMM,
  getLocalDateString,
  markDoseTaken,
  parseScheduledDateTime,
  snoozeDose10Min,
  syncAndFetchTodayDoses,
  undoDoseTaken,
  type DoseComMedicamento,
} from '@/lib/saudeService';
import {
  getNotificationPermissionStatus,
  playSingleAlarmChime,
  requestAlarmPermissions,
  sendBrowserMedicationNotification,
  startRepeatingAlarmSound,
  stopAlarmSound,
  unlockAlarmAudio,
} from '@/lib/alarmSound';

export interface FeedbackBanner {
  id: number;
  type: 'success' | 'warning' | 'info';
  message: string;
  undoDoseId?: string;
}

interface AlarmContextValue {
  doses: DoseComMedicamento[];
  loadingDoses: boolean;
  dosesError: string | null;
  activeAlarm: DoseComMedicamento | null;
  isTestAlarm: boolean;
  busyDoseId: string | null;
  alarmEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  feedback: FeedbackBanner | null;
  dismissFeedback: () => void;
  refreshTodayDoses: () => Promise<void>;
  confirmTaken: (item: DoseComMedicamento) => Promise<void>;
  snooze10Minutes: (item: DoseComMedicamento) => Promise<void>;
  undoTaken: (doseId: string) => Promise<void>;
  enableAlarmAndNotifications: () => Promise<void>;
  testAlarmSound: () => Promise<void>;
  triggerTestAlarmModal: () => Promise<void>;
}

const AlarmContext = createContext<AlarmContextValue | undefined>(undefined);

const ALARM_ENABLED_KEY = 'saudediaria_alarm_audio_enabled';

function getDueDose(doses: DoseComMedicamento[], nowMs: number): DoseComMedicamento | null {
  for (const item of doses) {
    const { dose } = item;
    if (dose.status === 'pendente') {
      const scheduled = parseScheduledDateTime(dose.data_dose, dose.horario_previsto);
      if (nowMs >= scheduled.getTime()) {
        return item;
      }
    } else if (dose.status === 'adiado' && dose.adiado_ate) {
      const snoozeTime = new Date(dose.adiado_ate).getTime();
      if (!Number.isNaN(snoozeTime) && nowMs >= snoozeTime) {
        return item;
      }
    }
  }
  return null;
}

export function AlarmProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();

  const [doses, setDoses] = useState<DoseComMedicamento[]>([]);
  const [loadingDoses, setLoadingDoses] = useState(true);
  const [dosesError, setDosesError] = useState<string | null>(null);
  const [activeAlarm, setActiveAlarm] = useState<DoseComMedicamento | null>(null);
  const [isTestAlarm, setIsTestAlarm] = useState(false);
  const [busyDoseId, setBusyDoseId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getNotificationPermissionStatus);
  const [alarmEnabled, setAlarmEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ALARM_ENABLED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const lastDateRef = useRef<string>(getLocalDateString());
  const notifiedKeyRef = useRef<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const showFeedback = useCallback(
    (
      type: FeedbackBanner['type'],
      message: string,
      undoDoseId?: string,
      durationMs = 8000
    ) => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      setFeedback({ id: Date.now(), type, message, undoDoseId });
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedback(null);
      }, durationMs);
    },
    []
  );

  const dismissFeedback = useCallback(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedback(null);
  }, []);

  const refreshTodayDoses = useCallback(async () => {
    if (!user) {
      setDoses([]);
      setLoadingDoses(false);
      return;
    }

    try {
      setDosesError(null);
      const loaded = await syncAndFetchTodayDoses(user.id);
      setDoses(loaded);
      lastDateRef.current = getLocalDateString();
    } catch (err) {
      setDosesError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os remédios de hoje.'
      );
    } finally {
      setLoadingDoses(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      stopAlarmSound();
      setActiveAlarm(null);
      setDoses([]);
      setLoadingDoses(false);
      return;
    }

    setLoadingDoses(true);
    void refreshTodayDoses();
  }, [user, refreshTodayDoses]);

  // Unlock audio quietly on first user interaction across all browsers (iOS Safari, Firefox, Chrome, Edge)
  useEffect(() => {
    const handleFirstInteraction = () => {
      void unlockAlarmAudio();
    };
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'touchstart',
      'mousedown',
      'keydown',
    ];
    for (const evt of events) {
      window.addEventListener(evt, handleFirstInteraction, { once: true });
    }
    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, handleFirstInteraction);
      }
    };
  }, []);

  // Continuous alarm monitor (every 5 seconds) + midnight rollover sync
  useEffect(() => {
    if (!user) return;

    const checkAlarms = () => {
      const currentDate = getLocalDateString();
      if (currentDate !== lastDateRef.current) {
        void refreshTodayDoses();
        return;
      }

      if (isTestAlarm) return;

      const due = getDueDose(doses, Date.now());
      if (due) {
        const ringKey = `${due.dose.id}_${due.dose.status}_${due.dose.adiado_ate ?? due.dose.horario_previsto}`;
        setActiveAlarm((prev) => {
          if (prev?.dose.id === due.dose.id && prev.dose.adiado_ate === due.dose.adiado_ate) {
            return prev;
          }
          return due;
        });

        if (notifiedKeyRef.current !== ringKey) {
          notifiedKeyRef.current = ringKey;
          startRepeatingAlarmSound();
          sendBrowserMedicationNotification(
            due.medicamento.nome,
            due.medicamento.dosagem,
            due.medicamento.instrucoes
          );
        }
      } else if (!isTestAlarm) {
        setActiveAlarm((prev) => {
          if (prev) {
            stopAlarmSound();
            notifiedKeyRef.current = null;
          }
          return null;
        });
      }
    };

    checkAlarms();
    const interval = window.setInterval(checkAlarms, 5000);
    return () => {
      window.clearInterval(interval);
    };
  }, [user, doses, isTestAlarm, refreshTodayDoses]);

  useEffect(() => {
    return () => {
      stopAlarmSound();
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const confirmTaken = useCallback(
    async (item: DoseComMedicamento) => {
      if (isTestAlarm && item.dose.id === 'test-alarm-dose') {
        stopAlarmSound();
        setActiveAlarm(null);
        setIsTestAlarm(false);
        showFeedback(
          'success',
          'Teste concluído! É assim que o alarme encerra quando você toca em "Já tomei".'
        );
        return;
      }

      setBusyDoseId(item.dose.id);
      try {
        const updated = await markDoseTaken(item.dose);
        setDoses((prev) =>
          prev.map((d) =>
            d.dose.id === updated.id ? { ...d, dose: updated } : d
          )
        );

        if (activeAlarm?.dose.id === updated.id) {
          stopAlarmSound();
          setActiveAlarm(null);
          notifiedKeyRef.current = null;
        }

        const msg = updated.tomado_antes
          ? `Ótimo! ${item.medicamento.nome} registrado antes do horário. O alarme das ${item.dose.horario_previsto} foi cancelado.`
          : `Ótimo! ${item.medicamento.nome} registrado como tomado às ${formatTimeHHMM(updated.tomado_em ?? new Date())}.`;

        showFeedback('success', msg, updated.id, 10000);
      } catch (err) {
        showFeedback(
          'warning',
          err instanceof Error
            ? err.message
            : 'Não foi possível registrar que você tomou o remédio.'
        );
      } finally {
        setBusyDoseId(null);
      }
    },
    [activeAlarm, isTestAlarm, showFeedback]
  );

  const snooze10Minutes = useCallback(
    async (item: DoseComMedicamento) => {
      if (isTestAlarm && item.dose.id === 'test-alarm-dose') {
        stopAlarmSound();
        setActiveAlarm(null);
        setIsTestAlarm(false);
        const nextTime = formatTimeHHMM(new Date(Date.now() + 10 * 60 * 1000));
        showFeedback(
          'warning',
          `Teste de adiamento! Em um remédio real, o alarme tocaria novamente às ${nextTime} (em 10 minutos).`
        );
        return;
      }

      setBusyDoseId(item.dose.id);
      try {
        const updated = await snoozeDose10Min(item.dose);
        stopAlarmSound();
        setActiveAlarm(null);
        notifiedKeyRef.current = null;

        setDoses((prev) =>
          prev.map((d) =>
            d.dose.id === updated.id ? { ...d, dose: updated } : d
          )
        );

        const nextTime = formatTimeHHMM(
          updated.adiado_ate ?? new Date(Date.now() + 10 * 60 * 1000)
        );
        showFeedback(
          'warning',
          `Tudo bem! Vou tocar o alarme de ${item.medicamento.nome} novamente às ${nextTime} (em 10 minutos).`,
          undefined,
          10000
        );
      } catch (err) {
        showFeedback(
          'warning',
          err instanceof Error
            ? err.message
            : 'Não foi possível adiar o alarme.'
        );
      } finally {
        setBusyDoseId(null);
      }
    },
    [isTestAlarm, showFeedback]
  );

  const undoTaken = useCallback(
    async (doseId: string) => {
      const target = doses.find((d) => d.dose.id === doseId);
      if (!target) return;

      setBusyDoseId(doseId);
      try {
        const updated = await undoDoseTaken(target.dose);
        setDoses((prev) =>
          prev.map((d) =>
            d.dose.id === updated.id ? { ...d, dose: updated } : d
          )
        );
        showFeedback(
          'info',
          `Registro de ${target.medicamento.nome} desfeito. A dose voltou para pendente.`
        );
      } catch (err) {
        showFeedback(
          'warning',
          err instanceof Error ? err.message : 'Não foi possível desfazer.'
        );
      } finally {
        setBusyDoseId(null);
      }
    },
    [doses, showFeedback]
  );

  const enableAlarmAndNotifications = useCallback(async () => {
    const permission = await requestAlarmPermissions();
    setNotificationPermission(permission);
    setAlarmEnabled(true);
    try {
      localStorage.setItem(ALARM_ENABLED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    playSingleAlarmChime();
    showFeedback(
      'success',
      permission === 'granted'
        ? 'Som e avisos de alarme ativados com sucesso!'
        : 'Som do alarme ativado neste aparelho! (Você pode liberar notificações do navegador quando quiser.)'
    );
  }, [showFeedback]);

  const testAlarmSound = useCallback(async () => {
    await unlockAlarmAudio();
    playSingleAlarmChime();
    setAlarmEnabled(true);
    try {
      localStorage.setItem(ALARM_ENABLED_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const triggerTestAlarmModal = useCallback(async () => {
    await unlockAlarmAudio();
    const nowTime = formatTimeHHMM(new Date());
    const todayStr = getLocalDateString();

    const simulated: DoseComMedicamento = {
      dose: {
        id: 'test-alarm-dose',
        user_id: user?.id ?? 'test',
        medicamento_id: 'test-med',
        data_dose: todayStr,
        horario_previsto: nowTime,
        status: 'pendente',
        tomado_em: null,
        tomado_antes: false,
        adiado_ate: null,
        vezes_adiado: 0,
        observacao: null,
        created_at: new Date().toISOString(),
      },
      medicamento: {
        id: 'test-med',
        user_id: user?.id ?? 'test',
        nome: 'Remédio de Exemplo (Teste)',
        dosagem: '1 comprimido · 50mg',
        forma: 'Comprimido',
        horarios: [nowTime],
        frequencia: 'diario',
        dias_semana: null,
        uso_continuo: true,
        data_inicio: todayStr,
        data_fim: null,
        instrucoes: 'Tomar com um copo de água após a refeição',
        motivo: 'Demonstração do alarme',
        medico_prescritor: null,
        cor_etiqueta: '#0F766E',
        ativo: true,
        created_at: new Date().toISOString(),
      },
    };

    setIsTestAlarm(true);
    setActiveAlarm(simulated);
    startRepeatingAlarmSound();
  }, [user]);

  return (
    <AlarmContext.Provider
      value={{
        doses,
        loadingDoses,
        dosesError,
        activeAlarm,
        isTestAlarm,
        busyDoseId,
        alarmEnabled,
        notificationPermission,
        feedback,
        dismissFeedback,
        refreshTodayDoses,
        confirmTaken,
        snooze10Minutes,
        undoTaken,
        enableAlarmAndNotifications,
        testAlarmSound,
        triggerTestAlarmModal,
      }}
    >
      {children}
    </AlarmContext.Provider>
  );
}

export function useAlarm() {
  const ctx = useContext(AlarmContext);
  if (!ctx) {
    throw new Error('useAlarm deve ser usado dentro de AlarmProvider.');
  }
  return ctx;
}
