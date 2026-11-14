import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import { POST } from '@/app/api/agencia/calcular-custo/route';
import { resetarRateLimitStore } from '@/lib/agencia/rate-limit';

// Mock do Firebase Admin
vi.mock('@/lib/firebase-admin', () => {
  const mockConfigData = {
    materiais: {
      PLA: 0.10, // R$ 0,10 / g
    },
    energia: {
      kwh_preco: 0.80,
      impressoras: {
        AD5X: 350,
      },
    },
    perda_falha_percentual: 5,
    embalagem_unitaria: 1.00,
    margem_padrao: 40,
    canais: {
      mercado_livre: {
        percentual: 16,
        taxa_fixa: 5.00,
      },
    },
  };

  const mockDoc = {
    get: vi.fn().mockResolvedValue({
      exists: true,
      data: () => mockConfigData,
    }),
    set: vi.fn().mockResolvedValue({}),
  };

  const mockDb = {
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue(mockDoc),
    }),
  };

  return {
    getAdminDb: vi.fn().mockReturnValue(mockDb),
  };
});

describe('POST /api/agencia/calcular-custo', () => {
  const chaveReal = 'chave-fenix-teste';
  const chaveHash = crypto.createHash('sha256').update(chaveReal, 'utf-8').digest('hex');
  const contaId = 'conta-fenix-3d-id';

  beforeEach(() => {
    process.env.AGENCIA_API_KEY_HASH = chaveHash;
    process.env.AGENCIA_CONTA_ID = contaId;
    resetarRateLimitStore();
  });

  it('deve retornar 401 sem autenticação', async () => {
    const req = new Request('http://localhost/api/agencia/calcular-custo', {
      method: 'POST',
      body: JSON.stringify({ gramas: 40, tempo_impressao_min: 60, material: 'PLA' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it('deve retornar 400 se campos obrigatórios estiverem ausentes ou inválidos', async () => {
    const req = new Request('http://localhost/api/agencia/calcular-custo', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        // Faltam 'gramas' e 'tempo_impressao_min'
        material: 'PLA',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(body.error).toContain('Erro de validação');
    expect(body.campos).toContain('gramas');
    expect(body.campos).toContain('tempo_impressao_min');
  });

  it('deve calcular o custo e retornar 200 no formato exato do contrato', async () => {
    const req = new Request('http://localhost/api/agencia/calcular-custo', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        gramas: 50,
        tempo_impressao_min: 60,
        material: 'PLA',
        impressora: 'AD5X',
        canal: 'mercado_livre',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toHaveProperty('custo_material');
    expect(body).toHaveProperty('custo_energia');
    expect(body).toHaveProperty('custo_total');
    expect(body).toHaveProperty('preco_sugerido');
    expect(body).toHaveProperty('taxas_canal');
    expect(body).toHaveProperty('preco_liquido');
    expect(body).toHaveProperty('lucro_liquido');
    expect(body).toHaveProperty('margem_lucro_percentual');
    expect(body).toHaveProperty('margem_multiplo');
    expect(body).toHaveProperty('observacoes');

    expect(typeof body.custo_material).toBe('number');
    expect(typeof body.custo_energia).toBe('number');
    expect(typeof body.custo_total).toBe('number');
    expect(typeof body.preco_sugerido).toBe('number');
    expect(typeof body.taxas_canal).toBe('number');
    expect(typeof body.preco_liquido).toBe('number');
    expect(typeof body.lucro_liquido).toBe('number');
    expect(typeof body.margem_lucro_percentual).toBe('number');
    expect(typeof body.margem_multiplo).toBe('number');
    expect(Array.isArray(body.observacoes)).toBe(true);
  });
});

