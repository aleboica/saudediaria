import { neonDataRequest } from '@/lib/neon';
import { buildGoogleCalendarUrl, downloadIcsFile } from '@/lib/googleCalendar';
import { getLocalDateString } from '@/lib/saudeService';
import type { DocumentoMedico } from '@/types/database';

export interface DocumentoMedicoInput {
  tipo: DocumentoMedico['tipo'];
  titulo: string;
  data_documento: string | null;
  medico: string | null;
  especialidade: string | null;
  imagem_url: string | null;
  texto_extraido: string | null;
  dados_extraidos: Record<string, unknown> | null;
  consulta_id?: string | null;
  enviado_google_agenda?: boolean;
  observacoes: string | null;
}

export interface ParsedMedicalSuggestion {
  tipo: DocumentoMedico['tipo'];
  titulo: string;
  medico: string;
  especialidade: string;
  dataDocumento: string;
  dataLembrete: string;
}

export async function fetchAllDocumentos(): Promise<DocumentoMedico[]> {
  const rows = await neonDataRequest<DocumentoMedico[]>('documentos_medicos', {
    method: 'GET',
    query: {
      select: '*',
      order: 'created_at.desc',
    },
  });
  return rows ?? [];
}

export async function createDocumento(
  userId: string,
  input: DocumentoMedicoInput
): Promise<DocumentoMedico> {
  const rows = await neonDataRequest<DocumentoMedico[]>('documentos_medicos', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      user_id: userId,
      ...input,
    },
  });
  const created = rows?.[0];
  if (!created) {
    throw new Error('Não foi possível salvar o documento. Tente novamente.');
  }
  return created;
}

export async function updateDocumento(
  id: string,
  input: Partial<DocumentoMedicoInput>
): Promise<DocumentoMedico> {
  const rows = await neonDataRequest<DocumentoMedico[]>('documentos_medicos', {
    method: 'PATCH',
    query: { id: `eq.${id}` },
    prefer: 'return=representation',
    body: input,
  });
  const updated = rows?.[0];
  if (!updated) {
    throw new Error('Não foi possível atualizar o documento.');
  }
  return updated;
}

export async function deleteDocumento(id: string): Promise<void> {
  await neonDataRequest('documentos_medicos', {
    method: 'DELETE',
    query: { id: `eq.${id}` },
    prefer: 'return=minimal',
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Não foi possível abrir a imagem selecionada.'));
    img.src = src;
  });
}

export async function compressImageFile(
  file: File,
  maxDimension = 1200,
  quality = 0.75
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(new Error('Não foi possível ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  const img = await loadImageElement(rawDataUrl);
  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return canvas.toDataURL('image/jpeg', quality);
}

export async function rotateImageDataUrl90(dataUrl: string): Promise<string> {
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.height;
  canvas.height = img.width;

  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((90 * Math.PI) / 180);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);

  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function runLocalPortugueseOcr(
  imageDataUrl: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  const Tesseract = await import('tesseract.js');
  const result = await Tesseract.recognize(imageDataUrl, 'por', {
    logger: (message) => {
      if (
        onProgress &&
        message.status === 'recognizing text' &&
        typeof message.progress === 'number'
      ) {
        onProgress(Math.round(message.progress * 100));
      }
    },
  });
  return result.data.text?.trim() ?? '';
}

const KNOWN_SPECIALTIES = [
  'Cardiologista',
  'Cardiologia',
  'Endocrinologista',
  'Endocrinologia',
  'Oftalmologista',
  'Oftalmologia',
  'Ortopedista',
  'Ortopedia',
  'Geriatra',
  'Geriatria',
  'Neurologista',
  'Neurologia',
  'Dermatologista',
  'Dermatologia',
  'Urologista',
  'Ginecologista',
  'Clínico Geral',
  'Pneumologista',
  'Reumatologista',
];

const KNOWN_EXAMS = [
  'Hemograma',
  'Glicemia',
  'Colesterol',
  'Triglicerídeos',
  'TSH',
  'Creatinina',
  'Urina',
  'Eletrocardiograma',
  'Ecocardiograma',
  'Ultrassonografia',
  'Ultrassom',
  'Raio-X',
  'Radiografia',
  'Tomografia',
  'Ressonância',
  'Mamografia',
  'Densitometria',
];

function getTomorrowDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return getLocalDateString(d);
}

export function parseMedicalDocumentText(rawText: string): ParsedMedicalSuggestion {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  let tipo: DocumentoMedico['tipo'] = 'Receita';
  if (
    /solicito|pedido|requisi[cç][aã]o|encaminhamento|hemograma|ultrasso|tomografia|resson[aâ]ncia|raio[\s-]?x|eletrocardiograma|exame/.test(
      lower
    )
  ) {
    tipo = 'Pedido Médico';
  } else if (/laudo|conclus[aã]o|impress[aã]o diagn[oó]stica/.test(lower)) {
    tipo = 'Laudo';
  } else if (/resultado de exame|valor de refer[eê]ncia/.test(lower)) {
    tipo = 'Exame';
  }

  const doctorMatch = text.match(
    /(?:Dr\.?|Dra\.?)\s+([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Ú][a-zà-ú]+){0,3})/
  );
  const medico = doctorMatch ? doctorMatch[0].trim() : '';

  const foundSpecialty =
    KNOWN_SPECIALTIES.find((s) => lower.includes(s.toLowerCase())) ?? '';

  const foundExams = KNOWN_EXAMS.filter((ex) =>
    lower.includes(ex.toLowerCase())
  );

  // Look for DD/MM/YYYY date in text
  let dataDocumento = getLocalDateString();
  const dateMatch = text.match(/\b(\d{2})[/-](\d{2})[/-](20\d{2})\b/);
  if (dateMatch) {
    const [, dd, mm, yyyy] = dateMatch;
    const dayNum = Number(dd);
    const monthNum = Number(mm);
    if (dayNum >= 1 && dayNum <= 31 && monthNum >= 1 && monthNum <= 12) {
      dataDocumento = `${yyyy}-${mm}-${dd}`;
    }
  }

  let titulo = '';
  if (tipo === 'Pedido Médico') {
    if (foundExams.length > 0) {
      titulo = `Fazer exame: ${foundExams.slice(0, 2).join(', ')}`;
    } else if (foundSpecialty) {
      titulo = `Agendar ${foundSpecialty}`;
    } else {
      titulo = 'Pedido Médico — Agendar / Realizar';
    }
  } else if (tipo === 'Receita') {
    titulo = medico
      ? `Receita médica — ${medico}`
      : 'Receita médica — Comprar / Organizar remédios';
  } else if (tipo === 'Laudo') {
    titulo = foundSpecialty ? `Laudo — ${foundSpecialty}` : 'Laudo Médico';
  } else {
    titulo = foundExams.length > 0 ? `Exame: ${foundExams[0]}` : 'Documento Médico';
  }

  return {
    tipo,
    titulo,
    medico,
    especialidade: foundSpecialty,
    dataDocumento,
    dataLembrete: getTomorrowDateStr(),
  };
}

export function buildDocumentGoogleCalendarUrl(params: {
  tipo: DocumentoMedico['tipo'];
  titulo: string;
  medico?: string | null;
  especialidade?: string | null;
  textoExtraido?: string | null;
  observacoes?: string | null;
  dateStr: string;
  timeStr: string;
}): string {
  const [y, m, d] = params.dateStr.split('-').map(Number);
  const [hh, mm] = params.timeStr.split(':').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0, 0);

  const detailsLines: string[] = [];
  detailsLines.push(`Tipo: ${params.tipo}`);
  if (params.medico) detailsLines.push(`Médico: ${params.medico}`);
  if (params.especialidade) {
    detailsLines.push(`Especialidade: ${params.especialidade}`);
  }
  if (params.observacoes) {
    detailsLines.push(`Observações: ${params.observacoes}`);
  }
  if (params.textoExtraido) {
    const snippet = params.textoExtraido.trim().slice(0, 700);
    detailsLines.push(`\nTexto da foto:\n${snippet}`);
  }
  detailsLines.push('\nLembrete criado pelo aplicativo Saúde Diária.');

  return buildGoogleCalendarUrl({
    title: `${params.tipo}: ${params.titulo}`,
    startDate,
    details: detailsLines.join('\n'),
  });
}

export function downloadDocumentIcs(params: {
  tipo: DocumentoMedico['tipo'];
  titulo: string;
  medico?: string | null;
  especialidade?: string | null;
  textoExtraido?: string | null;
  observacoes?: string | null;
  dateStr: string;
  timeStr: string;
}): void {
  const [y, m, d] = params.dateStr.split('-').map(Number);
  const [hh, mm] = params.timeStr.split(':').map(Number);
  const startDate = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0, 0);

  const detailsLines = [
    `Tipo: ${params.tipo}`,
    params.medico ? `Médico: ${params.medico}` : '',
    params.especialidade ? `Especialidade: ${params.especialidade}` : '',
    params.observacoes ? `Observações: ${params.observacoes}` : '',
    params.textoExtraido
      ? `Texto da foto: ${params.textoExtraido.trim().slice(0, 500)}`
      : '',
  ].filter(Boolean);

  downloadIcsFile({
    title: `${params.tipo}: ${params.titulo}`,
    startDate,
    details: detailsLines.join('\n'),
    filename: `${params.tipo}-${params.titulo}`,
  });
}
