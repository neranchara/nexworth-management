import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import thMessages from '../../messages/th.json';
import TeamPage from '../app/dashboard/team/page';
import api from '@/lib/api';

vi.mock('@/lib/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

let mockAuthUser: any = {
  id: 'admin-id',
  email: 'admin@nexworth.cc',
  firstName: 'Org',
  lastName: 'Admin',
  role: 'Admin',
  isSystemAdmin: false,
};

vi.mock('@/store/authStore', () => ({
  useAuthStore: () => ({
    user: mockAuthUser,
  }),
}));

const renderTeamPage = () =>
  render(
    <NextIntlClientProvider locale="th" messages={thMessages}>
      <TeamPage />
    </NextIntlClientProvider>
  );

describe('NEX-93 — TeamManagement Page (Invite, Revoke, RBAC & Copy Link)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthUser = {
      id: 'admin-id',
      email: 'admin@nexworth.cc',
      firstName: 'Org',
      lastName: 'Admin',
      role: 'Admin',
      isSystemAdmin: false,
    };
  });

  it('renders loading state initially while fetching team data', () => {
    (api.get as any).mockReturnValue(new Promise(() => {}));

    renderTeamPage();
    expect(screen.getByTestId('team-loading-spinner')).toBeInTheDocument();
  });

  it('displays active members, pending invitations with role badges, and assignable roles for Admin', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/users') {
        return Promise.resolve({
          data: {
            users: [
              { id: 'admin-id', email: 'admin@nexworth.cc', firstName: 'John', lastName: 'Doe', isActive: true, role: { name: 'Admin' } },
            ],
          },
        });
      }
      if (url === '/invitations') {
        return Promise.resolve({
          data: [
            {
              id: 'inv1',
              email: 'invite@example.com',
              status: 'PENDING',
              expiresAt: '2026-12-31T00:00:00Z',
              role: { name: 'Editor' },
            },
          ],
        });
      }
      if (url === '/roles') {
        return Promise.resolve({
          data: {
            roles: [
              { id: 'r-editor', name: 'Editor', isActive: true, isSystemRole: false },
              { id: 'r-viewer', name: 'Viewer', isActive: true, isSystemRole: false },
              { id: 'r-inactive', name: 'OldRole', isActive: false, isSystemRole: false },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    renderTeamPage();

    expect(await screen.findByText('admin@nexworth.cc')).toBeInTheDocument();
    expect(screen.getByText('invite@example.com')).toBeInTheDocument();
    expect(screen.getByTestId('team-invitation-row-inv1')).toBeInTheDocument();

    const roleSelect = screen.getByTestId('team-invite-sel-role') as HTMLSelectElement;
    const roleLabels = Array.from(roleSelect.options).map((o) => o.text);
    expect(roleLabels).toContain('Editor');
    expect(roleLabels).toContain('Viewer');
    expect(roleLabels).not.toContain('OldRole');
  });

  it('submits Invite form and shows copyable invite link banner on success', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/users') return Promise.resolve({ data: { users: [] } });
      if (url === '/invitations') return Promise.resolve({ data: [] });
      if (url === '/roles') {
        return Promise.resolve({
          data: { roles: [{ id: 'r-editor', name: 'Editor', isActive: true, isSystemRole: false }] },
        });
      }
      return Promise.resolve({ data: {} });
    });

    (api.post as any).mockResolvedValue({
      data: {
        message: 'Invitation sent successfully',
        emailSent: false,
        invitePath: '/invite/accept?token=abcdef123456',
        invitation: { id: 'inv-new', email: 'newmember@nexworth.cc', status: 'PENDING' },
      },
    });

    renderTeamPage();

    const emailInput = await screen.findByTestId('team-invite-input-email');
    fireEvent.change(emailInput, { target: { value: 'newmember@nexworth.cc' } });
    fireEvent.click(screen.getByTestId('team-invite-btn-submit'));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/invitations', {
        email: 'newmember@nexworth.cc',
        roleId: 'r-editor',
      });
    });

    expect(await screen.findByTestId('team-invite-link-banner')).toBeInTheDocument();
    expect((screen.getByTestId('team-invite-input-link') as HTMLInputElement).value).toContain(
      '/invite/accept?token=abcdef123456'
    );
    expect(screen.getByTestId('team-alert-banner')).toHaveTextContent('ส่งคำเชิญสำเร็จ');
  });

  it('allows Admin to revoke a pending invitation via data-testid button', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (url === '/users') return Promise.resolve({ data: { users: [] } });
      if (url === '/invitations') {
        return Promise.resolve({
          data: [
            { id: 'inv1', email: 'invite@example.com', status: 'PENDING', expiresAt: '2026-12-31T00:00:00Z' },
          ],
        });
      }
      if (url === '/roles') return Promise.resolve({ data: { roles: [] } });
      return Promise.resolve({ data: {} });
    });

    (api.delete as any).mockResolvedValue({ data: { message: 'Invitation revoked successfully' } });
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);

    renderTeamPage();

    const revokeBtn = await screen.findByTestId('team-invitation-btn-revoke-inv1');
    fireEvent.click(revokeBtn);

    expect(confirmSpy).toHaveBeenCalledWith('แน่ใจหรือไม่? ต้องการยกเลิกคำเชิญนี้');

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('/invitations/inv1');
      expect(screen.getByTestId('team-alert-banner')).toHaveTextContent('ยกเลิกคำเชิญสำเร็จ');
    });

    confirmSpy.mockRestore();
  });

  it('hides invite form and avoids 403 /invitations calls for non-Admin (Viewer) members', async () => {
    mockAuthUser = {
      id: 'viewer-id',
      email: 'viewer@nexworth.cc',
      firstName: 'Read',
      lastName: 'Only',
      role: 'Viewer',
      isSystemAdmin: false,
    };

    renderTeamPage();

    expect(await screen.findByTestId('team-invite-no-permission')).toBeInTheDocument();
    expect(screen.getByText('viewer@nexworth.cc')).toBeInTheDocument();
    expect(screen.queryByTestId('team-invite-btn-submit')).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });
});
