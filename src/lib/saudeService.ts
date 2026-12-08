import { neonDataRequest } from '@/lib/neon';
import type { Consulta, Medicamento, RegistroDose } from '@/types/database';

export interface DoseComMedicamento {
  dose: RegistroDose;
  medicamento: Medicamento;
}

const WEEKDAY_CODES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as const;

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseScheduledDateTime(dateStr: string, timeStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = timeStr.split(':').map(Number);
  return new Date(year, (month || 1) - 1, day || 1, hours || 0, minutes || 0, 0, 0);
}

export function formatTimeHHMM(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function getPeriodoDoDia(horario: string): 'manha' | 'tarde' | 'noite' {
  const hour = Number(horario.split(':')[0] ?? 0);
  if (hour < 12) return 'manha';
  if (hour < 18) return 'tarde';
  return 'noite';
}

export function getSaudacaoPorHorario(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function shouldMedicationRunOnDate(med: Medicamento, date = new Date()): boolean {
  if (!med.ativo) return false;
  if (med.frequencia === 'se_necessario') return false;
  if (!med.horarios || med.horarios.length === 0) return false;

  const todayStr = getLocalDateString(date);

  if (med.data_inicio && todayStr < med.data_inicio) {
    return false;
  }

  if (!med.uso_continuo && med.data_fim && todayStr > med.data_fim) {
    return false;
  }

  if (med.frequencia === 'dias_especificos') {
    const code = WEEKDAY_CODES[date.getDay()];
    return Boolean(med.dias_semana?.includes(code));
  }

  if (med.frequencia === 'dias_alternados') {
    const baseStr = med.data_inicio || med.created_at.slice(0, 10);
    const base = parseScheduledDateTime(baseStr, '00:00');
    const current = parseScheduledDateTime(todayStr, '00:00');
    const diffDays = Math.round(
      (current.getTime() - base.getTime()) / (1000 * 60 * 60 * 24)
    );
    return Math.abs(diffDays) % 2 === 0;
  }

  return true;
}

export async function syncAndFetchTodayDoses(userId: string): Promise<DoseComMedicamento[]> {
  const today = new Date();
  const todayStr = getLocalDateString(today);

  const medicamentos = await neonDataRequest<Medicamento[]>('medicamentos', {
    method: 'GET',
    query: {
      select: '*',
      ativo: 'eq.true',
      order: 'nome.asc',
    },
  });

  const activeTodayMeds = (medicamentos ?? []).filter((med) =>
    shouldMedicationRunOnDate(med, today)
  );

  const existingDoses = await neonDataRequest<RegistroDose[]>('registros_doses', {
    method: 'GET',
    query: {
      select: '*',
      data_dose: `eq.${todayStr}`,
      order: 'horario_previsto.asc',
    },
  });

  const existingKeys = new Set(
    (existingDoses ?? []).map((d) => `${d.medicamento_id}__${d.horario_previsto}`)
  );

  const missingRows: Array<{
    user_id: string;
    medicamento_id: string;
    data_dose: string;
    horario_previsto: string;
    status: 'pendente';
  }> = [];

  for (const med of activeTodayMeds) {
    for (const horario of med.horarios) {
      const cleanTime = horario.trim();
      if (!cleanTime) continue;
      const key = `${med.id}__${cleanTime}`;
      if (!existingKeys.has(key)) {
        missingRows.push({
          user_id: userId,
          medicamento_id: med.id,
          data_dose: todayStr,
          horario_previsto: cleanTime,
          status: 'pendente',
        });
      }
    }
  }

  let finalDoses = existingDoses ?? [];

  if (missingRows.length > 0) {
    await neonDataRequest<RegistroDose[]>('registros_doses', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: missingRows,
    });

    finalDoses =
      (await neonDataRequest<RegistroDose[]>('registros_doses', {
        method: 'GET',
        query: {
          select: '*',
          data_dose: `eq.${todayStr}`,
          order: 'horario_previsto.asc',
        },
      })) ?? [];
  }

  const medMap = new Map<string, Medicamento>();
  for (const med of medicamentos ?? []) {
    medMap.set(med.id, med);
  }

  const combined: DoseComMedicamento[] = [];
  for (const dose of finalDoses) {
    const med = medMap.get(dose.medicamento_id);
    if (!med) continue;
    combined.push({ dose, medicamento: med });
  }

  combined.sort((a, b) => {
    const timeCmp = a.dose.horario_previsto.localeCompare(b.dose.horario_previsto);
    if (timeCmp !== 0) return timeCmp;
    return a.medicamento.nome.localeCompare(b.medicamento.nome);
  });

  return combined;
}

export async function markDoseTaken(dose: RegistroDose): Promise<RegistroDose> {
  const now = new Date();
  const scheduled = parseScheduledDateTime(dose.data_dose, dose.horario_previsto);
  const takenBefore = now.getTime() < scheduled.getTime();

  const updated = await neonDataRequest<RegistroDose[]>('registros_doses', {
    method: 'PATCH',
    query: { id: `eq.${dose.id}` },
    prefer: 'return=representation',
    body: {
      status: 'tomado',
      tomado_em: now.toISOString(),
      tomado_antes: takenBefore,
      adiado_ate: null,
    },
  });

  if (!updated?.[0]) {
    throw new Error('Não foi possível confirmar a dose. Tente novamente.');
  }
  return updated[0];
}

export async function snoozeDose10Min(dose: RegistroDose): Promise<RegistroDose> {
  const snoozeUntil = new Date(Date.now() + 10 * 60 * 1000);

  const updated = await neonDataRequest<RegistroDose[]>('registros_doses', {
    method: 'PATCH',
    query: { id: `eq.${dose.id}` },
    prefer: 'return=representation',
    body: {
      status: 'adiado',
      adiado_ate: snoozeUntil.toISOString(),
      vezes_adiado: (dose.vezes_adiado ?? 0) + 1,
    },
  });

  if (!updated?.[0]) {
    throw new Error('Não foi possível adiar o alarme. Tente novamente.');
  }
  return updated[0];
}

export async function undoDoseTaken(dose: RegistroDose): Promise<RegistroDose> {
  const updated = await neonDataRequest<RegistroDose[]>('registros_doses', {
    method: 'PATCH',
    query: { id: `eq.${dose.id}` },
    prefer: 'return=representation',
    body: {
      status: 'pendente',
      tomado_em: null,
      tomado_antes: false,
      adiado_ate: null,
    },
  });

  if (!updated?.[0]) {
    throw new Error('Não foi possível desfazer o registro.');
  }
  return updated[0];
}

export async function fetchUpcomingConsultas(limit = 3): Promise<Consulta[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const rows = await neonDataRequest<Consulta[]>('consultas', {
    method: 'GET',
    query: {
      select: '*',
      status: 'eq.agendada',
      data_hora: `gte.${startOfToday.toISOString()}`,
      order: 'data_hora.asc',
      limit: String(limit),
    },
  });

  return rows ?? [];
}
