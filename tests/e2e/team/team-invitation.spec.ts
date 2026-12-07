import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { LoginPage } from '../../pages/login.page';

const RESOURCES = [
  'dashboard',
  'transactions',
  'accounts',
  'assets',
  'liabilities',
  'categories',
  'types',
  'banks',
  'goals',
  'loans',
];

test.describe('Team Invitation Headless E2E — Invite, Accept, Member Sync & Revoke (NEX-93)', () => {
  const prisma = new PrismaClient();

  let orgAId: string;
  let orgBId: string;
  let adminRoleAId: string;
  let editorRoleAId: string;
  let roleBId: string;

  let adminUserId: string;
  let inviteeUserId: string;
  let revokedInviteeUserId: string;

  let adminEmail: string;
  let inviteeEmail: string;
  let revokedInviteeEmail: string;
  let sharedPassword: string;

  test.beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    adminEmail = `team-admin-${suffix}@nexworth.cc`;
    inviteeEmail = `team-invitee-${suffix}@nexworth.cc`;
    revokedInviteeEmail = `team-revoked-${suffix}@nexworth.cc`;
    sharedPassword = `TeamE2E!${suffix}`;
    const passwordHash = await bcrypt.hash(sharedPassword, 10);

    const [orgA, orgB] = await Promise.all([
      prisma.organization.create({ data: { name: `TeamE2E Org A ${suffix}`, isActive: true } }),
      prisma.organization.create({ data: { name: `TeamE2E Org B ${suffix}`, isActive: true } }),
    ]);
    orgAId = orgA.id;
    orgBId = orgB.id;

    const [rAdminA, rEditorA, rMemberB] = await Promise.all([
      prisma.role.create({
        data: {
          name: 'Admin',
          description: 'Org A Admin',
          organizationId: orgAId,
          isActive: true,
          permissions: {
            create: RESOURCES.map((resource) => ({
              resource,
              canView: true,
              canCreate: true,
              canUpdate: true,
              canDelete: true,
            })),
          },
        },
      }),
      prisma.role.create({
        data: {
          name: 'Editor',
          description: 'Org A Editor',
          organizationId: orgAId,
          isActive: true,
          permissions: {
            create: RESOURCES.map((resource) => ({
              resource,
              canView: true,
              canCreate: true,
              canUpdate: true,
              canDelete: false,
            })),
          },
        },
      }),
      prisma.role.create({
        data: {
          name: 'Member',
          description: 'Org B Member',
          organizationId: orgBId,
          isActive: true,
          permissions: {
            create: [{ resource: 'dashboard', canView: true, canCreate: false, canUpdate: false, canDelete: false }],
          },
        },
      }),
    ]);
    adminRoleAId = rAdminA.id;
    editorRoleAId = rEditorA.id;
    roleBId = rMemberB.id;

    const [uAdmin, uInvitee, uRevoked] = await Promise.all([
      prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          firstName: 'Admin',
          lastName: 'Owner',
          roleId: adminRoleAId,
          organizationId: orgAId,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: inviteeEmail,
          passwordHash,
          firstName: 'Invited',
          lastName: 'Editor',
          roleId: roleBId,
          organizationId: orgBId,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          email: revokedInviteeEmail,
          passwordHash,
          firstName: 'Revoked',
          lastName: 'Guest',
          roleId: roleBId,
          organizationId: orgBId,
          isActive: true,
        },
      }),
    ]);
    adminUserId = uAdmin.id;
    inviteeUserId = uInvitee.id;
    revokedInviteeUserId = uRevoked.id;
  });

  test.afterAll(async () => {
    const userIds = [adminUserId, inviteeUserId, revokedInviteeUserId].filter(Boolean);
    const orgIds = [orgAId, orgBId].filter(Boolean);

    await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.invitation.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.role.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  test('Admin invites member via Setup -> Team -> Invitee accepts & joins org -> Admin sees member -> Revoked link shows Thai error', async ({ browser }) => {
    const adminContext = await browser.newContext();
    const inviteeContext = await browser.newContext();
    const revokedContext = await browser.newContext();

    try {
      const adminPage = await adminContext.newPage();
      const inviteePage = await inviteeContext.newPage();
      const revokedPage = await revokedContext.newPage();

      // 1. Admin logs in & opens Setup -> Team tab
      const adminLogin = new LoginPage(adminPage);
      await adminLogin.goto();
      await adminLogin.login(adminEmail, sharedPassword);

      await adminPage.goto('/dashboard/setup');
      await adminPage.getByTestId('setup-tab-team').click();
      await expect(adminPage.getByTestId('team-invite-input-email')).toBeVisible();

      // 2. Admin invites inviteeEmail with Editor role
      await adminPage.getByTestId('team-invite-input-email').fill(inviteeEmail);
      await adminPage.getByTestId('team-invite-sel-role').selectOption(editorRoleAId);

      const inviteRespPromise = adminPage.waitForResponse(
        (r) => r.url().includes('/api/v1/invitations') && r.request().method() === 'POST'
      );
      await adminPage.getByTestId('team-invite-btn-submit').click();
      const inviteResp = await inviteRespPromise;
      expect(inviteResp.status()).toBe(201);

      await expect(adminPage.getByTestId('team-invite-link-banner')).toBeVisible();
      const inviteUrl = await adminPage.getByTestId('team-invite-input-link').inputValue();
      expect(inviteUrl).toContain('/invite/accept?token=');

      // 3. Invitee logs in, opens invite link directly, and auto-accepts with fresh JWT
      const inviteeLogin = new LoginPage(inviteePage);
      await inviteeLogin.goto();
      await inviteeLogin.login(inviteeEmail, sharedPassword);

      const acceptRespPromise = inviteePage.waitForResponse(
        (r) => r.url().includes('/api/v1/invitations/accept') && r.request().method() === 'POST'
      );
      await inviteePage.goto(inviteUrl);
      expect((await acceptRespPromise).status()).toBe(200);

      await expect(inviteePage.getByTestId('invite-accept-status-success')).toBeVisible();
      await inviteePage.getByTestId('invite-accept-btn-dashboard').click();
      await inviteePage.waitForURL(/\/dashboard/, { timeout: 15_000 });

      // 4. Admin refreshes Setup -> Team and verifies invited member appears in Active Members with Editor role
      await adminPage.reload();
      await adminPage.getByTestId('setup-tab-team').click();
      const newMemberRow = adminPage.getByTestId(`team-member-row-${inviteeUserId}`);
      await expect(newMemberRow).toBeVisible();
      await expect(newMemberRow).toContainText(inviteeEmail);
      await expect(newMemberRow).toContainText('Editor');

      // 5. Admin sends a second invitation and revokes it -> target sees exact Thai BA revocation message
      await adminPage.getByTestId('team-invite-input-email').fill(revokedInviteeEmail);
      await adminPage.getByTestId('team-invite-sel-role').selectOption(editorRoleAId);

      const secondInvitePromise = adminPage.waitForResponse(
        (r) => r.url().includes('/api/v1/invitations') && r.request().method() === 'POST'
      );
      await adminPage.getByTestId('team-invite-btn-submit').click();
      const secondInviteResp = await secondInvitePromise;
      expect(secondInviteResp.status()).toBe(201);
      const secondInviteJson = await secondInviteResp.json();
      const revokedInviteId = secondInviteJson.invitation.id;
      const revokedInviteUrl = await adminPage.getByTestId('team-invite-input-link').inputValue();

      adminPage.once('dialog', (dialog) => dialog.accept());
      const revokePromise = adminPage.waitForResponse(
        (r) => r.url().includes(`/api/v1/invitations/${revokedInviteId}`) && r.request().method() === 'DELETE'
      );
      await adminPage.getByTestId(`team-invitation-btn-revoke-${revokedInviteId}`).click();
      expect((await revokePromise).status()).toBe(200);

      // 6. Revoked target logs in and visits revoked invite link -> gets Thai revocation message
      const revokedLogin = new LoginPage(revokedPage);
      await revokedLogin.goto();
      await revokedLogin.login(revokedInviteeEmail, sharedPassword);

      await revokedPage.goto(revokedInviteUrl);
      const errorBox = revokedPage.getByTestId('invite-accept-status-error');
      await expect(errorBox).toBeVisible();
      await expect(errorBox).toContainText('ลิงก์คำเชิญไม่ถูกต้องหรือถูกยกเลิกแล้ว');
    } finally {
      await adminContext.close();
      await inviteeContext.close();
      await revokedContext.close();
    }
  });
});
