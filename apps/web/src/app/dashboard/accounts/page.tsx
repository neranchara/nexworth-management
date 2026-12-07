'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  Edit2,
  Trash2,
  X,
  CheckCircle,
  AlertCircle,
  Building2,
  TrendingUp,
  Coins,
  User,
  Plus,
  LayoutGrid,
  List,
  EyeOff,
  Eye,
  ArrowRightLeft,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { clsx } from 'clsx';
import { usePermissions } from '@/hooks/usePermissions';
import { Account, Bank } from '@/types/models';
import GlassCard from '@/components/ui/GlassCard';
import BankIcon from '@/components/ui/BankIcon';
import ReconcileModal from '@/components/accounts/ReconcileModal';
import { useTranslations } from 'next-intl';
import { DEFAULT_ACCOUNT_TYPES, mergeLabeledOptions, type AccountTypeOption } from '@/utils/uiLabels';

export default function AccountsManagementPage() {
  const t = useTranslations('accounts');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [accountTypes, setAccountTypes] = useState<AccountTypeOption[]>(DEFAULT_ACCOUNT_TYPES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>({ key: 'name', direction: 'asc' });
  const [viewMode, setViewMode] = useState<'grid' | 'table'>(() =>
    (typeof window !== 'undefined' ? localStorage.getItem('viewMode_accounts') as 'grid' | 'table' : null) || 'grid'
  );
  const [showInactive, setShowInactive] = useState(false);

  const toggleViewMode = (mode: 'grid' | 'table') => {
    setViewMode(mode);
    localStorage.setItem('viewMode_accounts', mode);
  };
  
  // Alert state
  const [alert, setAlert] = useState<{ message: string, type: 'success' | 'error' } | null>(null);
  const alertTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentAccountId, setCurrentAccountId] = useState<string | null>(null);

  // Reassign modal state
  const [reassignSource, setReassignSource] = useState<Account | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [isReassigning, setIsReassigning] = useState(false);
  const [isReconcileOpen, setIsReconcileOpen] = useState(false);
  
  // Form fields
  const [formData, setFormData] = useState<{
    name: string;
    accountNumber: string;
    type: string;
    bankId: string;
    isActive: boolean;
    isPersonal: boolean;
    tag: string;
    targetAmount: number | null;
  }>({
    name: '',
    accountNumber: '',
    type: 'BANK',
    bankId: '',
    isActive: true,
    isPersonal: true,
    tag: '',
    targetAmount: null
  });

  const { user } = useAuthStore();
  const { hasPermission } = usePermissions();

  const fetchAccountsAndBanks = async () => {
    try {
      setLoading(true);
      const [accountsRes, banksRes, configRes] = await Promise.all([
        api.get('/accounts'),
        api.get('/banks'),
        api.get('/configs', { params: { category: 'DROPDOWNS' } })
      ]);
      setAccounts(accountsRes.data.accounts || []);
      setBanks(banksRes.data.banks || []);

      const typesConfig = configRes.data.data?.find((c: any) => c.key === 'ACCOUNT_TYPES');
      setAccountTypes(mergeLabeledOptions(DEFAULT_ACCOUNT_TYPES, typesConfig?.value));

      if (banksRes.data.banks?.length > 0 && formData.bankId === '') {
        const defaultActiveBank = banksRes.data.banks.find((b: Bank) => b.isActive ?? true) || banksRes.data.banks[0];
        setFormData(prev => ({ ...prev, bankId: defaultActiveBank.id }));
      }
    } catch {
      setError('Failed to load accounts or banks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccountsAndBanks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showAlert = (message: string, type: 'success' | 'error') => {
    if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
    setAlert({ message, type });
    alertTimeoutRef.current = setTimeout(() => setAlert(null), 3000);
  };

  const resetForm = () => {
    const defaultActiveBank = banks.find(b => b.isActive ?? true) || banks[0];
    setFormData({
      name: '',
      accountNumber: '',
      type: 'BANK',
      bankId: defaultActiveBank ? defaultActiveBank.id : '',
      isActive: true,
      isPersonal: true,
      tag: '',
      targetAmount: null
    });
    setIsEditing(false);
    setCurrentAccountId(null);
  };

  const openAddModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (a: Account) => {
    setFormData({
      name: a?.name || '',
      accountNumber: a?.accountNumber || '',
      type: a?.type || 'BANK',
      bankId: a?.bankId || (banks && banks.length > 0 ? banks[0].id : ''),
      isActive: a?.isActive ?? true,
      isPersonal: a?.isPersonal ?? true,
      tag: a?.tag || '',
      targetAmount: a?.targetAmount ?? null
    });
    setIsEditing(true);
    setCurrentAccountId(a?.id || null);
    setIsModalOpen(true);
  };

  const openReassignModal = (acc: Account) => {
    setReassignSource(acc);
    setReassignTargetId('');
  };

  const handleReassignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignSource || !reassignTargetId || isReassigning) return;
    setIsReassigning(true);
    try {
      const res = await api.post(`/accounts/${reassignSource.id}/reassign`, { targetAccountId: reassignTargetId });
      showAlert(t('reassign.success', { count: res.data?.movedTransactions ?? 0 }), 'success');
      setReassignSource(null);
      setReassignTargetId('');
      fetchAccountsAndBanks();
    } catch (err: unknown) {
      const errorResponse = err as { response?: { data?: { error?: string } } };
      showAlert(errorResponse.response?.data?.error || t('reassign.failed'), 'error');
    } finally {
      setIsReassigning(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t('confirm.delete'))) return;
    try {
      await api.delete(`/accounts/${id}`);
      showAlert(t('alert.deleted'), 'success');
      fetchAccountsAndBanks();
    } catch (err: unknown) {
      const errorResponse = err as { response?: { data?: { error?: string } } };
      showAlert(errorResponse.response?.data?.error || 'Delete failed', 'error');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isEditing && currentAccountId) {
        await api.put(`/accounts/${currentAccountId}`, formData);
        showAlert(t('alert.updated'), 'success');
      } else {
        await api.post('/accounts', formData);
        showAlert(t('alert.created'), 'success');
      }
      setIsModalOpen(false);
      fetchAccountsAndBanks();
    } catch (err: unknown) {
      const errorResponse = err as { response?: { data?: { error?: string | { issues?: { message: string }[] } } } };
      const errorData = errorResponse.response?.data?.error;
      const message = (typeof errorData === 'object' && errorData?.issues?.[0]?.message)
        || (typeof errorData === 'string' ? errorData : null)
        || 'Save failed';
      showAlert(message as string, 'error');
    }
  };

  const getAccountIcon = (type: string) => {
    switch(type) {
      case 'BANK':
      case 'CASHFLOW':
      case 'SAVING':
      case 'INTERNAL':
        return <Building2 className="w-5 h-5 text-emerald" />;
      case 'STOCK':
      case 'INVESTMENT':
        return <TrendingUp className="w-5 h-5 text-blue-400" />;
      case 'GOLD':
        return <Coins className="w-5 h-5 text-yellow-500" />;
      case 'GOAL':
      case 'GOAL_SAVING':
        return <CheckCircle className="w-5 h-5 text-purple-500" />;
      case 'EMERGENCY':
        return <AlertCircle className="w-5 h-5 text-red-500" />;
      case 'FAMILY':
        return <CheckCircle className="w-5 h-5 text-indigo-500" />;
      case 'LIABILITY':
        return <AlertCircle className="w-5 h-5 text-rose" />;
      default: return <Building2 className="w-5 h-5 text-slate" />;
    }
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortedAccounts = () => {
    if (!sortConfig) return accounts;

    return [...accounts].sort((a, b) => {
      let aValue: string | number;
      let bValue: string | number;

      switch (sortConfig.key) {
        case 'name':
          aValue = (a.name || '').toLowerCase();
          bValue = (b.name || '').toLowerCase();
          break;
        case 'accountNumber':
          aValue = (a.accountNumber || '').toLowerCase();
          bValue = (b.accountNumber || '').toLowerCase();
          break;
        case 'type':
          aValue = (a.type || '').toLowerCase();
          bValue = (b.type || '').toLowerCase();
          break;
        case 'bank':
          aValue = (a.bank?.name || '').toLowerCase();
          bValue = (b.bank?.name || '').toLowerCase();
          break;
        case 'isActive':
          aValue = a.isActive ? 1 : 0;
          bValue = b.isActive ? 1 : 0;
          break;
        case 'txCount':
          aValue = a._count?.transactions ?? 0;
          bValue = b._count?.transactions ?? 0;
          break;
        default:
          return 0;
      }

      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });
  };

  const allSorted = getSortedAccounts();
  const sortedAccounts = showInactive ? allSorted : allSorted.filter(a => a.isActive);
  const inactiveCount = allSorted.filter(a => !a.isActive).length;

  if (loading && accounts.length === 0) return <div className="p-6">{t('loadingData')}</div>;
  if (error && accounts.length === 0) return <div className="p-6 text-rose">{error}</div>;

  return (
    <div className="relative min-h-screen pb-12 animate-fade-in-up">
      {/* Alert Pop-up */}
      {alert && (
        <div className={`fixed top-4 right-4 z-[110] max-w-[400px] w-full p-4 rounded-xl shadow-2xl flex items-center gap-3 backdrop-blur-md border animate-scale-in ${alert.type === 'success' ? 'bg-emerald/20 text-emerald border-emerald/30' : 'bg-rose/20 text-rose border-rose/30'}`}>
          {alert.type === 'success' ? <CheckCircle className="w-5 h-5 text-emerald" /> : <AlertCircle className="w-5 h-5 text-rose" />}
          <p className="font-bold text-xs uppercase tracking-wider">{alert.message}</p>
        </div>
      )}

      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tighter flex items-center gap-3 uppercase">
            <Building2 className="w-8 h-8 text-emerald" />
            {t('title')}
          </h1>
          <p className="text-[10px] text-slate mt-1 uppercase font-black tracking-[0.2em]">{t('subtitle')}</p>
        </div>
        
        <div className="flex items-center gap-3">
          {/* Show Inactive Toggle */}
          {inactiveCount > 0 && (
            <button
              onClick={() => setShowInactive(v => !v)}
              className={clsx(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all border',
                showInactive
                  ? 'bg-slate-700/60 border-slate-600 text-slate-300'
                  : 'bg-white/5 border-white/10 text-slate hover:text-white hover:border-white/20'
              )}
            >
              {showInactive ? <EyeOff size={12} /> : <Eye size={12} />}
              {showInactive ? t('hideInactive', { count: inactiveCount }) : t('showInactive', { count: inactiveCount })}
            </button>
          )}

          {/* View Toggle */}
          <div className="flex bg-white/5 border border-white/5 rounded-lg p-0.5">
            {(['grid', 'table'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => toggleViewMode(mode)}
                className={clsx(
                  'p-1.5 rounded-md transition-all',
                  viewMode === mode ? 'bg-emerald/20 text-emerald' : 'text-slate hover:text-white'
                )}
              >
                {mode === 'grid' ? <LayoutGrid size={14} /> : <List size={14} />}
              </button>
            ))}
          </div>

          {(user?.role === 'Admin' || user?.role === 'Owner' || user?.isSystemAdmin) && (
            <button
              type="button"
              onClick={() => setIsReconcileOpen(true)}
              data-testid="accounts-list-btn-reconcile"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border bg-white/5 border-white/10 text-emerald hover:bg-emerald/10 hover:border-emerald/30 transition-all"
            >
              <ShieldCheck size={13} />
              {t('reconcile.openBtn')}
            </button>
          )}

          {hasPermission('accounts', 'canCreate') && (
            <button
              onClick={openAddModal}
              data-testid="accounts-list-btn-add-account"
              className="flex items-center justify-center gap-3 px-8 py-3 bg-emerald text-navy font-black rounded-full transition-all shadow-[0_0_20px_rgba(80,200,120,0.3)] hover:shadow-[0_0_30px_rgba(80,200,120,0.5)] hover:-translate-y-0.5 active:scale-95 group relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity" />
              <Plus size={18} className="relative z-10" />
              <span className="text-xs uppercase tracking-[0.1em] relative z-10">{t('addNew')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-8">
        {[
          { label: t('totalAssets'), count: accounts.filter(a => a.type !== 'LIABILITY').length, icon: TrendingUp, color: 'text-emerald' },
          { label: t('liabilities'), count: accounts.filter(a => a.type === 'LIABILITY').length, icon: AlertCircle, color: 'text-rose' },
          { label: t('personal'), count: accounts.filter(a => a.isPersonal).length, icon: User, color: 'text-blue-400' },
          { label: t('active'), count: accounts.filter(a => a.isActive).length, icon: CheckCircle, color: 'text-emerald' },
        ].map((stat, i) => (
          <GlassCard key={i} className="p-4 flex items-center gap-4">
            <div className={`p-2 rounded-lg bg-white/5 ${stat.color}`}>
              <stat.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[9px] font-black text-slate uppercase tracking-widest">{stat.label}</p>
              <p className="text-xl font-black text-white">{stat.count}</p>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Accounts View */}
      {sortedAccounts.length === 0 ? (
        <GlassCard className="p-12 text-center rounded-[1.25rem]">
          <Building2 className="w-12 h-12 text-slate/20 mx-auto mb-4" />
          <p className="text-slate font-bold uppercase text-[10px] tracking-widest">{t('noData')}</p>
        </GlassCard>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {sortedAccounts.map((account, i) => (
            <GlassCard
              key={account.id}
              interactive
              className={`p-3 stagger-${(i % 4) + 1}`}
              borderAccent={account.type === 'LIABILITY' ? 'rose' : 'emerald'}
            >
              {/* Row 1: Icon + Name + Actions */}
              <div className="flex items-center gap-2 mb-2">
                <div className="p-1.5 rounded-lg bg-white/5 shrink-0">
                  {getAccountIcon(account.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-xs font-black text-white group-hover:text-emerald transition-colors truncate uppercase tracking-tight leading-tight">
                    {account.name}
                  </h3>
                  <p className="text-[9px] text-slate font-mono opacity-60 truncate leading-tight">
                    {account.accountNumber || '•••• ••••'}
                  </p>
                </div>
                <div className="flex gap-0.5 shrink-0">
                  {hasPermission('accounts', 'canUpdate') && (
                    <button
                      type="button"
                      onClick={() => openReassignModal(account)}
                      data-testid={`accounts-list-btn-reassign-${account.id}`}
                      className="p-1 text-slate hover:text-emerald transition-colors"
                      title={t('reassign.title')}
                    >
                      <ArrowRightLeft className="w-4 h-4" />
                    </button>
                  )}
                  {hasPermission('accounts', 'canUpdate') && (
                    <button
                      type="button"
                      onClick={() => openEditModal(account)}
                      data-testid={`accounts-list-btn-edit-${account.id}`}
                      className="p-1 text-slate hover:text-white transition-colors"
                      title="Edit"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                  {hasPermission('accounts', 'canDelete') && (
                    <button
                      type="button"
                      onClick={() => handleDelete(account.id)}
                      data-testid={`accounts-list-btn-delete-${account.id}`}
                      className="p-1 text-slate hover:text-rose transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              {/* Row 2: Status + Item Count + Bank */}
              <div className="flex items-center justify-between pt-2 border-t border-white/5">
                <div className="flex items-center gap-1 text-[8px] font-black text-slate uppercase tracking-widest">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${account.isActive ? 'bg-emerald animate-pulse' : 'bg-slate-700'}`} />
                  <span className="truncate max-w-[80px]">{accountTypes.find(t => t.value === account.type)?.label || account.type}</span>
                  <span
                    data-testid={`accounts-item-count-tx-${account.id}`}
                    className="ml-1 px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 text-[8px] font-bold normal-case"
                  >
                    {t('itemsUnit', { count: account._count?.transactions ?? 0 })}
                  </span>
                  {account.tag && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[7px] font-bold uppercase tracking-tight">
                      #{account.tag}
                    </span>
                  )}
                  {account.isPersonal && (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[7px] font-bold uppercase tracking-tight" title={t('form.personalDesc')}>
                      <User className="w-2 h-2" /> {t('personal')}
                    </span>
                  )}
                </div>
                {account.bank && (
                  <BankIcon code={account.bank.code} name={account.bank.name} color={account.bank.color || '#50C878'} size={20} />
                )}
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <GlassCard className="overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {[
                  { key: 'name', label: t('table.name') },
                  { key: 'accountNumber', label: t('table.number') },
                  { key: 'type', label: t('table.type') },
                  { key: 'bank', label: t('table.bank') },
                  { key: 'txCount', label: t('table.count') },
                  { key: 'isPersonal', label: t('personal') },
                  { key: 'isActive', label: t('table.status') },
                ].map(col => (
                  <th
                    key={col.key}
                    onClick={() => handleSort(col.key)}
                    className="px-4 py-3 text-left text-[9px] font-black text-slate uppercase tracking-widest cursor-pointer hover:text-white transition-colors select-none"
                  >
                    {col.label}
                    {sortConfig?.key === col.key && (
                      <span className="ml-1 text-emerald">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </th>
                ))}
                <th className="px-4 py-3 text-right text-[9px] font-black text-slate uppercase tracking-widest">{t('table.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedAccounts.map((account) => (
                <tr key={account.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {getAccountIcon(account.type)}
                      <span className="text-xs font-black text-white">{account.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[10px] text-slate">{account.accountNumber || '—'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate">{accountTypes.find(t => t.value === account.type)?.label || account.type}</span>
                      {account.tag && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[7px] font-bold uppercase tracking-tight">
                          #{account.tag}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {account.bank
                      ? <div className="flex items-center gap-1.5">
                          <BankIcon code={account.bank.code} name={account.bank.name} color={account.bank.color || '#50C878'} size={22} />
                          <span className="text-[10px] font-bold text-white">{account.bank.name}</span>
                        </div>
                      : <span className="text-slate">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      data-testid={`accounts-item-count-tx-${account.id}`}
                      className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-white tabular-nums"
                    >
                      {account._count?.transactions ?? 0}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {account.isPersonal ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[8px] font-bold uppercase tracking-tight">
                        <User className="w-2.5 h-2.5" /> {t('personal')}
                      </span>
                    ) : (
                      <span className="text-slate text-[9px]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${account.isActive ? 'bg-emerald animate-pulse' : 'bg-slate-700'}`} />
                      <span className={`text-[9px] font-bold ${account.isActive ? 'text-emerald' : 'text-slate'}`}>
                        {account.isActive ? t('status.active') : t('status.inactive')}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {hasPermission('accounts', 'canUpdate') && (
                        <button
                          type="button"
                          onClick={() => openReassignModal(account)}
                          data-testid={`accounts-list-btn-reassign-${account.id}`}
                          title={t('reassign.title')}
                          className="p-1.5 text-slate hover:text-emerald transition-colors"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {hasPermission('accounts', 'canUpdate') && (
                        <button
                          type="button"
                          onClick={() => openEditModal(account)}
                          data-testid={`accounts-list-btn-edit-${account.id}`}
                          className="p-1.5 text-slate hover:text-white transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {hasPermission('accounts', 'canDelete') && (
                        <button
                          type="button"
                          onClick={() => handleDelete(account.id)}
                          data-testid={`accounts-list-btn-delete-${account.id}`}
                          className="p-1.5 text-slate hover:text-rose transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>
      )}

      {/* Modal for Create/Edit */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md px-4 animate-scale-in">
           <div className="bg-navy/90 border border-white/10 rounded-[1.25rem] shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center p-6 border-b border-white/5 bg-white/5">
                 <h2 className="text-xl font-black text-white flex items-center gap-3 uppercase tracking-tighter">
                   {isEditing ? <Edit2 className="w-5 h-5 text-emerald" /> : <Building2 className="w-5 h-5 text-emerald" />}
                   {isEditing ? t('form.titleEdit') : t('form.titleAdd')}
                 </h2>
                 <button onClick={() => setIsModalOpen(false)} className="text-slate hover:text-white transition-colors">
                   <X className="w-6 h-6" />
                 </button>
              </div>
              
              <form onSubmit={handleFormSubmit} className="p-8 space-y-6">
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate uppercase tracking-widest opacity-40">{t('form.name')}</label>
                      <input 
                        type="text" required value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})}
                        placeholder="e.g. Savings Primary"
                        data-testid="accounts-form-input-name"
                        className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 transition-all" 
                      />
                    </div>
                    
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate uppercase tracking-widest opacity-40">{t('form.number')}</label>
                      <input 
                        type="text" value={formData.accountNumber} onChange={(e) => setFormData({...formData, accountNumber: e.target.value})}
                        placeholder="Optional"
                        className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 transition-all" 
                      />
                    </div>
                 </div>

                 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate uppercase tracking-widest opacity-40">{t('form.type')}</label>
                        <select 
                        required value={formData.type} onChange={(e) => {
                          const val = e.target.value;
                          setFormData({
                            ...formData,
                            type: val,
                            targetAmount: val === 'GOAL' ? formData.targetAmount : null
                          });
                        }}
                        data-testid="accounts-form-sel-type"
                        className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 appearance-none transition-all"
                      >
                         {accountTypes.map(t => (
                           <option key={t.value} className="bg-navy" value={t.value}>{t.label}</option>
                         ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate uppercase tracking-widest opacity-40">{t('form.institution')}</label>
                      <select 
                        required value={formData.bankId} onChange={(e) => setFormData({...formData, bankId: e.target.value})}
                        data-testid="accounts-form-sel-bank"
                        className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 appearance-none transition-all"
                      >
                        <option className="bg-navy" value="">{t('form.noInstitution')}</option>
                        {banks && banks
                          .filter(b => (b.isActive ?? true) || b.id === formData.bankId)
                          .map(b => (
                            <option className="bg-navy" key={b.id} value={b.id}>{b?.name}</option>
                          ))}
                      </select>
                    </div>
                 </div>

                 <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate uppercase tracking-widest opacity-40">Tag (ป้ายกำกับ)</label>
                    <input 
                      type="text" value={formData.tag} onChange={(e) => setFormData({...formData, tag: e.target.value})}
                      placeholder="เช่น Cashflow (ระบุเพื่อนำบัญชีนี้ไปแสดงบนหน้ารวมแดชบอร์ด)"
                      className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 transition-all" 
                    />
                 </div>

                 {formData.type === 'GOAL' && (
                   <div className="space-y-1.5 animate-fade-in-up">
                      <label className="text-[10px] font-black text-slate uppercase tracking-widest opacity-40">เป้าหมายเงินออม (บาท)</label>
                      <input 
                        type="number" 
                        value={formData.targetAmount !== null ? formData.targetAmount : ''} 
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData({...formData, targetAmount: val === '' ? null : parseFloat(val)});
                        }}
                        placeholder="ระบุยอดเงินเป้าหมาย เช่น 100000"
                        className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 transition-all" 
                      />
                   </div>
                 )}

                 <div className="flex flex-col gap-4 pt-4 border-t border-white/5">
                     <div className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/5">
                       <div>
                         <p className="text-xs font-black text-white uppercase tracking-tight">{t('form.personal')}</p>
                         <p className="text-[9px] text-slate font-bold uppercase tracking-tighter">{t('form.personalDesc')}</p>
                       </div>
                       <button 
                         type="button"
                         onClick={() => setFormData({...formData, isPersonal: !formData.isPersonal})}
                         className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${formData.isPersonal ? 'bg-emerald' : 'bg-white/10'}`}
                       >
                         <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.isPersonal ? 'translate-x-6' : 'translate-x-1'}`} />
                       </button>
                     </div>

                     <div className="flex items-center justify-between p-4 bg-white/5 rounded-xl border border-white/5">
                       <div>
                         <p className="text-xs font-black text-white uppercase tracking-tight">{t('form.status')}</p>
                         <p className="text-[9px] text-slate font-bold uppercase tracking-tighter">{t('form.statusDesc')}</p>
                       </div>
                       <button 
                         type="button"
                         data-testid="accounts-form-btn-toggle-active"
                         onClick={() => setFormData({...formData, isActive: !formData.isActive})}
                         className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${formData.isActive ? 'bg-emerald' : 'bg-white/10'}`}
                       >
                         <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${formData.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
                       </button>
                     </div>
                  </div>

                 <div className="flex justify-end gap-4 pt-4">
                    <button type="button" onClick={() => setIsModalOpen(false)} className="px-6 py-3 text-slate font-black uppercase text-[10px] tracking-widest hover:text-white transition-colors">{t('form.cancel')}</button>
                    <button type="submit" data-testid="accounts-form-btn-save" className="px-8 py-3 bg-emerald text-navy font-black text-xs uppercase tracking-widest rounded-xl shadow-[0_0_20px_rgba(80,200,120,0.3)] hover:shadow-[0_0_30px_rgba(80,200,120,0.5)] active:scale-95 transition-all">
                      {t('form.save')}
                    </button>
                 </div>
              </form>
           </div>
        </div>,
        document.body
      )}

      {/* Modal for Reassign Account */}
      {reassignSource && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-md px-4 animate-scale-in">
          <div className="bg-navy/90 border border-white/10 rounded-[1.25rem] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-white/5 bg-white/5">
              <h2 className="text-lg font-black text-white flex items-center gap-3 uppercase tracking-tighter">
                <ArrowRightLeft className="w-5 h-5 text-emerald" />
                {t('reassign.title')}
              </h2>
              <button
                type="button"
                onClick={() => setReassignSource(null)}
                className="text-slate hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReassignSubmit} className="p-6 space-y-5">
              <p className="text-xs text-slate-300 leading-relaxed">
                {t('reassign.description', {
                  name: reassignSource.name,
                  count: reassignSource._count?.transactions ?? 0,
                })}
              </p>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate uppercase tracking-widest">
                  {t('reassign.targetLabel')}
                </label>
                <select
                  required
                  value={reassignTargetId}
                  onChange={(e) => setReassignTargetId(e.target.value)}
                  data-testid="accounts-reassign-sel-target"
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white font-bold text-xs outline-none focus:border-emerald/50 appearance-none"
                >
                  <option className="bg-navy" value="">{t('reassign.selectTarget')}</option>
                  {accounts
                    .filter(candidate => candidate.id !== reassignSource.id)
                    .map(candidate => (
                      <option className="bg-navy" key={candidate.id} value={candidate.id}>
                        {candidate.name} ({accountTypes.find(at => at.value === candidate.type)?.label || candidate.type})
                      </option>
                    ))}
                </select>
              </div>
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[10px] text-amber-300 leading-relaxed">
                {t('reassign.warning')}
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReassignSource(null)}
                  data-testid="accounts-reassign-btn-cancel"
                  className="px-5 py-2.5 text-slate font-black uppercase text-[10px] tracking-widest hover:text-white transition-colors"
                >
                  {t('form.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!reassignTargetId || isReassigning}
                  data-testid="accounts-reassign-btn-confirm"
                  className="px-6 py-2.5 bg-emerald text-navy font-black text-xs uppercase tracking-widest rounded-xl disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {isReassigning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isReassigning ? t('reassign.processing') : t('reassign.submit')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ReconcileModal
        isOpen={isReconcileOpen}
        onClose={() => setIsReconcileOpen(false)}
        onRepaired={() => {
          fetchAccountsAndBanks();
          showAlert(t('reconcile.repairedToast'), 'success');
        }}
      />
    </div>
  );
}
