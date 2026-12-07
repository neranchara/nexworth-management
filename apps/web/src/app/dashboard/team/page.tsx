'use client';
import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  Users,
  UserPlus,
  Mail,
  Shield,
  CheckCircle,
  AlertCircle,
  Loader2,
  Clock,
  Trash2,
  ShieldCheck,
  MailWarning,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import { clsx } from 'clsx';

interface User {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  isActive: boolean;
  role: { name: string } | null;
  organization: { name: string } | null;
}

interface Invitation {
  id: string;
  email: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  expiresAt: string;
  createdAt: string;
  role: { name: string } | null;
  invitedBy: { firstName: string | null; lastName: string | null; email: string } | null;
}

interface Role {
  id: string;
  name: string;
  description?: string;
  isActive?: boolean;
  isSystemRole?: boolean;
}

export default function TeamPage() {
  const t = useTranslations('team');
  const { user } = useAuthStore();
  const [members, setMembers] = useState<User[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isInviting, setIsInviting] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [lastInviteLink, setLastInviteLink] = useState<{ url: string; emailSent: boolean } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [alert, setAlert] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const canManageTeam = user?.role === 'Admin' || user?.role === 'Owner' || user?.isSystemAdmin;

  const fetchData = useCallback(async () => {
    if (!canManageTeam) {
      if (user) {
        setMembers([
          {
            id: user.id,
            email: user.email,
            firstName: user.firstName || null,
            lastName: user.lastName || null,
            isActive: true,
            role: user.role ? { name: user.role } : null,
            organization: user.orgName ? { name: user.orgName } : null,
          },
        ]);
      }
      setInvitations([]);
      setRoles([]);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      const [usersRes, invitesRes, rolesRes] = await Promise.all([
        api.get('/users'),
        api.get('/invitations'),
        api.get('/roles'),
      ]);
      setMembers(usersRes.data.users || []);
      setInvitations(Array.isArray(invitesRes.data) ? invitesRes.data : []);
      const assignableRoles: Role[] = (rolesRes.data.roles || []).filter(
        (r: Role) => r.isActive !== false && !r.isSystemRole && r.name !== 'Super Admin'
      );
      setRoles(assignableRoles);

      setInviteRoleId((prev) => {
        if (prev && assignableRoles.some((r) => r.id === prev)) return prev;
        return assignableRoles[0]?.id || '';
      });
    } catch (error) {
      console.error('Failed to fetch team data:', error);
    } finally {
      setIsLoading(false);
    }
  }, [canManageTeam, user]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteRoleId || isInviting) return;

    try {
      setIsInviting(true);
      setAlert(null);
      const res = await api.post('/invitations', {
        email: inviteEmail.trim(),
        roleId: inviteRoleId,
      });

      const invitePath: string | undefined = res.data?.invitePath;
      if (invitePath) {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        setLastInviteLink({
          url: `${origin}${invitePath}`,
          emailSent: Boolean(res.data?.emailSent),
        });
        setCopiedLink(false);
      }

      setAlert({ message: t('alert.invited'), type: 'success' });
      setInviteEmail('');
      await fetchData();
    } catch (err: any) {
      const apiError = err.response?.data?.error;
      setAlert({
        message: typeof apiError === 'string' ? apiError : t('alert.inviteFailed'),
        type: 'error',
      });
    } finally {
      setIsInviting(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!lastInviteLink?.url) return;
    try {
      await navigator.clipboard?.writeText(lastInviteLink.url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard API may be unavailable in non-HTTPS environments
    }
  };

  const handleRevoke = async (id: string) => {
    if (!confirm(t('confirm.revoke'))) return;
    try {
      await api.delete(`/invitations/${id}`);
      setAlert({ message: t('alert.revoked'), type: 'success' });
      await fetchData();
    } catch (err: any) {
      const apiError = err.response?.data?.error;
      setAlert({
        message: typeof apiError === 'string' ? apiError : t('alert.revokeFailed'),
        type: 'error',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20" data-testid="team-loading-spinner">
        <Loader2 className="w-8 h-8 text-emerald animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto py-2 space-y-8 pb-20 animate-in fade-in slide-in-from-bottom-4 duration-700">
      {/* Header */}
      <div className="p-8 rounded-[2rem] bg-white/[0.03] border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.3)] backdrop-blur-md relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-80 h-80 bg-emerald/10 rounded-full blur-[100px]" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="flex items-center gap-6">
            <div className="w-20 h-20 rounded-[1.5rem] bg-gradient-to-br from-emerald/20 to-emerald/5 border border-emerald/20 flex items-center justify-center text-emerald shadow-2xl">
              <Users size={36} />
            </div>
            <div>
              <h1 className="text-3xl font-black text-white tracking-tighter">{t('title')}</h1>
              <p className="text-emerald font-black uppercase tracking-[0.3em] text-[10px] mt-2 opacity-80">{t('subtitle')}</p>
            </div>
          </div>

          <div className="flex flex-col items-end">
            <div className="text-3xl font-black text-white" data-testid="team-member-count">
              {members.length}
            </div>
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t('memberCount')}</div>
          </div>
        </div>
      </div>

      {alert && (
        <div
          data-testid="team-alert-banner"
          className={clsx(
            'p-4 rounded-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-500 border',
            alert.type === 'success'
              ? 'bg-emerald/10 text-emerald border-emerald/20'
              : 'bg-rose/10 text-rose border-rose/20'
          )}
        >
          {alert.type === 'success' ? <CheckCircle className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
          <p className="text-xs font-black tracking-wide">{alert.message}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Member List & Pending Invitations */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-8 rounded-[2rem] bg-white/[0.02] border border-white/10 shadow-xl backdrop-blur-sm">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-500 border border-blue-500/20">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h2 className="text-xs font-black text-white uppercase tracking-[0.3em]">{t('activeMembers')}</h2>
                  <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest mt-1">{t('activeMembersDesc')}</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {members.map((member) => (
                <div
                  key={member.id}
                  data-testid={`team-member-row-${member.id}`}
                  className="flex items-center justify-between p-4 bg-white/[0.02] border border-white/5 rounded-2xl hover:bg-white/[0.04] transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center font-black text-white text-sm">
                      {member.firstName ? member.firstName[0].toUpperCase() : member.email[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-white flex items-center gap-2">
                        {member.firstName} {member.lastName}
                        {member.id === user?.id && (
                          <span className="text-[9px] px-2 py-0.5 bg-emerald/20 text-emerald rounded-full uppercase tracking-widest">
                            {t('you')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">{member.email}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 bg-white/5 text-slate-300 rounded-lg border border-white/10">
                      {member.role?.name || 'User'}
                    </span>
                  </div>
                </div>
              ))}

              {members.length === 0 && (
                <div className="text-center py-10 text-slate-500 text-sm font-bold uppercase tracking-widest">
                  {t('noMembers')}
                </div>
              )}
            </div>
          </div>

          {/* Invitations History */}
          {canManageTeam && invitations.length > 0 && (
            <div className="p-8 rounded-[2rem] bg-white/[0.02] border border-white/10 shadow-xl backdrop-blur-sm">
              <div className="flex items-center gap-4 mb-8">
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex items-center justify-center text-orange-500 border border-orange-500/20">
                  <MailWarning size={20} />
                </div>
                <div>
                  <h2 className="text-xs font-black text-white uppercase tracking-[0.3em]">{t('pendingInvitations')}</h2>
                  <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest mt-1">{t('pendingInvitationsDesc')}</p>
                </div>
              </div>

              <div className="space-y-4">
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    data-testid={`team-invitation-row-${inv.id}`}
                    className="flex items-center justify-between p-4 bg-white/[0.02] border border-white/5 rounded-2xl"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400">
                        <Mail size={16} />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-white flex items-center gap-2 flex-wrap">
                          <span>{inv.email}</span>
                          {inv.role?.name && (
                            <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 bg-white/5 text-slate-300 rounded border border-white/10">
                              {inv.role.name}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 uppercase tracking-widest mt-1 flex items-center gap-1">
                          <Clock size={10} /> {t('expiresLabel')}:{' '}
                          {new Date(inv.expiresAt).toLocaleDateString('en-GB', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        data-testid={`team-invitation-status-${inv.id}`}
                        className={clsx(
                          'text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-md border',
                          inv.status === 'PENDING'
                            ? 'bg-orange-500/10 text-orange-500 border-orange-500/20'
                            : inv.status === 'ACCEPTED'
                              ? 'bg-emerald/10 text-emerald border-emerald/20'
                              : inv.status === 'REVOKED'
                                ? 'bg-rose-500/10 text-rose border-rose-500/20'
                                : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                        )}
                      >
                        {t(`status.${inv.status}`)}
                      </span>
                      {inv.status === 'PENDING' && (
                        <button
                          type="button"
                          data-testid={`team-invitation-btn-revoke-${inv.id}`}
                          onClick={() => handleRevoke(inv.id)}
                          className="p-2 text-rose hover:bg-rose/10 rounded-lg transition-colors border border-transparent hover:border-rose/20"
                          title={t('revokeTitle')}
                          aria-label={t('revokeTitle')}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Invite Form */}
        <div className="lg:col-span-1">
          <div className="p-8 rounded-[2rem] bg-white/[0.02] border border-white/10 shadow-xl backdrop-blur-sm sticky top-8">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-10 h-10 rounded-xl bg-emerald/10 flex items-center justify-center text-emerald border border-emerald/20">
                <UserPlus size={20} />
              </div>
              <div>
                <h2 className="text-xs font-black text-white uppercase tracking-[0.3em]">{t('invite')}</h2>
                <p className="text-[9px] text-slate-500 font-bold uppercase tracking-widest mt-1">{t('inviteDesc')}</p>
              </div>
            </div>

            {canManageTeam ? (
              <div className="space-y-5">
                <form onSubmit={handleInvite} className="space-y-4">
                  <div className="space-y-2">
                    <label
                      htmlFor="team-invite-email"
                      className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5"
                    >
                      <Mail size={12} /> {t('form.emailLabel')}
                    </label>
                    <input
                      id="team-invite-email"
                      type="email"
                      required
                      data-testid="team-invite-input-email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder={t('form.emailPlaceholder')}
                      className="w-full bg-navy/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald transition-all placeholder:text-slate-600"
                    />
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="team-invite-role"
                      className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5"
                    >
                      <Shield size={12} /> {t('form.roleLabel')}
                    </label>
                    <select
                      id="team-invite-role"
                      required
                      data-testid="team-invite-sel-role"
                      value={inviteRoleId}
                      onChange={(e) => setInviteRoleId(e.target.value)}
                      className="w-full bg-navy/60 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald transition-all"
                    >
                      {roles.length === 0 && <option value="">{t('form.selectRole')}</option>}
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    data-testid="team-invite-btn-submit"
                    disabled={isInviting || !inviteEmail.trim() || !inviteRoleId}
                    className="w-full bg-emerald text-navy font-black text-xs uppercase tracking-widest py-3.5 rounded-xl shadow-[0_0_20px_rgba(80,200,120,0.25)] hover:shadow-[0_0_25px_rgba(80,200,120,0.45)] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {isInviting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> {t('form.sending')}
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" /> {t('form.submit')}
                      </>
                    )}
                  </button>
                </form>

                {lastInviteLink && (
                  <div
                    data-testid="team-invite-link-banner"
                    className="p-4 rounded-xl bg-emerald/10 border border-emerald/20 space-y-2.5"
                  >
                    <div className="text-[11px] font-bold text-emerald">
                      {lastInviteLink.emailSent ? t('copyLinkTitle') : t('copyLinkEmailFallback')}
                    </div>
                    <input
                      type="text"
                      readOnly
                      data-testid="team-invite-input-link"
                      value={lastInviteLink.url}
                      className="w-full bg-navy/80 border border-white/10 rounded-lg px-3 py-2 text-[11px] text-slate-200 font-mono outline-none"
                    />
                    <button
                      type="button"
                      data-testid="team-invite-btn-copy"
                      onClick={handleCopyInviteLink}
                      className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 transition-colors"
                    >
                      {copiedLink ? <Check size={13} className="text-emerald" /> : <Copy size={13} />}
                      {copiedLink ? t('copied') : t('copyLinkBtn')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div
                data-testid="team-invite-no-permission"
                className="flex flex-col items-center justify-center py-6 text-center"
              >
                <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-white/10 text-slate-400">
                  <Lock size={20} />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{t('noManagePermission')}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
