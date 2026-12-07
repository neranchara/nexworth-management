import { prisma } from '../lib/prisma';
import crypto from 'crypto';
import { mailerService } from './mailer.service';
import { SUPER_ADMIN_ROLE } from '../constants/systemConfig.js';

export const sendTeamInvitation = async (
  email: string,
  organizationId: string,
  roleId: string,
  invitedByUserId: string
) => {
  const normalizedEmail = email.toLowerCase().trim();

  // 1. Check if user is already in the organization
  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser && existingUser.organizationId === organizationId) {
    throw new Error('USER_ALREADY_IN_ORG');
  }

  // 2. Check if there's already an active pending invitation for this org
  const existingInvite = await prisma.invitation.findFirst({
    where: {
      email: normalizedEmail,
      organizationId,
      status: 'PENDING',
      expiresAt: {
        gt: new Date(),
      },
    },
  });

  if (existingInvite) {
    throw new Error('INVITATION_ALREADY_SENT');
  }

  // 3. Validate Organization and Role (prevent cross-tenant, inactive, or Super Admin role injection)
  const [org, role] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId } }),
    prisma.role.findUnique({ where: { id: roleId } }),
  ]);

  if (
    !org ||
    !org.isActive ||
    !role ||
    role.organizationId !== organizationId ||
    !role.isActive ||
    role.isSystemRole ||
    role.name === SUPER_ADMIN_ROLE
  ) {
    throw new Error('INVALID_ORG_OR_ROLE');
  }

  // 4. Generate secure token (7 days expiration per BA spec)
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  // 5. Create Invitation Record
  const invitation = await prisma.invitation.create({
    data: {
      email: normalizedEmail,
      organizationId,
      roleId,
      token,
      expiresAt,
      invitedByUserId,
      status: 'PENDING',
    },
  });

  // 6. Send Email (graceful fallback when SMTP is not configured)
  const mailResult = await mailerService.sendInvitationEmail(
    normalizedEmail,
    token,
    org.name,
    role.name
  );
  const emailSent =
    typeof mailResult === 'boolean' ? mailResult : Boolean(mailResult?.sent);

  return {
    ...invitation,
    emailSent,
    invitePath: `/invite/accept?token=${invitation.token}`,
  };
};

export const revokeTeamInvitation = async (
  invitationId: string,
  organizationId: string,
  _revokedByUserId: string
) => {
  const invitation = await prisma.invitation.findUnique({
    where: { id: invitationId },
  });

  if (!invitation) {
    throw new Error('INVITATION_NOT_FOUND');
  }

  if (invitation.organizationId !== organizationId) {
    throw new Error('UNAUTHORIZED');
  }

  if (invitation.status !== 'PENDING') {
    throw new Error('INVITATION_NOT_PENDING');
  }

  const updatedInvitation = await prisma.invitation.update({
    where: { id: invitationId },
    data: { status: 'REVOKED' },
  });

  return updatedInvitation;
};

export const acceptTeamInvitation = async (token: string, userId: string) => {
  const invitation = await prisma.invitation.findUnique({
    where: { token },
  });

  if (!invitation) {
    throw new Error('INVALID_TOKEN');
  }

  if (invitation.status === 'REVOKED') {
    throw new Error('INVITATION_REVOKED');
  }

  if (invitation.status !== 'PENDING') {
    throw new Error('INVITATION_NOT_PENDING');
  }

  if (invitation.expiresAt < new Date()) {
    await prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: 'EXPIRED' },
    });
    throw new Error('INVITATION_EXPIRED');
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error('USER_NOT_FOUND');
  }

  // Security: Case-insensitive email ownership verification
  if (user.email.toLowerCase().trim() !== invitation.email.toLowerCase().trim()) {
    throw new Error('EMAIL_MISMATCH');
  }

  // Atomic transaction to update user org/role and mark invitation ACCEPTED
  const [updatedUser] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        organizationId: invitation.organizationId,
        roleId: invitation.roleId,
      },
      include: {
        role: { include: { permissions: true } },
        organization: true,
      },
    }),
    prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: 'ACCEPTED' },
    }),
  ]);

  return updatedUser;
};
