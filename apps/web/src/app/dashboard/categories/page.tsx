'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import api from '@/lib/api';

import { Edit2, Trash2, Tag, ArrowUpCircle, ArrowDownCircle, MoreHorizontal, AlertCircle, CheckCircle, LayoutGrid, List, ArrowRightLeft, Loader2 } from 'lucide-react';
import { usePermissions } from '@/hooks/usePermissions';
import { TransactionCategory, TransactionType } from '@/types/models';
import GlassCard from '@/components/ui/GlassCard';
import GlassModal from '@/components/ui/GlassModal';
import { clsx } from 'clsx';

export default function CategoriesManagementPage() {
  const t = useTranslations('categories');
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const { hasPermission } = usePermissions();
  const [types, setTypes] = useState<TransactionType[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>({ key: 'name', direction: 'asc' });
  
  // Alert state
  const [alert, setAlert] = useState<{ message: string, type: 'success' | 'error' } | null>(null);
  const alertTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Modal / Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentCategoryId, setCurrentCategoryId] = useState<string | null>(null);

  // Reassign modal state
  const [reassignSource, setReassignSource] = useState<TransactionCategory | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [isReassigning, setIsReassigning] = useState(false);
  
  // Form fields
  const [formData, setFormData] = useState({
    name: '',
    typeId: '',
    isActive: true
  });

  const fetchInitialData = useCallback(async () => {
    try {
      setLoading(true);
      const [catRes, typeRes] = await Promise.all([
        api.get('/categories'),
        api.get('/types')
      ]);
      setCategories(catRes.data.categories);
      const typesList = typeRes.data.types;
      setTypes(typesList);
      
      if (typesList.length > 0 && !formData.typeId) {
        const defaultActiveType = typesList.find((ty: TransactionType) => ty.isActive) || typesList[0];
        setFormData(prev => ({ ...prev, typeId: defaultActiveType.id }));
      }
    } catch {
      console.error('Failed to load categories or types');
    } finally {
      setLoading(false);
    }
  }, [formData.typeId]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const showAlert = (message: string, type: 'success' | 'error') => {
    if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
    setAlert({ message, type });
    alertTimeoutRef.current = setTimeout(() => setAlert(null), 3000);
  };

  const resetForm = () => {
    const defaultActiveType = types.find(ty => ty.isActive) || types[0];
    setFormData({
      name: '',
      typeId: defaultActiveType ? defaultActiveType.id : '',
      isActive: true
    });
    setIsEditing(false);
    setCurrentCategoryId(null);
  };

  const openAddModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (c: TransactionCategory) => {
    setFormData({
      name: c.name,
      typeId: c.typeId,
      isActive: c.isActive
    });
    setIsEditing(true);
    setCurrentCategoryId(c.id);
    setIsModalOpen(true);
  };

  const openReassignModal = (cat: TransactionCategory) => {
    setReassignSource(cat);
    setReassignTargetId('');
  };

  const handleReassignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignSource || !reassignTargetId || isReassigning) return;
    setIsReassigning(true);
    try {
      const res = await api.post(`/categories/${reassignSource.id}/reassign`, { targetCategoryId: reassignTargetId });
      showAlert(t('reassign.success', { count: res.data?.movedCount ?? 0 }), 'success');
      setReassignSource(null);
      setReassignTargetId('');
      fetchInitialData();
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
      await api.delete(`/categories/${id}`);
      showAlert(t('alert.deleted'), 'success');
      fetchInitialData();
    } catch (err: unknown) {
      const errorResponse = err as { response?: { data?: { error?: string } } };
      showAlert(errorResponse.response?.data?.error || t('alert.deleteFailed'), 'error');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isEditing && currentCategoryId) {
        await api.put(`/categories/${currentCategoryId}`, formData);
        showAlert(t('alert.updated'), 'success');
      } else {
        await api.post('/categories', formData);
        showAlert(t('alert.created'), 'success');
      }
      setIsModalOpen(false);
      fetchInitialData();
    } catch (err: unknown) {
      const errorResponse = err as { response?: { data?: { error?: string } } };
      showAlert(errorResponse.response?.data?.error || t('alert.saveFailed'), 'error');
    }
  };

  // Sorting logic
  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortedCategories = () => {
    if (!sortConfig) return categories;

    return [...categories].sort((a, b) => {
      let aValue: string | number;
      let bValue: string | number;

      switch (sortConfig.key) {
        case 'name':
          aValue = (a.name || '').toLowerCase();
          bValue = (b.name || '').toLowerCase();
          break;
        case 'type':
          aValue = (a.type?.name || '').toLowerCase();
          bValue = (b.type?.name || '').toLowerCase();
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

  const sortedCategories = getSortedCategories();

  const SortIcon = ({ column }: { column: string }) => {
    if (sortConfig?.key !== column) return <MoreHorizontal className="w-3 h-3 ml-1 opacity-20" />;
    return sortConfig.direction === 'asc' ? 
      <ArrowUpCircle className="w-3 h-3 ml-1 text-blue-500" /> : 
      <ArrowDownCircle className="w-3 h-3 ml-1 text-blue-500" />;
  };

  if (loading && categories.length === 0) return <div className="p-6 text-slate-400">{t('loading')}</div>;
  
  if (!hasPermission('categories', 'canView')) {
    return (
      <GlassCard className="p-12 text-center bg-navy/40 max-w-xl mx-auto">
         <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
         <h1 className="text-xl font-bold text-white mb-2">Access Denied</h1>
         <p className="text-slate-400 text-sm">You do not have permission to view transaction categories.</p>
      </GlassCard>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-6rem)] overflow-hidden w-full space-y-4">
      {/* Alert Pop-up */}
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
          <p className="text-[10px] text-slate-400 uppercase tracking-widest">
            {t('subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {hasPermission('categories', 'canCreate') && (
            <button 
              onClick={openAddModal}
              data-testid="categories-list-btn-add-cat"
              className="bg-emerald text-navy px-8 py-3 rounded-full text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-[0_0_20px_rgba(80,200,120,0.3)] hover:shadow-[0_0_30px_rgba(80,200,120,0.5)] hover:-translate-y-0.5 active:scale-95"
            >
              {t('addNew')}
            </button>
          )}
        </div>
      </header>

      <GlassCard className="flex-1 overflow-hidden bg-navy/40">
        <div className="h-full overflow-y-auto px-4 custom-scrollbar">
          <table className="w-full text-left text-xs border-separate border-spacing-y-2">
            <thead className="sticky top-0 z-[60] bg-[#001229]">
              <tr>
                <th className="px-6 py-4 text-slate-400 uppercase font-bold text-[10px] cursor-pointer" onClick={() => handleSort('name')}>
                  <div className="flex items-center">{t('table.name')} <SortIcon column="name" /></div>
                </th>
                <th className="px-6 py-4 text-slate-400 uppercase font-bold text-[10px] cursor-pointer" onClick={() => handleSort('type')}>
                  <div className="flex items-center">{t('table.type')} <SortIcon column="type" /></div>
                </th>
                <th className="px-6 py-4 text-slate-400 uppercase font-bold text-[10px] cursor-pointer text-right" onClick={() => handleSort('txCount')}>
                  <div className="flex items-center justify-end">{t('table.count')} <SortIcon column="txCount" /></div>
                </th>
                <th className="px-6 py-4 text-slate-400 uppercase font-bold text-[10px] cursor-pointer" onClick={() => handleSort('isActive')}>
                  <div className="flex items-center">{t('table.status')} <SortIcon column="isActive" /></div>
                </th>
                <th className="px-6 py-4 text-slate-400 uppercase font-bold text-[10px] text-right">{t('table.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedCategories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs font-bold text-slate-400">{t('empty')}</td>
                </tr>
              ) : sortedCategories.map((cat) => (
                <tr key={cat.id} className="bg-white/[0.02] hover:bg-white/[0.06] transition-all group">
                  <td className="px-6 py-3 rounded-l-xl text-white font-bold">
                    <div className="flex items-center gap-2">
                      <Tag className="w-3.5 h-3.5 text-slate-400" />
                      {cat.name}
                    </div>
                  </td>
                  <td className="px-6 py-3 text-white">
                     <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                       cat.type?.behavior === 'INCOME' ? 'bg-emerald/10 text-emerald' : 
                       cat.type?.behavior === 'SAVING' || cat.type?.behavior === 'GOAL_SAVING' ? 'bg-blue-500/10 text-blue-400' :
                       cat.type?.behavior === 'INVESTMENT' ? 'bg-cyan-500/10 text-cyan-400' :
                       cat.type?.behavior === 'DEBT' ? 'bg-rose-500/10 text-rose-400' :
                       'bg-slate-500/10 text-slate-400'
                     }`}>
                       {cat.type?.name || 'Unset'}
                     </span>
                  </td>
                  <td className="px-6 py-3 text-right">
                    <span
                      data-testid={`categories-item-count-tx-${cat.id}`}
                      className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-white tabular-nums"
                    >
                      {cat._count?.transactions ?? 0}
                    </span>
                  </td>
                  <td className="px-6 py-3">
                    <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                      cat.isActive ? 'bg-emerald/10 text-emerald' : 'bg-rose-500/10 text-rose-400'
                    }`}>
                      {cat.isActive ? t('active') : t('inactive')}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-right rounded-r-xl">
                    <div className="flex justify-end gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
                      {hasPermission('categories', 'canUpdate') && (
                        <button
                          type="button"
                          onClick={() => openReassignModal(cat)}
                          data-testid={`categories-list-btn-reassign-${cat.id}`}
                          title={t('reassign.title')}
                          className="text-slate-400 hover:text-emerald"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {hasPermission('categories', 'canUpdate') && (
                        <button 
                          type="button"
                          onClick={() => openEditModal(cat)} 
                          data-testid={`categories-list-btn-edit-${cat.name}`}
                          className="text-slate-400 hover:text-blue-400"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {hasPermission('categories', 'canDelete') && (
                        <button 
                          type="button"
                          onClick={() => handleDelete(cat.id)} 
                          data-testid={`categories-list-btn-delete-${cat.name}`}
                          className="text-slate-400 hover:text-rose-500"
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
        </div>
      </GlassCard>

      {/* Modal for Create/Edit */}
      <GlassModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title={isEditing ? t('modal.edit') : t('modal.create')}
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
           <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">{t('form.name')}</label>
              <input 
                type="text" required value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})}
                placeholder="e.g. อาหาร, เงินเดือน"
                data-testid="categories-form-input-name"
                className="w-full bg-navy/50 border border-white/5 rounded-lg py-2 px-3 text-xs text-white outline-none focus:border-white/20 transition-all font-bold" 
              />
           </div>
           
           <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">{t('form.type')}</label>
              <select
                required value={formData.typeId} onChange={(e) => setFormData({...formData, typeId: e.target.value})}
                data-testid="categories-form-sel-type"
                className="w-full bg-navy/80 border border-white/5 rounded-lg py-2 px-3 text-xs text-slate-300 outline-none focus:border-white/20 transition-all"
              >
                <option value="" disabled>{t('form.selectType')}</option>
                {types
                  .filter(ty => ty.isActive || ty.id === formData.typeId)
                  .map(ty => (
                    <option key={ty.id} value={ty.id} className="bg-[#001229]">{ty.name} ({ty.behavior})</option>
                  ))}
              </select>
           </div>

           <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/5">
              <label className="text-[11px] font-bold text-slate-400 flex flex-col">
                <span>{t('form.status')}</span>
                <span className="text-[9px] font-normal text-slate-500">{t('form.statusHint')}</span>
              </label>
              <button 
                type="button"
                data-testid="categories-form-btn-toggle-active"
                onClick={() => setFormData({...formData, isActive: !formData.isActive})}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-all ${formData.isActive ? 'bg-emerald' : 'bg-white/10'}`}
              >
                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${formData.isActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
              </button>
           </div>

           <div className="pt-4 border-t border-white/5 flex gap-3">
              <button type="button" onClick={() => setIsModalOpen(false)} className="py-2 bg-white/5 border border-white/5 text-slate-300 hover:bg-white/10 text-xs font-bold rounded-lg transition-all active:scale-95 flex-1">{t('form.cancel')}</button>
              <button type="submit" data-testid="categories-form-btn-save" className="py-2 bg-emerald text-navy text-xs font-black uppercase tracking-widest rounded-lg hover:shadow-[0_0_20px_rgba(80,200,120,0.3)] transition-all active:scale-95 flex-1">{t('form.save')}</button>
           </div>
        </form>
      </GlassModal>

      {/* Modal for Reassign Category */}
      <GlassModal
        isOpen={!!reassignSource}
        onClose={() => setReassignSource(null)}
        title={t('reassign.title')}
      >
        {reassignSource && (
          <form onSubmit={handleReassignSubmit} className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              {t('reassign.description', {
                name: reassignSource.name,
                count: reassignSource._count?.transactions ?? 0,
              })}
            </p>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                {t('reassign.targetLabel')}
              </label>
              <select
                required
                value={reassignTargetId}
                onChange={(e) => setReassignTargetId(e.target.value)}
                data-testid="categories-reassign-sel-target"
                className="w-full bg-navy/80 border border-white/10 rounded-lg py-2.5 px-3 text-xs text-white outline-none focus:border-emerald/50"
              >
                <option value="">{t('reassign.selectTarget')}</option>
                {categories
                  .filter(c => c.id !== reassignSource.id)
                  .map(c => (
                    <option key={c.id} value={c.id} className="bg-[#001229]">
                      {c.name} ({c.type?.name || c.type?.behavior || ''})
                    </option>
                  ))}
              </select>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-300 leading-relaxed">
              {t('reassign.warning')}
            </div>
            <div className="pt-3 border-t border-white/5 flex gap-3">
              <button
                type="button"
                onClick={() => setReassignSource(null)}
                data-testid="categories-reassign-btn-cancel"
                className="py-2 bg-white/5 border border-white/5 text-slate-300 hover:bg-white/10 text-xs font-bold rounded-lg flex-1"
              >
                {t('form.cancel')}
              </button>
              <button
                type="submit"
                disabled={!reassignTargetId || isReassigning}
                data-testid="categories-reassign-btn-confirm"
                className="py-2 bg-emerald text-navy text-xs font-black uppercase tracking-widest rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex-1 flex items-center justify-center gap-2"
              >
                {isReassigning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isReassigning ? t('reassign.processing') : t('reassign.submit')}
              </button>
            </div>
          </form>
        )}
      </GlassModal>
    </div>
  );
}
