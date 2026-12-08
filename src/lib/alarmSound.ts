// Web Audio API gentle but clearly audible repeating chime for medication alarms

let audioCtx: AudioContext | null = null;
let repeatIntervalId: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioContextClass) return null;

  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

export async function unlockAlarmAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function playSingleAlarmChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    // Clear, warm 3-note chime (C5 -> E5 -> G5)
    const notes = [
      { freq: 523.25, start: 0, duration: 0.28 },
      { freq: 659.25, start: 0.24, duration: 0.28 },
      { freq: 783.99, start: 0.48, duration: 0.45 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.28, now + note.start + 0.04);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + note.start + note.duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.05);
    }
  } catch {
    // Ignore browser autoplay restrictions until user interacts
  }
}

export function startRepeatingAlarmSound(): void {
  stopAlarmSound();
  playSingleAlarmChime();
  repeatIntervalId = window.setInterval(() => {
    playSingleAlarmChime();
  }, 2400);
}

export function stopAlarmSound(): void {
  if (repeatIntervalId !== null) {
    window.clearInterval(repeatIntervalId);
    repeatIntervalId = null;
  }
}

export function getNotificationPermissionStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestAlarmPermissions(): Promise<
  NotificationPermission | 'unsupported'
> {
  await unlockAlarmAudio();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function sendBrowserMedicationNotification(
  medicamentoNome: string,
  dosagem: string | null,
  instrucoes: string | null
): void {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return;
  }

  try {
    const details = [dosagem, instrucoes].filter(Boolean).join(' • ');
    new Notification(`Hora do remédio: ${medicamentoNome}`, {
      body: details || 'Toque aqui para confirmar "Já tomei" ou adiar 10 minutos.',
      icon: '/icon.svg',
      tag: `saudediaria-alarm-${medicamentoNome}`,
      requireInteraction: true,
    });
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration for notifications
  }
}
