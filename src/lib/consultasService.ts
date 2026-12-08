import { neonDataRequest } from '@/lib/neon';
import { buildGoogleCalendarUrl, downloadIcsFile } from '@/lib/googleCalendar';
import type { Consulta } from '@/types/database';

export interface ConsultaInput {
  tipo: Consulta['tipo'];
  especialidade: string;
  nome_medico: string | null;
  local_clinica: string | null;
  endereco: string | null;
  telefone_local: string | null;
  data_hora: string;
  preparacao: string | null;
  observacoes: string | null;
  proximo_retorno: string | null;
  status: Consulta['status'];
  adicionado_google_agenda?: boolean;
}

export async function fetchAllConsultas(): Promise<Consulta[]> {
  const rows = await neonDataRequest<Consulta[]>('consultas', {
    method: 'GET',
    query: {
      select: '*',
      order: 'data_hora.asc',
    },
  });
  return rows ?? [];
}

export async function fetchConsultaById(id: string): Promise<Consulta | null> {
  const rows = await neonDataRequest<Consulta[]>('consultas', {
    method: 'GET',
    query: {
      select: '*',
      id: `eq.${id}`,
      limit: '1',
    },
  });
  return rows?.[0] ?? null;
}

export async function createConsulta(
  userId: string,
  input: ConsultaInput
): Promise<Consulta> {
  const rows = await neonDataRequest<Consulta[]>('consultas', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      user_id: userId,
      ...input,
    },
  });
  const created = rows?.[0];
  if (!created) {
    throw new Error('Não foi possível salvar a consulta. Tente novamente.');
  }
  return created;
}

export async function updateConsulta(
  id: string,
  input: Partial<ConsultaInput>
): Promise<Consulta> {
  const rows = await neonDataRequest<Consulta[]>('consultas', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    prefer: 'return=representation',
    body: input,
  });
  const updated = rows?.[0];
  if (!updated) {
    throw new Error('Não foi possível atualizar a consulta.');
  }
  return updated;
}

export async function deleteConsulta(id: string): Promise<void> {
  await neonDataRequest('consultas', {
    method: 'DELETE',
    query: { id: `eq.${id}` },
    prefer: 'return=minimal',
  });
}

export function buildConsultaCalendarPayload(consulta: {
  tipo: Consulta['tipo'];
  especialidade: string;
  nome_medico: string | null;
  local_clinica: string | null;
  endereco: string | null;
  telefone_local: string | null;
  data_hora: string;
  preparacao: string | null;
  observacoes: string | null;
}) {
  const titleParts = [`${consulta.tipo}: ${consulta.especialidade}`];
  if (consulta.nome_medico) {
    titleParts.push(consulta.nome_medico);
  }

  const locationParts = [consulta.local_clinica, consulta.endereco].filter(
    Boolean
  );

  const detailLines: string[] = [];
  if (consulta.preparacao) {
    detailLines.push(`Preparação: ${consulta.preparacao}`);
  }
  if (consulta.telefone_local) {
    detailLines.push(`Telefone da clínica: ${consulta.telefone_local}`);
  }
  if (consulta.observacoes) {
    detailLines.push(`Observações: ${consulta.observacoes}`);
  }
  detailLines.push('Lembrete criado pelo aplicativo Saúde Diária.');

  return {
    title: titleParts.join(' - '),
    startDate: new Date(consulta.data_hora),
    location: locationParts.join(' - '),
    details: detailLines.join('\n'),
  };
}

export function getConsultaGoogleCalendarUrl(consulta: Consulta): string {
  return buildGoogleCalendarUrl(buildConsultaCalendarPayload(consulta));
}

export function downloadConsultaIcs(consulta: Consulta): void {
  const payload = buildConsultaCalendarPayload(consulta);
  downloadIcsFile({
    ...payload,
    filename: `${consulta.tipo}-${consulta.especialidade}`,
  });
}
