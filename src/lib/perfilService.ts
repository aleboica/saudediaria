import { neonDataRequest } from '@/lib/neon';
import { getLocalDateString } from '@/lib/saudeService';
import type { PerfilSaude, RegistroDose } from '@/types/database';

export interface PerfilSaudeUpdateInput {
  nome: string;
  data_nascimento: string | null;
  tipo_sanguineo: string | null;
  peso: number | null;
  altura: number | null;
  condicoes_saude: string[] | null;
  alergias: string[] | null;
  alergias_outros: string | null;
  contato_emergencia_nome: string | null;
  contato_emergencia_telefone: string | null;
  contato_emergencia_parentesco: string | null;
  convenio_medico: string | null;
  numero_carteirinha: string | null;
  observacoes_medicas: string | null;
}

export async function updatePerfilSaude(
  userId: string,
  input: PerfilSaudeUpdateInput
): Promise<PerfilSaude> {
  const rows = await neonDataRequest<PerfilSaude[]>('perfis_saude', {
    method: 'PATCH',
    query: { user_id: `eq.${userId}` },
    prefer: 'return=representation',
    body: input,
  });

  const updated = rows?.[0];
  if (!updated) {
    throw new Error('Não foi possível salvar o seu perfil de saúde.');
  }
  return updated;
}

export async function fetchLast7DaysDoseStats(): Promise<{
  total: number;
  tomadas: number;
  percentual: number;
}> {
  const start = new Date();
  start.setDate(start.getDate() - 6);
  const startStr = getLocalDateString(start);
  const endStr = getLocalDateString(new Date());

  const rows =
    (await neonDataRequest<RegistroDose[]>('registros_doses', {
      method: 'GET',
      query: {
        select: 'id,status,data_dose',
        data_dose: `gte.${startStr}`,
        order: 'data_dose.desc',
      },
    })) ?? [];

  const withinRange = rows.filter((r) => r.data_dose <= endStr);
  const total = withinRange.length;
  const tomadas = withinRange.filter((r) => r.status === 'tomado').length;
  const percentual = total > 0 ? Math.round((tomadas / total) * 100) : 0;

  return { total, tomadas, percentual };
}

export function calculateAge(birthDateStr: string | null): number | null {
  if (!birthDateStr) return null;
  const [y, m, d] = birthDateStr.split('-').map(Number);
  if (!y || !m || !d) return null;

  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}
