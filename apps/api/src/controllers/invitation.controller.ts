import { FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  sendTeamInvitation,
  acceptTeamInvitation,
  revokeTeamInvitation,
} from '../services/invitation.service';
import { prisma } from '../lib/prisma';
import { SYSTEM_ADMIN_EMAIL, SYSTEM_ORG_NAME } from '../constants/systemConfig.js';

const sendInviteSchema = z.object({
  email: z.string().email(),
  roleId: z.string().uuid(),
});

const revokeInviteSchema = z.object({
  id: z.string().uuid(),
});

const acceptInviteSchema = z.object({
  token: z.string().min(1),
});

async function resolveAuthorizedOrgAdmin(request: FastifyRequest) {
  const jwtUser = request.user as any;
  const userId: string | undefined = jwtUser?.sub || jwtUser?.id;
  if (!userId) {
    return { ok: false as const, status: 401, error: 'Unauthorized' };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true },
  });

  const organizationId: string | null | undefined =
    dbUser?.organizationId ?? jwtUser?.organizationId;
  if (!organizationId) {
    return { ok: false as const, status: 400, error: 'User does not belong to an organization' };
  }

  const roleName = dbUser?.role?.name || jwtUser?.role;
  const isSystemAdmin = Boolean(dbUser?.isSystemAdmin || jwtUser?.isSystemAdmin);
  const isAllowed = roleName === 'Admin' || roleName === 'Owner' || isSystemAdmin;

  if (!isAllowed) {
    return { ok: false as const, status: 403, error: 'Insufficient permissions' };
  }

  return { ok: true as const, userId, organizationId };
}

export const sendInvitationHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const auth = await resolveAuthorizedOrgAdmin(request);
    if (!auth.ok) {
      return reply.status(auth.status).send({
        error:
          auth.status === 403
            ? 'Insufficient permissions to send invitations'
            : auth.error,
      });
    }

    const { email, roleId } = sendInviteSchema.parse(request.body);

    const invitation = await sendTeamInvitation(
      email,
      auth.organizationId,
      roleId,
      auth.userId
    );

    return reply.status(201).send({
      message: 'Invitation sent successfully',
      emailSent: invitation.emailSent,
      invitePath: invitation.invitePath,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: error.format() });
    }

    if (error.message === 'USER_ALREADY_IN_ORG') {
      return reply.status(400).send({ error: 'User is already a member of this organization' });
    }
    if (error.message === 'INVITATION_ALREADY_SENT') {
      return reply.status(400).send({ error: 'An active invitation is already pending for this email' });
    }
    if (error.message === 'INVALID_ORG_OR_ROLE') {
      return reply.status(400).send({ error: 'Invalid organization or role' });
    }

    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const acceptInvitationHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const jwtUser = request.user as any;
    const userId: string | undefined = jwtUser?.sub || jwtUser?.id;
    if (!userId) {
      return reply.status(401).send({ error: 'Unauthorized' });
    }

    const { token } = acceptInviteSchema.parse(request.body);

    const updatedUser = await acceptTeamInvitation(token, userId);

    const isSystemAdmin = Boolean(
      updatedUser.isSystemAdmin ||
        updatedUser.email === SYSTEM_ADMIN_EMAIL ||
        updatedUser.organization?.name === SYSTEM_ORG_NAME
    );

    const tokenPayload = {
      sub: updatedUser.id,
      email: updatedUser.email,
      firstName: updatedUser.firstName,
      lastName: updatedUser.lastName,
      role: updatedUser.role?.name || 'Guest',
      isSystemAdmin,
      organizationId: updatedUser.organizationId,
      orgName: updatedUser.organization?.name,
      permissions: updatedUser.role?.permissions || [],
    };

    let freshToken: string | undefined;
    if (typeof reply.jwtSign === 'function') {
      freshToken = await reply.jwtSign(tokenPayload, { expiresIn: '1d' });
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 24);
      await prisma.session.upsert({
        where: { token: freshToken },
        update: { expiresAt },
        create: {
          userId: updatedUser.id,
          token: freshToken,
          expiresAt,
        },
      });
    }

    return reply.status(200).send({
      message: 'Invitation accepted successfully',
      token: freshToken,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        firstName: updatedUser.firstName,
        lastName: updatedUser.lastName,
        role: updatedUser.role?.name || 'Guest',
        roleId: updatedUser.roleId,
        isSystemAdmin,
        permissions: updatedUser.role?.permissions || [],
        organizationId: updatedUser.organizationId,
        orgName: updatedUser.organization?.name,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: error.format() });
    }

    if (error.message === 'INVALID_TOKEN') {
      return reply.status(404).send({ error: 'Invitation not found or invalid token' });
    }
    if (error.message === 'INVITATION_REVOKED') {
      return reply.status(400).send({ error: 'ลิงก์คำเชิญไม่ถูกต้องหรือถูกยกเลิกแล้ว' });
    }
    if (error.message === 'INVITATION_NOT_PENDING') {
      return reply.status(400).send({ error: 'This invitation has already been processed' });
    }
    if (error.message === 'INVITATION_EXPIRED') {
      return reply.status(400).send({ error: 'This invitation has expired' });
    }
    if (error.message === 'USER_NOT_FOUND') {
      return reply.status(404).send({ error: 'User not found' });
    }
    if (error.message === 'EMAIL_MISMATCH') {
      return reply.status(403).send({ error: 'This invitation was sent to a different email address' });
    }

    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const revokeInvitationHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const auth = await resolveAuthorizedOrgAdmin(request);
    if (!auth.ok) {
      return reply.status(auth.status).send({
        error:
          auth.status === 403
            ? 'Insufficient permissions to revoke invitations'
            : auth.error,
      });
    }

    const { id } = revokeInviteSchema.parse(request.params);

    await revokeTeamInvitation(id, auth.organizationId, auth.userId);

    return reply.status(200).send({
      message: 'Invitation revoked successfully',
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({ error: error.format() });
    }

    if (error.message === 'INVITATION_NOT_FOUND') {
      return reply.status(404).send({ error: 'Invitation not found' });
    }
    if (error.message === 'UNAUTHORIZED') {
      return reply.status(403).send({ error: 'You are not authorized to revoke this invitation' });
    }
    if (error.message === 'INVITATION_NOT_PENDING') {
      return reply.status(400).send({ error: 'Only pending invitations can be revoked' });
    }

    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};

export const getInvitationsHandler = async (request: FastifyRequest, reply: FastifyReply) => {
  try {
    const auth = await resolveAuthorizedOrgAdmin(request);
    if (!auth.ok) {
      return reply.status(auth.status).send({ error: auth.error });
    }

    // Security: NEVER expose raw Invitation.token in list responses
    const invitations = await prisma.invitation.findMany({
      where: { organizationId: auth.organizationId },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        role: { select: { id: true, name: true } },
        invitedBy: { select: { firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return reply.status(200).send(invitations);
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: 'Internal Server Error' });
  }
};
