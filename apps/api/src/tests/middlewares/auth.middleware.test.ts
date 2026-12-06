import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authenticate } from '../../middlewares/auth.middleware';
import { prisma } from '../../lib/prisma';

vi.mock('../../lib/prisma', () => ({
  prisma: {
    session: {
      findUnique: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock('../../middlewares/context.middleware', () => ({
  updateContextWithUser: vi.fn().mockResolvedValue(undefined),
}));

function makeReply() {
  const reply: any = {
    status: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
  return reply;
}

describe('Auth Middleware - authenticate() (NEX-39)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when token is missing', async () => {
    const request: any = { headers: {}, query: {}, method: 'GET', url: '/api/v1/transactions' };
    const reply = makeReply();

    await authenticate(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ error: 'Unauthorized: Missing token' });
  });

  it('returns 401 when JWT verification fails', async () => {
    const request: any = {
      headers: { authorization: 'Bearer bad.jwt.token' },
      query: {},
      method: 'GET',
      url: '/api/v1/transactions',
      jwtVerify: vi.fn().mockRejectedValue(new Error('invalid signature')),
    };
    const reply = makeReply();

    await authenticate(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ error: 'Unauthorized' });
  });

  it('returns 503 (not 401) when database session lookup fails (e.g. pool timeout P2024)', async () => {
    const request: any = {
      headers: { authorization: 'Bearer valid.jwt.token' },
      query: {},
      method: 'PUT',
      url: '/api/v1/transactions/tx-1',
      jwtVerify: vi.fn().mockResolvedValue(undefined),
    };
    const reply = makeReply();
    (prisma.session.findUnique as any).mockRejectedValueOnce(
      new Error('Timed out fetching a new connection from the connection pool')
    );

    await authenticate(request, reply);

    expect(reply.status).toHaveBeenCalledWith(503);
    expect(reply.send).toHaveBeenCalledWith({
      error: 'Service Unavailable: Database temporarily unreachable',
    });
  });

  it('returns 401 when session is revoked (not found in DB)', async () => {
    const request: any = {
      headers: { authorization: 'Bearer revoked.jwt.token' },
      query: {},
      method: 'GET',
      url: '/api/v1/transactions',
      jwtVerify: vi.fn().mockResolvedValue(undefined),
    };
    const reply = makeReply();
    (prisma.session.findUnique as any).mockResolvedValueOnce(null);

    await authenticate(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ error: 'Unauthorized: Session revoked or expired' });
  });

  it('returns 401 when session is expired in DB', async () => {
    const request: any = {
      headers: { authorization: 'Bearer expired.jwt.token' },
      query: {},
      method: 'GET',
      url: '/api/v1/transactions',
      jwtVerify: vi.fn().mockResolvedValue(undefined),
    };
    const reply = makeReply();
    (prisma.session.findUnique as any).mockResolvedValueOnce({
      id: 'sess-1',
      userId: 'user-1',
      token: 'expired.jwt.token',
      expiresAt: new Date(Date.now() - 60_000),
    });
    (prisma.session.delete as any).mockResolvedValueOnce({});

    await authenticate(request, reply);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({ error: 'Unauthorized: Session expired' });
  });

  it('succeeds without sending error response when JWT and session are valid', async () => {
    const request: any = {
      headers: { authorization: 'Bearer valid.jwt.token' },
      query: {},
      method: 'GET',
      url: '/api/v1/transactions',
      jwtVerify: vi.fn().mockResolvedValue(undefined),
    };
    const reply = makeReply();
    (prisma.session.findUnique as any).mockResolvedValueOnce({
      id: 'sess-1',
      userId: 'user-1',
      token: 'valid.jwt.token',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await authenticate(request, reply);

    expect(reply.status).not.toHaveBeenCalled();
    expect(reply.send).not.toHaveBeenCalled();
  });
});
