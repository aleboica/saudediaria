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
  Check,
  Clock,
  Loader2,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAlarm } from '@/contexts/AlarmContext';
import {
  createMedicamento,
  fetchMedicamentoById,
  updateMedicamento,
} from '@/lib/medicamentosService';
import { getLocalDateString } from '@/lib/saudeService';
import type { Medicamento } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const FORMAS = [
  'Comprimido',
  'Cápsula',
  'Gotas',
  'Xarope',
  'Injeção',
  'Pomada',
  'Outro',
] as const;

const CORES = [
  { hex: '#0F766E', label: 'Verde Saúde' },
  { hex: '#0284C7', label: 'Azul Claro' },
  { hex: '#7C3AED', label: 'Roxo' },
  { hex: '#D97706', label: 'Laranja' },
  { hex: '#DC2626', label: 'Vermelho' },
  { hex: '#DB2777', label: 'Rosa' },
] as const;

const HORARIOS_ATALHO = ['07:00', '08:00', '12:00', '18:00', '20:00', '22:00'] as const;

const FREQUENCIAS: Array<{
  value: Medicamento['frequencia'];
  label: string;
  desc: string;
}> = [
  { value: 'diario', label: 'Todos os dias', desc: 'Toca todos os dias nos horários marcados' },
  { value: 'dias_alternados', label: 'Dias alternados', desc: 'Um dia sim, um dia não' },
  { value: 'dias_especificos', label: 'Dias específicos da semana', desc: 'Escolha os dias exatos' },
  { value: 'se_necessario', label: 'Somente se necessário', desc: 'Sem alarme fixo (ex: dor ou febre)' },
];

const DIAS_SEMANA = [
  { code: 'dom', label: 'Dom' },
  { code: 'seg', label: 'Seg' },
  { code: 'ter', label: 'Ter' },
  { code: 'qua', label: 'Qua' },
  { code: 'qui', label: 'Qui' },
  { code: 'sex', label: 'Sex' },
  { code: 'sab', label: 'Sáb' },
] as const;

const INSTRUCOES_ATALHO = [
  'Em jejum',
  'Antes das refeições',
  'Após as refeições',
  'Com bastante água',
  'Antes de dormir',
] as const;

const DURACOES_ATALHO = [5, 7, 10, 14, 30] as const;

function addDaysToDateStr(startDateStr: string, days: number): string {
  const [y, m, d] = startDateStr.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + Math.max(days - 1, 0));
  return getLocalDateString(date);
}

export function RemedioFormPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(id);

  const { user } = useAuth();
  const { refreshTodayDoses } = useAlarm();
  const navigate = useNavigate();

  const [loadingRecord, setLoadingRecord] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bloco 1
  const [nome, setNome] = useState(() => searchParams.get('nome') ?? '');
  const [dosagem, setDosagem] = useState('');
  const [forma, setForma] = useState<string>('Comprimido');
  const [motivo, setMotivo] = useState('');
  const [medicoPrescritor, setMedicoPrescritor] = useState(
    () => searchParams.get('medico') ?? ''
  );
  const [corEtiqueta, setCorEtiqueta] = useState<string>(CORES[0].hex);

  // Bloco 2
  const [horarios, setHorarios] = useState<string[]>(['08:00']);
  const [customTime, setCustomTime] = useState('09:00');
  const [frequencia, setFrequencia] = useState<Medicamento['frequencia']>('diario');
  const [diasSemana, setDiasSemana] = useState<string[]>(['seg', 'qua', 'sex']);
  const [usoContinuo, setUsoContinuo] = useState(true);
  const [dataInicio, setDataInicio] = useState(() => getLocalDateString());
  const [duracaoDias, setDuracaoDias] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [ativo, setAtivo] = useState(true);

  // Bloco 3
  const [instrucoes, setInstrucoes] = useState('');

  useEffect(() => {
    if (!id) return;
    let mounted = true;

    async function load() {
      try {
        setLoadingRecord(true);
        const med = await fetchMedicamentoById(id!);
        if (!mounted) return;
        if (!med) {
          setError('Remédio não encontrado.');
          return;
        }
        setNome(med.nome);
        setDosagem(med.dosagem ?? '');
        setForma(med.forma ?? 'Comprimido');
        setMotivo(med.motivo ?? '');
        setMedicoPrescritor(med.medico_prescritor ?? '');
        setCorEtiqueta(med.cor_etiqueta || CORES[0].hex);
        setHorarios(med.horarios?.length ? [...med.horarios].sort() : []);
        setFrequencia(med.frequencia ?? 'diario');
        setDiasSemana(med.dias_semana ?? ['seg', 'qua', 'sex']);
        setUsoContinuo(med.uso_continuo);
        setDataInicio(med.data_inicio ?? getLocalDateString());
        setDataFim(med.data_fim ?? '');
        setInstrucoes(med.instrucoes ?? '');
        setAtivo(med.ativo);
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar os dados do remédio.'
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

  function addTime(time: string) {
    const clean = time.trim();
    if (!clean) return;
    setHorarios((prev) => {
      if (prev.includes(clean)) return prev;
      return [...prev, clean].sort();
    });
  }

  function togglePresetTime(time: string) {
    setHorarios((prev) => {
      if (prev.includes(time)) {
        return prev.filter((t) => t !== time);
      }
      return [...prev, time].sort();
    });
  }

  function removeTime(time: string) {
    setHorarios((prev) => prev.filter((t) => t !== time));
  }

  function toggleWeekday(code: string) {
    setDiasSemana((prev) =>
      prev.includes(code) ? prev.filter((d) => d !== code) : [...prev, code]
    );
  }

  function handleDurationChange(daysStr: string) {
    setDuracaoDias(daysStr);
    const num = Number(daysStr);
    if (!Number.isNaN(num) && num > 0 && dataInicio) {
      setDataFim(addDaysToDateStr(dataInicio, num));
    }
  }

  function handleStartDateChange(newStart: string) {
    setDataInicio(newStart);
    const num = Number(duracaoDias);
    if (!Number.isNaN(num) && num > 0 && newStart) {
      setDataFim(addDaysToDateStr(newStart, num));
    }
  }

  function toggleInstructionPreset(preset: string) {
    const current = instrucoes.trim();
    if (!current) {
      setInstrucoes(preset);
      return;
    }

    const parts = current
      .split(' • ')
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.some((p) => p.toLowerCase() === preset.toLowerCase())) {
      setInstrucoes(
        parts
          .filter((p) => p.toLowerCase() !== preset.toLowerCase())
          .join(' • ')
      );
    } else {
      setInstrucoes([...parts, preset].join(' • '));
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!user) return;

    const cleanNome = nome.trim();
    if (!cleanNome) {
      setError('Digite o nome do remédio para continuar.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (frequencia !== 'se_necessario' && horarios.length === 0) {
      setError('Adicione pelo menos 1 horário para o alarme tocar.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (frequencia === 'dias_especificos' && diasSemana.length === 0) {
      setError('Selecione pelo menos um dia da semana.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nome: cleanNome,
        dosagem: dosagem.trim() || null,
        forma: forma || null,
        horarios: frequencia === 'se_necessario' ? [] : [...horarios].sort(),
        frequencia,
        dias_semana: frequencia === 'dias_especificos' ? diasSemana : null,
        uso_continuo: usoContinuo,
        data_inicio: usoContinuo ? dataInicio || getLocalDateString() : dataInicio || getLocalDateString(),
        data_fim: usoContinuo ? null : dataFim || null,
        instrucoes: instrucoes.trim() || null,
        motivo: motivo.trim() || null,
        medico_prescritor: medicoPrescritor.trim() || null,
        cor_etiqueta: corEtiqueta,
        ativo,
      };

      if (isEditing && id) {
        await updateMedicamento(user.id, id, payload);
      } else {
        await createMedicamento(user.id, payload);
      }

      await refreshTodayDoses();

      navigate('/remedios', {
        replace: true,
        state: {
          successMessage: isEditing
            ? `${cleanNome} atualizado com sucesso! Os horários de hoje já foram sincronizados.`
            : `${cleanNome} cadastrado com sucesso! Os horários de hoje já aparecem na tela Hoje.`,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o remédio. Tente novamente.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  if (loadingRecord) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-semibold text-slate-600">
          <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
          <span>Carregando dados do remédio...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <Link
          to="/remedios"
          className="inline-flex min-h-[44px] items-center gap-2 text-base font-bold text-[#0F766E] hover:underline"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Voltar para Meus Remédios</span>
        </Link>

        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          {isEditing ? 'Editar Remédio' : 'Adicionar Novo Remédio'}
        </h1>
        <p className="text-base text-slate-600">
          Preencha os campos abaixo com calma. Só o nome e o horário são
          obrigatórios.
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

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        {/* Bloco 1 — Qual é o remédio? */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl text-[#0F766E]">
              1. Qual é o remédio?
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="med-nome">Nome do remédio *</Label>
              <Input
                id="med-nome"
                type="text"
                placeholder="Ex: Losartana Potássica"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="med-dosagem">Dosagem</Label>
              <Input
                id="med-dosagem"
                type="text"
                placeholder="Ex: 50mg, 1 comprimido, 15 gotas"
                value={dosagem}
                onChange={(e) => setDosagem(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Forma do medicamento</Label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {FORMAS.map((option) => {
                  const selected = forma === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setForma(option)}
                      aria-pressed={selected}
                      className={cn(
                        'min-h-[50px] rounded-xl border-2 px-3 py-2 text-base font-bold transition-colors cursor-pointer',
                        selected
                          ? 'border-[#0F766E] bg-[#0F766E] text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      )}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="med-motivo">Para que serve / Motivo</Label>
                <Input
                  id="med-motivo"
                  type="text"
                  placeholder="Ex: Pressão alta, Colesterol"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="med-medico">Médico que receitou (opcional)</Label>
                <Input
                  id="med-medico"
                  type="text"
                  placeholder="Ex: Dr. Roberto (Cardiologista)"
                  value={medicoPrescritor}
                  onChange={(e) => setMedicoPrescritor(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Cor de identificação visual</Label>
              <p className="text-sm text-slate-600">
                Escolha uma cor para reconhecer este remédio rapidamente na tela.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                {CORES.map((cor) => {
                  const selected = corEtiqueta === cor.hex;
                  return (
                    <button
                      key={cor.hex}
                      type="button"
                      onClick={() => setCorEtiqueta(cor.hex)}
                      aria-label={`Cor ${cor.label}`}
                      aria-pressed={selected}
                      className={cn(
                        'flex h-13 w-13 items-center justify-center rounded-full border-4 transition-transform cursor-pointer',
                        selected
                          ? 'scale-110 border-slate-900 shadow-md'
                          : 'border-white ring-2 ring-slate-200 hover:scale-105'
                      )}
                      style={{ backgroundColor: cor.hex }}
                    >
                      {selected && <Check className="h-6 w-6 text-white" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Bloco 2 — Horários e Frequência */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl text-[#0F766E]">
              2. Horários e Frequência
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Frequência */}
            <div className="space-y-2">
              <Label>Com que frequência você toma?</Label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {FREQUENCIAS.map((item) => {
                  const selected = frequencia === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setFrequencia(item.value)}
                      aria-pressed={selected}
                      className={cn(
                        'flex min-h-[64px] flex-col items-start justify-center rounded-xl border-2 px-4 py-3 text-left transition-colors cursor-pointer',
                        selected
                          ? 'border-[#0F766E] bg-teal-50 text-slate-900'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      )}
                    >
                      <span className="text-base font-extrabold">
                        {item.label}
                      </span>
                      <span className="text-sm text-slate-600">{item.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dias específicos */}
            {frequencia === 'dias_especificos' && (
              <div className="space-y-2 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4">
                <Label>Escolha os dias da semana *</Label>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {DIAS_SEMANA.map((day) => {
                    const selected = diasSemana.includes(day.code);
                    return (
                      <button
                        key={day.code}
                        type="button"
                        onClick={() => toggleWeekday(day.code)}
                        aria-pressed={selected}
                        className={cn(
                          'min-h-[50px] rounded-xl border-2 text-base font-extrabold transition-colors cursor-pointer',
                          selected
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                        )}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Horários */}
            {frequencia !== 'se_necessario' && (
              <div className="space-y-4 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4">
                <div className="space-y-1">
                  <Label>Horários do dia *</Label>
                  <p className="text-sm text-slate-600">
                    Toque nos horários prontos abaixo ou escolha qualquer outro
                    horário.
                  </p>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-2">
                  {HORARIOS_ATALHO.map((time) => {
                    const active = horarios.includes(time);
                    return (
                      <button
                        key={time}
                        type="button"
                        onClick={() => togglePresetTime(time)}
                        aria-pressed={active}
                        className={cn(
                          'inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border-2 px-4 py-2 text-base font-extrabold transition-colors cursor-pointer',
                          active
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                        )}
                      >
                        <Clock className="h-4 w-4" />
                        <span>{time}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Time Adder */}
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor="custom-time" className="text-sm">
                      Outro horário
                    </Label>
                    <Input
                      id="custom-time"
                      type="time"
                      value={customTime}
                      onChange={(e) => setCustomTime(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => addTime(customTime)}
                  >
                    <Plus className="h-5 w-5" />
                    <span>Adicionar horário</span>
                  </Button>
                </div>

                {/* Selected Times Chips */}
                <div className="space-y-2 pt-1">
                  <p className="text-sm font-bold text-slate-700">
                    Horários selecionados ({horarios.length}):
                  </p>
                  {horarios.length === 0 ? (
                    <p className="text-sm font-medium text-amber-800">
                      Nenhum horário selecionado ainda. Toque em um horário acima.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      {horarios.map((time) => (
                        <span
                          key={time}
                          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-slate-900 pl-4 pr-2 text-base font-extrabold text-white"
                        >
                          <Clock className="h-4 w-4" />
                          <span>{time}</span>
                          <button
                            type="button"
                            onClick={() => removeTime(time)}
                            aria-label={`Remover horário ${time}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-red-500 cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Uso contínuo */}
            <div className="space-y-3">
              <Label>Este remédio é de uso contínuo (todos os meses)?</Label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setUsoContinuo(true)}
                  aria-pressed={usoContinuo}
                  className={cn(
                    'min-h-[54px] rounded-xl border-2 px-4 py-3 text-base font-extrabold transition-colors cursor-pointer',
                    usoContinuo
                      ? 'border-[#0F766E] bg-[#0F766E] text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  )}
                >
                  Sim, uso contínuo
                </button>
                <button
                  type="button"
                  onClick={() => setUsoContinuo(false)}
                  aria-pressed={!usoContinuo}
                  className={cn(
                    'min-h-[54px] rounded-xl border-2 px-4 py-3 text-base font-extrabold transition-colors cursor-pointer',
                    !usoContinuo
                      ? 'border-[#0F766E] bg-[#0F766E] text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  )}
                >
                  Não, por tempo certo
                </button>
              </div>

              {!usoContinuo && (
                <div className="space-y-4 rounded-2xl border-2 border-slate-200 bg-slate-50 p-4">
                  <div className="space-y-2">
                    <Label>Por quantos dias? (atalho rápido)</Label>
                    <div className="flex flex-wrap gap-2">
                      {DURACOES_ATALHO.map((days) => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => handleDurationChange(String(days))}
                          className={cn(
                            'min-h-[44px] rounded-xl border-2 px-4 text-sm font-extrabold transition-colors cursor-pointer',
                            duracaoDias === String(days)
                              ? 'border-[#0F766E] bg-[#0F766E] text-white'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                          )}
                        >
                          {days} dias
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="med-inicio">Data de início</Label>
                      <Input
                        id="med-inicio"
                        type="date"
                        value={dataInicio}
                        onChange={(e) => handleStartDateChange(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="med-dias">Número de dias</Label>
                      <Input
                        id="med-dias"
                        type="number"
                        min={1}
                        max={365}
                        placeholder="Ex: 7"
                        value={duracaoDias}
                        onChange={(e) => handleDurationChange(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="med-fim">Data de término</Label>
                      <Input
                        id="med-fim"
                        type="date"
                        value={dataFim}
                        onChange={(e) => setDataFim(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Bloco 3 — Como tomar */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl text-[#0F766E]">
              3. Como tomar (Instruções)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Atalhos rápidos (toque para adicionar ou remover)</Label>
              <div className="flex flex-wrap gap-2">
                {INSTRUCOES_ATALHO.map((preset) => {
                  const selected = instrucoes
                    .toLowerCase()
                    .includes(preset.toLowerCase());
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => toggleInstructionPreset(preset)}
                      aria-pressed={selected}
                      className={cn(
                        'min-h-[46px] rounded-xl border-2 px-4 py-2 text-sm font-bold transition-colors cursor-pointer',
                        selected
                          ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      )}
                    >
                      {selected ? `✓ ${preset}` : `+ ${preset}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="med-instrucoes">
                Orientação complementar (opcional)
              </Label>
              <textarea
                id="med-instrucoes"
                rows={3}
                value={instrucoes}
                onChange={(e) => setInstrucoes(e.target.value)}
                placeholder="Ex: Tomar em jejum 30 minutos antes do café da manhã..."
                className="flex w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500/25"
              />
            </div>
          </CardContent>
        </Card>

        {/* Submit Actions */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link to="/remedios" className="w-full sm:w-auto">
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
            size="lg"
            className="w-full sm:w-auto sm:min-w-[240px]"
            disabled={saving}
          >
            {saving ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <Save className="h-6 w-6" />
                <span>
                  {isEditing ? 'Salvar alterações' : 'Salvar Remédio'}
                </span>
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
