import { neonDataRequest } from '@/lib/neon';
import {
  getLocalDateString,
  shouldMedicationRunOnDate,
} from '@/lib/saudeService';
import type { Medicamento, RegistroDose } from '@/types/database';

export interface MedicamentoInput {
  nome: string;
  dosagem: string | null;
  forma: string | null;
  horarios: string[];
  frequencia: Medicamento['frequencia'];
  dias_semana: string[] | null;
  uso_continuo: boolean;
  data_inicio: string | null;
  data_fim: string | null;
  instrucoes: string | null;
  motivo: string | null;
  medico_prescritor: string | null;
  cor_etiqueta: string;
  ativo: boolean;
}

export async function fetchAllMedicamentos(): Promise<Medicamento[]> {
  const rows = await neonDataRequest<Medicamento[]>('medicamentos', {
    method: 'GET',
    query: {
      select: '*',
      order: 'ativo.desc,nome.asc',
    },
  });
  return rows ?? [];
}

export async function fetchMedicamentoById(id: string): Promise<Medicamento | null> {
  const rows = await neonDataRequest<Medicamento[]>('medicamentos', {
    method: 'GET',
    query: {
      select: '*',
      id: `eq.${id}`,
      limit: '1',
    },
  });
  return rows?.[0] ?? null;
}

/**
 * Sincroniza as doses de HOJE para um medicamento específico:
 * - Cria registros pendentes para horários novos do dia.
 * - Remove apenas registros pendentes/adiados de horários que deixaram de existir (ou se pausado).
 * - NUNCA remove doses que já foram marcadas como 'tomado' hoje.
 */
export async function syncTodayDosesForMedicamento(
  userId: string,
  med: Medicamento
): Promise<void> {
  const today = new Date();
  const todayStr = getLocalDateString(today);
  const runsToday = shouldMedicationRunOnDate(med, today);
  const desiredTimes = new Set(
    runsToday ? med.horarios.map((h) => h.trim()).filter(Boolean) : []
  );

  const existing =
    (await neonDataRequest<RegistroDose[]>('registros_doses', {
      method: 'GET',
      query: {
        select: '*',
        medicamento_id: `eq.${med.id}`,
        data_dose: `eq.${todayStr}`,
      },
    })) ?? [];

  const existingTimes = new Set(existing.map((d) => d.horario_previsto));

  // Remove obsolete untaken doses for today
  const toDeleteIds = existing
    .filter(
      (d) =>
        d.status !== 'tomado' && !desiredTimes.has(d.horario_previsto)
    )
    .map((d) => d.id);

  for (const doseId of toDeleteIds) {
    await neonDataRequest('registros_doses', {
      method: 'DELETE',
      query: { id: `eq.${doseId}` },
      prefer: 'return=minimal',
    });
  }

  // Insert missing doses for today
  const toInsert = Array.from(desiredTimes)
    .filter((time) => !existingTimes.has(time))
    .map((horario_previsto) => ({
      user_id: userId,
      medicamento_id: med.id,
      data_dose: todayStr,
      horario_previsto,
      status: 'pendente' as const,
    }));

  if (toInsert.length > 0) {
    await neonDataRequest('registros_doses', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: toInsert,
    });
  }
}

export async function createMedicamento(
  userId: string,
  input: MedicamentoInput
): Promise<Medicamento> {
  const created = await neonDataRequest<Medicamento[]>('medicamentos', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      user_id: userId,
      ...input,
    },
  });

  const med = created?.[0];
  if (!med) {
    throw new Error('Não foi possível salvar o remédio. Tente novamente.');
  }

  await syncTodayDosesForMedicamento(userId, med);
  return med;
}

export async function updateMedicamento(
  userId: string,
  id: string,
  input: Partial<MedicamentoInput>
): Promise<Medicamento> {
  const updated = await neonDataRequest<Medicamento[]>('medicamentos', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    prefer: 'return=representation',
    body: input,
  });

  const med = updated?.[0];
  if (!med) {
    throw new Error('Não foi possível atualizar o remédio. Tente novamente.');
  }

  await syncTodayDosesForMedicamento(userId, med);
  return med;
}

export async function deleteMedicamento(id: string): Promise<void> {
  await neonDataRequest('medicamentos', {
    method: 'DELETE',
    query: { id: `eq.${id}` },
    prefer: 'return=minimal',
  });
}
