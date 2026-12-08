import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  CalendarCheck2,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Home,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  Plus,
  Printer,
  Repeat,
  Save,
  Trash2,
  Undo2,
  Unlock,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  buildBillGoogleCalendarUrl,
  buildDateForMonth,
  buildRentalGoogleCalendarUrl,
  classifyDueState,
  createFinancialBill,
  createRentalIncome,
  deleteFinancialBill,
  deleteRentalIncome,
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
import type { FinancialBill, RentalIncome, TamanhoFonte } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const FONT_ORDER: TamanhoFonte[] = ['normal', 'grande', 'extra_grande'];

const FORMAS_PAGAMENTO = [
  'Débito automático',
  'Boleto por e-mail',
  'PIX',
  'Boleto impresso',
  'Cartão / Outro',
] as const;

const FORMAS_RECEBIMENTO = [
  'Depósito da imobiliária',
  'PIX direto',
  'Transferência bancária',
  'Dinheiro',
] as const;

function sanitizeHttpUrl(rawUrl: string | null): string | null {
  if (!rawUrl?.trim()) return null;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function FinanceiroPage() {
  const { user, perfil, fontSize, setFontSize, refreshPerfil } = useAuth();

  const [monthKey, setMonthKey] = useState(() => getMonthKey());
  const [activeTab, setActiveTab] = useState<'pagar' | 'alugueis'>('pagar');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [bills, setBills] = useState<FinancialBill[]>([]);
  const [rentals, setRentals] = useState<RentalIncome[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedBillId, setCopiedBillId] = useState<string | null>(null);

  // Modo Ajudante (familiar pode cadastrar/editar; idoso vê tela limpa para conferir e confirmar)
  const [helperMode, setHelperMode] = useState(false);
  const [showPinUnlockModal, setShowPinUnlockModal] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [showPinConfigModal, setShowPinConfigModal] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Bill Form Modal
  const [showBillModal, setShowBillModal] = useState(false);
  const [editingBill, setEditingBill] = useState<FinancialBill | null>(null);
  const [billNome, setBillNome] = useState('');
  const [billValor, setBillValor] = useState('');
  const [billDia, setBillDia] = useState('10');
  const [billForma, setBillForma] = useState<string>('Boleto por e-mail');
  const [billOndePagar, setBillOndePagar] = useState('');
  const [billLink, setBillLink] = useState('');
  const [billCodigoPix, setBillCodigoPix] = useState('');
  const [billRecorrente, setBillRecorrente] = useState(true);
  const [billObs, setBillObs] = useState('');
  const [savingBill, setSavingBill] = useState(false);

  // Rental Form Modal
  const [showRentalModal, setShowRentalModal] = useState(false);
  const [editingRental, setEditingRental] = useState<RentalIncome | null>(null);
  const [rentalImovel, setRentalImovel] = useState('');
  const [rentalValor, setRentalValor] = useState('');
  const [rentalDia, setRentalDia] = useState('05');
  const [rentalForma, setRentalForma] = useState<string>(
    'Depósito da imobiliária'
  );
  const [rentalBanco, setRentalBanco] = useState('');
  const [rentalRecorrente, setRentalRecorrente] = useState(true);
  const [rentalObs, setRentalObs] = useState('');
  const [savingRental, setSavingRental] = useState(false);

  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'bill'; item: FinancialBill }
    | { kind: 'rental'; item: RentalIncome }
    | null
  >(null);

  const pairedEmail = perfil?.google_agenda_email || null;
  const savedPin = perfil?.codigo_ajudante?.trim() || null;
  const currentFontIdx = FONT_ORDER.indexOf(fontSize);

  const loadMonthData = useCallback(async () => {
    if (!user) return;
    try {
      setError(null);
      setLoading(true);
      const [loadedBills, loadedRentals] = await Promise.all([
        fetchAndSyncBillsForMonth(user.id, monthKey),
        fetchAndSyncRentalsForMonth(user.id, monthKey),
      ]);
      setBills(loadedBills);
      setRentals(loadedRentals);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar o caderno financeiro.'
      );
    } finally {
      setLoading(false);
    }
  }, [user, monthKey]);

  useEffect(() => {
    void loadMonthData();
  }, [loadMonthData]);

  // Top Alert Counters (Vence Hoje, Atrasado, Já Resolvido)
  const alertStats = useMemo(() => {
    const stats = {
      hojeCount: 0,
      hojeTotal: 0,
      atrasadoCount: 0,
      atrasadoTotal: 0,
      resolvidoCount: 0,
      resolvidoTotal: 0,
    };

    for (const b of bills) {
      const state = classifyDueState(b.data_vencimento, b.status === 'pago');
      if (state === 'hoje') {
        stats.hojeCount += 1;
        stats.hojeTotal += b.valor;
      } else if (state === 'atrasado') {
        stats.atrasadoCount += 1;
        stats.atrasadoTotal += b.valor;
      } else if (state === 'resolvido') {
        stats.resolvidoCount += 1;
        stats.resolvidoTotal += b.valor;
      }
    }

    for (const r of rentals) {
      const state = classifyDueState(r.data_prevista, r.status === 'recebido');
      if (state === 'hoje') {
        stats.hojeCount += 1;
        stats.hojeTotal += r.valor;
      } else if (state === 'atrasado') {
        stats.atrasadoCount += 1;
        stats.atrasadoTotal += r.valor;
      } else if (state === 'resolvido') {
        stats.resolvidoCount += 1;
        stats.resolvidoTotal += r.valor;
      }
    }

    return stats;
  }, [bills, rentals]);

  const totalBillsValue = useMemo(
    () => bills.reduce((sum, b) => sum + b.valor, 0),
    [bills]
  );
  const totalRentalsValue = useMemo(
    () => rentals.reduce((sum, r) => sum + r.valor, 0),
    [rentals]
  );

  // Modo Ajudante Handlers
  function handleHelperButtonClick() {
    if (helperMode) {
      setHelperMode(false);
      setNotice(
        'Modo Ajudante desativado. Agora a tela está limpa apenas para conferir e apertar JÁ PAGUEI ou JÁ RECEBI.'
      );
      return;
    }

    if (savedPin) {
      setPinAttempt('');
      setPinError(null);
      setShowPinUnlockModal(true);
    } else {
      setHelperMode(true);
      setNotice(
        'Modo Ajudante ativado! Agora você pode cadastrar e editar contas, aluguéis, links e códigos PIX.'
      );
    }
  }

  function handleUnlockPinSubmit(e: FormEvent) {
    e.preventDefault();
    if (pinAttempt.trim() === savedPin) {
      setHelperMode(true);
      setShowPinUnlockModal(false);
      setPinAttempt('');
      setPinError(null);
      setNotice('Modo Ajudante desbloqueado!');
    } else {
      setPinError('Código incorreto. Tente novamente.');
    }
  }

  async function handleSavePinConfig(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSavingPin(true);
    try {
      const cleanPin = newPinInput.trim() || null;
      await updatePerfilHelperAndGoogleSettings(user.id, {
        codigo_ajudante: cleanPin,
      });
      await refreshPerfil();
      setShowPinConfigModal(false);
      setNotice(
        cleanPin
          ? 'Código do Modo Ajudante salvo com segurança!'
          : 'Código do Modo Ajudante removido (agora abre sem senha).'
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o código do Modo Ajudante.'
      );
    } finally {
      setSavingPin(false);
    }
  }

  // Copy PIX / Barcode
  async function handleCopyBillCode(bill: FinancialBill) {
    if (!bill.codigo_barras_ou_pix) return;
    const ok = await copyTextSafe(bill.codigo_barras_ou_pix);
    if (ok) {
      setCopiedBillId(bill.id);
      setNotice(`Código / PIX de "${bill.nome}" copiado! Agora basta colar no app do banco.`);
      window.setTimeout(() => {
        setCopiedBillId((prev) => (prev === bill.id ? null : prev));
      }, 3000);
    } else {
      setError('Não foi possível copiar automaticamente. Selecione o código acima.');
    }
  }

  // Toggle Paid / Received
  async function handleToggleBillPaid(bill: FinancialBill) {
    setBusyId(bill.id);
    setError(null);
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
          ? `Ótimo! "${updated.nome}" riscada da lista como JÁ PAGA.`
          : `"${updated.nome}" voltou para O que pagar.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar conta.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleRentalReceived(rental: RentalIncome) {
    setBusyId(rental.id);
    setError(null);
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
          ? `Confirmado! Aluguel de "${updated.imovel_inquilino}" marcado como JÁ RECEBIDO.`
          : `Aluguel de "${updated.imovel_inquilino}" voltou para pendente.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao atualizar aluguel.'
      );
    } finally {
      setBusyId(null);
    }
  }

  // Send single bill/rental to Google Agenda
  async function handleSendBillToGoogle(bill: FinancialBill) {
    const url = buildBillGoogleCalendarUrl(bill, pairedEmail);
    window.open(url, '_blank', 'noopener,noreferrer');
    if (!bill.enviado_google_agenda) {
      try {
        const updated = await updateFinancialBill(bill.id, {
          enviado_google_agenda: true,
        });
        setBills((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      } catch {
        // Non-blocking
      }
    }
  }

  async function handleSendRentalToGoogle(rental: RentalIncome) {
    const url = buildRentalGoogleCalendarUrl(rental, pairedEmail);
    window.open(url, '_blank', 'noopener,noreferrer');
    if (!rental.enviado_google_agenda) {
      try {
        const updated = await updateRentalIncome(rental.id, {
          enviado_google_agenda: true,
        });
        setRentals((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      } catch {
        // Non-blocking
      }
    }
  }

  // Open Bill Modal
  function openNewBillModal() {
    setEditingBill(null);
    setBillNome('');
    setBillValor('');
    setBillDia('10');
    setBillForma('Boleto por e-mail');
    setBillOndePagar('');
    setBillLink('');
    setBillCodigoPix('');
    setBillRecorrente(true);
    setBillObs('');
    setShowBillModal(true);
  }

  function openEditBillModal(bill: FinancialBill) {
    setEditingBill(bill);
    setBillNome(bill.nome);
    setBillValor(String(bill.valor));
    setBillDia(String(bill.dia_vencimento));
    setBillForma(bill.forma_pagamento);
    setBillOndePagar(bill.onde_pagar ?? '');
    setBillLink(bill.link_pagamento ?? '');
    setBillCodigoPix(bill.codigo_barras_ou_pix ?? '');
    setBillRecorrente(bill.recorrente_mensal);
    setBillObs(bill.observacoes ?? '');
    setShowBillModal(true);
  }

  async function handleSaveBill(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);

    const cleanNome = billNome.trim();
    const numericVal = Number(billValor.replace(',', '.')) || 0;
    const dayNum = Math.min(31, Math.max(1, Number(billDia) || 1));

    if (!cleanNome) {
      setError('Digite o nome da conta (ex: Luz, Água, Condomínio).');
      return;
    }

    setSavingBill(true);
    try {
      const payload = {
        nome: cleanNome,
        valor: numericVal,
        mes_referencia: monthKey,
        data_vencimento: buildDateForMonth(monthKey, dayNum),
        dia_vencimento: dayNum,
        forma_pagamento: billForma,
        onde_pagar: billOndePagar.trim() || null,
        link_pagamento: billLink.trim() || null,
        codigo_barras_ou_pix: billCodigoPix.trim() || null,
        recorrente_mensal: billRecorrente,
        observacoes: billObs.trim() || null,
      };

      if (editingBill) {
        const updated = await updateFinancialBill(editingBill.id, payload);
        setBills((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
        );
        setNotice(`Conta "${updated.nome}" atualizada!`);
      } else {
        const created = await createFinancialBill(user.id, payload);
        setBills((prev) =>
          [...prev, created].sort((a, b) =>
            a.data_vencimento.localeCompare(b.data_vencimento)
          )
        );
        setNotice(
          created.recorrente_mensal
            ? `Conta "${created.nome}" salva! Ela será copiada automaticamente para os próximos meses.`
            : `Conta "${created.nome}" adicionada em ${formatMonthLabel(monthKey)}!`
        );
      }

      setShowBillModal(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível salvar a conta.'
      );
    } finally {
      setSavingBill(false);
    }
  }

  // Open Rental Modal
  function openNewRentalModal() {
    setEditingRental(null);
    setRentalImovel('');
    setRentalValor('');
    setRentalDia('05');
    setRentalForma('Depósito da imobiliária');
    setRentalBanco('');
    setRentalRecorrente(true);
    setRentalObs('');
    setShowRentalModal(true);
  }

  function openEditRentalModal(rental: RentalIncome) {
    setEditingRental(rental);
    setRentalImovel(rental.imovel_inquilino);
    setRentalValor(String(rental.valor));
    setRentalDia(String(rental.dia_previsto));
    setRentalForma(rental.forma_recebimento);
    setRentalBanco(rental.banco_destino);
    setRentalRecorrente(rental.recorrente_mensal);
    setRentalObs(rental.observacoes ?? '');
    setShowRentalModal(true);
  }

  async function handleSaveRental(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError(null);

    const cleanImovel = rentalImovel.trim();
    const cleanBanco = rentalBanco.trim();
    const numericVal = Number(rentalValor.replace(',', '.')) || 0;
    const dayNum = Math.min(31, Math.max(1, Number(rentalDia) || 1));

    if (!cleanImovel) {
      setError('Informe o imóvel ou nome do inquilino.');
      return;
    }

    if (!cleanBanco) {
      setError('Informe em qual banco/conta vai cair o dinheiro.');
      return;
    }

    setSavingRental(true);
    try {
      const payload = {
        imovel_inquilino: cleanImovel,
        valor: numericVal,
        mes_referencia: monthKey,
        data_prevista: buildDateForMonth(monthKey, dayNum),
        dia_previsto: dayNum,
        forma_recebimento: rentalForma,
        banco_destino: cleanBanco,
        recorrente_mensal: rentalRecorrente,
        observacoes: rentalObs.trim() || null,
      };

      if (editingRental) {
        const updated = await updateRentalIncome(editingRental.id, payload);
        setRentals((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.data_prevista.localeCompare(b.data_prevista))
        );
        setNotice(`Aluguel de "${updated.imovel_inquilino}" atualizado!`);
      } else {
        const created = await createRentalIncome(user.id, payload);
        setRentals((prev) =>
          [...prev, created].sort((a, b) =>
            a.data_prevista.localeCompare(b.data_prevista)
          )
        );
        setNotice(
          created.recorrente_mensal
            ? `Aluguel de "${created.imovel_inquilino}" salvo com repetição mensal automática!`
            : `Aluguel de "${created.imovel_inquilino}" adicionado!`
        );
      }

      setShowRentalModal(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o aluguel.'
      );
    } finally {
      setSavingRental(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.item.id);
    try {
      if (deleteTarget.kind === 'bill') {
        await deleteFinancialBill(deleteTarget.item.id);
        setBills((prev) => prev.filter((b) => b.id !== deleteTarget.item.id));
        setNotice(`Conta "${deleteTarget.item.nome}" excluída deste mês.`);
      } else {
        await deleteRentalIncome(deleteTarget.item.id);
        setRentals((prev) => prev.filter((r) => r.id !== deleteTarget.item.id));
        setNotice(
          `Aluguel de "${deleteTarget.item.imovel_inquilino}" excluído deste mês.`
        );
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir item.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="paper-theme -mx-3.5 -mt-5 min-h-screen-safe px-3.5 py-5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:py-8">
      <div className="space-y-6">
        {/* Top Paper Notebook Header */}
        <section className="flex flex-col gap-4 border-b-2 border-[#DFD5BE] pb-5 lg:flex-row lg:items-end lg:justify-between print:hidden">
          <div className="space-y-1">
            <p className="text-sm font-extrabold uppercase tracking-wider text-[#0F766E]">
              Caderno Financeiro — Estilo Agenda de Papel
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1E1B18]">
              Minhas Contas e Aluguéis
            </h1>
            <p className="text-base font-medium text-[#574F45]">
              Veja o que pagar, onde vai cair o dinheiro e marque quando já
              estiver resolvido.
            </p>
          </div>

          {/* Big A- / A+, Print & Modo Ajudante Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] p-1.5"
              role="group"
              aria-label="Tamanho da fonte"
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
                className="min-h-[52px] min-w-[58px] border-[#C8BBA0] bg-white text-lg font-extrabold text-[#1E1B18]"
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
                className="min-h-[52px] min-w-[58px] border-[#C8BBA0] bg-white text-lg font-extrabold text-[#1E1B18]"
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

            <Button
              type="button"
              variant={helperMode ? 'warning' : 'outline'}
              size="lg"
              onClick={handleHelperButtonClick}
              className={cn(
                'min-h-[56px] font-extrabold',
                !helperMode &&
                  'border-2 border-[#0F766E] bg-[#FFFDF7] text-[#0F766E] hover:bg-teal-50'
              )}
            >
              {helperMode ? (
                <Unlock className="h-6 w-6" />
              ) : (
                <Users className="h-6 w-6" />
              )}
              <span>{helperMode ? 'Sair do Modo Ajudante' : 'Modo Ajudante'}</span>
            </Button>
          </div>
        </section>

        {/* Modo Ajudante Active Banner */}
        {helperMode && (
          <div className="flex flex-col gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950 sm:flex-row sm:items-center sm:justify-between print:hidden">
            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-6 w-6 shrink-0 text-[#B45309]" />
              <div>
                <p className="text-base font-extrabold">
                  Modo Ajudante ativo (Perfil Familiar)
                </p>
                <p className="text-sm font-medium">
                  Você pode cadastrar e editar contas, aluguéis, links de boleto
                  e chaves PIX. Quando terminar, clique em &ldquo;Sair do Modo
                  Ajudante&rdquo; para deixar a tela super limpa para o idoso.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setNewPinInput(savedPin ?? '');
                setShowPinConfigModal(true);
              }}
              className="shrink-0 border-amber-400 bg-white font-bold text-amber-950"
            >
              <KeyRound className="h-4 w-4" />
              <span>{savedPin ? 'Alterar senha' : 'Definir senha'}</span>
            </Button>
          </div>
        )}

        {/* Notices & Errors */}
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

        {/* Month Selector Bar */}
        <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] p-3 sm:p-4 print:hidden">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            className="min-h-[56px] border-[#C8BBA0] bg-white text-[#1E1B18]"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-6 w-6" />
            <span className="hidden sm:inline">Mês anterior</span>
          </Button>

          <div className="text-center">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#574F45]">
              Folha do Mês
            </p>
            <h2 className="text-2xl font-extrabold text-[#1E1B18]">
              {formatMonthLabel(monthKey)}
            </h2>
          </div>

          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            className="min-h-[56px] border-[#C8BBA0] bg-white text-[#1E1B18]"
            aria-label="Próximo mês"
          >
            <span className="hidden sm:inline">Próximo mês</span>
            <ChevronRight className="h-6 w-6" />
          </Button>
        </div>

        {/* Soft Top Alert Strips: Vence Hoje, Atrasado, Já Resolvido */}
        <section
          aria-label="Situação do mês"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3 print:hidden"
        >
          <div className="rounded-2xl border-2 border-amber-300 bg-[#FEF3C7] p-4 text-[#78350F]">
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Vence Hoje
              </span>
              <Clock className="h-6 w-6 text-[#D97706]" />
            </div>
            <p className="mt-1 text-3xl font-extrabold">
              {alertStats.hojeCount}
            </p>
            <p className="text-sm font-bold">
              {formatCurrencyBRL(alertStats.hojeTotal)}
            </p>
          </div>

          <div className="rounded-2xl border-2 border-red-300 bg-[#FEE2E2] p-4 text-[#7F1D1D]">
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Atrasado
              </span>
              <AlertCircle className="h-6 w-6 text-[#DC2626]" />
            </div>
            <p className="mt-1 text-3xl font-extrabold">
              {alertStats.atrasadoCount}
            </p>
            <p className="text-sm font-bold">
              {formatCurrencyBRL(alertStats.atrasadoTotal)}
            </p>
          </div>

          <div className="rounded-2xl border-2 border-emerald-300 bg-[#DCFCE7] p-4 text-[#14532D]">
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Já Resolvido
              </span>
              <CheckCircle2 className="h-6 w-6 text-[#16A34A]" />
            </div>
            <p className="mt-1 text-3xl font-extrabold">
              {alertStats.resolvidoCount}
            </p>
            <p className="text-sm font-bold">
              {formatCurrencyBRL(alertStats.resolvidoTotal)}
            </p>
          </div>
        </section>

        {/* Two Main Tabs */}
        <div
          role="tablist"
          aria-label="Seções do financeiro"
          className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-[#C8BBA0] bg-[#FFFDF7] p-1.5 print:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pagar'}
            onClick={() => setActiveTab('pagar')}
            className={cn(
              'flex min-h-[60px] flex-col items-center justify-center rounded-xl px-3 py-2 text-center transition-colors cursor-pointer sm:flex-row sm:gap-2',
              activeTab === 'pagar'
                ? 'bg-[#1E1B18] text-white shadow-sm'
                : 'text-[#1E1B18] hover:bg-[#F3EBD8]'
            )}
          >
            <Wallet className="h-5 w-5 shrink-0" />
            <span className="text-base font-extrabold">
              O que pagar ({bills.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'alugueis'}
            onClick={() => setActiveTab('alugueis')}
            className={cn(
              'flex min-h-[60px] flex-col items-center justify-center rounded-xl px-3 py-2 text-center transition-colors cursor-pointer sm:flex-row sm:gap-2',
              activeTab === 'alugueis'
                ? 'bg-[#0F766E] text-white shadow-sm'
                : 'text-[#1E1B18] hover:bg-[#F3EBD8]'
            )}
          >
            <Home className="h-5 w-5 shrink-0" />
            <span className="text-base font-extrabold">
              Aluguéis a receber ({rentals.length})
            </span>
          </button>
        </div>

        {/* ==================== ABA 1: CONTAS A PAGAR (SCREEN) ==================== */}
        {activeTab === 'pagar' && (
          <section className="space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-2xl font-extrabold text-[#1E1B18]">
                  Contas a Pagar — {formatMonthLabel(monthKey)}
                </h3>
                <p className="text-base font-bold text-[#574F45]">
                  Total do mês: {formatCurrencyBRL(totalBillsValue)}
                </p>
              </div>

              {helperMode && (
                <Button
                  type="button"
                  size="lg"
                  onClick={openNewBillModal}
                  className="min-h-[56px]"
                >
                  <Plus className="h-6 w-6" />
                  <span>Nova Conta</span>
                </Button>
              )}
            </div>

            {loading ? (
              <Card className="border-2 border-[#C8BBA0] bg-[#FFFDF7]">
                <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-bold text-[#574F45]">
                  <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
                  <span>Carregando contas do mês...</span>
                </CardContent>
              </Card>
            ) : bills.length === 0 ? (
              <Card className="border-2 border-dashed border-[#C8BBA0] bg-[#FFFDF7]">
                <CardContent className="flex flex-col items-center space-y-4 p-10 text-center">
                  <Wallet className="h-12 w-12 text-[#0F766E]" />
                  <div className="space-y-1">
                    <h4 className="text-xl font-extrabold text-[#1E1B18]">
                      Nenhuma conta cadastrada em {formatMonthLabel(monthKey)}
                    </h4>
                    <p className="max-w-md text-base text-[#574F45]">
                      {helperMode
                        ? 'Toque em "Nova Conta" para adicionar luz, água, condomínio ou plano de saúde. Contas fixas repetem automaticamente todo mês!'
                        : 'Ative o "Modo Ajudante" no topo para cadastrar suas contas fixas ou peça a um familiar para cadastrar.'}
                    </p>
                  </div>
                  {helperMode ? (
                    <Button
                      type="button"
                      size="lg"
                      onClick={openNewBillModal}
                      className="min-h-[56px]"
                    >
                      <Plus className="h-6 w-6" />
                      <span>Cadastrar primeira conta</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={handleHelperButtonClick}
                      className="min-h-[56px] border-2 border-[#0F766E] bg-white text-[#0F766E]"
                    >
                      <Users className="h-6 w-6" />
                      <span>Abrir Modo Ajudante para cadastrar</span>
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {bills.map((bill) => {
                  const isPaid = bill.status === 'pago';
                  const state = classifyDueState(bill.data_vencimento, isPaid);
                  const isBusy = busyId === bill.id;
                  const safeLink = sanitizeHttpUrl(bill.link_pagamento);

                  return (
                    <Card
                      key={bill.id}
                      className={cn(
                        'overflow-hidden border-2',
                        isPaid
                          ? 'border-emerald-300 bg-[#F0FDF4]'
                          : state === 'atrasado'
                            ? 'border-red-300 bg-[#FEF2F2]'
                            : state === 'hoje'
                              ? 'border-amber-400 bg-[#FFFBEB]'
                              : 'border-[#C8BBA0] bg-[#FFFDF7]'
                      )}
                      style={{
                        borderLeftWidth: '10px',
                        borderLeftColor: isPaid
                          ? '#16A34A'
                          : state === 'atrasado'
                            ? '#DC2626'
                            : state === 'hoje'
                              ? '#D97706'
                              : '#1E1B18',
                      }}
                    >
                      <CardContent className="space-y-4 p-5">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-xl bg-[#1E1B18] px-3 py-1 text-base font-extrabold text-white">
                                Vence em {formatShortDateBR(bill.data_vencimento)}
                              </span>

                              {state === 'hoje' && (
                                <span className="rounded-xl bg-[#D97706] px-3 py-1 text-sm font-extrabold text-white">
                                  VENCE HOJE
                                </span>
                              )}

                              {state === 'atrasado' && (
                                <span className="rounded-xl bg-[#DC2626] px-3 py-1 text-sm font-extrabold text-white">
                                  ATRASADO
                                </span>
                              )}

                              {isPaid && (
                                <span className="inline-flex items-center gap-1 rounded-xl bg-[#16A34A] px-3 py-1 text-sm font-extrabold text-white">
                                  <CheckCircle2 className="h-4 w-4" />
                                  PAGO
                                  {bill.data_pagamento
                                    ? ` em ${formatShortDateBR(bill.data_pagamento.slice(0, 10))}`
                                    : ''}
                                </span>
                              )}

                              {bill.recorrente_mensal && (
                                <span className="inline-flex items-center gap-1 rounded-xl bg-[#F3EBD8] px-2.5 py-1 text-xs font-extrabold text-[#574F45]">
                                  <Repeat className="h-3.5 w-3.5" />
                                  Todo mês
                                </span>
                              )}
                            </div>

                            <h4
                              className={cn(
                                'text-2xl font-extrabold text-[#1E1B18]',
                                isPaid &&
                                  'line-through decoration-2 text-slate-500'
                              )}
                            >
                              {bill.nome}
                            </h4>

                            <p
                              className={cn(
                                'text-2xl font-extrabold text-[#0F766E]',
                                isPaid && 'line-through text-slate-500'
                              )}
                            >
                              {formatCurrencyBRL(bill.valor)}
                            </p>
                          </div>

                          {/* Giant JÁ PAGUEI Button */}
                          <div className="flex flex-col gap-2 sm:min-w-[210px]">
                            <Button
                              type="button"
                              variant={isPaid ? 'outline' : 'success'}
                              size="lg"
                              disabled={isBusy}
                              onClick={() => void handleToggleBillPaid(bill)}
                              className="min-h-[60px] w-full text-lg font-extrabold shadow-sm"
                            >
                              {isBusy ? (
                                <Loader2 className="h-6 w-6 animate-spin" />
                              ) : isPaid ? (
                                <Undo2 className="h-6 w-6" />
                              ) : (
                                <CheckCircle2 className="h-6 w-6" />
                              )}
                              <span>{isPaid ? 'Desfazer' : 'JÁ PAGUEI'}</span>
                            </Button>
                          </div>
                        </div>

                        {/* How / Where to Pay */}
                        <div className="space-y-2 rounded-2xl border border-[#DFD5BE] bg-white/90 p-4 text-base text-[#1E1B18]">
                          <p>
                            <strong>Como pagar:</strong> {bill.forma_pagamento}
                            {bill.onde_pagar ? ` • ${bill.onde_pagar}` : ''}
                          </p>

                          {bill.codigo_barras_ou_pix && (
                            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                              <p className="min-w-0 break-all rounded-xl bg-[#FAF6EA] px-3 py-2 font-mono text-sm font-bold text-[#1E1B18]">
                                {bill.codigo_barras_ou_pix}
                              </p>
                              <Button
                                type="button"
                                variant="default"
                                size="default"
                                onClick={() => void handleCopyBillCode(bill)}
                                className="min-h-[56px] shrink-0"
                              >
                                {copiedBillId === bill.id ? (
                                  <>
                                    <Check className="h-5 w-5" />
                                    <span>Copiado!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-5 w-5" />
                                    <span>Copiar código / PIX</span>
                                  </>
                                )}
                              </Button>
                            </div>
                          )}

                          {bill.observacoes && (
                            <p className="text-sm font-medium text-[#574F45]">
                              <strong>Anotação:</strong> {bill.observacoes}
                            </p>
                          )}
                        </div>

                        {/* Secondary Buttons (Link, Google Agenda, Helper Edit/Delete) */}
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Button
                                type="button"
                                variant="outline"
                                size="default"
                                className="min-h-[56px] border-2 border-[#0F766E] bg-white font-extrabold text-[#0F766E] hover:bg-teal-50"
                              >
                                <ExternalLink className="h-5 w-5" />
                                <span>Abrir link para pagar</span>
                              </Button>
                            </a>
                          )}

                          <Button
                            type="button"
                            variant="outline"
                            size="default"
                            onClick={() => void handleSendBillToGoogle(bill)}
                            className="min-h-[56px] border-[#C8BBA0] bg-white text-[#1E1B18]"
                          >
                            {bill.enviado_google_agenda ? (
                              <CalendarCheck2 className="h-5 w-5 text-[#16A34A]" />
                            ) : (
                              <CalendarPlus className="h-5 w-5 text-[#0F766E]" />
                            )}
                            <span>
                              {bill.enviado_google_agenda
                                ? 'No Google Agenda'
                                : 'Colocar no Google Agenda'}
                            </span>
                          </Button>

                          {helperMode && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="default"
                                onClick={() => openEditBillModal(bill)}
                                className="min-h-[56px] border-[#C8BBA0] bg-white"
                              >
                                <Edit3 className="h-5 w-5" />
                                <span>Editar</span>
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="default"
                                onClick={() =>
                                  setDeleteTarget({ kind: 'bill', item: bill })
                                }
                                className="min-h-[56px] border-red-200 bg-white text-[#DC2626] hover:bg-red-50"
                              >
                                <Trash2 className="h-5 w-5" />
                                <span>Excluir</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ==================== ABA 2: ALUGUÉIS A RECEBER (SCREEN) ==================== */}
        {activeTab === 'alugueis' && (
          <section className="space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-2xl font-extrabold text-[#1E1B18]">
                  Aluguéis a Receber — {formatMonthLabel(monthKey)}
                </h3>
                <p className="text-base font-bold text-[#574F45]">
                  Total previsto no mês: {formatCurrencyBRL(totalRentalsValue)}
                </p>
              </div>

              {helperMode && (
                <Button
                  type="button"
                  size="lg"
                  onClick={openNewRentalModal}
                  className="min-h-[56px]"
                >
                  <Plus className="h-6 w-6" />
                  <span>Novo Aluguel</span>
                </Button>
              )}
            </div>

            {loading ? (
              <Card className="border-2 border-[#C8BBA0] bg-[#FFFDF7]">
                <CardContent className="flex items-center justify-center gap-3 p-10 text-base font-bold text-[#574F45]">
                  <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
                  <span>Carregando aluguéis do mês...</span>
                </CardContent>
              </Card>
            ) : rentals.length === 0 ? (
              <Card className="border-2 border-dashed border-[#C8BBA0] bg-[#FFFDF7]">
                <CardContent className="flex flex-col items-center space-y-4 p-10 text-center">
                  <Building2 className="h-12 w-12 text-[#0F766E]" />
                  <div className="space-y-1">
                    <h4 className="text-xl font-extrabold text-[#1E1B18]">
                      Nenhum aluguel cadastrado em {formatMonthLabel(monthKey)}
                    </h4>
                    <p className="max-w-md text-base text-[#574F45]">
                      {helperMode
                        ? 'Toque em "Novo Aluguel" para registrar o imóvel/inquilino, valor, dia previsto e em qual banco vai cair o dinheiro.'
                        : 'Ative o "Modo Ajudante" no topo para cadastrar seus aluguéis a receber.'}
                    </p>
                  </div>
                  {helperMode ? (
                    <Button
                      type="button"
                      size="lg"
                      onClick={openNewRentalModal}
                      className="min-h-[56px]"
                    >
                      <Plus className="h-6 w-6" />
                      <span>Cadastrar primeiro aluguel</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={handleHelperButtonClick}
                      className="min-h-[56px] border-2 border-[#0F766E] bg-white text-[#0F766E]"
                    >
                      <Users className="h-6 w-6" />
                      <span>Abrir Modo Ajudante para cadastrar</span>
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {rentals.map((rental) => {
                  const isReceived = rental.status === 'recebido';
                  const state = classifyDueState(
                    rental.data_prevista,
                    isReceived
                  );
                  const isBusy = busyId === rental.id;

                  return (
                    <Card
                      key={rental.id}
                      className={cn(
                        'overflow-hidden border-2',
                        isReceived
                          ? 'border-emerald-300 bg-[#F0FDF4]'
                          : state === 'atrasado'
                            ? 'border-red-300 bg-[#FEF2F2]'
                            : state === 'hoje'
                              ? 'border-amber-400 bg-[#FFFBEB]'
                              : 'border-[#C8BBA0] bg-[#FFFDF7]'
                      )}
                      style={{
                        borderLeftWidth: '10px',
                        borderLeftColor: isReceived
                          ? '#16A34A'
                          : state === 'atrasado'
                            ? '#DC2626'
                            : '#0F766E',
                      }}
                    >
                      <CardContent className="space-y-4 p-5">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-xl bg-[#0F766E] px-3 py-1 text-base font-extrabold text-white">
                                Dia previsto:{' '}
                                {formatShortDateBR(rental.data_prevista)}
                              </span>

                              {state === 'hoje' && (
                                <span className="rounded-xl bg-[#D97706] px-3 py-1 text-sm font-extrabold text-white">
                                  PREVISTO PARA HOJE
                                </span>
                              )}

                              {state === 'atrasado' && (
                                <span className="rounded-xl bg-[#DC2626] px-3 py-1 text-sm font-extrabold text-white">
                                  ATRASADO
                                </span>
                              )}

                              {isReceived && (
                                <span className="inline-flex items-center gap-1 rounded-xl bg-[#16A34A] px-3 py-1 text-sm font-extrabold text-white">
                                  <CheckCircle2 className="h-4 w-4" />
                                  RECEBIDO
                                  {rental.data_recebimento
                                    ? ` em ${formatShortDateBR(rental.data_recebimento.slice(0, 10))}`
                                    : ''}
                                </span>
                              )}

                              {rental.recorrente_mensal && (
                                <span className="inline-flex items-center gap-1 rounded-xl bg-[#F3EBD8] px-2.5 py-1 text-xs font-extrabold text-[#574F45]">
                                  <Repeat className="h-3.5 w-3.5" />
                                  Todo mês
                                </span>
                              )}
                            </div>

                            <h4
                              className={cn(
                                'text-2xl font-extrabold text-[#1E1B18]',
                                isReceived &&
                                  'line-through decoration-2 text-slate-500'
                              )}
                            >
                              {rental.imovel_inquilino}
                            </h4>

                            <p
                              className={cn(
                                'text-2xl font-extrabold text-[#15803D]',
                                isReceived && 'line-through text-slate-500'
                              )}
                            >
                              {formatCurrencyBRL(rental.valor)}
                            </p>
                          </div>

                          {/* Giant JÁ RECEBI Button */}
                          <div className="flex flex-col gap-2 sm:min-w-[210px]">
                            <Button
                              type="button"
                              variant={isReceived ? 'outline' : 'success'}
                              size="lg"
                              disabled={isBusy}
                              onClick={() =>
                                void handleToggleRentalReceived(rental)
                              }
                              className="min-h-[60px] w-full text-lg font-extrabold shadow-sm"
                            >
                              {isBusy ? (
                                <Loader2 className="h-6 w-6 animate-spin" />
                              ) : isReceived ? (
                                <Undo2 className="h-6 w-6" />
                              ) : (
                                <CheckCircle2 className="h-6 w-6" />
                              )}
                              <span>
                                {isReceived ? 'Desfazer' : 'JÁ RECEBI'}
                              </span>
                            </Button>
                          </div>
                        </div>

                        {/* Where the money lands */}
                        <div className="space-y-2 rounded-2xl border border-[#DFD5BE] bg-white/90 p-4 text-base text-[#1E1B18]">
                          <p className="flex items-start gap-2">
                            <Landmark className="mt-1 h-5 w-5 shrink-0 text-[#0F766E]" />
                            <span>
                              <strong>Onde vai cair o dinheiro:</strong>{' '}
                              <span className="font-extrabold text-[#0F766E]">
                                {rental.banco_destino}
                              </span>
                            </span>
                          </p>
                          <p>
                            <strong>Como vai receber:</strong>{' '}
                            {rental.forma_recebimento}
                          </p>
                          {rental.observacoes && (
                            <p className="text-sm font-medium text-[#574F45]">
                              <strong>Anotação:</strong> {rental.observacoes}
                            </p>
                          )}
                        </div>

                        {/* Secondary Buttons */}
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="default"
                            onClick={() => void handleSendRentalToGoogle(rental)}
                            className="min-h-[56px] border-[#C8BBA0] bg-white text-[#1E1B18]"
                          >
                            {rental.enviado_google_agenda ? (
                              <CalendarCheck2 className="h-5 w-5 text-[#16A34A]" />
                            ) : (
                              <CalendarPlus className="h-5 w-5 text-[#0F766E]" />
                            )}
                            <span>
                              {rental.enviado_google_agenda
                                ? 'No Google Agenda'
                                : 'Colocar no Google Agenda'}
                            </span>
                          </Button>

                          {helperMode && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="default"
                                onClick={() => openEditRentalModal(rental)}
                                className="min-h-[56px] border-[#C8BBA0] bg-white"
                              >
                                <Edit3 className="h-5 w-5" />
                                <span>Editar</span>
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="default"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'rental',
                                    item: rental,
                                  })
                                }
                                className="min-h-[56px] border-red-200 bg-white text-[#DC2626] hover:bg-red-50"
                              >
                                <Trash2 className="h-5 w-5" />
                                <span>Excluir</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ==================== FOLHA MENSAL PARA IMPRESSÃO (MESA / GELADEIRA) ==================== */}
        <section className="hidden space-y-6 text-slate-900 print:block">
          <div className="border-b-2 border-slate-900 pb-3">
            <h1 className="text-2xl font-extrabold">
              Saúde Diária — Folha Financeira de {formatMonthLabel(monthKey)}
            </h1>
            <p className="text-sm text-slate-600">
              Folha mensal para mesa ou geladeira • Impresso em{' '}
              {new Intl.DateTimeFormat('pt-BR').format(new Date())}
            </p>
          </div>

          {/* Printable Table 1: O que pagar */}
          <div className="print-avoid-break space-y-2">
            <h2 className="text-lg font-extrabold">
              1. O QUE PAGAR (Total: {formatCurrencyBRL(totalBillsValue)})
            </h2>
            {bills.length === 0 ? (
              <p className="text-sm">Nenhuma conta cadastrada neste mês.</p>
            ) : (
              <table className="w-full border-collapse border border-slate-400 text-sm">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className="border border-slate-400 p-2">Feito</th>
                    <th className="border border-slate-400 p-2">Vencimento</th>
                    <th className="border border-slate-400 p-2">Conta</th>
                    <th className="border border-slate-400 p-2">Valor</th>
                    <th className="border border-slate-400 p-2">
                      Como / Onde pagar
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((b) => (
                    <tr key={b.id}>
                      <td className="border border-slate-400 p-2 text-center font-bold">
                        {b.status === 'pago' ? '[ ✓ ]' : '[   ]'}
                      </td>
                      <td className="border border-slate-400 p-2 font-bold">
                        {formatShortDateBR(b.data_vencimento)}
                      </td>
                      <td className="border border-slate-400 p-2 font-bold">
                        {b.nome}
                      </td>
                      <td className="border border-slate-400 p-2 font-bold">
                        {formatCurrencyBRL(b.valor)}
                      </td>
                      <td className="border border-slate-400 p-2">
                        {b.forma_pagamento}
                        {b.onde_pagar ? ` (${b.onde_pagar})` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Printable Table 2: Aluguéis a receber */}
          <div className="print-avoid-break space-y-2">
            <h2 className="text-lg font-extrabold">
              2. ALUGUÉIS A RECEBER (Total:{' '}
              {formatCurrencyBRL(totalRentalsValue)})
            </h2>
            {rentals.length === 0 ? (
              <p className="text-sm">Nenhum aluguel cadastrado neste mês.</p>
            ) : (
              <table className="w-full border-collapse border border-slate-400 text-sm">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className="border border-slate-400 p-2">Entrou</th>
                    <th className="border border-slate-400 p-2">
                      Dia previsto
                    </th>
                    <th className="border border-slate-400 p-2">
                      Imóvel / Inquilino
                    </th>
                    <th className="border border-slate-400 p-2">Valor</th>
                    <th className="border border-slate-400 p-2">
                      Onde vai cair o dinheiro
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rentals.map((r) => (
                    <tr key={r.id}>
                      <td className="border border-slate-400 p-2 text-center font-bold">
                        {r.status === 'recebido' ? '[ ✓ ]' : '[   ]'}
                      </td>
                      <td className="border border-slate-400 p-2 font-bold">
                        {formatShortDateBR(r.data_prevista)}
                      </td>
                      <td className="border border-slate-400 p-2 font-bold">
                        {r.imovel_inquilino}
                      </td>
                      <td className="border border-slate-400 p-2 font-bold">
                        {formatCurrencyBRL(r.valor)}
                      </td>
                      <td className="border border-slate-400 p-2">
                        {r.banco_destino} ({r.forma_recebimento})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* ==================== MODAL: NOVA / EDITAR CONTA ==================== */}
      {showBillModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bill-modal-title"
          className="backdrop-blur-compat fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-3 print:hidden"
        >
          <Card className="modal-max-h w-full max-w-xl overflow-y-auto border-2 border-[#C8BBA0] bg-[#FFFDF7] shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-[#DFD5BE]">
              <CardTitle id="bill-modal-title" className="text-xl text-[#1E1B18]">
                {editingBill ? 'Editar Conta a Pagar' : 'Nova Conta a Pagar'}
              </CardTitle>
              <button
                type="button"
                onClick={() => setShowBillModal(false)}
                aria-label="Fechar"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>

            <form onSubmit={handleSaveBill} noValidate>
              <CardContent className="space-y-4 pt-5">
                <div className="space-y-1.5">
                  <Label htmlFor="bill-nome">Nome da conta *</Label>
                  <Input
                    id="bill-nome"
                    placeholder="Ex: Conta de Luz, Condomínio, Plano de Saúde"
                    value={billNome}
                    onChange={(e) => setBillNome(e.target.value)}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="bill-valor">Valor (R$)</Label>
                    <Input
                      id="bill-valor"
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="Ex: 245.80"
                      value={billValor}
                      onChange={(e) => setBillValor(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="bill-dia">Dia do vencimento (1 a 31)</Label>
                    <Input
                      id="bill-dia"
                      type="number"
                      min={1}
                      max={31}
                      inputMode="numeric"
                      value={billDia}
                      onChange={(e) => setBillDia(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Como pagar</Label>
                  <div className="flex flex-wrap gap-2">
                    {FORMAS_PAGAMENTO.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setBillForma(opt)}
                        className={cn(
                          'min-h-[46px] rounded-xl border-2 px-3.5 text-sm font-bold transition-colors cursor-pointer',
                          billForma === opt
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-[#C8BBA0] bg-white text-[#1E1B18]'
                        )}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bill-onde">Onde pagar (opcional)</Label>
                  <Input
                    id="bill-onde"
                    placeholder="Ex: Banco Itaú, Lotérica, App do Banco"
                    value={billOndePagar}
                    onChange={(e) => setBillOndePagar(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bill-pix">
                    Código de barras ou chave PIX (copiar com 1 toque)
                  </Label>
                  <Input
                    id="bill-pix"
                    placeholder="Cole aqui a linha digitável ou chave PIX"
                    value={billCodigoPix}
                    onChange={(e) => setBillCodigoPix(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bill-link">
                    Link direto de pagamento / 2ª via (opcional)
                  </Label>
                  <Input
                    id="bill-link"
                    type="url"
                    placeholder="https://..."
                    value={billLink}
                    onChange={(e) => setBillLink(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bill-obs">Anotação simples (opcional)</Label>
                  <Input
                    id="bill-obs"
                    placeholder="Ex: Chega no email da filha, pagar antes das 16h"
                    value={billObs}
                    onChange={(e) => setBillObs(e.target.value)}
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-[#DFD5BE] bg-[#FAF6EA] p-4">
                  <input
                    type="checkbox"
                    checked={billRecorrente}
                    onChange={(e) => setBillRecorrente(e.target.checked)}
                    className="h-6 w-6 accent-[#0F766E]"
                  />
                  <span className="text-base font-bold text-[#1E1B18]">
                    Repetir esta conta automaticamente todo mês
                  </span>
                </label>

                <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => setShowBillModal(false)}
                    disabled={savingBill}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={savingBill}
                    className="min-h-[56px]"
                  >
                    {savingBill ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Save className="h-5 w-5" />
                    )}
                    <span>Salvar Conta</span>
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {/* ==================== MODAL: NOVO / EDITAR ALUGUEL ==================== */}
      {showRentalModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rental-modal-title"
          className="backdrop-blur-compat fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-3 print:hidden"
        >
          <Card className="modal-max-h w-full max-w-xl overflow-y-auto border-2 border-[#C8BBA0] bg-[#FFFDF7] shadow-2xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-[#DFD5BE]">
              <CardTitle
                id="rental-modal-title"
                className="text-xl text-[#1E1B18]"
              >
                {editingRental
                  ? 'Editar Aluguel a Receber'
                  : 'Novo Aluguel a Receber'}
              </CardTitle>
              <button
                type="button"
                onClick={() => setShowRentalModal(false)}
                aria-label="Fechar"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </CardHeader>

            <form onSubmit={handleSaveRental} noValidate>
              <CardContent className="space-y-4 pt-5">
                <div className="space-y-1.5">
                  <Label htmlFor="rental-imovel">Imóvel ou Inquilino *</Label>
                  <Input
                    id="rental-imovel"
                    placeholder="Ex: Apartamento Centro — Sr. João"
                    value={rentalImovel}
                    onChange={(e) => setRentalImovel(e.target.value)}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="rental-valor">Valor esperado (R$)</Label>
                    <Input
                      id="rental-valor"
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="Ex: 1800.00"
                      value={rentalValor}
                      onChange={(e) => setRentalValor(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rental-dia">Dia previsto (1 a 31)</Label>
                    <Input
                      id="rental-dia"
                      type="number"
                      min={1}
                      max={31}
                      inputMode="numeric"
                      value={rentalDia}
                      onChange={(e) => setRentalDia(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Como vai receber</Label>
                  <div className="flex flex-wrap gap-2">
                    {FORMAS_RECEBIMENTO.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setRentalForma(opt)}
                        className={cn(
                          'min-h-[46px] rounded-xl border-2 px-3.5 text-sm font-bold transition-colors cursor-pointer',
                          rentalForma === opt
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-[#C8BBA0] bg-white text-[#1E1B18]'
                        )}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rental-banco">
                    Onde vai cair o dinheiro (Banco / Conta) *
                  </Label>
                  <Input
                    id="rental-banco"
                    placeholder="Ex: Banco do Brasil — Conta Corrente"
                    value={rentalBanco}
                    onChange={(e) => setRentalBanco(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rental-obs">Anotação simples (opcional)</Label>
                  <Input
                    id="rental-obs"
                    placeholder="Ex: Imobiliária deposita até às 17h"
                    value={rentalObs}
                    onChange={(e) => setRentalObs(e.target.value)}
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-[#DFD5BE] bg-[#FAF6EA] p-4">
                  <input
                    type="checkbox"
                    checked={rentalRecorrente}
                    onChange={(e) => setRentalRecorrente(e.target.checked)}
                    className="h-6 w-6 accent-[#0F766E]"
                  />
                  <span className="text-base font-bold text-[#1E1B18]">
                    Repetir este aluguel automaticamente todo mês
                  </span>
                </label>

                <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => setShowRentalModal(false)}
                    disabled={savingRental}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="lg"
                    disabled={savingRental}
                    className="min-h-[56px]"
                  >
                    {savingRental ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Save className="h-5 w-5" />
                    )}
                    <span>Salvar Aluguel</span>
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {/* ==================== MODAL: DESBLOQUEAR MODO AJUDANTE (PIN) ==================== */}
      {showPinUnlockModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unlock-pin-title"
          className="backdrop-blur-compat fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 print:hidden"
        >
          <Card className="modal-max-h w-full max-w-md overflow-y-auto border-2 border-[#C8BBA0] bg-[#FFFDF7] shadow-2xl">
            <form onSubmit={handleUnlockPinSubmit}>
              <CardContent className="space-y-4 p-6">
                <div className="flex items-center gap-3">
                  <Lock className="h-7 w-7 text-[#0F766E]" />
                  <h2
                    id="unlock-pin-title"
                    className="text-2xl font-extrabold text-[#1E1B18]"
                  >
                    Entrar no Modo Ajudante
                  </h2>
                </div>
                <p className="text-base text-[#574F45]">
                  Digite o código definido pelo familiar para liberar o cadastro
                  e edição de contas e aluguéis.
                </p>

                {pinError && (
                  <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-[#DC2626]">
                    {pinError}
                  </p>
                )}

                <Input
                  type="password"
                  inputMode="numeric"
                  placeholder="Digite o código"
                  value={pinAttempt}
                  onChange={(e) => setPinAttempt(e.target.value)}
                  autoFocus
                />

                <div className="grid grid-cols-2 gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowPinUnlockModal(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Desbloquear</Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {/* ==================== MODAL: CONFIGURAR SENHA DO MODO AJUDANTE ==================== */}
      {showPinConfigModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="config-pin-title"
          className="backdrop-blur-compat fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 print:hidden"
        >
          <Card className="modal-max-h w-full max-w-md overflow-y-auto border-2 border-[#C8BBA0] bg-[#FFFDF7] shadow-2xl">
            <form onSubmit={handleSavePinConfig}>
              <CardContent className="space-y-4 p-6">
                <h2
                  id="config-pin-title"
                  className="text-2xl font-extrabold text-[#1E1B18]"
                >
                  Senha do Modo Ajudante
                </h2>
                <p className="text-base text-[#574F45]">
                  Defina um código simples (ex: 4 números) para proteger a
                  edição de contas e aluguéis. Deixe em branco se preferir abrir
                  sem código.
                </p>

                <Input
                  type="text"
                  inputMode="numeric"
                  placeholder="Ex: 1234 (ou deixe vazio)"
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value)}
                />

                <div className="grid grid-cols-2 gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowPinConfigModal(false)}
                    disabled={savingPin}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={savingPin}>
                    {savingPin ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Save className="h-5 w-5" />
                    )}
                    <span>Salvar</span>
                  </Button>
                </div>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {/* ==================== MODAL: CONFIRMAÇÃO DE EXCLUSÃO ==================== */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-fin-title"
          className="backdrop-blur-compat fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 print:hidden"
        >
          <Card className="modal-max-h w-full max-w-md overflow-y-auto border-2 border-red-200 bg-white shadow-2xl">
            <CardContent className="space-y-5 p-6">
              <div className="space-y-2">
                <h2
                  id="delete-fin-title"
                  className="text-2xl font-extrabold text-slate-900"
                >
                  Excluir este lançamento?
                </h2>
                <p className="text-base text-slate-700">
                  Tem certeza que deseja excluir{' '}
                  <strong>
                    {deleteTarget.kind === 'bill'
                      ? deleteTarget.item.nome
                      : deleteTarget.item.imovel_inquilino}
                  </strong>{' '}
                  deste mês?
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDeleteTarget(null)}
                  disabled={busyId === deleteTarget.item.id}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleConfirmDelete()}
                  disabled={busyId === deleteTarget.item.id}
                >
                  {busyId === deleteTarget.item.id ? (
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
