import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarCheck2,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  FileImage,
  Image as ImageIcon,
  Loader2,
  Pill,
  RotateCw,
  Save,
  ScanText,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  buildDocumentGoogleCalendarUrl,
  compressImageFile,
  createDocumento,
  deleteDocumento,
  downloadDocumentIcs,
  fetchAllDocumentos,
  parseMedicalDocumentText,
  rotateImageDataUrl90,
  runLocalPortugueseOcr,
  updateDocumento,
} from '@/lib/documentosService';
import { getLocalDateString } from '@/lib/saudeService';
import type { DocumentoMedico } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const DOC_TIPOS: DocumentoMedico['tipo'][] = [
  'Receita',
  'Pedido Médico',
  'Exame',
  'Laudo',
  'Outro',
];

const FILTER_TIPOS = ['Todos', ...DOC_TIPOS] as const;

const TIPO_BADGE_STYLE: Record<DocumentoMedico['tipo'], string> = {
  Receita: 'bg-teal-100 text-[#0F766E]',
  'Pedido Médico': 'bg-amber-100 text-[#B45309]',
  Exame: 'bg-sky-100 text-sky-800',
  Laudo: 'bg-purple-100 text-purple-800',
  Outro: 'bg-slate-100 text-slate-700',
};

function getDatePlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return getLocalDateString(d);
}

function formatDateBR(dateStr: string | null): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function ReceitasPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [documentos, setDocumentos] = useState<DocumentoMedico[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [calendarFallbackUrl, setCalendarFallbackUrl] = useState<string | null>(
    null
  );
  const [filterTipo, setFilterTipo] =
    useState<(typeof FILTER_TIPOS)[number]>('Todos');
  const [search, setSearch] = useState('');

  // Capture / Edit Form State
  const [showEditor, setShowEditor] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [saving, setSaving] = useState(false);

  const [tipo, setTipo] = useState<DocumentoMedico['tipo']>('Pedido Médico');
  const [titulo, setTitulo] = useState('');
  const [dataDocumento, setDataDocumento] = useState(() => getLocalDateString());
  const [medico, setMedico] = useState('');
  const [especialidade, setEspecialidade] = useState('');
  const [textoExtraido, setTextoExtraido] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [calendarDate, setCalendarDate] = useState(() => getDatePlusDays(1));
  const [calendarTime, setCalendarTime] = useState('09:00');

  // Viewer Modal State
  const [viewingDoc, setViewingDoc] = useState<DocumentoMedico | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [viewerCalDate, setViewerCalDate] = useState(() => getDatePlusDays(1));
  const [viewerCalTime, setViewerCalTime] = useState('09:00');
  const [confirmDeleteDoc, setConfirmDeleteDoc] =
    useState<DocumentoMedico | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDocumentos = useCallback(async () => {
    try {
      setError(null);
      const rows = await fetchAllDocumentos();
      setDocumentos(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar suas receitas e pedidos.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDocumentos();
  }, [loadDocumentos]);

  const filteredDocs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return documentos.filter((doc) => {
      if (filterTipo !== 'Todos' && doc.tipo !== filterTipo) return false;
      if (!term) return true;
      const hay = [
        doc.titulo,
        doc.medico,
        doc.especialidade,
        doc.texto_extraido,
        doc.observacoes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    });
  }, [documentos, filterTipo, search]);

  function resetEditor() {
    setShowEditor(false);
    setEditingDocId(null);
    setPreviewImage(null);
    setTipo('Pedido Médico');
    setTitulo('');
    setDataDocumento(getLocalDateString());
    setMedico('');
    setEspecialidade('');
    setTextoExtraido('');
    setObservacoes('');
    setCalendarDate(getDatePlusDays(1));
    setCalendarTime('09:00');
    setOcrRunning(false);
    setOcrProgress(0);
  }

  async function runOcrOnImage(dataUrl: string, applySuggestions: boolean) {
    setOcrRunning(true);
    setOcrProgress(5);
    try {
      const extracted = await runLocalPortugueseOcr(dataUrl, (pct) => {
        setOcrProgress(Math.max(5, pct));
      });
      setTextoExtraido(extracted);

      if (applySuggestions && extracted) {
        const suggestion = parseMedicalDocumentText(extracted);
        setTipo(suggestion.tipo);
        setTitulo((prev) => prev || suggestion.titulo);
        setMedico((prev) => prev || suggestion.medico);
        setEspecialidade((prev) => prev || suggestion.especialidade);
        setDataDocumento(suggestion.dataDocumento);
        setCalendarDate(suggestion.dataLembrete);
      }
    } catch (err) {
      console.error('OCR falhou:', err);
      setError(
        'Não foi possível ler automaticamente o texto desta foto, mas você pode preencher os campos manualmente e salvar normalmente.'
      );
    } finally {
      setOcrRunning(false);
      setOcrProgress(100);
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setSuccessMsg(null);
    setEditingDocId(null);
    setTitulo('');
    setMedico('');
    setEspecialidade('');
    setTextoExtraido('');
    setObservacoes('');
    setDataDocumento(getLocalDateString());
    setCalendarDate(getDatePlusDays(1));
    setCalendarTime('09:00');
    setShowEditor(true);
    setCompressing(true);

    try {
      const compressed = await compressImageFile(file, 1200, 0.75);
      setPreviewImage(compressed);
      setCompressing(false);
      await runOcrOnImage(compressed, true);
    } catch (err) {
      setCompressing(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível processar esta foto.'
      );
    }
  }

  async function handleRotatePreview() {
    if (!previewImage) return;
    try {
      const rotated = await rotateImageDataUrl90(previewImage);
      setPreviewImage(rotated);
    } catch {
      // Ignore rotation errors
    }
  }

  function openEditDocument(doc: DocumentoMedico) {
    setViewingDoc(null);
    setEditingDocId(doc.id);
    setPreviewImage(doc.imagem_url);
    setTipo(doc.tipo);
    setTitulo(doc.titulo);
    setDataDocumento(doc.data_documento ?? getLocalDateString());
    setMedico(doc.medico ?? '');
    setEspecialidade(doc.especialidade ?? '');
    setTextoExtraido(doc.texto_extraido ?? '');
    setObservacoes(doc.observacoes ?? '');
    setCalendarDate(getDatePlusDays(1));
    setCalendarTime('09:00');
    setShowEditor(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSaveDocument(openGoogleAgenda: boolean) {
    setError(null);
    if (!user) return;

    const cleanTitle = titulo.trim() || `${tipo} (${formatDateBR(dataDocumento)})`;

    // Open blank tab synchronously inside user click so Safari/iOS/Firefox never block the popup
    const pendingCalendarWindow = openGoogleAgenda
      ? window.open('', '_blank')
      : null;

    setSaving(true);
    try {
      const payload = {
        tipo,
        titulo: cleanTitle,
        data_documento: dataDocumento || null,
        medico: medico.trim() || null,
        especialidade: especialidade.trim() || null,
        imagem_url: previewImage,
        texto_extraido: textoExtraido.trim() || null,
        dados_extraidos: {
          data_lembrete: calendarDate,
          hora_lembrete: calendarTime,
        },
        enviado_google_agenda: openGoogleAgenda ? true : undefined,
        observacoes: observacoes.trim() || null,
      };

      const saved = editingDocId
        ? await updateDocumento(editingDocId, payload)
        : await createDocumento(user.id, {
            ...payload,
            enviado_google_agenda: openGoogleAgenda,
          });

      setDocumentos((prev) => {
        if (editingDocId) {
          return prev.map((item) => (item.id === saved.id ? saved : item));
        }
        return [saved, ...prev];
      });

      let fallbackUrl: string | null = null;
      if (openGoogleAgenda) {
        const googleUrl = buildDocumentGoogleCalendarUrl({
          tipo: saved.tipo,
          titulo: saved.titulo,
          medico: saved.medico,
          especialidade: saved.especialidade,
          textoExtraido: saved.texto_extraido,
          observacoes: saved.observacoes,
          dateStr: calendarDate,
          timeStr: calendarTime,
        });
        if (pendingCalendarWindow && !pendingCalendarWindow.closed) {
          pendingCalendarWindow.opener = null;
          pendingCalendarWindow.location.href = googleUrl;
        } else {
          fallbackUrl = googleUrl;
        }
      }

      setCalendarFallbackUrl(fallbackUrl);
      setSuccessMsg(
        openGoogleAgenda
          ? fallbackUrl
            ? `"${saved.titulo}" salvo! Toque em "Abrir Google Agenda" para confirmar o lembrete.`
            : `"${saved.titulo}" salvo e aberto no Google Agenda! Basta tocar em Salvar lá.`
          : `"${saved.titulo}" salvo na sua galeria com segurança!`
      );
      resetEditor();
      setViewingDoc(saved);
      setZoomLevel(1);
    } catch (err) {
      if (pendingCalendarWindow && !pendingCalendarWindow.closed) {
        pendingCalendarWindow.close();
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar este documento.'
      );
    } finally {
      setSaving(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void handleSaveDocument(false);
  }

  async function handleOpenViewerInGoogleAgenda(doc: DocumentoMedico) {
    const url = buildDocumentGoogleCalendarUrl({
      tipo: doc.tipo,
      titulo: doc.titulo,
      medico: doc.medico,
      especialidade: doc.especialidade,
      textoExtraido: doc.texto_extraido,
      observacoes: doc.observacoes,
      dateStr: viewerCalDate,
      timeStr: viewerCalTime,
    });
    window.open(url, '_blank', 'noopener,noreferrer');

    if (!doc.enviado_google_agenda) {
      setBusyId(doc.id);
      try {
        const updated = await updateDocumento(doc.id, {
          enviado_google_agenda: true,
        });
        setDocumentos((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d))
        );
        setViewingDoc(updated);
      } catch (err) {
        console.error('Erro ao marcar Google Agenda no documento:', err);
      } finally {
        setBusyId(null);
      }
    }
  }

  async function handleDeleteConfirmed() {
    if (!confirmDeleteDoc) return;
    setBusyId(confirmDeleteDoc.id);
    setError(null);
    try {
      await deleteDocumento(confirmDeleteDoc.id);
      setDocumentos((prev) =>
        prev.filter((d) => d.id !== confirmDeleteDoc.id)
      );
      if (viewingDoc?.id === confirmDeleteDoc.id) {
        setViewingDoc(null);
      }
      setSuccessMsg(`"${confirmDeleteDoc.titulo}" foi excluído.`);
      setConfirmDeleteDoc(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir o documento.'
      );
    } finally {
      setBusyId(null);
    }
  }

  function goCreateConsultaFromDoc(doc: DocumentoMedico) {
    const params = new URLSearchParams();
    params.set('tipo', doc.tipo === 'Pedido Médico' ? 'Exame' : 'Consulta');
    params.set('especialidade', doc.especialidade || doc.titulo);
    if (doc.medico) params.set('medico', doc.medico);
    const notes = [doc.observacoes, doc.texto_extraido?.slice(0, 300)]
      .filter(Boolean)
      .join('\n');
    if (notes) params.set('observacoes', notes);
    navigate(`/consultas/nova?${params.toString()}`);
  }

  function goCreateRemedioFromDoc(doc: DocumentoMedico) {
    const params = new URLSearchParams();
    if (doc.medico) params.set('medico', doc.medico);
    navigate(`/remedios/novo?${params.toString()}`);
  }

  return (
    <div className="space-y-6">
      {/* Hidden File Inputs (sr-only for reliable camera/gallery opening on Safari, Firefox & Android) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="sr-only"
        tabIndex={-1}
        aria-label="Tirar foto de receita ou pedido médico"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="sr-only"
        tabIndex={-1}
        aria-label="Escolher foto da galeria"
      />

      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          Receitas e Pedidos Médicos
        </h1>
        <p className="text-base text-slate-600">
          Tire uma foto de receitas ou pedidos médicos para guardar tudo
          organizado e enviar como tarefa no Google Agenda em 1 toque.
        </p>
      </div>

      {/* Giant Primary Camera & Gallery Buttons */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Button
          type="button"
          size="lg"
          onClick={() => cameraInputRef.current?.click()}
          className="min-h-[66px] w-full text-lg font-extrabold shadow-md"
        >
          <Camera className="h-7 w-7 shrink-0" />
          <span>Tirar Foto de Receita ou Pedido</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => galleryInputRef.current?.click()}
          className="min-h-[66px] w-full border-2 border-[#0F766E] text-lg font-extrabold text-[#0F766E] hover:bg-teal-50"
        >
          <ImageIcon className="h-7 w-7 shrink-0" />
          <span>Escolher foto da galeria</span>
        </Button>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#16A34A]" />
            <p className="text-base font-semibold">{successMsg}</p>
          </div>
          <div className="flex items-center gap-2">
            {calendarFallbackUrl && (
              <a
                href={calendarFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 text-sm font-bold text-white hover:bg-[#115E59]"
              >
                <CalendarPlus className="h-4 w-4" />
                <span>Abrir Google Agenda</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setSuccessMsg(null);
                setCalendarFallbackUrl(null);
              }}
              aria-label="Fechar aviso"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-[#DC2626]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
            <p className="text-base font-semibold">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Fechar erro"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-red-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Capture / OCR Review Editor */}
      {showEditor && (
        <Card className="border-2 border-[#0F766E] shadow-lg">
          <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-slate-100">
            <CardTitle className="flex items-center gap-2 text-xl text-[#0F766E]">
              <Sparkles className="h-6 w-6" />
              <span>
                {editingDocId
                  ? 'Editar documento médico'
                  : 'Revisar foto e enviar para o Google Agenda'}
              </span>
            </CardTitle>
            <button
              type="button"
              onClick={resetEditor}
              aria-label="Fechar editor"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </CardHeader>

          <form onSubmit={handleFormSubmit} noValidate>
            <CardContent className="space-y-6 pt-6">
              {/* Photo Preview + Controls */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-slate-100">
                    {compressing ? (
                      <div className="flex h-64 flex-col items-center justify-center gap-3 p-6 text-slate-600">
                        <Loader2 className="h-8 w-8 animate-spin text-[#0F766E]" />
                        <p className="text-base font-semibold">
                          Preparando a foto...
                        </p>
                      </div>
                    ) : previewImage ? (
                      <img
                        src={previewImage}
                        alt="Pré-visualização da receita ou pedido médico"
                        className="max-h-[420px] w-full object-contain bg-slate-900/5"
                      />
                    ) : (
                      <div className="flex h-52 items-center justify-center text-slate-500">
                        Nenhuma foto selecionada
                      </div>
                    )}
                  </div>

                  {previewImage && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRotatePreview()}
                        disabled={ocrRunning}
                      >
                        <RotateCw className="h-4 w-4" />
                        <span>Girar foto</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void runOcrOnImage(previewImage, true)}
                        disabled={ocrRunning}
                      >
                        <ScanText className="h-4 w-4" />
                        <span>Ler texto da foto novamente</span>
                      </Button>
                    </div>
                  )}

                  {ocrRunning && (
                    <div className="space-y-2 rounded-2xl border-2 border-teal-200 bg-teal-50 p-4">
                      <div className="flex items-center gap-2.5 text-sm font-bold text-[#0F766E]">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>
                          Lendo a foto da receita/pedido... {ocrProgress}%
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-teal-200">
                        <div
                          className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
                          style={{ width: `${ocrProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Editable Metadata */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Tipo de documento</Label>
                    <div className="flex flex-wrap gap-2">
                      {DOC_TIPOS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setTipo(option)}
                          className={cn(
                            'min-h-[44px] rounded-xl border-2 px-3.5 text-sm font-extrabold transition-colors cursor-pointer',
                            tipo === option
                              ? 'border-[#0F766E] bg-[#0F766E] text-white'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          )}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="doc-titulo">
                      Título / O que precisa fazer *
                    </Label>
                    <Input
                      id="doc-titulo"
                      type="text"
                      placeholder="Ex: Fazer exame de sangue, Comprar Losartana 50mg"
                      value={titulo}
                      onChange={(e) => setTitulo(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="doc-medico">Médico (opcional)</Label>
                      <Input
                        id="doc-medico"
                        type="text"
                        placeholder="Ex: Dr. Carlos"
                        value={medico}
                        onChange={(e) => setMedico(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="doc-esp">Especialidade (opcional)</Label>
                      <Input
                        id="doc-esp"
                        type="text"
                        placeholder="Ex: Cardiologista"
                        value={especialidade}
                        onChange={(e) => setEspecialidade(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="doc-data">Data da receita / pedido</Label>
                    <Input
                      id="doc-data"
                      type="date"
                      value={dataDocumento}
                      onChange={(e) => setDataDocumento(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="doc-obs">Observações (ex: jejum, farmácia)</Label>
                    <Input
                      id="doc-obs"
                      type="text"
                      placeholder="Ex: Precisa de jejum de 12 horas"
                      value={observacoes}
                      onChange={(e) => setObservacoes(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Extracted Text */}
              <div className="space-y-2">
                <Label htmlFor="doc-texto">
                  Texto lido da foto (você pode corrigir ou completar livremente)
                </Label>
                <textarea
                  id="doc-texto"
                  rows={4}
                  value={textoExtraido}
                  onChange={(e) => setTextoExtraido(e.target.value)}
                  placeholder="O texto reconhecido da foto aparece aqui. Se a letra do médico estiver difícil, você pode digitar o resumo."
                  className="flex w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/25"
                />
              </div>

              {/* Google Calendar Task Scheduling Box */}
              <div className="space-y-4 rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-4 sm:p-5">
                <div className="space-y-1">
                  <h3 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                    <CalendarPlus className="h-6 w-6 text-[#0F766E]" />
                    <span>Quando lembrar no Google Agenda?</span>
                  </h3>
                  <p className="text-sm text-slate-700">
                    Escolha a data e o horário para colocar esta receita ou
                    pedido médico como tarefa/compromisso no seu Google Agenda.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    { label: 'Amanhã às 09:00', days: 1 },
                    { label: 'Em 3 dias às 09:00', days: 3 },
                    { label: 'Em 7 dias às 09:00', days: 7 },
                  ].map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => {
                        setCalendarDate(getDatePlusDays(preset.days));
                        setCalendarTime('09:00');
                      }}
                      className={cn(
                        'min-h-[44px] rounded-xl border-2 px-3.5 text-sm font-bold transition-colors cursor-pointer',
                        calendarDate === getDatePlusDays(preset.days) &&
                          calendarTime === '09:00'
                          ? 'border-[#0F766E] bg-[#0F766E] text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="doc-cal-date" className="text-sm">
                      Data do lembrete
                    </Label>
                    <Input
                      id="doc-cal-date"
                      type="date"
                      value={calendarDate}
                      onChange={(e) => setCalendarDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="doc-cal-time" className="text-sm">
                      Horário do lembrete
                    </Label>
                    <Input
                      id="doc-cal-time"
                      type="time"
                      value={calendarTime}
                      onChange={(e) => setCalendarTime(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Save Action Buttons */}
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={resetEditor}
                  disabled={saving}
                >
                  Cancelar
                </Button>

                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  disabled={saving || compressing}
                >
                  {saving ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Save className="h-5 w-5" />
                  )}
                  <span>Salvar no aplicativo</span>
                </Button>

                <Button
                  type="button"
                  size="lg"
                  disabled={saving || compressing}
                  onClick={() => void handleSaveDocument(true)}
                >
                  {saving ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <CalendarPlus className="h-6 w-6" />
                  )}
                  <span>Salvar e Abrir no Google Agenda</span>
                </Button>
              </div>
            </CardContent>
          </form>
        </Card>
      )}

      {/* Gallery Filter & Search */}
      <div className="space-y-3">
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar documentos por tipo"
        >
          {FILTER_TIPOS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setFilterTipo(option)}
              className={cn(
                'min-h-[44px] rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer',
                filterTipo === option
                  ? 'border-[#0F766E] bg-[#0F766E] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              )}
            >
              {option}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título, médico ou texto da receita/pedido..."
            aria-label="Buscar receitas e pedidos"
            className="pl-12"
          />
        </div>
      </div>

      {/* Saved Documents Gallery */}
      {loading ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-semibold text-slate-600">
            <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
            <span>Carregando suas receitas e pedidos...</span>
          </CardContent>
        </Card>
      ) : documentos.length === 0 ? (
        <Card className="border-dashed border-slate-300">
          <CardContent className="flex flex-col items-center space-y-4 p-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
              <FileImage className="h-9 w-9" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">
                Nenhuma receita ou pedido salvo ainda
              </h2>
              <p className="max-w-md text-base text-slate-600">
                Toque em <strong>&ldquo;Tirar Foto de Receita ou Pedido&rdquo;</strong>{' '}
                acima para guardar receitas, pedidos de exame e enviar lembretes
                para o Google Agenda.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : filteredDocs.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-base font-medium text-slate-600">
            Nenhum documento encontrado para este filtro.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredDocs.map((doc) => (
            <Card
              key={doc.id}
              className="flex flex-col overflow-hidden border-2 transition-shadow hover:shadow-md"
            >
              <button
                type="button"
                onClick={() => {
                  setViewingDoc(doc);
                  setZoomLevel(1);
                }}
                className="group relative block h-48 w-full overflow-hidden bg-slate-100 text-left cursor-pointer"
              >
                {doc.imagem_url ? (
                  <img
                    src={doc.imagem_url}
                    alt={doc.titulo}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-400">
                    <FileImage className="h-12 w-12" />
                  </div>
                )}
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-xl bg-slate-900/80 px-3 py-1.5 text-xs font-bold text-white">
                  <ZoomIn className="h-4 w-4" />
                  Abrir foto
                </span>
              </button>

              <CardContent className="flex flex-1 flex-col justify-between space-y-3 p-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-xs font-extrabold',
                        TIPO_BADGE_STYLE[doc.tipo]
                      )}
                    >
                      {doc.tipo}
                    </span>

                    {doc.enviado_google_agenda && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-[#16A34A]">
                        <CalendarCheck2 className="h-3.5 w-3.5" />
                        No Google Agenda
                      </span>
                    )}
                  </div>

                  <h3 className="text-lg font-extrabold leading-snug text-slate-900">
                    {doc.titulo}
                  </h3>

                  <div className="space-y-0.5 text-sm text-slate-600">
                    {doc.data_documento && (
                      <p>Data: {formatDateBR(doc.data_documento)}</p>
                    )}
                    {doc.medico && <p>Médico: {doc.medico}</p>}
                    {doc.especialidade && <p>{doc.especialidade}</p>}
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setViewingDoc(doc);
                    setZoomLevel(1);
                  }}
                  className="w-full"
                >
                  <ZoomIn className="h-4 w-4" />
                  <span>Ver detalhes e opções</span>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Fullscreen Document Viewer Modal with Zoom */}
      {viewingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="viewer-doc-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/85 p-2 backdrop-blur-sm sm:p-4"
        >
          <div className="modal-max-h flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl border-2 border-slate-200 bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6">
              <div className="min-w-0">
                <span
                  className={cn(
                    'inline-block rounded-lg px-2.5 py-0.5 text-xs font-extrabold',
                    TIPO_BADGE_STYLE[viewingDoc.tipo]
                  )}
                >
                  {viewingDoc.tipo}
                </span>
                <h2
                  id="viewer-doc-title"
                  className="mt-1 truncate text-xl font-extrabold text-slate-900"
                >
                  {viewingDoc.titulo}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setViewingDoc(null)}
                aria-label="Fechar visualizador"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              {viewingDoc.imagem_url && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-600">
                      Zoom da foto: {Math.round(zoomLevel * 100)}%
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(1))))
                        }
                        disabled={zoomLevel <= 1}
                      >
                        <ZoomOut className="h-4 w-4" />
                        <span>Diminuir</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(1))))
                        }
                        disabled={zoomLevel >= 3}
                      >
                        <ZoomIn className="h-4 w-4" />
                        <span>Ampliar</span>
                      </Button>
                    </div>
                  </div>

                  <div className="max-h-[48dvh] overflow-auto rounded-2xl border-2 border-slate-200 bg-slate-900/5 p-2">
                    <img
                      src={viewingDoc.imagem_url}
                      alt={viewingDoc.titulo}
                      style={{
                        width: `${zoomLevel * 100}%`,
                        maxWidth: 'none',
                      }}
                      className="mx-auto block rounded-xl transition-all duration-150"
                    />
                  </div>
                </div>
              )}

              {/* Metadata & Extracted Text */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                {viewingDoc.data_documento && (
                  <p className="text-base">
                    <strong className="text-slate-900">Data:</strong>{' '}
                    {formatDateBR(viewingDoc.data_documento)}
                  </p>
                )}
                {viewingDoc.medico && (
                  <p className="text-base">
                    <strong className="text-slate-900">Médico:</strong>{' '}
                    {viewingDoc.medico}
                  </p>
                )}
                {viewingDoc.especialidade && (
                  <p className="text-base">
                    <strong className="text-slate-900">Especialidade:</strong>{' '}
                    {viewingDoc.especialidade}
                  </p>
                )}
                {viewingDoc.observacoes && (
                  <p className="text-base sm:col-span-2">
                    <strong className="text-slate-900">Observações:</strong>{' '}
                    {viewingDoc.observacoes}
                  </p>
                )}
              </div>

              {viewingDoc.texto_extraido && (
                <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-extrabold uppercase tracking-wide text-slate-600">
                    Texto lido da foto
                  </p>
                  <p className="whitespace-pre-line text-base text-slate-800">
                    {viewingDoc.texto_extraido}
                  </p>
                </div>
              )}

              {/* Quick Google Calendar Box inside Viewer */}
              <div className="space-y-3 rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-4">
                <p className="text-base font-extrabold text-slate-900">
                  Colocar como tarefa/lembrete no Google Agenda
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    type="date"
                    value={viewerCalDate}
                    onChange={(e) => setViewerCalDate(e.target.value)}
                    aria-label="Data para o Google Agenda"
                  />
                  <Input
                    type="time"
                    value={viewerCalTime}
                    onChange={(e) => setViewerCalTime(e.target.value)}
                    aria-label="Horário para o Google Agenda"
                  />
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    type="button"
                    size="default"
                    disabled={busyId === viewingDoc.id}
                    onClick={() => void handleOpenViewerInGoogleAgenda(viewingDoc)}
                  >
                    <CalendarPlus className="h-5 w-5" />
                    <span>Abrir no Google Agenda</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    onClick={() =>
                      downloadDocumentIcs({
                        tipo: viewingDoc.tipo,
                        titulo: viewingDoc.titulo,
                        medico: viewingDoc.medico,
                        especialidade: viewingDoc.especialidade,
                        textoExtraido: viewingDoc.texto_extraido,
                        observacoes: viewingDoc.observacoes,
                        dateStr: viewerCalDate,
                        timeStr: viewerCalTime,
                      })
                    }
                  >
                    <Download className="h-5 w-5" />
                    <span>Baixar (.ics)</span>
                  </Button>
                </div>
              </div>

              {/* Smart Shortcuts + Edit/Delete */}
              <div className="flex flex-wrap gap-2.5 border-t border-slate-200 pt-4">
                {(viewingDoc.tipo === 'Pedido Médico' ||
                  viewingDoc.tipo === 'Exame') && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => goCreateConsultaFromDoc(viewingDoc)}
                  >
                    <Stethoscope className="h-4 w-4 text-[#0F766E]" />
                    <span>Cadastrar em Consultas/Exames</span>
                  </Button>
                )}

                {viewingDoc.tipo === 'Receita' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => goCreateRemedioFromDoc(viewingDoc)}
                  >
                    <Pill className="h-4 w-4 text-[#0F766E]" />
                    <span>Cadastrar remédio desta receita</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openEditDocument(viewingDoc)}
                >
                  <Edit3 className="h-4 w-4" />
                  <span>Editar informações</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmDeleteDoc(viewingDoc)}
                  className="text-[#DC2626] hover:border-red-300 hover:bg-red-50 hover:text-[#DC2626]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Excluir</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-doc-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
        >
          <Card className="modal-max-h w-full max-w-md overflow-y-auto border-2 border-red-200 shadow-2xl">
            <CardContent className="space-y-5 p-6">
              <div className="space-y-2">
                <h2
                  id="delete-doc-title"
                  className="text-2xl font-extrabold text-slate-900"
                >
                  Excluir este documento?
                </h2>
                <p className="text-base text-slate-700">
                  Tem certeza que deseja excluir{' '}
                  <strong>{confirmDeleteDoc.titulo}</strong>? A foto será
                  removida permanentemente.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmDeleteDoc(null)}
                  disabled={busyId === confirmDeleteDoc.id}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleDeleteConfirmed()}
                  disabled={busyId === confirmDeleteDoc.id}
                >
                  {busyId === confirmDeleteDoc.id ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Trash2 className="h-5 w-5" />
                  )}
                  <span>Sim, excluir</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
