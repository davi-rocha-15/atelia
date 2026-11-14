import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'crypto';
import { autenticarAgencia } from '@/lib/agencia/auth';

describe('Autenticação da Agência', () => {
  const chaveReal = 'chave-secreta-fenix-3d-2026';
  const chaveHash = crypto.createHash('sha256').update(chaveReal, 'utf-8').digest('hex');
  const contaId = 'conta-fenix-123';

  beforeEach(() => {
    process.env.AGENCIA_API_KEY_HASH = chaveHash;
    process.env.AGENCIA_CONTA_ID = contaId;
  });

  it('deve retornar 401 se não houver cabeçalho Authorization', () => {
    const req = new Request('http://localhost/api/agencia/saude');
    const resultado = autenticarAgencia(req);

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.response.status).toBe(401);
    }
  });

  it('deve retornar 401 se o formato não for Bearer', () => {
    const req = new Request('http://localhost/api/agencia/saude', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });
    const resultado = autenticarAgencia(req);

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.response.status).toBe(401);
    }
  });

  it('deve retornar 401 se a chave for incorreta', () => {
    const req = new Request('http://localhost/api/agencia/saude', {
      headers: { Authorization: 'Bearer chave-invalida' },
    });
    const resultado = autenticarAgencia(req);

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.response.status).toBe(401);
    }
  });

  it('deve autenticar com sucesso se a chave for válida', () => {
    const req = new Request('http://localhost/api/agencia/saude', {
      headers: { Authorization: `Bearer ${chaveReal}` },
    });
    const resultado = autenticarAgencia(req);

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.contaId).toBe(contaId);
    }
  });

  it('deve retornar 401 se as variáveis de ambiente não estiverem configuradas', () => {
    delete process.env.AGENCIA_API_KEY_HASH;
    delete process.env.AGENCIA_CONTA_ID;

    const req = new Request('http://localhost/api/agencia/saude', {
      headers: { Authorization: `Bearer ${chaveReal}` },
    });
    const resultado = autenticarAgencia(req);

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.response.status).toBe(401);
    }
  });
});

