import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'crypto';
import { GET } from '@/app/api/agencia/saude/route';
import { resetarRateLimitStore } from '@/lib/agencia/rate-limit';

describe('GET /api/agencia/saude', () => {
  const chaveReal = 'minha-chave-segura-123';
  const chaveHash = crypto.createHash('sha256').update(chaveReal, 'utf-8').digest('hex');
  const contaId = 'conta-fenix-3d-id';

  beforeEach(() => {
    process.env.AGENCIA_API_KEY_HASH = chaveHash;
    process.env.AGENCIA_CONTA_ID = contaId;
    resetarRateLimitStore();
  });

  it('deve retornar 401 sem autenticação', async () => {
    const req = new Request('http://localhost/api/agencia/saude');
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it('deve retornar 401 com chave incorreta', async () => {
    const req = new Request('http://localhost/api/agencia/saude', {
      headers: { Authorization: 'Bearer chave-errada' },
    });
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it('deve retornar 200 com { ok: true, conta: contaId } quando autenticado', async () => {
    const req = new Request('http://localhost/api/agencia/saude', {
      headers: { Authorization: `Bearer ${chaveReal}` },
    });
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      conta: contaId,
    });
  });

  it('deve aplicar rate limit e retornar 429 após 60 requisições', async () => {
    const req = () =>
      new Request('http://localhost/api/agencia/saude', {
        headers: { Authorization: `Bearer ${chaveReal}` },
      });

    // 60 requisições permitidas
    for (let i = 0; i < 60; i++) {
      const res = await GET(req());
      expect(res.status).toBe(200);
    }

    // A 61ª requisição deve ser bloqueada
    const resBloqueada = await GET(req());
    expect(resBloqueada.status).toBe(429);
    const body = await resBloqueada.json();
    expect(body.error).toContain('Limite de requisições excedido');
  });
});

