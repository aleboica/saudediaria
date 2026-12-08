import { neonDataRequest } from '@/lib/neon';
import { buildGoogleCalendarUrl } from '@/lib/googleCalendar';
import { getLocalDateString } from '@/lib/saudeService';
import type { FinancialBill, PerfilSaude, RentalIncome } from '@/types/database';

export interface FinancialBillInput {
  nome: string;
  valor: number;
  mes_referencia: string;
  data_vencimento: string;
  dia_vencimento: number;
  forma_pagamento: string;
  onde_pagar: string | null;
  link_pagamento: string | null;
  codigo_barras_ou_pix: string | null;
  recorrente_mensal: boolean;
  observacoes: string | null;
  status?: 'pendente' | 'pago';
  data_pagamento?: string | null;
  enviado_google_agenda?: boolean;
}

export interface RentalIncomeInput {
  imovel_inquilino: string;
  valor: number;
  mes_referencia: string;
  data_prevista: string;
  dia_previsto: number;
  forma_recebimento: string;
  banco_destino: string;
  recorrente_mensal: boolean;
  observacoes: string | null;
  status?: 'pendente' | 'recebido';
  data_recebimento?: string | null;
  enviado_google_agenda?: boolean;
}

export function getMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + deltaMonths, 1);
  return getMonthKey(d);
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(d);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function buildDateForMonth(monthKey: string, desiredDay: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const maxDayInMonth = new Date(y, m, 0).getDate();
  const clampedDay = Math.min(Math.max(1, Math.round(desiredDay)), maxDayInMonth);
  return `${y}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function formatCurrencyBRL(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isNaN(num) ? 0 : num);
}

export function formatShortDateBR(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function classifyDueState(
  dateStr: string,
  resolved: boolean
): 'resolvido' | 'hoje' | 'atrasado' | 'futuro' {
  if (resolved) return 'resolvido';
  const today = getLocalDateString();
  if (dateStr === today) return 'hoje';
  if (dateStr < today) return 'atrasado';
  return 'futuro';
}

/**
 * Busca contas a pagar do mês e aplica repetição mensal automática:
 * contas com recorrente_mensal = true de meses anteriores são copiadas
 * automaticamente para mesReferencia sem duplicar (UNIQUE user_id, serie_id, mes_referencia).
 */
export async function fetchAndSyncBillsForMonth(
  userId: string,
  mesReferencia: string
): Promise<FinancialBill[]> {
  const existing =
    (await neonDataRequest<FinancialBill[]>('financial_bills', {
      method: 'GET',
      query: {
        select: '*',
        mes_referencia: `eq.${mesReferencia}`,
        order: 'data_vencimento.asc,nome.asc',
      },
    })) ?? [];

  // Look up recurring bills from earlier months (latest per serie_id)
  const earlierRecurring =
    (await neonDataRequest<FinancialBill[]>('financial_bills', {
      method: 'GET',
      query: {
        select: '*',
        recorrente_mensal: 'eq.true',
        mes_referencia: `lt.${mesReferencia}`,
        order: 'mes_referencia.desc',
      },
    })) ?? [];

  const existingSeries = new Set(existing.map((b) => b.serie_id));
  const latestBySerie = new Map<string, FinancialBill>();

  for (const bill of earlierRecurring) {
    if (!latestBySerie.has(bill.serie_id) && !existingSeries.has(bill.serie_id)) {
      latestBySerie.set(bill.serie_id, bill);
    }
  }

  if (latestBySerie.size > 0) {
    const clones = Array.from(latestBySerie.values()).map((bill) => ({
      user_id: userId,
      serie_id: bill.serie_id,
      nome: bill.nome,
      valor: Number(bill.valor),
      mes_referencia: mesReferencia,
      data_vencimento: buildDateForMonth(mesReferencia, bill.dia_vencimento),
      dia_vencimento: bill.dia_vencimento,
      forma_pagamento: bill.forma_pagamento,
      onde_pagar: bill.onde_pagar,
      link_pagamento: bill.link_pagamento,
      codigo_barras_ou_pix: bill.codigo_barras_ou_pix,
      recorrente_mensal: true,
      status: 'pendente' as const,
      data_pagamento: null,
      enviado_google_agenda: false,
      observacoes: bill.observacoes,
    }));

    await neonDataRequest('financial_bills', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: clones,
    });

    const refreshed =
      (await neonDataRequest<FinancialBill[]>('financial_bills', {
        method: 'GET',
        query: {
          select: '*',
          mes_referencia: `eq.${mesReferencia}`,
          order: 'data_vencimento.asc,nome.asc',
        },
      })) ?? [];

    return refreshed.map((b) => ({ ...b, valor: Number(b.valor) }));
  }

  return existing.map((b) => ({ ...b, valor: Number(b.valor) }));
}

export async function createFinancialBill(
  userId: string,
  input: FinancialBillInput
): Promise<FinancialBill> {
  const rows = await neonDataRequest<FinancialBill[]>('financial_bills', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      user_id: userId,
      ...input,
    },
  });
  const created = rows?.[0];
  if (!created) {
    throw new Error('Não foi possível salvar esta conta. Tente novamente.');
  }
  return { ...created, valor: Number(created.valor) };
}

export async function updateFinancialBill(
  id: string,
  input: Partial<FinancialBillInput>
): Promise<FinancialBill> {
  const rows = await neonDataRequest<FinancialBill[]>('financial_bills', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    prefer: 'return=representation',
    body: input,
  });
  const updated = rows?.[0];
  if (!updated) {
    throw new Error('Não foi possível atualizar a conta.');
  }
  return { ...updated, valor: Number(updated.valor) };
}

export async function markBillPaid(bill: FinancialBill): Promise<FinancialBill> {
  return updateFinancialBill(bill.id, {
    status: 'pago',
    data_pagamento: new Date().toISOString(),
  });
}

export async function undoBillPaid(bill: FinancialBill): Promise<FinancialBill> {
  return updateFinancialBill(bill.id, {
    status: 'pendente',
    data_pagamento: null,
  });
}

export async function deleteFinancialBill(id: string): Promise<void> {
  await neonDataRequest('financial_bills', {
    method: 'DELETE',
    query: { id: `eq.${id}` },
    prefer: 'return=minimal',
  });
}

/**
 * Busca aluguéis a receber do mês e aplica repetição mensal automática.
 */
export async function fetchAndSyncRentalsForMonth(
  userId: string,
  mesReferencia: string
): Promise<RentalIncome[]> {
  const existing =
    (await neonDataRequest<RentalIncome[]>('rental_incomes', {
      method: 'GET',
      query: {
        select: '*',
        mes_referencia: `eq.${mesReferencia}`,
        order: 'data_prevista.asc,imovel_inquilino.asc',
      },
    })) ?? [];

  const earlierRecurring =
    (await neonDataRequest<RentalIncome[]>('rental_incomes', {
      method: 'GET',
      query: {
        select: '*',
        recorrente_mensal: 'eq.true',
        mes_referencia: `lt.${mesReferencia}`,
        order: 'mes_referencia.desc',
      },
    })) ?? [];

  const existingSeries = new Set(existing.map((r) => r.serie_id));
  const latestBySerie = new Map<string, RentalIncome>();

  for (const rental of earlierRecurring) {
    if (
      !latestBySerie.has(rental.serie_id) &&
      !existingSeries.has(rental.serie_id)
    ) {
      latestBySerie.set(rental.serie_id, rental);
    }
  }

  if (latestBySerie.size > 0) {
    const clones = Array.from(latestBySerie.values()).map((rental) => ({
      user_id: userId,
      serie_id: rental.serie_id,
      imovel_inquilino: rental.imovel_inquilino,
      valor: Number(rental.valor),
      mes_referencia: mesReferencia,
      data_prevista: buildDateForMonth(mesReferencia, rental.dia_previsto),
      dia_previsto: rental.dia_previsto,
      forma_recebimento: rental.forma_recebimento,
      banco_destino: rental.banco_destino,
      recorrente_mensal: true,
      status: 'pendente' as const,
      data_recebimento: null,
      enviado_google_agenda: false,
      observacoes: rental.observacoes,
    }));

    await neonDataRequest('rental_incomes', {
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: clones,
    });

    const refreshed =
      (await neonDataRequest<RentalIncome[]>('rental_incomes', {
        method: 'GET',
        query: {
          select: '*',
          mes_referencia: `eq.${mesReferencia}`,
          order: 'data_prevista.asc,imovel_inquilino.asc',
        },
      })) ?? [];

    return refreshed.map((r) => ({ ...r, valor: Number(r.valor) }));
  }

  return existing.map((r) => ({ ...r, valor: Number(r.valor) }));
}

export async function createRentalIncome(
  userId: string,
  input: RentalIncomeInput
): Promise<RentalIncome> {
  const rows = await neonDataRequest<RentalIncome[]>('rental_incomes', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      user_id: userId,
      ...input,
    },
  });
  const created = rows?.[0];
  if (!created) {
    throw new Error('Não foi possível salvar este aluguel. Tente novamente.');
  }
  return { ...created, valor: Number(created.valor) };
}

export async function updateRentalIncome(
  id: string,
  input: Partial<RentalIncomeInput>
): Promise<RentalIncome> {
  const rows = await neonDataRequest<RentalIncome[]>('rental_incomes', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    prefer: 'return=representation',
    body: input,
  });
  const updated = rows?.[0];
  if (!updated) {
    throw new Error('Não foi possível atualizar este aluguel.');
  }
  return { ...updated, valor: Number(updated.valor) };
}

export async function markRentalReceived(
  rental: RentalIncome
): Promise<RentalIncome> {
  return updateRentalIncome(rental.id, {
    status: 'recebido',
    data_recebimento: new Date().toISOString(),
  });
}

export async function undoRentalReceived(
  rental: RentalIncome
): Promise<RentalIncome> {
  return updateRentalIncome(rental.id, {
    status: 'pendente',
    data_recebimento: null,
  });
}

export async function deleteRentalIncome(id: string): Promise<void> {
  await neonDataRequest('rental_incomes', {
    method: 'DELETE',
    query: { id: `eq.${id}` },
    prefer: 'return=minimal',
  });
}

export async function updatePerfilHelperAndGoogleSettings(
  userId: string,
  updates: {
    codigo_ajudante?: string | null;
    google_agenda_email?: string | null;
  }
): Promise<PerfilSaude | null> {
  const rows = await neonDataRequest<PerfilSaude[]>('perfis_saude', {
    method: 'PATCH',
    query: { user_id: `eq.${userId}` },
    prefer: 'return=representation',
    body: updates,
  });
  return rows?.[0] ?? null;
}

export function buildBillGoogleCalendarUrl(
  bill: FinancialBill,
  authUserEmail?: string | null
): string {
  const [y, m, d] = bill.data_vencimento.split('-').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, 9, 0, 0);

  const details = [
    `O que pagar: ${bill.nome}`,
    `Valor: ${formatCurrencyBRL(bill.valor)}`,
    `Como pagar: ${bill.forma_pagamento}${bill.onde_pagar ? ` (${bill.onde_pagar})` : ''}`,
    bill.codigo_barras_ou_pix
      ? `Código / Chave PIX: ${bill.codigo_barras_ou_pix}`
      : '',
    bill.link_pagamento ? `Link de pagamento: ${bill.link_pagamento}` : '',
    bill.observacoes ? `Observações: ${bill.observacoes}` : '',
    'Lembrete criado pelo Saúde Diária.',
  ]
    .filter(Boolean)
    .join('\n');

  return buildGoogleCalendarUrl({
    title: `Pagar: ${bill.nome} (${formatCurrencyBRL(bill.valor)})`,
    startDate,
    details,
    authUserEmail,
  });
}

export function buildRentalGoogleCalendarUrl(
  rental: RentalIncome,
  authUserEmail?: string | null
): string {
  const [y, m, d] = rental.data_prevista.split('-').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, 10, 0, 0);

  const details = [
    `Aluguel a receber: ${rental.imovel_inquilino}`,
    `Valor esperado: ${formatCurrencyBRL(rental.valor)}`,
    `Como vai receber: ${rental.forma_recebimento}`,
    `Onde vai cair o dinheiro: ${rental.banco_destino}`,
    rental.observacoes ? `Observações: ${rental.observacoes}` : '',
    'Lembrete criado pelo Saúde Diária.',
  ]
    .filter(Boolean)
    .join('\n');

  return buildGoogleCalendarUrl({
    title: `Receber aluguel: ${rental.imovel_inquilino} (${formatCurrencyBRL(rental.valor)})`,
    startDate,
    details,
    authUserEmail,
  });
}
