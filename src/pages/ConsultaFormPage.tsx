import { useEffect, useState, type FormEvent } from 'react';
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  Loader2,
  Save,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  createConsulta,
  fetchConsultaById,
  getConsultaGoogleCalendarUrl,
  updateConsulta,
} from '@/lib/consultasService';
import { getLocalDateString } from '@/lib/saudeService';
import type { Consulta } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const TIPOS: Consulta['tipo'][] = ['Consulta', 'Exame', 'Retorno', 'Vacina'];

const ESPECIALIDADES_SUGESTOES = [
  'Clínico Geral',
  'Cardiologista',
  'Endocrinologista',
  'Oftalmologista',
  'Ortopedista',
  'Geriatra',
  'Exame de Sangue',
  'Raio-X / Imagem',
] as const;

const PREPARACOES_SUGESTOES = [
  'Jejum de 8h',
  'Jejum de 12h',
  'Levar receitas',
  'Levar exames anteriores',
] as const;

function extractLocalDateAndTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return {
    date: `${year}-${month}-${day}`,
    time: `${hours}:${minutes}`,
  };
}

function combineDateAndTimeToIso(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).toISOString();
}

export function ConsultaFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(id);

  const { user } = useAuth();
  const navigate = useNavigate();

  const [loadingRecord, setLoadingRecord] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialTipoParam = searchParams.get('tipo');
  const initialTipo: Consulta['tipo'] =
    initialTipoParam && TIPOS.includes(initialTipoParam as Consulta['tipo'])
      ? (initialTipoParam as Consulta['tipo'])
      : 'Consulta';

  const [tipo, setTipo] = useState<Consulta['tipo']>(initialTipo);
  const [especialidade, setEspecialidade] = useState(
    () => searchParams.get('especialidade') ?? ''
  );
  const [nomeMedico, setNomeMedico] = useState(
    () => searchParams.get('medico') ?? ''
  );
  const [data, setData] = useState(
    () => searchParams.get('data') || getLocalDateString()
  );
  const [horario, setHorario] = useState('09:00');
  const [localClinica, setLocalClinica] = useState('');
  const [endereco, setEndereco] = useState('');
  const [telefoneLocal, setTelefoneLocal] = useState('');
  const [preparacao, setPreparacao] = useState('');
  const [observacoes, setObservacoes] = useState(
    () => searchParams.get('observacoes') ?? ''
  );
  const [proximoRetorno, setProximoRetorno] = useState('');
  const [status, setStatus] = useState<Consulta['status']>('agendada');
  const [alreadyInGoogle, setAlreadyInGoogle] = useState(false);

  useEffect(() => {
    if (!id) return;
    let mounted = true;

    async function load() {
      try {
        setLoadingRecord(true);
        const item = await fetchConsultaById(id!);
        if (!mounted) return;
        if (!item) {
          setError('Consulta ou exame não encontrado.');
          return;
        }
        const dt = extractLocalDateAndTime(item.data_hora);
        setTipo(item.tipo);
        setEspecialidade(item.especialidade);
        setNomeMedico(item.nome_medico ?? '');
        setData(dt.date);
        setHorario(dt.time);
        setLocalClinica(item.local_clinica ?? '');
        setEndereco(item.endereco ?? '');
        setTelefoneLocal(item.telefone_local ?? '');
        setPreparacao(item.preparacao ?? '');
        setObservacoes(item.observacoes ?? '');
        setProximoRetorno(item.proximo_retorno ?? '');
        setStatus(item.status);
        setAlreadyInGoogle(item.adicionado_google_agenda);
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar os dados.'
          );
        }
      } finally {
        if (mounted) setLoadingRecord(false);
      }
    }

    void load();
    return () => {
      mounted = false;
    };
  }, [id]);

  function togglePreparacaoPreset(preset: string) {
    const current = preparacao.trim();
    if (!current) {
      setPreparacao(preset);
      return;
    }

    const parts = current
      .split(' • ')
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.some((p) => p.toLowerCase() === preset.toLowerCase())) {
      setPreparacao(
        parts
          .filter((p) => p.toLowerCase() !== preset.toLowerCase())
          .join(' • ')
      );
    } else {
      setPreparacao([...parts, preset].join(' • '));
    }
  }

  async function saveRecord(openGoogleAfterSave: boolean) {
    setError(null);
    if (!user) return;

    const cleanEsp = especialidade.trim();
    if (!cleanEsp) {
      setError('Informe a especialidade ou o nome do exame.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (!data || !horario) {
      setError('Informe a data e o horário.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Open blank window synchronously on click so Safari/iOS/Firefox never block the popup after await
    const pendingCalendarWindow = openGoogleAfterSave
      ? window.open('', '_blank')
      : null;

    setSaving(true);
    try {
      const payload = {
        tipo,
        especialidade: cleanEsp,
        nome_medico: nomeMedico.trim() || null,
        local_clinica: localClinica.trim() || null,
        endereco: endereco.trim() || null,
        telefone_local: telefoneLocal.trim() || null,
        data_hora: combineDateAndTimeToIso(data, horario),
        preparacao: preparacao.trim() || null,
        observacoes: observacoes.trim() || null,
        proximo_retorno: proximoRetorno || null,
        status,
        adicionado_google_agenda: openGoogleAfterSave ? true : alreadyInGoogle,
      };

      const saved =
        isEditing && id
          ? await updateConsulta(id, payload)
          : await createConsulta(user.id, payload);

      let calendarFallbackUrl: string | undefined;
      if (openGoogleAfterSave) {
        const googleUrl = getConsultaGoogleCalendarUrl(saved);
        if (pendingCalendarWindow && !pendingCalendarWindow.closed) {
          pendingCalendarWindow.opener = null;
          pendingCalendarWindow.location.href = googleUrl;
        } else {
          calendarFallbackUrl = googleUrl;
        }
      }

      navigate('/consultas', {
        replace: true,
        state: {
          successMessage: openGoogleAfterSave
            ? calendarFallbackUrl
              ? `${saved.tipo} de ${saved.especialidade} salva! Toque no botão abaixo para abrir no Google Agenda.`
              : `${saved.tipo} de ${saved.especialidade} salva! O Google Agenda foi aberto para você confirmar o lembrete.`
            : isEditing
              ? `${saved.tipo} de ${saved.especialidade} atualizada com sucesso!`
              : `${saved.tipo} de ${saved.especialidade} agendada com sucesso!`,
          calendarFallbackUrl,
        },
      });
    } catch (err) {
      if (pendingCalendarWindow && !pendingCalendarWindow.closed) {
        pendingCalendarWindow.close();
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar. Tente novamente.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void saveRecord(false);
  }

  if (loadingRecord) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-semibold text-slate-600">
          <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
          <span>Carregando agendamento...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <Link
          to="/consultas"
          className="inline-flex min-h-[44px] items-center gap-2 text-base font-bold text-[#0F766E] hover:underline"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Voltar para Consultas</span>
        </Link>

        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          {isEditing ? 'Editar Consulta ou Exame' : 'Nova Consulta ou Exame'}
        </h1>
        <p className="text-base text-slate-600">
          Preencha os dados e, se quiser, já abra direto no Google Agenda ao
          salvar.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-base font-semibold text-[#DC2626]"
        >
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="space-y-6" noValidate>
        {/* Bloco 1: O quê e Quando */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl text-[#0F766E]">
              1. Tipo, Especialidade e Horário
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Tipo de compromisso *</Label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {TIPOS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTipo(option)}
                    aria-pressed={tipo === option}
                    className={cn(
                      'min-h-[52px] rounded-xl border-2 px-4 text-base font-extrabold transition-colors cursor-pointer',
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

            <div className="space-y-2.5">
              <Label htmlFor="consulta-esp">
                Especialidade ou Nome do Exame *
              </Label>
              <Input
                id="consulta-esp"
                type="text"
                placeholder="Ex: Cardiologista, Exame de Sangue..."
                value={especialidade}
                onChange={(e) => setEspecialidade(e.target.value)}
                required
              />
              <div className="flex flex-wrap gap-2">
                {ESPECIALIDADES_SUGESTOES.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setEspecialidade(sug)}
                    className={cn(
                      'min-h-[42px] rounded-xl border-2 px-3.5 text-sm font-bold transition-colors cursor-pointer',
                      especialidade.toLowerCase() === sug.toLowerCase()
                        ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    )}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="consulta-medico">Nome do médico (opcional)</Label>
              <Input
                id="consulta-medico"
                type="text"
                placeholder="Ex: Dr. Roberto Silva"
                value={nomeMedico}
                onChange={(e) => setNomeMedico(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="consulta-data">Data *</Label>
                <Input
                  id="consulta-data"
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="consulta-hora">Horário *</Label>
                <Input
                  id="consulta-hora"
                  type="time"
                  value={horario}
                  onChange={(e) => setHorario(e.target.value)}
                  required
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Bloco 2: Local e Contato */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl text-[#0F766E]">
              2. Local e Telefone
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="consulta-local">
                Local / Clínica / Hospital / Laboratório
              </Label>
              <Input
                id="consulta-local"
                type="text"
                placeholder="Ex: Clínica Santa Clara, Laboratório Fleury"
                value={localClinica}
                onChange={(e) => setLocalClinica(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="consulta-endereco">Endereço</Label>
              <Input
                id="consulta-endereco"
                type="text"
                placeholder="Ex: Rua das Flores, 250 - Centro"
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="consulta-tel">Telefone da clínica</Label>
              <Input
                id="consulta-tel"
                type="tel"
                inputMode="tel"
                placeholder="Ex: (11) 3333-4444"
                value={telefoneLocal}
                onChange={(e) => setTelefoneLocal(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Bloco 3: Preparação e Anotações */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl text-[#0F766E]">
              3. Preparação e Observações
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2.5">
              <Label htmlFor="consulta-prep">Preparação necessária</Label>
              <div className="flex flex-wrap gap-2">
                {PREPARACOES_SUGESTOES.map((preset) => {
                  const selected = preparacao
                    .toLowerCase()
                    .includes(preset.toLowerCase());
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => togglePreparacaoPreset(preset)}
                      aria-pressed={selected}
                      className={cn(
                        'min-h-[44px] rounded-xl border-2 px-4 text-sm font-bold transition-colors cursor-pointer',
                        selected
                          ? 'border-[#D97706] bg-amber-50 text-[#B45309]'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      )}
                    >
                      {selected ? `✓ ${preset}` : `+ ${preset}`}
                    </button>
                  );
                })}
              </div>
              <Input
                id="consulta-prep"
                type="text"
                placeholder="Ex: Jejum de 12 horas, levar carteirinha e exames antigos"
                value={preparacao}
                onChange={(e) => setPreparacao(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="consulta-obs">
                Anotações / Observações (sintomas ou orientações do médico)
              </Label>
              <textarea
                id="consulta-obs"
                rows={3}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: Perguntar sobre dor no joelho direito, mostrar exames de outubro..."
                className="flex w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/25"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="consulta-retorno">
                  Próximo retorno (opcional)
                </Label>
                <Input
                  id="consulta-retorno"
                  type="date"
                  value={proximoRetorno}
                  onChange={(e) => setProximoRetorno(e.target.value)}
                />
              </div>

              {isEditing && (
                <div className="space-y-2">
                  <Label htmlFor="consulta-status">Status</Label>
                  <select
                    id="consulta-status"
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as Consulta['status'])
                    }
                    className="flex min-h-[52px] w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/25"
                  >
                    <option value="agendada">Agendada (Próxima)</option>
                    <option value="realizada">Realizada (Histórico)</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Submit Actions */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link to="/consultas" className="w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              disabled={saving}
            >
              Cancelar
            </Button>
          </Link>

          <Button
            type="submit"
            variant="outline"
            size="lg"
            className="w-full sm:w-auto"
            disabled={saving}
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
            className="w-full sm:w-auto"
            disabled={saving}
            onClick={() => void saveRecord(true)}
          >
            {saving ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <CalendarPlus className="h-6 w-6" />
            )}
            <span>Salvar e abrir no Google Agenda</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
