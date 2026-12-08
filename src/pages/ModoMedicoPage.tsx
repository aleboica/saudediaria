import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileImage,
  HeartPulse,
  Loader2,
  MessageCircle,
  Phone,
  Pill,
  Plus,
  Printer,
  Save,
  ShieldAlert,
  Stethoscope,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchAllMedicamentos } from '@/lib/medicamentosService';
import { fetchAllConsultas } from '@/lib/consultasService';
import { fetchAllDocumentos } from '@/lib/documentosService';
import {
  calculateAge,
  fetchLast7DaysDoseStats,
  updatePerfilSaude,
} from '@/lib/perfilService';
import type { Consulta, DocumentoMedico, Medicamento } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const TIPOS_SANGUINEOS = [
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'Não sei',
] as const;

const CONDICOES_OPCOES = [
  'Hipertensão',
  'Diabetes',
  'Colesterol alto',
  'Problemas cardíacos',
  'Asma',
  'Artrose/Artrite',
  'Hipotireoidismo',
  'Osteoporose',
] as const;

const ALERGIAS_OPCOES = [
  'Dipirona',
  'Penicilina',
  'AAS/Aspirina',
  'Anti-inflamatórios',
  'Iodo',
  'Lactose',
  'Glúten',
] as const;

function formatDateBR(dateStr: string | null): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function ModoMedicoPage() {
  const { user, perfil, refreshPerfil } = useAuth();

  const [activeTab, setActiveTab] = useState<'resumo' | 'perfil'>('resumo');
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [medicamentosAtivos, setMedicamentosAtivos] = useState<Medicamento[]>(
    []
  );
  const [ultimasConsultas, setUltimasConsultas] = useState<Consulta[]>([]);
  const [documentosRecentes, setDocumentosRecentes] = useState<
    DocumentoMedico[]
  >([]);
  const [doseStats7d, setDoseStats7d] = useState<{
    total: number;
    tomadas: number;
    percentual: number;
  }>({ total: 0, tomadas: 0, percentual: 0 });

  // Quick Photo Modal for Doctor
  const [viewingPhotoDoc, setViewingPhotoDoc] =
    useState<DocumentoMedico | null>(null);
  const [photoZoom, setPhotoZoom] = useState(1);

  // Profile Form State
  const [savingPerfil, setSavingPerfil] = useState(false);
  const [nome, setNome] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [tipoSanguineo, setTipoSanguineo] = useState('Não sei');
  const [peso, setPeso] = useState('');
  const [altura, setAltura] = useState('');
  const [condicoes, setCondicoes] = useState<string[]>([]);
  const [novaCondicao, setNovaCondicao] = useState('');
  const [alergias, setAlergias] = useState<string[]>([]);
  const [alergiasOutros, setAlergiasOutros] = useState('');
  const [convenioMedico, setConvenioMedico] = useState('');
  const [numeroCarteirinha, setNumeroCarteirinha] = useState('');
  const [contatoNome, setContatoNome] = useState('');
  const [contatoParentesco, setContatoParentesco] = useState('');
  const [contatoTelefone, setContatoTelefone] = useState('');
  const [observacoesMedicas, setObservacoesMedicas] = useState('');

  // Hydrate form from perfil
  useEffect(() => {
    if (!perfil && !user) return;
    setNome(perfil?.nome ?? user?.name ?? '');
    setDataNascimento(perfil?.data_nascimento ?? '');
    setTipoSanguineo(perfil?.tipo_sanguineo ?? 'Não sei');
    setPeso(perfil?.peso !== null && perfil?.peso !== undefined ? String(perfil.peso) : '');
    setAltura(
      perfil?.altura !== null && perfil?.altura !== undefined
        ? String(perfil.altura)
        : ''
    );
    setCondicoes(perfil?.condicoes_saude ?? []);
    setAlergias(perfil?.alergias ?? []);
    setAlergiasOutros(perfil?.alergias_outros ?? '');
    setConvenioMedico(perfil?.convenio_medico ?? '');
    setNumeroCarteirinha(perfil?.numero_carteirinha ?? '');
    setContatoNome(perfil?.contato_emergencia_nome ?? '');
    setContatoParentesco(perfil?.contato_emergencia_parentesco ?? '');
    setContatoTelefone(perfil?.contato_emergencia_telefone ?? '');
    setObservacoesMedicas(perfil?.observacoes_medicas ?? '');
  }, [perfil, user]);

  const loadMedicalSummary = useCallback(async () => {
    try {
      setError(null);
      setLoadingData(true);
      const [meds, consultas, docs, stats] = await Promise.all([
        fetchAllMedicamentos(),
        fetchAllConsultas(),
        fetchAllDocumentos(),
        fetchLast7DaysDoseStats(),
      ]);

      setMedicamentosAtivos(meds.filter((m) => m.ativo));
      setUltimasConsultas(
        consultas
          .filter((c) => c.status === 'realizada')
          .sort(
            (a, b) =>
              new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime()
          )
          .slice(0, 5)
      );
      setDocumentosRecentes(docs.slice(0, 5));
      setDoseStats7d(stats);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar o resumo médico.'
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadMedicalSummary();
  }, [loadMedicalSummary]);

  const displayName = perfil?.nome || user?.name || 'Paciente';
  const age = calculateAge(perfil?.data_nascimento ?? null);

  const allAllergies = useMemo(() => {
    const list = [...(perfil?.alergias ?? [])].filter(
      (a) => a && a.toLowerCase() !== 'nenhuma'
    );
    if (perfil?.alergias_outros?.trim()) {
      list.push(perfil.alergias_outros.trim());
    }
    return list;
  }, [perfil?.alergias, perfil?.alergias_outros]);

  const emergencyCleanPhone = perfil?.contato_emergencia_telefone?.replace(
    /[^\d+]/g,
    ''
  );

  function buildWhatsAppShareUrl(): string {
    const lines: string[] = [];
    lines.push(`*RESUMO DE SAÚDE — ${displayName}*`);
    if (age !== null) lines.push(`Idade: ${age} anos`);
    if (perfil?.tipo_sanguineo && perfil.tipo_sanguineo !== 'Não sei') {
      lines.push(`Tipo sanguíneo: ${perfil.tipo_sanguineo}`);
    }
    if (perfil?.convenio_medico) {
      lines.push(
        `Convênio: ${perfil.convenio_medico}${
          perfil.numero_carteirinha ? ` (${perfil.numero_carteirinha})` : ''
        }`
      );
    }

    lines.push('');
    lines.push(
      `*⚠️ ALERGIAS:* ${
        allAllergies.length > 0 ? allAllergies.join(', ') : 'Nenhuma registrada'
      }`
    );

    if (perfil?.condicoes_saude && perfil.condicoes_saude.length > 0) {
      lines.push(`*Condições de saúde:* ${perfil.condicoes_saude.join(', ')}`);
    }

    lines.push('');
    lines.push('*💊 REMÉDIOS EM USO ATUAL:*');
    if (medicamentosAtivos.length === 0) {
      lines.push('- Nenhum remédio ativo cadastrado');
    } else {
      for (const med of medicamentosAtivos) {
        const parts = [
          med.nome,
          med.dosagem,
          med.horarios?.length ? `Horários: ${med.horarios.join(', ')}` : null,
          med.motivo ? `(${med.motivo})` : null,
        ].filter(Boolean);
        lines.push(`- ${parts.join(' • ')}`);
      }
    }

    if (perfil?.contato_emergencia_nome || perfil?.contato_emergencia_telefone) {
      lines.push('');
      lines.push(
        `*📞 Contato de Emergência:* ${[
          perfil.contato_emergencia_nome,
          perfil.contato_emergencia_parentesco
            ? `(${perfil.contato_emergencia_parentesco})`
            : null,
          perfil.contato_emergencia_telefone,
        ]
          .filter(Boolean)
          .join(' ')}`
      );
    }

    lines.push('');
    lines.push('_Enviado pelo aplicativo Saúde Diária_');

    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  function toggleCondicao(item: string) {
    setCondicoes((prev) =>
      prev.includes(item) ? prev.filter((c) => c !== item) : [...prev, item]
    );
  }

  function addCustomCondicao() {
    const clean = novaCondicao.trim();
    if (!clean) return;
    if (!condicoes.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setCondicoes((prev) => [...prev, clean]);
    }
    setNovaCondicao('');
  }

  function toggleAlergia(item: string) {
    setAlergias((prev) => {
      const withoutNone = prev.filter((a) => a !== 'Nenhuma');
      return withoutNone.includes(item)
        ? withoutNone.filter((a) => a !== item)
        : [...withoutNone, item];
    });
  }

  function selectNenhumaAlergia() {
    setAlergias([]);
    setAlergiasOutros('');
  }

  async function handleSavePerfil(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSuccessMsg(null);

    if (!nome.trim()) {
      setError('Digite o nome completo do paciente.');
      return;
    }

    const parsedPeso = peso.trim() ? Number(peso.replace(',', '.')) : null;
    const parsedAltura = altura.trim() ? Number(altura.replace(',', '.')) : null;

    setSavingPerfil(true);
    try {
      await updatePerfilSaude(user.id, {
        nome: nome.trim(),
        data_nascimento: dataNascimento || null,
        tipo_sanguineo: tipoSanguineo || null,
        peso: parsedPeso !== null && !Number.isNaN(parsedPeso) ? parsedPeso : null,
        altura:
          parsedAltura !== null && !Number.isNaN(parsedAltura)
            ? parsedAltura
            : null,
        condicoes_saude: condicoes.length > 0 ? condicoes : null,
        alergias: alergias.length > 0 ? alergias : null,
        alergias_outros: alergiasOutros.trim() || null,
        convenio_medico: convenioMedico.trim() || null,
        numero_carteirinha: numeroCarteirinha.trim() || null,
        contato_emergencia_nome: contatoNome.trim() || null,
        contato_emergencia_parentesco: contatoParentesco.trim() || null,
        contato_emergencia_telefone: contatoTelefone.trim() || null,
        observacoes_medicas: observacoesMedicas.trim() || null,
      });

      await refreshPerfil();
      setSuccessMsg('Perfil de saúde salvo com sucesso! O Modo Médico já está atualizado.');
      setActiveTab('resumo');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar seu perfil de saúde.'
      );
    } finally {
      setSavingPerfil(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Screen Header (hidden on print) */}
      <div className="space-y-4 print:hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
              Modo Médico
            </h1>
            <p className="mt-1 text-base text-slate-600">
              Todas as informações importantes reunidas em um só lugar para
              mostrar ao médico na hora da consulta.
            </p>
          </div>
        </div>

        {/* Big Tabs */}
        <div
          role="tablist"
          aria-label="Seções do Modo Médico"
          className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-slate-200 bg-white p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'resumo'}
            onClick={() => setActiveTab('resumo')}
            className={cn(
              'flex min-h-[54px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold transition-colors cursor-pointer sm:text-base',
              activeTab === 'resumo'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            )}
          >
            <Stethoscope className="h-5 w-5 shrink-0" />
            <span>Mostrar ao Médico</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'perfil'}
            onClick={() => setActiveTab('perfil')}
            className={cn(
              'flex min-h-[54px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold transition-colors cursor-pointer sm:text-base',
              activeTab === 'perfil'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            )}
          >
            <User className="h-5 w-5 shrink-0" />
            <span>Editar Meu Perfil</span>
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950 print:hidden"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#16A34A]" />
            <p className="text-base font-semibold">{successMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Fechar aviso"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-[#DC2626] print:hidden"
        >
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
          <p className="text-base font-semibold">{error}</p>
        </div>
      )}

      {/* ==================== ABA 1: MOSTRAR AO MÉDICO ==================== */}
      {activeTab === 'resumo' && (
        <div className="space-y-5">
          {/* Print & WhatsApp Action Buttons */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:hidden">
            <Button
              type="button"
              size="lg"
              onClick={() => window.print()}
              className="w-full"
            >
              <Printer className="h-6 w-6" />
              <span>Imprimir / Salvar PDF</span>
            </Button>

            <a
              href={buildWhatsAppShareUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="block"
            >
              <Button
                type="button"
                variant="success"
                size="lg"
                className="w-full"
              >
                <MessageCircle className="h-6 w-6" />
                <span>Compartilhar no WhatsApp</span>
              </Button>
            </a>
          </div>

          {/* Print-only title */}
          <div className="hidden border-b-2 border-slate-900 pb-3 print:block">
            <h1 className="text-2xl font-extrabold text-slate-900">
              Saúde Diária — Resumo Médico do Paciente
            </h1>
            <p className="text-sm text-slate-600">
              Emitido em {new Intl.DateTimeFormat('pt-BR').format(new Date())}
            </p>
          </div>

          {/* 1. Patient Identification Card */}
          <Card className="print-avoid-break border-2 border-[#0F766E]">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#0F766E]">
                    Cartão de Saúde do Paciente
                  </p>
                  <h2 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
                    {displayName}
                  </h2>
                  <p className="text-base font-semibold text-slate-700">
                    {age !== null ? `${age} anos` : 'Idade não informada'}
                    {perfil?.data_nascimento
                      ? ` • Nasc.: ${formatDateBR(perfil.data_nascimento)}`
                      : ''}
                  </p>
                </div>

                {perfil?.tipo_sanguineo &&
                  perfil.tipo_sanguineo !== 'Não sei' && (
                    <div className="rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-2 text-center">
                      <p className="text-xs font-bold uppercase text-red-700">
                        Sangue
                      </p>
                      <p className="text-2xl font-extrabold text-[#DC2626]">
                        {perfil.tipo_sanguineo}
                      </p>
                    </div>
                  )}
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Peso / Altura
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {perfil?.peso ? `${perfil.peso} kg` : '—'} /{' '}
                    {perfil?.altura ? `${perfil.altura} cm` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Convênio / SUS
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {perfil?.convenio_medico || 'Não informado'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">
                    Carteirinha
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {perfil?.numero_carteirinha || '—'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 2. Allergies — High-Contrast Red Alert */}
          <Card
            className={cn(
              'print-avoid-break border-2',
              allAllergies.length > 0
                ? 'border-[#DC2626] bg-red-50'
                : 'border-slate-200 bg-white'
            )}
          >
            <CardContent className="flex items-start gap-3.5 p-5">
              <div
                className={cn(
                  'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl',
                  allAllergies.length > 0
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-slate-100 text-slate-600'
                )}
              >
                <ShieldAlert className="h-7 w-7" />
              </div>
              <div className="space-y-2">
                <h3
                  className={cn(
                    'text-xl font-extrabold',
                    allAllergies.length > 0 ? 'text-[#DC2626]' : 'text-slate-900'
                  )}
                >
                  Alergias a Medicamentos e Alimentos
                </h3>
                {allAllergies.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {allAllergies.map((alergia) => (
                      <span
                        key={alergia}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 py-1.5 text-base font-extrabold text-white"
                      >
                        <AlertTriangle className="h-4 w-4" />
                        {alergia}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-base font-semibold text-slate-700">
                    Nenhuma alergia registrada.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* 3. Health Conditions */}
          <Card className="print-avoid-break">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-xl">
                <HeartPulse className="h-6 w-6 text-[#0F766E]" />
                <span>Condições de Saúde e Observações</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {perfil?.condicoes_saude && perfil.condicoes_saude.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {perfil.condicoes_saude.map((cond) => (
                    <span
                      key={cond}
                      className="rounded-xl bg-teal-50 px-3.5 py-1.5 text-base font-bold text-[#0F766E]"
                    >
                      {cond}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-base text-slate-600">
                  Nenhuma condição de saúde registrada.{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('perfil')}
                    className="font-bold text-[#0F766E] underline print:hidden cursor-pointer"
                  >
                    Completar perfil
                  </button>
                </p>
              )}

              {perfil?.observacoes_medicas && (
                <div className="rounded-xl bg-slate-50 p-4 text-base text-slate-800">
                  <strong className="text-slate-900">
                    Observações médicas:
                  </strong>{' '}
                  {perfil.observacoes_medicas}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 4. Active Medications List + 7-day adherence */}
          <Card className="print-avoid-break">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-xl">
                  <Pill className="h-6 w-6 text-[#0F766E]" />
                  <span>
                    Remédios em Uso Atual ({medicamentosAtivos.length})
                  </span>
                </CardTitle>

                {doseStats7d.total > 0 && (
                  <span className="rounded-xl bg-emerald-50 px-3 py-1 text-sm font-extrabold text-[#16A34A]">
                    Últimos 7 dias: {doseStats7d.tomadas}/{doseStats7d.total}{' '}
                    doses tomadas ({doseStats7d.percentual}%)
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {loadingData ? (
                <div className="flex items-center gap-2 text-slate-600">
                  <Loader2 className="h-5 w-5 animate-spin text-[#0F766E]" />
                  <span>Carregando remédios...</span>
                </div>
              ) : medicamentosAtivos.length === 0 ? (
                <p className="text-base text-slate-600">
                  Nenhum remédio ativo cadastrado.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {medicamentosAtivos.map((med) => (
                    <div
                      key={med.id}
                      className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <p className="text-lg font-extrabold text-slate-900">
                          {med.nome}
                          {med.dosagem ? ` — ${med.dosagem}` : ''}
                          {med.forma ? ` (${med.forma})` : ''}
                        </p>
                        {med.instrucoes && (
                          <p className="text-sm font-semibold text-slate-700">
                            Como toma: {med.instrucoes}
                          </p>
                        )}
                        {med.motivo && (
                          <p className="text-sm text-slate-600">
                            Para: {med.motivo}
                            {med.medico_prescritor
                              ? ` • Prescrito por ${med.medico_prescritor}`
                              : ''}
                          </p>
                        )}
                      </div>

                      {med.horarios && med.horarios.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {[...med.horarios].sort().map((h) => (
                            <span
                              key={h}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-sm font-extrabold text-white"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              {h}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 5. Recent Prescriptions & Orders (1-tap photo view for doctor) */}
          <Card className="print-avoid-break">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-xl">
                  <FileImage className="h-6 w-6 text-[#0F766E]" />
                  <span>Receitas e Pedidos Recentes</span>
                </CardTitle>
                <Link
                  to="/receitas"
                  className="text-sm font-bold text-[#0F766E] hover:underline print:hidden"
                >
                  Ver todos
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {documentosRecentes.length === 0 ? (
                <p className="text-base text-slate-600">
                  Nenhuma foto de receita ou pedido salva ainda.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {documentosRecentes.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-base font-extrabold text-slate-900">
                          {doc.tipo}: {doc.titulo}
                        </p>
                        <p className="text-sm text-slate-600">
                          {[
                            doc.data_documento
                              ? formatDateBR(doc.data_documento)
                              : null,
                            doc.medico,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      </div>

                      {doc.imagem_url && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setViewingPhotoDoc(doc);
                            setPhotoZoom(1);
                          }}
                          className="print:hidden"
                        >
                          <ZoomIn className="h-4 w-4" />
                          <span>Ver foto</span>
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 6. Recent Completed Appointments */}
          <Card className="print-avoid-break">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-xl">
                <CalendarDays className="h-6 w-6 text-[#0F766E]" />
                <span>Últimas Consultas Registradas</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {ultimasConsultas.length === 0 ? (
                <p className="text-base text-slate-600">
                  Nenhuma consulta concluída registrada ainda.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {ultimasConsultas.map((c) => (
                    <div key={c.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                      <p className="text-base font-extrabold text-slate-900">
                        {formatDateBR(c.data_hora.slice(0, 10))} —{' '}
                        {c.especialidade}
                        {c.nome_medico ? ` (${c.nome_medico})` : ''}
                      </p>
                      {c.observacoes && (
                        <p className="text-sm text-slate-700">{c.observacoes}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 7. Emergency Contact */}
          <Card className="print-avoid-break border-2 border-amber-200 bg-amber-50/50">
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                  Contato de Emergência
                </p>
                {perfil?.contato_emergencia_nome ||
                perfil?.contato_emergencia_telefone ? (
                  <>
                    <p className="text-xl font-extrabold text-slate-900">
                      {perfil.contato_emergencia_nome || 'Familiar / Cuidador'}
                      {perfil.contato_emergencia_parentesco
                        ? ` (${perfil.contato_emergencia_parentesco})`
                        : ''}
                    </p>
                    {perfil.contato_emergencia_telefone && (
                      <p className="text-lg font-bold text-slate-800">
                        {perfil.contato_emergencia_telefone}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-base text-slate-700">
                    Nenhum contato de emergência cadastrado ainda.{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('perfil')}
                      className="font-bold text-[#0F766E] underline print:hidden cursor-pointer"
                    >
                      Adicionar agora
                    </button>
                  </p>
                )}
              </div>

              {emergencyCleanPhone && (
                <a href={`tel:${emergencyCleanPhone}`} className="print:hidden">
                  <Button type="button" variant="destructive" size="lg">
                    <Phone className="h-6 w-6" />
                    <span>Ligar agora</span>
                  </Button>
                </a>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ==================== ABA 2: EDITAR MEU PERFIL DE SAÚDE ==================== */}
      {activeTab === 'perfil' && (
        <form onSubmit={handleSavePerfil} className="space-y-6" noValidate>
          {/* Dados Pessoais */}
          <Card>
            <CardHeader>
              <CardTitle className="text-xl text-[#0F766E]">
                1. Dados Pessoais
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="perfil-nome">Nome completo *</Label>
                <Input
                  id="perfil-nome"
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="perfil-nasc">Data de nascimento</Label>
                  <Input
                    id="perfil-nasc"
                    type="date"
                    value={dataNascimento}
                    onChange={(e) => setDataNascimento(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="perfil-peso">Peso (kg)</Label>
                  <Input
                    id="perfil-peso"
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    placeholder="Ex: 68"
                    value={peso}
                    onChange={(e) => setPeso(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="perfil-altura">Altura (cm)</Label>
                  <Input
                    id="perfil-altura"
                    type="number"
                    inputMode="numeric"
                    placeholder="Ex: 165"
                    value={altura}
                    onChange={(e) => setAltura(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Tipo sanguíneo</Label>
                <div className="flex flex-wrap gap-2">
                  {TIPOS_SANGUINEOS.map((tipo) => (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => setTipoSanguineo(tipo)}
                      className={cn(
                        'min-h-[46px] min-w-[60px] rounded-xl border-2 px-3.5 text-base font-extrabold transition-colors cursor-pointer',
                        tipoSanguineo === tipo
                          ? 'border-[#0F766E] bg-[#0F766E] text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      )}
                    >
                      {tipo}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Condições e Alergias */}
          <Card>
            <CardHeader>
              <CardTitle className="text-xl text-[#0F766E]">
                2. Condições de Saúde e Alergias
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <Label>Condições de saúde (toque nas que você possui)</Label>
                <div className="flex flex-wrap gap-2">
                  {CONDICOES_OPCOES.map((item) => {
                    const selected = condicoes.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleCondicao(item)}
                        className={cn(
                          'min-h-[46px] rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer',
                          selected
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        )}
                      >
                        {selected ? `✓ ${item}` : item}
                      </button>
                    );
                  })}
                  {condicoes
                    .filter(
                      (c) =>
                        !(CONDICOES_OPCOES as readonly string[]).includes(c)
                    )
                    .map((custom) => (
                      <button
                        key={custom}
                        type="button"
                        onClick={() => toggleCondicao(custom)}
                        className="min-h-[46px] rounded-xl border-2 border-[#0F766E] bg-[#0F766E] px-4 text-sm font-bold text-white cursor-pointer"
                      >
                        ✓ {custom} ×
                      </button>
                    ))}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    type="text"
                    value={novaCondicao}
                    onChange={(e) => setNovaCondicao(e.target.value)}
                    placeholder="Adicionar outra condição de saúde..."
                    aria-label="Adicionar outra condição de saúde"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={addCustomCondicao}
                  >
                    <Plus className="h-5 w-5" />
                    <span>Adicionar</span>
                  </Button>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border-2 border-red-200 bg-red-50/40 p-4">
                <Label className="text-[#DC2626]">
                  Alergias a medicamentos ou alimentos (aparece em destaque para
                  o médico)
                </Label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={selectNenhumaAlergia}
                    className={cn(
                      'min-h-[46px] rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer',
                      alergias.length === 0 && !alergiasOutros.trim()
                        ? 'border-[#16A34A] bg-[#16A34A] text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    )}
                  >
                    Nenhuma
                  </button>
                  {ALERGIAS_OPCOES.map((item) => {
                    const selected = alergias.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleAlergia(item)}
                        className={cn(
                          'min-h-[46px] rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer',
                          selected
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                        )}
                      >
                        {selected ? `⚠️ ${item}` : item}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="perfil-alergias-outros" className="text-sm">
                    Outras alergias (opcional)
                  </Label>
                  <Input
                    id="perfil-alergias-outros"
                    type="text"
                    placeholder="Ex: Amoxicilina, frutos do mar, poeira..."
                    value={alergiasOutros}
                    onChange={(e) => setAlergiasOutros(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="perfil-obs">Observações médicas gerais</Label>
                <textarea
                  id="perfil-obs"
                  rows={3}
                  value={observacoesMedicas}
                  onChange={(e) => setObservacoesMedicas(e.target.value)}
                  placeholder="Ex: Usa marca-passo, cirurgia no quadril em 2022, dificuldade auditiva no ouvido esquerdo..."
                  className="flex w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/25"
                />
              </div>
            </CardContent>
          </Card>

          {/* Convênio & Contato de Emergência */}
          <Card>
            <CardHeader>
              <CardTitle className="text-xl text-[#0F766E]">
                3. Convênio e Contato de Emergência
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="perfil-convenio">Convênio médico / SUS</Label>
                  <Input
                    id="perfil-convenio"
                    type="text"
                    placeholder="Ex: Unimed, Bradesco Saúde, SUS"
                    value={convenioMedico}
                    onChange={(e) => setConvenioMedico(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="perfil-carteirinha">
                    Número da carteirinha / Cartão SUS
                  </Label>
                  <Input
                    id="perfil-carteirinha"
                    type="text"
                    placeholder="Digite o número da carteirinha"
                    value={numeroCarteirinha}
                    onChange={(e) => setNumeroCarteirinha(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="perfil-emerg-nome">
                    Nome do contato de emergência
                  </Label>
                  <Input
                    id="perfil-emerg-nome"
                    type="text"
                    placeholder="Ex: Ana Paula"
                    value={contatoNome}
                    onChange={(e) => setContatoNome(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="perfil-emerg-par">Parentesco</Label>
                  <Input
                    id="perfil-emerg-par"
                    type="text"
                    placeholder="Ex: Filha, Filho, Cuidador"
                    value={contatoParentesco}
                    onChange={(e) => setContatoParentesco(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="perfil-emerg-tel">Telefone</Label>
                  <Input
                    id="perfil-emerg-tel"
                    type="tel"
                    inputMode="tel"
                    placeholder="Ex: (11) 99999-8888"
                    value={contatoTelefone}
                    onChange={(e) => setContatoTelefone(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setActiveTab('resumo')}
              disabled={savingPerfil}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              size="lg"
              disabled={savingPerfil}
              className="sm:min-w-[260px]"
            >
              {savingPerfil ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin" />
                  <span>Salvando perfil...</span>
                </>
              ) : (
                <>
                  <Save className="h-6 w-6" />
                  <span>Salvar Perfil de Saúde</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Quick Photo Zoom Modal for Doctor Consultation */}
      {viewingPhotoDoc && viewingPhotoDoc.imagem_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="doctor-photo-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/85 p-3 backdrop-blur-sm print:hidden"
        >
          <div className="modal-max-h flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <h2
                id="doctor-photo-title"
                className="truncate text-lg font-extrabold text-slate-900"
              >
                {viewingPhotoDoc.tipo}: {viewingPhotoDoc.titulo}
              </h2>
              <button
                type="button"
                onClick={() => setViewingPhotoDoc(null)}
                aria-label="Fechar foto"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-2.5">
              <span className="text-sm font-bold text-slate-700">
                Zoom: {Math.round(photoZoom * 100)}%
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPhotoZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))
                  }
                  disabled={photoZoom <= 1}
                >
                  <ZoomOut className="h-4 w-4" />
                  <span>Diminuir</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPhotoZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))
                  }
                  disabled={photoZoom >= 3}
                >
                  <ZoomIn className="h-4 w-4" />
                  <span>Ampliar</span>
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-900/5 p-3">
              <img
                src={viewingPhotoDoc.imagem_url}
                alt={viewingPhotoDoc.titulo}
                style={{ width: `${photoZoom * 100}%`, maxWidth: 'none' }}
                className="mx-auto block rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
