'use client';

import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import api from '@/lib/api';
import {
  X,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  CalendarX2,
  Wrench,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { clsx } from 'clsx';

export interface AccountReconcileRow {
  accountId: string;
  accountName: string;
  accountType: string;
  bankName: string | null;
  isLiability: boolean;
  isActive: boolean;
  storedBalance: number;
  calculatedBalance: number;
  diff: number;
  isMatch: boolean;
  transactionCount: number;
  duplicateWarnings: Array<{ key: string; count: number; transactionIds: string[] }>;
}

export interface AnomalyDateRow {
  transactionId: string;
  accountId: string;
  accountName: string;
  description: string | null;
  amount: number;
  currentDate: string;
  currentYear: number;
  suggestedDate: string;
  reason: 'BUDDHIST_ERA_OFFSET' | 'OUT_OF_SAFE_RANGE';
}

export interface ReconcileReport {
  summary: {
    totalAccounts: number;
    matchedAccounts: number;
    mismatchedAccounts: number;
    anomalyDateCount: number;
    duplicateWarningCount: number;
    totalDriftAmount: number;
  };
  accounts: AccountReconcileRow[];
  anomalyDates: AnomalyDateRow[];
}

interface ReconcileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRepaired?: () => void;
}

export default function ReconcileModal({ isOpen, onClose, onRepaired }: ReconcileModalProps) {
  const t = useTranslations('accounts.reconcile');
  const [report, setReport] = useState<ReconcileReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get('/accounts/reconcile');
      setReport(res.data);
    } catch (err: any) {
      const apiError = err.response?.data?.error;
      setError(typeof apiError === 'string' ? apiError : t('scanFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (isOpen) {
      setSuccessMsg(null);
      setReason('');
      runScan();
    }
  }, [isOpen, runScan]);

  if (!isOpen || typeof document === 'undefined') return null;

  const mismatchedRows = report?.accounts.filter((a) => !a.isMatch) || [];
  const anomalyRows = report?.anomalyDates || [];
  const hasIssues = mismatchedRows.length > 0 || anomalyRows.length > 0;
  const canSubmitRepair = hasIssues && reason.trim().length >= 3 && !repairing && !loading;

  const handleRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitRepair) return;

    try {
      setRepairing(true);
      setError(null);
      setSuccessMsg(null);
      const res = await api.post('/accounts/reconcile', {
        reason: reason.trim(),
        repairBalances: mismatchedRows.length > 0,
        sanitizeDates: anomalyRows.length > 0,
      });

      if (res.data?.report) {
        setReport(res.data.report);
      } else {
        await runScan();
      }
      setReason('');
      setSuccessMsg(
        t('repairSuccess', {
          balances: res.data?.repairedBalancesCount ?? 0,
          dates: res.data?.sanitizedDatesCount ?? 0,
        })
      );
      onRepaired?.();
    } catch (err: any) {
      const apiError = err.response?.data?.error;
      setError(typeof apiError === 'string' ? apiError : t('repairFailed'));
    } finally {
      setRepairing(false);
    }
  };

  const formatMoney = (n: number) =>
    `฿${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return createPortal(
    <div
      data-testid="reconcile-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#081529] border border-white/10 rounded-[1.75rem] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald/15 border border-emerald/25 flex items-center justify-center text-emerald">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h2 className="text-base font-black text-white tracking-tight">{t('title')}</h2>
              <p className="text-[11px] text-slate-400">{t('subtitle')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="reconcile-btn-rescan"
              onClick={runScan}
              disabled={loading || repairing}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={13} className={clsx(loading && 'animate-spin')} />
              {t('rescan')}
            </button>
            <button
              type="button"
              data-testid="reconcile-btn-close"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-5">
          {error && (
            <div
              data-testid="reconcile-alert-error"
              className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold flex items-center gap-2"
            >
              <AlertTriangle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              data-testid="reconcile-alert-success"
              className="p-3.5 rounded-xl bg-emerald/10 border border-emerald/25 text-emerald text-xs font-bold flex items-center gap-2"
            >
              <CheckCircle2 size={16} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {loading && !report ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="w-7 h-7 text-emerald animate-spin" />
              <p className="text-xs font-bold">{t('scanning')}</p>
            </div>
          ) : report ? (
            <>
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t('statTotal')}
                  </div>
                  <div className="text-xl font-black text-white mt-1 tabular-nums" data-testid="reconcile-stat-total">
                    {report.summary.totalAccounts}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald/5 border border-emerald/20">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald/80">
                    {t('statMatched')}
                  </div>
                  <div className="text-xl font-black text-emerald mt-1 tabular-nums" data-testid="reconcile-stat-matched">
                    {report.summary.matchedAccounts}
                  </div>
                </div>
                <div
                  className={clsx(
                    'p-3.5 rounded-xl border',
                    report.summary.mismatchedAccounts > 0
                      ? 'bg-rose-500/10 border-rose-500/25'
                      : 'bg-white/[0.03] border-white/10'
                  )}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    {t('statMismatched')}
                  </div>
                  <div
                    className={clsx(
                      'text-xl font-black mt-1 tabular-nums',
                      report.summary.mismatchedAccounts > 0 ? 'text-rose-400' : 'text-white'
                    )}
                    data-testid="reconcile-stat-mismatched"
                  >
                    {report.summary.mismatchedAccounts}
                  </div>
                </div>
                <div
                  className={clsx(
                    'p-3.5 rounded-xl border',
                    report.summary.anomalyDateCount > 0
                      ? 'bg-amber-500/10 border-amber-500/25'
                      : 'bg-white/[0.03] border-white/10'
                  )}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    {t('statAnomalies')}
                  </div>
                  <div
                    className={clsx(
                      'text-xl font-black mt-1 tabular-nums',
                      report.summary.anomalyDateCount > 0 ? 'text-amber-400' : 'text-white'
                    )}
                    data-testid="reconcile-stat-anomalies"
                  >
                    {report.summary.anomalyDateCount}
                  </div>
                </div>
              </div>

              {/* Healthy state */}
              {!hasIssues && (
                <div
                  data-testid="reconcile-all-healthy"
                  className="p-6 rounded-2xl bg-emerald/10 border border-emerald/25 text-center space-y-2"
                >
                  <CheckCircle2 className="w-8 h-8 text-emerald mx-auto" />
                  <h3 className="text-sm font-black text-white">{t('allHealthyTitle')}</h3>
                  <p className="text-xs text-slate-300">{t('allHealthyDesc')}</p>
                </div>
              )}

              {/* Mismatched Accounts Table */}
              {mismatchedRows.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-black uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle size={14} /> {t('mismatchSectionTitle')} ({mismatchedRows.length})
                  </h3>
                  <div className="rounded-xl border border-white/10 overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white/5 text-[10px] uppercase text-slate-400">
                        <tr>
                          <th className="px-3.5 py-2.5">{t('colAccount')}</th>
                          <th className="px-3.5 py-2.5 text-right">{t('colStored')}</th>
                          <th className="px-3.5 py-2.5 text-right">{t('colLedger')}</th>
                          <th className="px-3.5 py-2.5 text-right">{t('colDiff')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {mismatchedRows.map((row) => (
                          <tr key={row.accountId} data-testid={`reconcile-row-${row.accountId}`}>
                            <td className="px-3.5 py-2.5">
                              <div className="font-bold text-white">{row.accountName}</div>
                              <div className="text-[10px] text-slate-400">
                                {row.isLiability ? 'LIABILITY' : row.accountType} · {row.transactionCount} txns
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-300">
                              {formatMoney(row.storedBalance)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-emerald">
                              {formatMoney(row.calculatedBalance)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-rose-400">
                              {row.diff > 0 ? `+${formatMoney(row.diff)}` : formatMoney(row.diff)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Anomaly Dates Section */}
              {anomalyRows.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <CalendarX2 size={14} /> {t('anomalySectionTitle')} ({anomalyRows.length})
                  </h3>
                  <div className="space-y-2">
                    {anomalyRows.map((item) => (
                      <div
                        key={item.transactionId}
                        data-testid={`reconcile-anomaly-row-${item.transactionId}`}
                        className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">
                            {item.accountName} {item.description ? `· ${item.description}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {formatMoney(item.amount)} ·{' '}
                            <span className="text-rose-400 font-mono">{item.currentDate.slice(0, 10)}</span>
                            {' → '}
                            <span className="text-emerald font-mono font-bold">
                              {item.suggestedDate.slice(0, 10)}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                          {item.reason === 'BUDDHIST_ERA_OFFSET' ? t('reasonBE') : t('reasonRange')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Repair Action Form (only when issues exist) */}
              {hasIssues && (
                <form onSubmit={handleRepair} className="pt-3 border-t border-white/10 space-y-3">
                  <div>
                    <label
                      htmlFor="reconcile-reason"
                      className="block text-[11px] font-bold text-slate-300 mb-1.5"
                    >
                      {t('reasonLabel')}
                    </label>
                    <input
                      id="reconcile-reason"
                      type="text"
                      required
                      minLength={3}
                      data-testid="reconcile-input-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={t('reasonPlaceholder')}
                      className="w-full bg-navy/70 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-emerald placeholder:text-slate-500"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[11px] text-slate-400">{t('auditNote')}</p>
                    <button
                      type="submit"
                      data-testid="reconcile-btn-repair"
                      disabled={!canSubmitRepair}
                      className="px-5 py-2.5 rounded-xl bg-emerald text-navy font-black text-xs uppercase tracking-wider flex items-center gap-2 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-[0_0_20px_rgba(80,200,120,0.35)] transition-all"
                    >
                      {repairing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Wrench className="w-4 h-4" />
                      )}
                      {repairing ? t('repairing') : t('repairBtn')}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
