'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import api from '@/lib/api';

import {
  Plus, Search, MoreHorizontal,
  ArrowUpCircle, ArrowDownCircle, ArrowUp, ArrowDown, ArrowUpDown,
  Edit2, Trash2, CheckCircle, AlertCircle, Bot, CloudUpload, Loader2,
  Scan, X
} from 'lucide-react';
import { format } from 'date-fns';
import { usePermissions } from '@/hooks/usePermissions';
import * as XLSX from 'xlsx';
import { Transaction, Account, TransactionCategory, TransactionType } from '@/types/models';
import GlassCard from '@/components/ui/GlassCard';
import GlassModal from '@/components/ui/GlassModal';
import { SYSTEM_CATEGORY_KEYS } from '@/config/systemConfig';
import { useTranslations } from 'next-intl';
import { DEFAULT_ACCOUNT_TYPES, mergeLabeledOptions, type AccountTypeOption } from '@/utils/uiLabels';

export default function TransactionsPage() {
  const t = useTranslations('transactions');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const [types, setTypes] = useState<TransactionType[]>([]);
  const [loading, setLoading] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const scanFileRef = useRef<HTMLInputElement>(null);
  const [filterMonth, setFilterMonth] = useState(new Date().getMonth() + 1);
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());
  type SortKey = 'date' | 'createdAt' | 'category' | 'account' | 'amount';
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({ key: 'date', direction: 'desc' });
  const [accountTypes, setAccountTypes] = useState<AccountTypeOption[]>(DEFAULT_ACCOUNT_TYPES);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterAccount, setFilterAccount] = useState('');

  const [alert, setAlert] = useState<{ message: string, type: 'success' | 'error' } | null>(null);
  const alertTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentTxId, setCurrentTxId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const deletingRef = useRef<Set<string>>(new Set());
  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    date: format(new Date(), 'yyyy-MM-dd'),
    actualDate: '',
    fromAccountId: '',
    toAccountId: '',
    categoryId: '',
    typeId: '',
    amount: '',
    description: '',
    note: ''
  });

  const { hasPermission } = usePermissions();

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [txRes, accRes, catRes, typeRes, configRes] = await Promise.all([
        api.get('/transactions', { params: { month: filterMonth, year: filterYear } }),
        api.get('/accounts'),
        api.get('/categories'),
        api.get('/types'),
        api.get('/configs', { params: { category: 'DROPDOWNS' } })
      ]);
      setTransactions(txRes.data.transactions);
      setAccounts(accRes.data.accounts);
      setCategories(catRes.data.categories);
      setTypes(typeRes.data.types);
      const typesConfig = configRes.data.data?.find((c: any) => c.key === 'ACCOUNT_TYPES');
      setAccountTypes(mergeLabeledOptions(DEFAULT_ACCOUNT_TYPES, typesConfig?.value));
    } catch {
      console.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [filterMonth, filterYear]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const showAlert = (message: string, type: 'success' | 'error') => {
    if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
    setAlert({ message, type });
    alertTimeoutRef.current = setTimeout(() => setAlert(null), 3000);
  };

  const handleTypeChange = (typeId: string) => {
    const firstCat = categories.find(c => c.typeId === typeId);
    setFormData({ 
      ...formData, 
      typeId, 
      categoryId: firstCat ? firstCat.id : '' 
    });
  };

  const resetForm = () => {
    const expenseType =
      types.find(t => t.isActive && t.behavior === 'EXPENSE') ||
      types.find(t => t.isActive) ||
      types.find(t => t.behavior === 'EXPENSE') ||
      types[0];
    const defaultCat =
      categories.find(c => c.isActive && c.typeId === expenseType?.id) ||
      categories.find(c => c.typeId === expenseType?.id);
    setFormData({
      date: format(new Date(), 'yyyy-MM-dd'),
      actualDate: '',
      fromAccountId: '',
      toAccountId: '',
      categoryId: defaultCat?.id || '',
      typeId: expenseType?.id || '',
      amount: '',
      description: '',
      note: ''
    });
    setIsEditing(false);
    setCurrentTxId(null);
  };

  const groupedAccountOptions = (() => {
    const groups: Record<string, Account[]> = {};
    // NEX-FEAT-15: hide inactive accounts from the picker, but keep one visible if it's
    // already selected (editing a record that references a since-deactivated account
    // must not silently blank the field).
    accounts
      .filter(a => a.isActive || a.id === formData.fromAccountId || a.id === formData.toAccountId)
      .forEach(a => {
        const typeName = accountTypes.find((t: any) => t.value === a.type)?.label || a.type;
        if (!groups[typeName]) groups[typeName] = [];
        groups[typeName].push(a);
      });
    return Object.entries(groups)
      .sort(([a], [b]) => a.localeCompare(b, 'th'))
      .map(([typeName, accs]) => [
        typeName,
        accs.slice().sort((a, b) => a.name.localeCompare(b.name, 'th')),
      ] as [string, Account[]]);
  })();

  const openAddModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (tx: Transaction) => {
    let fromAccId = '';
    let toAccId = '';
    let displayTypeId = tx.typeId;
    let displayCategoryId = tx.categoryId;

    if (tx.linkedTransactionId) {
      // NEX-98: Prefer linkedTransaction attached by API so cross-month transfers never
      // lose their partner leg when the list is filtered by month/year.
      const linkedTx = tx.linkedTransaction || transactions.find(t => t.id === tx.linkedTransactionId);
      if (linkedTx) {
        const isSystemCat = (sysKey?: string | null) =>
          sysKey === SYSTEM_CATEGORY_KEYS.TRANSFER_IN || sysKey === SYSTEM_CATEGORY_KEYS.TRANSFER_OUT;

        // Trust persisted direction first so FROM/TO never swaps on edit.
        let isCurrentFrom: boolean;
        if (tx.direction === 'FROM') {
          isCurrentFrom = true;
        } else if (tx.direction === 'TO') {
          isCurrentFrom = false;
        } else {
          const isExpense = (tx.type as any)?.isExpenseLike || tx.category?.systemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_OUT;
          const isLinkedTo = !(linkedTx.type as any)?.isExpenseLike || linkedTx.category?.systemKey === SYSTEM_CATEGORY_KEYS.TRANSFER_IN;
          isCurrentFrom = !!(isExpense && isLinkedTo);
        }

        if (isCurrentFrom) {
          fromAccId = tx.accountId;
          toAccId = linkedTx.accountId;
        } else {
          fromAccId = linkedTx.accountId;
          toAccId = tx.accountId;
        }

        if (isSystemCat(tx.category?.systemKey) && !isSystemCat(linkedTx.category?.systemKey)) {
          displayTypeId = linkedTx.typeId;
          displayCategoryId = linkedTx.categoryId;
        }
      } else {
        const isFromBox = tx.direction !== 'TO';
        fromAccId = isFromBox ? tx.accountId : '';
        toAccId = !isFromBox ? tx.accountId : '';
      }
    } else {
      const isFromBox = tx.direction !== 'TO';
      fromAccId = isFromBox ? tx.accountId : '';
      toAccId = !isFromBox ? tx.accountId : '';
    }

    setFormData({
      date: format(new Date(tx.date), 'yyyy-MM-dd'),
      actualDate: tx.actualDate ? format(new Date(tx.actualDate), 'yyyy-MM-dd') : '',
      fromAccountId: fromAccId,
      toAccountId: toAccId,
      categoryId: displayCategoryId,
      typeId: displayTypeId,
      amount: Math.abs(tx.amount).toString(),
      description: tx.description || '',
      note: tx.note || ''
    });
    setIsEditing(true);
    setCurrentTxId(tx.id);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (deletingRef.current.has(id)) return;
    if (!window.confirm(t('confirm.delete'))) return;
    deletingRef.current.add(id);
    setDeletingId(id);
    try {
      await api.delete(`/transactions/${id}`);
      showAlert(t('alert.deleted'), 'success');
      fetchData();
    } catch (err: any) {
      showAlert(`Delete failed: ${err.response?.data?.error || 'Unknown error'}`, 'error');
    } finally {
      deletingRef.current.delete(id);
      setDeletingId(prev => (prev === id ? null : prev));
    }
  };

  const submitTransaction = async (keepOpen: boolean) => {
    // NEX-98: Synchronous ref guard blocks duplicate Save/Update clicks before re-render.
    if (submittingRef.current) return;
    if (!formData.fromAccountId && !formData.toAccountId) {
       showAlert(t('alert.selectAccount'), 'error');
       return;
    }

    let finalDirection: 'FROM' | 'TO' | null = null;
    
    if (formData.fromAccountId && formData.toAccountId) {
        // It's a transfer, do not force a single direction
        finalDirection = null;
    } else if (formData.fromAccountId) {
        finalDirection = 'FROM';
    } else if (formData.toAccountId) {
        finalDirection = 'TO';
    }

    const payload: any = {
      ...formData,
      amount: parseFloat(formData.amount),
      date: new Date(formData.date).toISOString(),
      actualDate: formData.actualDate ? new Date(formData.actualDate).toISOString() : null,
      direction: finalDirection
    };

    // Sanitize payload: Remove empty strings that cause UUID validation errors
    if (!payload.fromAccountId || payload.fromAccountId === '') delete payload.fromAccountId;
    if (!payload.toAccountId || payload.toAccountId === '') delete payload.toAccountId;
    if (!payload.categoryId || payload.categoryId === '') delete payload.categoryId;
    if (!payload.typeId || payload.typeId === '') delete payload.typeId;

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      if (isEditing && currentTxId) {
        await api.put(`/transactions/${currentTxId}`, payload);
        showAlert(t('alert.updated'), 'success');
        setIsModalOpen(false);
      } else {
        await api.post('/transactions', payload);
        showAlert(t('alert.created'), 'success');
        if (keepOpen) {
          // NEX-99: Reset all form fields cleanly like a fresh modal and refocus amount input.
          resetForm();
          setTimeout(() => amountInputRef.current?.focus(), 0);
        } else {
          setIsModalOpen(false);
        }
      }
      fetchData();
    } catch (err: any) { 
      console.error('Save failed details:', err);
      const errorMsg = err.response?.data?.error;
      const displayMsg = typeof errorMsg === 'object' ? JSON.stringify(errorMsg) : (errorMsg || 'Unknown error');
      showAlert(`Save failed: ${displayMsg}`, 'error'); 
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTransaction(false);
  };

  const handleSaveAndContinue = async () => {
    if (formRef.current && !formRef.current.reportValidity()) return;
    await submitTransaction(true);
  };

  const handleSort = (key: SortKey) => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDir: 'asc' | 'desc' = key === 'category' || key === 'account' ? 'asc' : 'desc';
      return { key, direction: defaultDir };
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortConfig.key !== key) return <ArrowUpDown size={12} className="opacity-35 shrink-0" />;
    return sortConfig.direction === 'asc'
      ? <ArrowUp size={12} className="text-emerald shrink-0" />
      : <ArrowDown size={12} className="text-emerald shrink-0" />;
  };

  const sortedTransactions = [...transactions].sort((a, b) => {
    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    const getTime = (v?: string | null) => (v ? new Date(v).getTime() : 0);
    const createdDiffDesc = getTime(b.createdAt) - getTime(a.createdAt);

    let cmp = 0;
    switch (sortConfig.key) {
      case 'date': {
        cmp = getTime(a.date) - getTime(b.date);
        if (cmp === 0) cmp = getTime(a.createdAt) - getTime(b.createdAt);
        return cmp * dir;
      }
      case 'createdAt': {
        cmp = getTime(a.createdAt) - getTime(b.createdAt);
        if (cmp === 0) cmp = getTime(a.date) - getTime(b.date);
        return cmp * dir;
      }
      case 'category': {
        cmp = (a.category?.name || '').localeCompare(b.category?.name || '', 'th');
        return cmp !== 0 ? cmp * dir : createdDiffDesc;
      }
      case 'account': {
        cmp = (a.account?.name || '').localeCompare(b.account?.name || '', 'th');
        return cmp !== 0 ? cmp * dir : createdDiffDesc;
      }
      case 'amount': {
        const signedA = a.direction === 'FROM' ? -Math.abs(a.amount) : Math.abs(a.amount);
        const signedB = b.direction === 'FROM' ? -Math.abs(b.amount) : Math.abs(b.amount);
        cmp = signedA - signedB;
        return cmp !== 0 ? cmp * dir : createdDiffDesc;
      }
      default:
        return 0;
    }
  }).filter(t => {
    if (searchQuery && !t.description?.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    if (filterType && t.typeId !== filterType) return false;
    if (filterCategory && t.categoryId !== filterCategory) return false;
    if (filterAccount && t.accountId !== filterAccount) return false;
    return true;
  });

  const filterSummary = sortedTransactions.reduce((acc, tx) => {
    const amount = Math.abs(tx.amount);
    if (tx.direction === 'FROM') acc.expense += amount;
    else acc.income += amount;
    return acc;
  }, { income: 0, expense: 0 });

  const handleScanSlip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsScanning(true);
    try {
      let realAmount: string | null = null;
      let rawText = '';
      let qrPayload: string | null = null;

      // Safe Hookสำหรับระบบ Automate Test (Playwright E2E Sandbox)
      if (typeof window !== 'undefined' && (window as any).__playwrightMockOCR) {
        const mockRes = await (window as any).__playwrightMockOCR(file);
        realAmount = mockRes.amount ?? null;
        rawText = mockRes.text || '';
        qrPayload = mockRes.qrPayload ?? null;
      } else {
        const { scanAmountFromImage } = await import('../../../utils/ocrScanner');
        const res = await scanAmountFromImage(file);
        realAmount = res.amount;
        rawText = res.text || '';
        const { scanQRFromImage } = await import('../../../utils/qrScanner');
        qrPayload = await scanQRFromImage(file);
      }

      let verifiedData: any = null;
      if (qrPayload) {
        try {
          const verifyRes = await api.post('/ai/verify-slip', { payload: qrPayload });
          if (verifyRes.data?.success && verifyRes.data?.data) {
            verifiedData = verifyRes.data.data;
          }
        } catch {
          // Keep OCR results if QR verification service fails transiently
        }
      }

      const resolvedAmount =
        realAmount && String(realAmount).trim()
          ? String(realAmount).trim()
          : verifiedData?.amount != null
            ? String(verifiedData.amount)
            : '';

      if (!resolvedAmount) {
        showAlert(t('alert.scanFailed'), 'error');
        return;
      }

      let parsedDate = new Date();
      if (verifiedData?.transTime) {
        const candidate = new Date(verifiedData.transTime);
        if (!Number.isNaN(candidate.getTime())) parsedDate = candidate;
      }

      const extracted = {
        amount: resolvedAmount,
        date: format(parsedDate, 'yyyy-MM-dd'),
        description: verifiedData?.receiverName ? `โอนให้ ${verifiedData.receiverName}` : 'สแกนจากสลิปธนาคาร',
        bankName: verifiedData?.bankName || ''
      };

      const activeAccounts = accounts.filter((a) => a.isActive !== false);
      const searchAccountText = `${extracted.bankName} ${rawText}`.trim().toLowerCase();
      const matchAcc = searchAccountText
        ? activeAccounts.find((a) => {
            const accName = a.name.toLowerCase();
            const bankName = a.bank?.name?.toLowerCase() || '';
            return (
              (accName.length > 0 && searchAccountText.includes(accName)) ||
              (bankName.length > 0 && searchAccountText.includes(bankName)) ||
              (extracted.bankName !== '' && accName.includes(extracted.bankName.toLowerCase())) ||
              (searchAccountText.includes('kbank') &&
                (bankName.includes('kbank') || bankName.includes('กสิกร') || accName.includes('กสิกร')))
            );
          })
        : undefined;

      const activeCategories = categories.filter((c) => c.isActive !== false);
      const searchCategoryText = `${verifiedData?.category || ''} ${rawText}`.trim().toLowerCase();
      const matchCat = searchCategoryText
        ? activeCategories.find((c) => {
            const catName = c.name.toLowerCase();
            return (
              (catName.length > 0 && searchCategoryText.includes(catName)) ||
              (searchCategoryText.includes('อาหาร') && catName.includes('อาหาร'))
            );
          })
        : undefined;

      setFormData(prev => ({
        ...prev,
        amount: extracted.amount,
        date: extracted.date,
        description: extracted.description,
        fromAccountId: matchAcc?.id || prev.fromAccountId,
        categoryId: matchCat?.id || prev.categoryId,
        typeId: matchCat?.typeId || prev.typeId
      }));
      showAlert(t('alert.scanned'), 'success');
    } catch {
      showAlert(t('alert.scanFailed'), 'error');
    } finally {
      setIsScanning(false);
      if (scanFileRef.current) scanFileRef.current.value = '';
    }
  };

  const currentTypeBehavior = types.find(t => t.id === formData.typeId)?.behavior || 'EXPENSE';

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] overflow-hidden w-full space-y-4">
       {alert && (
        <div className={`fixed top-4 right-4 z-[200] p-4 rounded-2xl shadow-2xl flex items-center gap-3 transition-all backdrop-blur-md border ${
          alert.type === 'success' ? 'bg-emerald/10 border-emerald/20 text-emerald' : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
        }`}>
          {alert.type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
          <p className="font-bold text-sm">{alert.message}</p>
        </div>
      )}

      <header className="flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-xl font-bold text-white">{t('title')}</h2>
          <p className="text-[10px] text-slate-400 uppercase tracking-widest">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          {hasPermission('transactions', 'canCreate') && (
            <button
              onClick={openAddModal}
              data-testid="transactions-header-btn-scan-slip"
              className="bg-white/5 border border-white/5 text-emerald px-6 py-3 rounded-full text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 hover:bg-emerald/10 hover:border-emerald/20"
            >
              <Scan className="w-4 h-4" /> {t('scanSlip')}
            </button>
          )}
          
          {hasPermission('transactions', 'canCreate') && (
            <button 
              onClick={openAddModal}
              data-testid="transactions-list-btn-add-tx"
              className="bg-emerald text-navy px-8 py-3 rounded-full text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-[0_0_20px_rgba(80,200,120,0.3)] hover:shadow-[0_0_30px_rgba(80,200,120,0.5)] hover:-translate-y-0.5 active:scale-95"
            >
              <Plus className="w-4 h-4" /> {t('addNew')}
            </button>
          )}
        </div>
      </header>

      <GlassCard className="p-3 flex flex-wrap gap-3 items-center shrink-0 bg-navy/40">
         <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3 h-3" />
            <input 
              type="text" placeholder={t('search')} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-navy/50 border border-white/5 rounded-lg py-1.5 pl-9 text-xs text-white outline-none"
            />
         </div>
         <select value={filterMonth} onChange={(e) => setFilterMonth(parseInt(e.target.value))} className="bg-navy/80 border border-white/5 rounded-lg py-1.5 px-3 text-xs text-slate-300 outline-none focus:border-emerald">
            {['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'].map((m, idx) => (
              <option key={idx + 1} value={idx + 1} className="bg-navy">{m}</option>
            ))}
         </select>
         <select value={filterYear} onChange={(e) => setFilterYear(parseInt(e.target.value))} className="bg-navy/80 border border-white/5 rounded-lg py-1.5 px-3 text-xs text-slate-300 outline-none focus:border-emerald">
            {Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - i).map(y => (
              <option key={y} value={y} className="bg-navy">{y + 543} ({y})</option>
            ))}
         </select>
         <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="bg-navy/80 border border-white/5 rounded-lg py-1.5 px-3 text-xs text-slate-300 outline-none focus:border-emerald">
            <option value="" className="bg-navy">{t('allCategories')}</option>
            {categories.map(c => <option key={c.id} value={c.id} className="bg-navy">{c.name}</option>)}
         </select>
         <select data-testid="transactions-list-sel-filter-account" value={filterAccount} onChange={(e) => setFilterAccount(e.target.value)} className="bg-navy/80 border border-white/5 rounded-lg py-1.5 px-3 text-xs text-slate-300 outline-none focus:border-emerald">
            <option value="" className="bg-navy">{t('allAccounts')}</option>
            {accounts.map(a => <option key={a.id} value={a.id} className="bg-navy">{a.name}</option>)}
         </select>
      </GlassCard>

      <GlassCard className="p-3 shrink-0 bg-navy/40">
         <div data-testid="transactions-summary-bar" className="flex flex-wrap gap-6 items-center">
           <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-slate-400 uppercase font-bold tracking-widest">{t('summary.count')}</span>
              <span data-testid="transactions-summary-text-count" className="text-sm font-bold text-white">{sortedTransactions.length}</span>
           </div>
           <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-slate-400 uppercase font-bold tracking-widest">{t('summary.income')}</span>
              <span data-testid="transactions-summary-text-income" className="text-sm font-bold text-emerald">+{filterSummary.income.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
           </div>
           <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-slate-400 uppercase font-bold tracking-widest">{t('summary.expense')}</span>
              <span data-testid="transactions-summary-text-expense" className="text-sm font-bold text-rose-400">-{filterSummary.expense.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
           </div>
           <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-slate-400 uppercase font-bold tracking-widest">{t('summary.net')}</span>
              <span data-testid="transactions-summary-text-net" className={`text-sm font-bold ${filterSummary.income - filterSummary.expense >= 0 ? 'text-emerald' : 'text-rose-400'}`}>
                {(filterSummary.income - filterSummary.expense).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
           </div>
         </div>
      </GlassCard>

      <GlassCard className="flex-1 overflow-hidden bg-navy/40">
        <div className="h-full overflow-y-auto px-4 custom-scrollbar">
          <table data-testid="transactions-table" className="w-full text-left text-xs border-separate border-spacing-y-2">
            <thead className="sticky top-0 z-[60] bg-[#001229]">
              <tr>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px]">
                  <button
                    type="button"
                    data-testid="transactions-table-btn-sort-date"
                    onClick={() => handleSort('date')}
                    className={`inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white transition-colors ${sortConfig.key === 'date' ? 'text-emerald' : ''}`}
                  >
                    {t('table.date')}
                    {renderSortIcon('date')}
                  </button>
                </th>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px]">
                  <button
                    type="button"
                    data-testid="transactions-table-btn-sort-createdAt"
                    onClick={() => handleSort('createdAt')}
                    className={`inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white transition-colors ${sortConfig.key === 'createdAt' ? 'text-emerald' : ''}`}
                  >
                    {t('table.recordedAt')}
                    {renderSortIcon('createdAt')}
                  </button>
                </th>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px]">
                  <button
                    type="button"
                    data-testid="transactions-table-btn-sort-category"
                    onClick={() => handleSort('category')}
                    className={`inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white transition-colors ${sortConfig.key === 'category' ? 'text-emerald' : ''}`}
                  >
                    {t('table.category')}
                    {renderSortIcon('category')}
                  </button>
                </th>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px]">{t('table.description')}</th>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px]">
                  <button
                    type="button"
                    data-testid="transactions-table-btn-sort-account"
                    onClick={() => handleSort('account')}
                    className={`inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white transition-colors ${sortConfig.key === 'account' ? 'text-emerald' : ''}`}
                  >
                    {t('table.account')}
                    {renderSortIcon('account')}
                  </button>
                </th>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px] text-right">
                  <button
                    type="button"
                    data-testid="transactions-table-btn-sort-amount"
                    onClick={() => handleSort('amount')}
                    className={`inline-flex items-center justify-end gap-1.5 uppercase tracking-wider hover:text-white transition-colors ml-auto ${sortConfig.key === 'amount' ? 'text-emerald' : ''}`}
                  >
                    {t('table.amount')}
                    {renderSortIcon('amount')}
                  </button>
                </th>
                <th className="px-4 py-4 text-slate-400 uppercase font-bold text-[10px] text-center">{t('table.action')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedTransactions.map(tx => (
                <tr key={tx.id} data-testid={`transactions-table-row-${tx.id}`} className="bg-white/[0.02] hover:bg-white/[0.06] transition-all group">
                  <td className="px-4 py-3 rounded-l-xl text-white whitespace-nowrap tabular-nums">{format(new Date(tx.date), 'dd/MM/yyyy')}</td>
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap tabular-nums">
                    {tx.createdAt ? format(new Date(tx.createdAt), 'dd/MM/yyyy HH:mm') : '-'}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                      tx.type?.behavior === 'INCOME' ? 'bg-emerald/10 text-emerald' : 
                      tx.type?.behavior === 'SAVING' || tx.type?.behavior === 'GOAL_SAVING' ? 'bg-blue-500/10 text-blue-400' :
                      tx.type?.behavior === 'INVESTMENT' ? 'bg-cyan-500/10 text-cyan-400' :
                      tx.type?.behavior === 'INTERNAL_TRANSFER' ? 'bg-slate-500/10 text-slate-400' :
                      tx.type?.behavior === 'EMERGENCY' ? 'bg-orange-500/10 text-orange-400' :
                      tx.type?.behavior === 'LOAN_BORROW' ? 'bg-purple-500/10 text-purple-400' :
                      tx.type?.behavior === 'LOAN_REPAY' ? 'bg-emerald-500/10 text-emerald-400' :
                      tx.type?.behavior === 'LEND_OUT' ? 'bg-blue-500/10 text-blue-400' :
                      tx.type?.behavior === 'LEND_REPAY' ? 'bg-blue-500/10 text-blue-300' :
                      'bg-rose-500/10 text-rose-400'
                    }`}>
                      {tx.category?.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-white font-bold">{tx.description || '-'}</td>
                  <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{tx.account?.name}</td>
                  <td className={`px-4 py-3 text-right font-bold whitespace-nowrap tabular-nums ${tx.direction === 'FROM' ? 'text-rose-400' : 'text-emerald'}`}>
                    {tx.direction === 'FROM' ? '-' : ''}
                    {Math.abs(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3 text-center rounded-r-xl">
                    <div className="flex justify-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        data-testid={`transactions-row-btn-edit-${tx.id}`}
                        onClick={() => openEditModal(tx)}
                        className="text-slate-400 hover:text-blue-400"
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        data-testid={`transactions-row-btn-delete-${tx.id}`}
                        disabled={deletingId === tx.id}
                        onClick={() => handleDelete(tx.id)}
                        className="text-slate-400 hover:text-rose-500 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Modern Record New Transaction Modal */}
      <GlassModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={isEditing ? t('form.titleEdit') : t('form.titleAdd')}>
        <div className="flex flex-col gap-6 max-h-[80vh] overflow-y-auto custom-scrollbar pr-2">
          
          {/* Smart Slip Scanner Section */}
          {!isEditing && (
            <div className="bg-[#0A2A2A] border border-emerald/20 rounded-2xl p-5 flex items-center justify-between group hover:border-emerald/40 transition-all">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-emerald/10 rounded-xl flex items-center justify-center text-emerald">
                  {isScanning ? <Loader2 className="w-6 h-6 animate-spin" /> : <Scan className="w-6 h-6" />}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-emerald uppercase tracking-wider">{t('ai.title')}</h4>
                  <p className="text-[10px] text-slate-400">{t('ai.subtitle')}</p>
                </div>
              </div>
              <button 
                data-testid="transactions-btn-scan-slip"
                onClick={() => scanFileRef.current?.click()}
                disabled={isScanning}
                className="bg-emerald text-navy px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest hover:shadow-[0_0_15px_rgba(80,200,120,0.4)] transition-all disabled:opacity-50"
              >
                {t('ai.selectSlip')}
              </button>
              <input type="file" ref={scanFileRef} className="hidden" accept="image/*" onChange={handleScanSlip} data-testid="ai-scanner-input" />
            </div>
          )}


          <form ref={formRef} onSubmit={handleFormSubmit} className="flex flex-col gap-5">
            {/* Amount Field (Main Highlight) */}
            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('form.amount')}</label>
              <div className="relative group">
                <input 
                  ref={amountInputRef}
                  type="number" step="0.01" required value={formData.amount} onChange={(e) => setFormData({...formData, amount: e.target.value})}
                  placeholder="0.00"
                  data-testid="transactions-form-input-amount"
                  className="w-full bg-[#001229] border border-white/5 rounded-2xl px-6 py-6 text-3xl font-black text-white outline-none focus:border-emerald transition-all placeholder:text-slate-800"
                />
                <div className="absolute right-6 top-1/2 -translate-y-1/2 text-slate-600 font-bold">฿</div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('form.category')}</label>
              <select 
                data-testid="transactions-form-sel-category"
                required value={formData.categoryId} 
                onChange={(e) => {
                  const catId = e.target.value;
                  const selectedCat = categories.find(c => c.id === catId);
                  setFormData({
                    ...formData,
                    categoryId: catId,
                    typeId: selectedCat?.typeId || formData.typeId
                  });
                }}
                className="w-full bg-[#001229] border border-white/5 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald appearance-none"
              >
                <option value="">{t('form.selectCategory')}</option>
                {(() => {
                  const groups: Record<string, TransactionCategory[]> = {};
                  categories
                    .filter(c => {
                      const parentType = types.find(t => t.id === c.typeId);
                      const behavior = parentType?.behavior ?? '';
                      if (['LOAN_BORROW', 'LOAN_REPAY', 'LEND_OUT', 'LEND_REPAY'].includes(behavior)) return false;
                      // NEX-100: hide inactive categories or categories under inactive types when creating new transactions,
                      // but preserve the current selection when editing an existing transaction.
                      if (c.id === formData.categoryId) return true;
                      if (c.isActive === false) return false;
                      if (parentType && parentType.isActive === false) return false;
                      return true;
                    })
                    .forEach(c => {
                      const typeName = types.find(t => t.id === c.typeId)?.name || 'Unknown';
                      if (!groups[typeName]) groups[typeName] = [];
                      groups[typeName].push(c);
                    });

                  return Object.entries(groups)
                    .sort(([a], [b]) => a.localeCompare(b, 'th'))
                    .map(([typeName, cats]) => (
                      <optgroup key={typeName} label={typeName} className="bg-[#001229]">
                        {cats
                          .slice()
                          .sort((a, b) => a.name.localeCompare(b.name, 'th'))
                          .map(c => (
                            <option key={c.id} value={c.id} className="bg-[#001229]">
                              {c.name}
                            </option>
                          ))}
                      </optgroup>
                    ));
                })()}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('form.fromAccount')}</label>
                <select
                  data-testid="transactions-form-sel-from-account"
                  required={!formData.toAccountId} value={formData.fromAccountId} onChange={(e) => setFormData({...formData, fromAccountId: e.target.value})}
                  className="w-full bg-[#001229] border border-white/5 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald appearance-none"
                >
                  <option value="">{t('form.noSourceAccount')}</option>
                  {groupedAccountOptions.map(([typeName, accs]) => (
                    <optgroup key={typeName} label={typeName} className="bg-[#001229]">
                      {accs.map(a => (
                        <option key={a.id} value={a.id}>{a.type === 'LIABILITY' ? '💳 ' : ''}{a.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('form.toAccount')}</label>
                <select
                  data-testid="transactions-form-sel-to-account"
                  required={!formData.fromAccountId} value={formData.toAccountId} onChange={(e) => setFormData({...formData, toAccountId: e.target.value})}
                  className="w-full bg-[#001229] border border-white/5 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald appearance-none"
                >
                  <option value="">{t('form.noDestAccount')}</option>
                  {groupedAccountOptions.map(([typeName, accs]) => (
                    <optgroup key={typeName} label={typeName} className="bg-[#001229]">
                      {accs.map(a => (
                        <option key={a.id} value={a.id}>{a.type === 'LIABILITY' ? '💳 ' : ''}{a.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('form.note')}</label>
              <textarea
                data-testid="transactions-form-input-description"
                value={formData.description} onChange={(e) => setFormData({...formData, description: e.target.value})}
                placeholder={t('form.notePlaceholder')}
                rows={2}
                className="w-full bg-[#001229] border border-white/5 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald transition-all resize-none placeholder:text-slate-700"
              />
            </div>

            <div className="flex flex-col gap-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('form.date')}</label>
                <input data-testid="transactions-form-input-date" type="date" required value={formData.date} onChange={(e) => setFormData({...formData, date: e.target.value})} className="bg-[#001229] border border-white/5 rounded-xl px-4 py-3 text-sm text-white [color-scheme:dark]" />
            </div>

            {isEditing ? (
              <button 
                type="submit"
                disabled={isSubmitting}
                data-testid="transactions-form-btn-submit"
                className="w-full bg-emerald text-navy font-black text-sm uppercase tracking-widest py-4 rounded-xl mt-2 hover:shadow-[0_0_25px_rgba(80,200,120,0.4)] transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {t('form.update')}
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSaveAndContinue}
                  data-testid="transactions-form-btn-save-and-continue"
                  className="w-full bg-emerald/10 border border-emerald/40 text-emerald font-black text-sm uppercase tracking-widest py-4 rounded-xl hover:bg-emerald/20 hover:border-emerald/60 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('form.saveAndContinue')}
                </button>
                <button 
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="transactions-form-btn-submit"
                  className="w-full bg-emerald text-navy font-black text-sm uppercase tracking-widest py-4 rounded-xl hover:shadow-[0_0_25px_rgba(80,200,120,0.4)] transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('form.save')}
                </button>
              </div>
            )}
          </form>
        </div>
      </GlassModal>
    </div>
  );
}
