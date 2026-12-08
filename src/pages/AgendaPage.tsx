import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  BellRing,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileImage,
  Home,
  Loader2,
  Pill,
  Printer,
  RefreshCw,
  Stethoscope,
  Undo2,
  Upload,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAlarm } from '@/contexts/AlarmContext';
import {
  createConsulta,
  fetchAllConsultas,
  getConsultaGoogleCalendarUrl,
} from '@/lib/consultasService';
import {
  buildDocumentGoogleCalendarUrl,
  fetchAllDocumentos,
} from '@/lib/documentosService';
import {
  buildBillGoogleCalendarUrl,
  buildRentalGoogleCalendarUrl,
  classifyDueState,
  fetchAndSyncBillsForMonth,
  fetchAndSyncRentalsForMonth,
  formatCurrencyBRL,
  formatMonthLabel,
  formatShortDateBR,
  getMonthKey,
  markBillPaid,
  markRentalReceived,
  shiftMonthKey,
  undoBillPaid,
  undoRentalReceived,
  updateFinancialBill,
  updatePerfilHelperAndGoogleSettings,
  updateRentalIncome,
} from '@/lib/financeiroService';
import {
  buildOpenGoogleCalendarHomeUrl,
  downloadMultipleEventsIcs,
  parseIcsContent,
  type CalendarEventParams,
} from '@/lib/googleCalendar';
import {
  formatTimeHHMM,
  getLocalDateString,
  getSaudacaoPorHorario,
  parseScheduledDateTime,
} from '@/lib/saudeService';
import type {
  Consulta,
  DocumentoMedico,
  FinancialBill,
  RentalIncome,
  TamanhoFonte,
} from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type AgendaItem =
  | {
      kind: 'consulta';
      id: string;
      dateStr: string;
      timeStr: string;
      data: Consulta;
    }
  | {
      kind: 'documento';
      id: string;
      dateStr: string;
      timeStr: string;
      data: DocumentoMedico;
    }
  | {
      kind: 'bill';
      id: string;
      dateStr: string;
      timeStr: string;
      data: FinancialBill;
    }
  | {
      kind: 'rental';
      id: string;
      dateStr: string;
      timeStr: string;
      data: RentalIncome;
    };

const FONT_ORDER: TamanhoFonte[] = ['normal', 'grande', 'extra_grande'];

export function AgendaPage() {
  const { user, perfil, fontSize, setFontSize, refreshPerfil } = useAuth();
  const {
    doses,
    loadingDoses,
    busyDoseId,
    alarmEnabled,
    notificationPermission,
    confirmTaken,
    snooze10Minutes,
    undoTaken,
    enableAlarmAndNotifications,
    testAlarmSound,
    triggerTestAlarmModal,
  } = useAlarm();

  const icsInputRef = useRef<HTMLInputElement>(null);

  const [monthKey, setMonthKey] = useState(() => getMonthKey());
  const [categoryFilter, setCategoryFilter] = useState<
    'todos' | 'saude' | 'financeiro'
  >('todos');
  const [loadingAgenda, setLoadingAgenda] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [documentos, setDocumentos] = useState<DocumentoMedico[]>([]);
  const [bills, setBills] = useState<FinancialBill[]>([]);
  const [rentals, setRentals] = useState<RentalIncome[]>([]);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Google Agenda pairing panel
  const [showGooglePanel, setShowGooglePanel] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('');
  const [savingGoogleEmail, setSavingGoogleEmail] = useState(false);
  const [importingIcs, setImportingIcs] = useState(false);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setGoogleEmailInput(perfil?.google_agenda_email ?? user?.email ?? '');
  }, [perfil?.google_agenda_email, user?.email]);

  const loadMonthAgenda = useCallback(async () => {
    if (!user) return;
    try {
      setError(null);
      setLoadingAgenda(true);
      const [allConsultas, allDocs, monthBills, monthRentals] =
        await Promise.all([
          fetchAllConsultas(),
          fetchAllDocumentos(),
          fetchAndSyncBillsForMonth(user.id, monthKey),
          fetchAndSyncRentalsForMonth(user.id, monthKey),
        ]);

      setConsultas(allConsultas);
      setDocumentos(allDocs);
      setBills(monthBills);
      setRentals(monthRentals);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar sua agenda do mês.'
      );
    } finally {
      setLoadingAgenda(false);
    }
  }, [user, monthKey]);

  useEffect(() => {
    void loadMonthAgenda();
  }, [loadMonthAgenda]);

  const firstName = useMemo(() => {
    const full = (perfil?.nome || user?.name || 'Usuário').trim();
    return full.split(/\s+/)[0] || full;
  }, [perfil?.nome, user?.name]);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  const currentFontIdx = FONT_ORDER.indexOf(fontSize);
  const pairedEmail = perfil?.google_agenda_email || null;

  // Build unified monthly agenda items
  const allMonthItems = useMemo<AgendaItem[]>(() => {
    const items: AgendaItem[] = [];

    for (const c of consultas) {
      if (c.status === 'cancelada') continue;
      const dt = new Date(c.data_hora);
      const itemMonth = getMonthKey(dt);
      if (itemMonth !== monthKey) continue;
      items.push({
        kind: 'consulta',
        id: `consulta-${c.id}`,
        dateStr: getLocalDateString(dt),
        timeStr: formatTimeHHMM(dt),
        data: c,
      });
    }

    for (const doc of documentos) {
      const reminderDate =
        typeof doc.dados_extraidos?.data_lembrete === 'string'
          ? doc.dados_extraidos.data_lembrete
          : doc.data_documento;
      if (!reminderDate || !reminderDate.startsWith(monthKey)) continue;
      const reminderTime =
        typeof doc.dados_extraidos?.hora_lembrete === 'string'
          ? doc.dados_extraidos.hora_lembrete
          : '09:00';
      items.push({
        kind: 'documento',
        id: `doc-${doc.id}`,
        dateStr: reminderDate,
        timeStr: reminderTime,
        data: doc,
      });
    }

    for (const bill of bills) {
      items.push({
        kind: 'bill',
        id: `bill-${bill.id}`,
        dateStr: bill.data_vencimento,
        timeStr: '09:00',
        data: bill,
      });
    }

    for (const rental of rentals) {
      items.push({
        kind: 'rental',
        id: `rental-${rental.id}`,
        dateStr: rental.data_prevista,
        timeStr: '10:00',
        data: rental,
      });
    }

    items.sort((a, b) => {
      const cmpDate = a.dateStr.localeCompare(b.dateStr);
      if (cmpDate !== 0) return cmpDate;
      return a.timeStr.localeCompare(b.timeStr);
    });

    return items;
  }, [consultas, documentos, bills, rentals, monthKey]);

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'todos') return allMonthItems;
    if (categoryFilter === 'saude') {
      return allMonthItems.filter(
        (i) => i.kind === 'consulta' || i.kind === 'documento'
      );
    }
    return allMonthItems.filter(
      (i) => i.kind === 'bill' || i.kind === 'rental'
    );
  }, [allMonthItems, categoryFilter]);

  // Financial quick alerts for the month
  const financeSummary = useMemo(() => {
    let venceHoje = 0;
    let atrasado = 0;
    let resolvido = 0;

    for (const b of bills) {
      const state = classifyDueState(b.data_vencimento, b.status === 'pago');
      if (state === 'hoje') venceHoje += 1;
      else if (state === 'atrasado') atrasado += 1;
      else if (state === 'resolvido') resolvido += 1;
    }

    for (const r of rentals) {
      const state = classifyDueState(r.data_prevista, r.status === 'recebido');
      if (state === 'hoje') venceHoje += 1;
      else if (state === 'atrasado') atrasado += 1;
      else if (state === 'resolvido') resolvido += 1;
    }

    return { venceHoje, atrasado, resolvido };
  }, [bills, rentals]);

  async function handleSaveGooglePairing(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSavingGoogleEmail(true);
    setError(null);
    try {
      await updatePerfilHelperAndGoogleSettings(user.id, {
        google_agenda_email: googleEmailInput.trim() || null,
      });
      await refreshPerfil();
      setNotice(
        googleEmailInput.trim()
          ? `Google Agenda pareado com ${googleEmailInput.trim()}!`
          : 'Pareamento de email do Google Agenda removido.'
      );
      setShowGooglePanel(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o pareamento do Google Agenda.'
      );
    } finally {
      setSavingGoogleEmail(false);
    }
  }

  function handleExportMonthToIcs() {
    const events: CalendarEventParams[] = allMonthItems.map((item) => {
      if (item.kind === 'consulta') {
        return {
          title: `${item.data.tipo}: ${item.data.especialidade}${
            item.data.nome_medico ? ` - ${item.data.nome_medico}` : ''
          }`,
          startDate: new Date(item.data.data_hora),
          location: [item.data.local_clinica, item.data.endereco]
            .filter(Boolean)
            .join(' - '),
          details: [item.data.preparacao, item.data.observacoes]
            .filter(Boolean)
            .join('\n'),
        };
      }
      if (item.kind === 'documento') {
        const [y, m, d] = item.dateStr.split('-').map(Number);
        const [hh, mm] = item.timeStr.split(':').map(Number);
        return {
          title: `${item.data.tipo}: ${item.data.titulo}`,
          startDate: new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0),
          details: item.data.observacoes || item.data.texto_extraido || '',
        };
      }
      if (item.kind === 'bill') {
        const [y, m, d] = item.dateStr.split('-').map(Number);
        return {
          title: `Pagar: ${item.data.nome} (${formatCurrencyBRL(item.data.valor)})`,
          startDate: new Date(y, (m || 1) - 1, d || 1, 9, 0),
          details: `Como pagar: ${item.data.forma_pagamento}${
            item.data.onde_pagar ? ` (${item.data.onde_pagar})` : ''
          }`,
        };
      }
      const [y, m, d] = item.dateStr.split('-').map(Number);
      return {
        title: `Receber aluguel: ${item.data.imovel_inquilino} (${formatCurrencyBRL(item.data.valor)})`,
        startDate: new Date(y, (m || 1) - 1, d || 1, 10, 0),
        details: `Onde vai cair o dinheiro: ${item.data.banco_destino} (${item.data.forma_recebimento})`,
      };
    });

    if (events.length === 0) {
      setNotice(
        `Não há compromissos ou contas neste mês (${formatMonthLabel(monthKey)}) para exportar.`
      );
      return;
    }

    downloadMultipleEventsIcs(events, `saude-diaria-${monthKey}`);
    setNotice(
      `Arquivo .ics de ${formatMonthLabel(monthKey)} baixado com ${events.length} compromisso(s)! Você pode importá-lo direto no Google Agenda.`
    );
  }

  async function handleImportIcsFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;

    setImportingIcs(true);
    setError(null);
    try {
      const content = await file.text();
      const parsed = parseIcsContent(content);
      if (parsed.length === 0) {
        setError(
          'Nenhum evento válido foi encontrado nesse arquivo .ics do Google Agenda.'
        );
        return;
      }

      const toImport = parsed.slice(0, 30);
      let importedCount = 0;
      const createdList: Consulta[] = [];

      for (const ev of toImport) {
        const created = await createConsulta(user.id, {
          tipo: 'Consulta',
          especialidade: ev.title.slice(0, 120),
          nome_medico: null,
          local_clinica: ev.location,
          endereco: null,
          telefone_local: null,
          data_hora: ev.startDate.toISOString(),
          preparacao: null,
          observacoes: ev.details
            ? `[Importado do Google Agenda]\n${ev.details.slice(0, 600)}`
            : 'Importado do Google Agenda.',
          proximo_retorno: null,
          status: 'agendada',
          adicionado_google_agenda: true,
        });
        createdList.push(created);
        importedCount += 1;
      }

      setConsultas((prev) => [...prev, ...createdList]);
      setNotice(
        `${importedCount} compromisso(s) importado(s) do Google Agenda para a sua Agenda!`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível importar o arquivo .ics.'
      );
    } finally {
      setImportingIcs(false);
    }
  }

  async function handleToggleBillPaid(bill: FinancialBill) {
    setBusyItemId(`bill-${bill.id}`);
    try {
      const updated =
        bill.status === 'pago'
          ? await undoBillPaid(bill)
          : await markBillPaid(bill);
      setBills((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setNotice(
        updated.status === 'pago'
          ? `"${updated.nome}" marcada como PAGA hoje!`
          : `"${updated.nome}" voltou para pendente.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar conta.');
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleToggleRentalReceived(rental: RentalIncome) {
    setBusyItemId(`rental-${rental.id}`);
    try {
      const updated =
        rental.status === 'recebido'
          ? await undoRentalReceived(rental)
          : await markRentalReceived(rental);
      setRentals((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setNotice(
        updated.status === 'recebido'
          ? `Aluguel de "${updated.imovel_inquilino}" confirmado como RECEBIDO!`
          : `Aluguel de "${updated.imovel_inquilino}" voltou para pendente.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao atualizar aluguel.'
      );
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleOpenBillInGoogle(bill: FinancialBill) {
    const url = buildBillGoogleCalendarUrl(bill, pairedEmail);
    window.open(url, '_blank', 'noopener,noreferrer');
    if (!bill.enviado_google_agenda) {
      try {
        const updated = await updateFinancialBill(bill.id, {
          enviado_google_agenda: true,
        });
        setBills((prev) =>
          prev.map((b) => (b.id === updated.id ? updated : b))
        );
      } catch {
        // Non-blocking
      }
    }
  }

  async function handleOpenRentalInGoogle(rental: RentalIncome) {
    const url = buildRentalGoogleCalendarUrl(rental, pairedEmail);
    window.open(url, '_blank', 'noopener,noreferrer');
    if (!rental.enviado_google_agenda) {
      try {
        const updated = await updateRentalIncome(rental.id, {
          enviado_google_agenda: true,
        });
        setRentals((prev) =>
          prev.map((r) => (r.id === updated.id ? updated : r))
        );
      } catch {
        // Non-blocking
      }
    }
  }

  const totalDoses = doses.length;
  const takenDoses = doses.filter((d) => d.dose.status === 'tomado').length;
  const showEnableAlarmBanner =
    !alarmEnabled || notificationPermission === 'default';

  return (
    <div className="paper-theme -mx-3.5 -mt-5 min-h-screen-safe px-3.5 py-5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:py-8">
      <input
        ref={icsInputRef}
        type="file"
        accept=".ics,text/calendar"
        onChange={handleImportIcsFile}
        className="sr-only"
        tabIndex={-1}
        aria-label="Importar arquivo .ics do Google Agenda"
      />

      <div className="space-y-6">
        {/* Top Paper Notebook Header */}
        <section className="flex flex-col gap-4 border-b-2 border-[#DFD5BE] pb-5 sm:flex-row sm:items-end sm:justify-between print:border-slate-900">
          <div className="space-y-1">
            <p className="text-base font-bold capitalize text-[#0F766E]">
              {todayFormatted}
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1E1B18]">
              {getSaudacaoPorHorario()}, {firstName}!
            </h1>
            <p className="text-base font-medium text-[#574F45] print:hidden">
              Sua <strong>Agenda de Papel</strong> com saúde, remédios e
              finanças no mesmo lugar.
            </p>
          </div>

          {/* Big Accessible A- / A+ and Print Sheet Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 print:hidden">
            <div
              className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] p-1.5"
              role="group"
              aria-label="Tamanho das letras"
            >
              <Button
                type="button"
                variant="outline"
                size="default"
                onClick={() =>
                  currentFontIdx > 0 &&
                  void setFontSize(FONT_ORDER[currentFontIdx - 1])
                }
                disabled={currentFontIdx <= 0}
                className="min-h-[52px] min-w-[60px] border-[#C8BBA0] bg-white text-lg font-extrabold text-[#1E1B18]"
                aria-label="Diminuir tamanho da letra"
              >
                A-
              </Button>
              <Button
                type="button"
                variant="outline"
                size="default"
                onClick={() =>
                  currentFontIdx < FONT_ORDER.length - 1 &&
                  void setFontSize(FONT_ORDER[currentFontIdx + 1])
                }
                disabled={currentFontIdx >= FONT_ORDER.length - 1}
                className="min-h-[52px] min-w-[60px] border-[#C8BBA0] bg-white text-lg font-extrabold text-[#1E1B18]"
                aria-label="Aumentar tamanho da letra"
              >
                A+
              </Button>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={() => window.print()}
              className="min-h-[56px] bg-[#1E1B18] text-white hover:bg-black"
            >
              <Printer className="h-6 w-6" />
              <span>Imprimir Folha do Mês</span>
            </Button>
          </div>
        </section>

        {/* Feedback Notices */}
        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950 print:hidden"
          >
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 shrink-0 text-[#16A34A]" />
              <p className="text-base font-bold">{notice}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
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
            className="flex items-start gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-[#DC2626] print:hidden"
          >
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
            <p className="text-base font-bold">{error}</p>
          </div>
        )}

        {/* Quick Navigation Shortcuts (Health + Finance) */}
        <section
          aria-label="Atalhos rápidos"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3 print:hidden"
        >
          <Link to="/financeiro" className="block">
            <Button
              type="button"
              size="lg"
              className="min-h-[64px] w-full justify-start gap-3 rounded-2xl bg-[#0F766E] px-4 text-left text-base font-extrabold text-white"
            >
              <Wallet className="h-6 w-6 shrink-0" />
              <span>Caderno Financeiro (Contas e Aluguéis)</span>
            </Button>
          </Link>

          <Link to="/receitas" className="block">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-[64px] w-full justify-start gap-3 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] px-4 text-left text-base font-extrabold text-[#1E1B18] hover:bg-[#F3EBD8]"
            >
              <Camera className="h-6 w-6 shrink-0 text-[#0F766E]" />
              <span>Fotografar Receita ou Pedido</span>
            </Button>
          </Link>

          <Link to="/modo-medico" className="block">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-[64px] w-full justify-start gap-3 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] px-4 text-left text-base font-extrabold text-[#1E1B18] hover:bg-[#F3EBD8]"
            >
              <Stethoscope className="h-6 w-6 shrink-0 text-[#0F766E]" />
              <span>Vou ao Médico (Resumo)</span>
            </Button>
          </Link>
        </section>

        {/* Google Agenda Two-Way Pairing & Sync Bar */}
        <Card className="border-2 border-[#C8BBA0] bg-[#FFFDF7] print:hidden">
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                  <RefreshCw className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-[#1E1B18]">
                    Google Agenda{' '}
                    {pairedEmail ? (
                      <span className="ml-1 inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-[#16A34A]">
                        <CalendarCheck2 className="h-3.5 w-3.5" />
                        Pareado
                      </span>
                    ) : null}
                  </h2>
                  <p className="text-sm font-medium text-[#574F45]">
                    {pairedEmail
                      ? `Conta pareada: ${pairedEmail}`
                      : 'Pareie sua conta Google para enviar e importar compromissos nos dois sentidos.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowGooglePanel((p) => !p)}
                  className="min-h-[48px] border-[#C8BBA0] bg-white font-bold text-[#1E1B18]"
                >
                  <CalendarDays className="h-5 w-5 text-[#0F766E]" />
                  <span>{pairedEmail ? 'Trocar conta' : 'Parear Google Agenda'}</span>
                </Button>

                <a
                  href={buildOpenGoogleCalendarHomeUrl(pairedEmail)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[48px] border-[#C8BBA0] bg-white font-bold text-[#1E1B18]"
                  >
                    <ExternalLink className="h-4 w-4 text-[#0F766E]" />
                    <span>Abrir Google Agenda</span>
                  </Button>
                </a>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportMonthToIcs}
                  className="min-h-[48px] border-[#C8BBA0] bg-white font-bold text-[#1E1B18]"
                >
                  <Download className="h-4 w-4 text-[#0F766E]" />
                  <span>Exportar mês (.ics)</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={importingIcs}
                  onClick={() => icsInputRef.current?.click()}
                  className="min-h-[48px] border-[#C8BBA0] bg-white font-bold text-[#1E1B18]"
                >
                  {importingIcs ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 text-[#0F766E]" />
                  )}
                  <span>Importar do Google (.ics)</span>
                </Button>
              </div>
            </div>

            {showGooglePanel && (
              <form
                onSubmit={handleSaveGooglePairing}
                className="flex flex-col gap-3 rounded-2xl border-2 border-[#DFD5BE] bg-[#FAF6EA] p-4 sm:flex-row sm:items-end"
              >
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="google-email">
                    Email da sua conta Google (Gmail)
                  </Label>
                  <Input
                    id="google-email"
                    type="email"
                    placeholder="seuemail@gmail.com"
                    value={googleEmailInput}
                    onChange={(e) => setGoogleEmailInput(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  size="default"
                  disabled={savingGoogleEmail}
                >
                  {savingGoogleEmail ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <CalendarCheck2 className="h-5 w-5" />
                  )}
                  <span>Salvar pareamento</span>
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* Today's Medications + Smart Alarm Card */}
        <Card className="border-2 border-[#C8BBA0] bg-[#FFFDF7] print:hidden">
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0F766E] text-white">
                  <Pill className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-[#1E1B18]">
                    Remédios de Hoje
                  </h2>
                  <p className="text-sm font-bold text-[#574F45]">
                    {totalDoses > 0
                      ? `${takenDoses} de ${totalDoses} tomados hoje`
                      : 'Nenhum remédio programado para hoje'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {showEnableAlarmBanner && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void enableAlarmAndNotifications()}
                  >
                    <Bell className="h-4 w-4" />
                    <span>Ativar som do alarme</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void testAlarmSound()}
                  className="border-[#C8BBA0] bg-white"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>Testar som</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void triggerTestAlarmModal()}
                  className="border-[#C8BBA0] bg-white"
                >
                  <BellRing className="h-4 w-4" />
                  <span>Testar alarme</span>
                </Button>
                <Link to="/remedios">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-[#C8BBA0] bg-white"
                  >
                    <span>Ver todos</span>
                  </Button>
                </Link>
              </div>
            </div>

            {loadingDoses ? (
              <div className="flex items-center gap-2 text-base text-[#574F45]">
                <Loader2 className="h-5 w-5 animate-spin text-[#0F766E]" />
                <span>Carregando remédios de hoje...</span>
              </div>
            ) : totalDoses > 0 ? (
              <div className="space-y-2.5">
                {doses.map((item) => {
                  const { dose, medicamento } = item;
                  const isTaken = dose.status === 'tomado';
                  const isSnoozed = dose.status === 'adiado';
                  const isBusy = busyDoseId === dose.id;
                  const scheduledMs = parseScheduledDateTime(
                    dose.data_dose,
                    dose.horario_previsto
                  ).getTime();
                  const isBefore = nowMs < scheduledMs;

                  return (
                    <div
                      key={dose.id}
                      className={cn(
                        'flex flex-col gap-3 rounded-2xl border-2 p-4 sm:flex-row sm:items-center sm:justify-between',
                        isTaken
                          ? 'border-emerald-200 bg-emerald-50/70'
                          : isSnoozed
                            ? 'border-amber-300 bg-amber-50'
                            : 'border-[#DFD5BE] bg-white'
                      )}
                      style={{
                        borderLeftWidth: '8px',
                        borderLeftColor: medicamento.cor_etiqueta || '#0F766E',
                      }}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-xl bg-[#1E1B18] px-3 py-1 text-base font-extrabold text-white">
                            <Clock className="h-4 w-4" />
                            {dose.horario_previsto}
                          </span>
                          <span
                            className={cn(
                              'text-lg font-extrabold text-[#1E1B18]',
                              isTaken && 'line-through text-slate-500'
                            )}
                          >
                            {medicamento.nome}
                            {medicamento.dosagem
                              ? ` — ${medicamento.dosagem}`
                              : ''}
                          </span>
                        </div>

                        {medicamento.instrucoes && (
                          <p className="text-sm font-medium text-[#574F45]">
                            {medicamento.instrucoes}
                          </p>
                        )}

                        {isTaken && (
                          <p className="text-sm font-bold text-[#16A34A]">
                            ✓ Tomado
                            {dose.tomado_em
                              ? ` às ${formatTimeHHMM(dose.tomado_em)}`
                              : ''}
                            {dose.tomado_antes ? ' (antes do horário)' : ''}
                          </p>
                        )}

                        {isSnoozed && dose.adiado_ate && (
                          <p className="text-sm font-bold text-[#B45309]">
                            🔔 Adiado — tocará novamente às{' '}
                            {formatTimeHHMM(dose.adiado_ate)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {!isTaken ? (
                          <>
                            <Button
                              type="button"
                              variant="success"
                              size="default"
                              disabled={isBusy}
                              onClick={() => void confirmTaken(item)}
                              className="min-h-[56px] flex-1 sm:flex-none sm:min-w-[160px] text-base font-extrabold"
                            >
                              <CheckCircle2 className="h-5 w-5" />
                              <span>JÁ TOMEI</span>
                            </Button>
                            {!isBefore && (
                              <Button
                                type="button"
                                variant="warning"
                                size="default"
                                disabled={isBusy}
                                onClick={() => void snooze10Minutes(item)}
                                className="min-h-[56px] text-base font-extrabold"
                              >
                                <Clock className="h-5 w-5" />
                                <span>Adiar 10 min</span>
                              </Button>
                            )}
                          </>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void undoTaken(dose.id)}
                          >
                            <Undo2 className="h-4 w-4" />
                            <span>Desfazer</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Soft Financial Status Strips */}
        <section
          aria-label="Resumo rápido de contas do mês"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3 print:hidden"
        >
          <Link
            to="/financeiro"
            className="flex items-center justify-between rounded-2xl border-2 border-amber-300 bg-[#FEF3C7] p-4 text-[#78350F] transition-transform hover:scale-[1.01]"
          >
            <div>
              <p className="text-sm font-extrabold uppercase tracking-wide">
                Vence Hoje
              </p>
              <p className="text-2xl font-extrabold">
                {financeSummary.venceHoje}
              </p>
            </div>
            <Clock className="h-8 w-8 text-[#D97706]" />
          </Link>

          <Link
            to="/financeiro"
            className="flex items-center justify-between rounded-2xl border-2 border-red-300 bg-[#FEE2E2] p-4 text-[#7F1D1D] transition-transform hover:scale-[1.01]"
          >
            <div>
              <p className="text-sm font-extrabold uppercase tracking-wide">
                Atrasado
              </p>
              <p className="text-2xl font-extrabold">
                {financeSummary.atrasado}
              </p>
            </div>
            <AlertCircle className="h-8 w-8 text-[#DC2626]" />
          </Link>

          <Link
            to="/financeiro"
            className="flex items-center justify-between rounded-2xl border-2 border-emerald-300 bg-[#DCFCE7] p-4 text-[#14532D] transition-transform hover:scale-[1.01]"
          >
            <div>
              <p className="text-sm font-extrabold uppercase tracking-wide">
                Já Resolvido
              </p>
              <p className="text-2xl font-extrabold">
                {financeSummary.resolvido}
              </p>
            </div>
            <CheckCircle2 className="h-8 w-8 text-[#16A34A]" />
          </Link>
        </section>

        {/* Month Selector + Unified Agenda Sheet */}
        <section aria-labelledby="agenda-mes-heading" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] p-4 sm:flex-row sm:items-center sm:justify-between print:border-slate-900 print:bg-white">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <Button
                type="button"
                variant="outline"
                size="default"
                onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
                aria-label="Mês anterior"
                className="min-h-[52px] border-[#C8BBA0] bg-white print:hidden"
              >
                <ChevronLeft className="h-6 w-6" />
              </Button>

              <h2
                id="agenda-mes-heading"
                className="px-2 text-center text-2xl font-extrabold text-[#1E1B18]"
              >
                Agenda de {formatMonthLabel(monthKey)}
              </h2>

              <Button
                type="button"
                variant="outline"
                size="default"
                onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
                aria-label="Próximo mês"
                className="min-h-[52px] border-[#C8BBA0] bg-white print:hidden"
              >
                <ChevronRight className="h-6 w-6" />
              </Button>
            </div>

            <div
              className="flex flex-wrap gap-2 print:hidden"
              role="group"
              aria-label="Filtrar agenda"
            >
              {(
                [
                  { id: 'todos', label: 'Tudo' },
                  { id: 'saude', label: 'Só Saúde' },
                  { id: 'financeiro', label: 'Só Contas e Aluguéis' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategoryFilter(opt.id)}
                  className={cn(
                    'min-h-[48px] rounded-xl border-2 px-4 text-sm font-extrabold transition-colors cursor-pointer',
                    categoryFilter === opt.id
                      ? 'border-[#1E1B18] bg-[#1E1B18] text-white'
                      : 'border-[#C8BBA0] bg-white text-[#1E1B18] hover:bg-[#F3EBD8]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {loadingAgenda ? (
            <Card className="border-2 border-[#C8BBA0] bg-[#FFFDF7]">
              <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-bold text-[#574F45]">
                <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
                <span>Abrindo a folha do mês...</span>
              </CardContent>
            </Card>
          ) : filteredItems.length === 0 ? (
            <Card className="border-2 border-dashed border-[#C8BBA0] bg-[#FFFDF7]">
              <CardContent className="space-y-4 p-8 text-center">
                <p className="text-xl font-extrabold text-[#1E1B18]">
                  Folha em branco em {formatMonthLabel(monthKey)}
                </p>
                <p className="text-base text-[#574F45]">
                  Adicione suas consultas, fotos de receitas ou contas e
                  aluguéis no Financeiro para tudo aparecer organizado aqui.
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2 print:hidden">
                  <Link to="/financeiro">
                    <Button type="button" size="lg">
                      <Wallet className="h-5 w-5" />
                      <span>Ir para Contas e Aluguéis</span>
                    </Button>
                  </Link>
                  <Link to="/consultas/nova">
                    <Button type="button" variant="outline" size="lg">
                      <CalendarPlus className="h-5 w-5" />
                      <span>Agendar Consulta</span>
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                if (item.kind === 'consulta') {
                  const c = item.data;
                  return (
                    <Card
                      key={item.id}
                      className="print-avoid-break border-2 border-[#C8BBA0] bg-[#FFFDF7]"
                      style={{
                        borderLeftWidth: '8px',
                        borderLeftColor: '#0F766E',
                      }}
                    >
                      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-teal-100 px-2.5 py-1 text-xs font-extrabold text-[#0F766E]">
                              Saúde • {c.tipo}
                            </span>
                            <span className="text-base font-extrabold text-[#1E1B18]">
                              {formatShortDateBR(item.dateStr)} às {item.timeStr}
                            </span>
                          </div>
                          <p className="text-xl font-extrabold text-[#1E1B18]">
                            {c.especialidade}
                            {c.nome_medico ? ` — ${c.nome_medico}` : ''}
                          </p>
                          {c.local_clinica && (
                            <p className="text-sm font-medium text-[#574F45]">
                              Local: {c.local_clinica}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 print:hidden">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              window.open(
                                getConsultaGoogleCalendarUrl(c),
                                '_blank',
                                'noopener,noreferrer'
                              )
                            }
                            className="min-h-[48px] border-[#C8BBA0] bg-white"
                          >
                            <CalendarPlus className="h-4 w-4 text-[#0F766E]" />
                            <span>Google Agenda</span>
                          </Button>
                          <Link to="/consultas">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-[48px] border-[#C8BBA0] bg-white"
                            >
                              Ver detalhes
                            </Button>
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  );
                }

                if (item.kind === 'documento') {
                  const doc = item.data;
                  return (
                    <Card
                      key={item.id}
                      className="print-avoid-break border-2 border-[#C8BBA0] bg-[#FFFDF7]"
                      style={{
                        borderLeftWidth: '8px',
                        borderLeftColor: '#0284C7',
                      }}
                    >
                      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-sky-100 px-2.5 py-1 text-xs font-extrabold text-sky-900">
                              <FileImage className="h-3.5 w-3.5" />
                              {doc.tipo}
                            </span>
                            <span className="text-base font-extrabold text-[#1E1B18]">
                              {formatShortDateBR(item.dateStr)}
                            </span>
                          </div>
                          <p className="text-xl font-extrabold text-[#1E1B18]">
                            {doc.titulo}
                          </p>
                          {doc.medico && (
                            <p className="text-sm font-medium text-[#574F45]">
                              Médico: {doc.medico}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 print:hidden">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              window.open(
                                buildDocumentGoogleCalendarUrl({
                                  tipo: doc.tipo,
                                  titulo: doc.titulo,
                                  medico: doc.medico,
                                  especialidade: doc.especialidade,
                                  textoExtraido: doc.texto_extraido,
                                  observacoes: doc.observacoes,
                                  dateStr: item.dateStr,
                                  timeStr: item.timeStr,
                                }),
                                '_blank',
                                'noopener,noreferrer'
                              )
                            }
                            className="min-h-[48px] border-[#C8BBA0] bg-white"
                          >
                            <CalendarPlus className="h-4 w-4 text-[#0F766E]" />
                            <span>Google Agenda</span>
                          </Button>
                          <Link to="/receitas">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-[48px] border-[#C8BBA0] bg-white"
                            >
                              Abrir foto
                            </Button>
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  );
                }

                if (item.kind === 'bill') {
                  const bill = item.data;
                  const isPaid = bill.status === 'pago';
                  const state = classifyDueState(bill.data_vencimento, isPaid);
                  const isBusy = busyItemId === item.id;

                  return (
                    <Card
                      key={item.id}
                      className={cn(
                        'print-avoid-break border-2',
                        isPaid
                          ? 'border-emerald-300 bg-[#F0FDF4]'
                          : state === 'atrasado'
                            ? 'border-red-300 bg-[#FEF2F2]'
                            : state === 'hoje'
                              ? 'border-amber-300 bg-[#FFFBEB]'
                              : 'border-[#C8BBA0] bg-[#FFFDF7]'
                      )}
                      style={{
                        borderLeftWidth: '8px',
                        borderLeftColor: isPaid
                          ? '#16A34A'
                          : state === 'atrasado'
                            ? '#DC2626'
                            : '#D97706',
                      }}
                    >
                      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-[#92400E]">
                              <Wallet className="h-3.5 w-3.5" />
                              O que pagar
                            </span>
                            <span className="text-base font-extrabold text-[#1E1B18]">
                              Vence em {formatShortDateBR(bill.data_vencimento)}
                            </span>
                            {state === 'hoje' && (
                              <span className="rounded-lg bg-[#D97706] px-2.5 py-0.5 text-xs font-extrabold text-white">
                                VENCE HOJE
                              </span>
                            )}
                            {state === 'atrasado' && (
                              <span className="rounded-lg bg-[#DC2626] px-2.5 py-0.5 text-xs font-extrabold text-white">
                                ATRASADO
                              </span>
                            )}
                            {isPaid && (
                              <span className="rounded-lg bg-[#16A34A] px-2.5 py-0.5 text-xs font-extrabold text-white">
                                JÁ PAGUEI
                              </span>
                            )}
                          </div>

                          <p
                            className={cn(
                              'text-xl font-extrabold text-[#1E1B18]',
                              isPaid && 'line-through decoration-2 text-slate-600'
                            )}
                          >
                            {bill.nome} — {formatCurrencyBRL(bill.valor)}
                          </p>
                          <p className="text-sm font-semibold text-[#574F45]">
                            Como pagar: {bill.forma_pagamento}
                            {bill.onde_pagar ? ` • ${bill.onde_pagar}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 print:hidden">
                          <Button
                            type="button"
                            variant={isPaid ? 'outline' : 'success'}
                            size="default"
                            disabled={isBusy}
                            onClick={() => void handleToggleBillPaid(bill)}
                            className="min-h-[56px] min-w-[160px] text-base font-extrabold"
                          >
                            {isBusy ? (
                              <Loader2 className="h-5 w-5 animate-spin" />
                            ) : isPaid ? (
                              <Undo2 className="h-5 w-5" />
                            ) : (
                              <CheckCircle2 className="h-5 w-5" />
                            )}
                            <span>{isPaid ? 'Desfazer' : 'JÁ PAGUEI'}</span>
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="default"
                            onClick={() => void handleOpenBillInGoogle(bill)}
                            className="min-h-[56px] border-[#C8BBA0] bg-white"
                          >
                            <CalendarPlus className="h-5 w-5 text-[#0F766E]" />
                            <span>Google Agenda</span>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                }

                // Rental Income
                const rental = item.data;
                const isReceived = rental.status === 'recebido';
                const state = classifyDueState(rental.data_prevista, isReceived);
                const isBusy = busyItemId === item.id;

                return (
                  <Card
                    key={item.id}
                    className={cn(
                      'print-avoid-break border-2',
                      isReceived
                        ? 'border-emerald-300 bg-[#F0FDF4]'
                        : state === 'atrasado'
                          ? 'border-red-300 bg-[#FEF2F2]'
                          : state === 'hoje'
                            ? 'border-amber-300 bg-[#FFFBEB]'
                            : 'border-[#C8BBA0] bg-[#FFFDF7]'
                    )}
                    style={{
                      borderLeftWidth: '8px',
                      borderLeftColor: isReceived ? '#16A34A' : '#15803D',
                    }}
                  >
                    <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-extrabold text-[#166534]">
                            <Home className="h-3.5 w-3.5" />
                            Aluguel a Receber
                          </span>
                          <span className="text-base font-extrabold text-[#1E1B18]">
                            Previsto para {formatShortDateBR(rental.data_prevista)}
                          </span>
                          {isReceived && (
                            <span className="rounded-lg bg-[#16A34A] px-2.5 py-0.5 text-xs font-extrabold text-white">
                              JÁ RECEBI
                            </span>
                          )}
                        </div>

                        <p
                          className={cn(
                            'text-xl font-extrabold text-[#1E1B18]',
                            isReceived &&
                              'line-through decoration-2 text-slate-600'
                          )}
                        >
                          {rental.imovel_inquilino} —{' '}
                          {formatCurrencyBRL(rental.valor)}
                        </p>
                        <p className="text-sm font-semibold text-[#574F45]">
                          Onde vai cair o dinheiro:{' '}
                          <strong className="text-[#1E1B18]">
                            {rental.banco_destino}
                          </strong>{' '}
                          ({rental.forma_recebimento})
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 print:hidden">
                        <Button
                          type="button"
                          variant={isReceived ? 'outline' : 'success'}
                          size="default"
                          disabled={isBusy}
                          onClick={() => void handleToggleRentalReceived(rental)}
                          className="min-h-[56px] min-w-[160px] text-base font-extrabold"
                        >
                          {isBusy ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : isReceived ? (
                            <Undo2 className="h-5 w-5" />
                          ) : (
                            <CheckCircle2 className="h-5 w-5" />
                          )}
                          <span>{isReceived ? 'Desfazer' : 'JÁ RECEBI'}</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="default"
                          onClick={() => void handleOpenRentalInGoogle(rental)}
                          className="min-h-[56px] border-[#C8BBA0] bg-white"
                        >
                          <CalendarPlus className="h-5 w-5 text-[#0F766E]" />
                          <span>Google Agenda</span>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
