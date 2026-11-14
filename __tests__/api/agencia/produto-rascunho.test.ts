import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import { POST } from '@/app/api/agencia/produto-rascunho/route';
import { resetarRateLimitStore } from '@/lib/agencia/rate-limit';

// Store em memória para simular o Firestore
const fakeCatalogoDb = new Map<string, any>();
let nextId = 1;

vi.mock('@/lib/firebase-admin', () => {
  const mockConfigData = {
    materiais: { PLA: 0.10 },
    energia: { kwh_preco: 0.80, impressoras: { AD5X: 350 } },
    perda_falha_percentual: 5,
    embalagem_unitaria: 1.00,
    margem_padrao: 40,
    canais: {},
  };

  const mockDb = {
    collection: vi.fn((colName: string) => {
      if (colName === 'configuracoes_agencia') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => mockConfigData,
            }),
            set: vi.fn().mockResolvedValue({}),
          })),
        };
      }

      // Coleção 'catalogo'
      return {
        where: vi.fn(function (fieldA: string, opA: string, valA: any) {
          return {
            where: vi.fn(function (fieldB: string, opB: string, valB: any) {
              return {
                limit: vi.fn(() => ({
                  get: vi.fn().mockImplementation(async () => {
                    const matches: any[] = [];
                    for (const [id, item] of fakeCatalogoDb.entries()) {
                      if (item[fieldA] === valA && item[fieldB] === valB) {
                        matches.push({
                          id,
                          data: () => item,
                        });
                      }
                    }
                    return {
                      empty: matches.length === 0,
                      docs: matches,
                    };
                  }),
                })),
              };
            }),
          };
        }),
        add: vi.fn(async (docData: any) => {
          const id = `prod-doc-${nextId++}`;
          fakeCatalogoDb.set(id, docData);
          return { id };
        }),
      };
    }),
  };

  return {
    getAdminDb: vi.fn().mockReturnValue(mockDb),
  };
});

describe('POST /api/agencia/produto-rascunho', () => {
  const chaveReal = 'chave-fenix-rascunho';
  const chaveHash = crypto.createHash('sha256').update(chaveReal, 'utf-8').digest('hex');
  const contaId = 'conta-fenix-3d-id';

  beforeEach(() => {
    process.env.AGENCIA_API_KEY_HASH = chaveHash;
    process.env.AGENCIA_CONTA_ID = contaId;
    fakeCatalogoDb.clear();
    nextId = 1;
    resetarRateLimitStore();
  });

  const payloadValido = {
    idempotency_key: 'nicho-123-v1',
    nome: 'Organizador de cabos de mesa',
    descricao_curta: 'Prende até 5 cabos na borda da mesa.',
    nicho: 'organizadores de cabos',
    material: 'PLA',
    gramas: 42.5,
    tempo_impressao_min: 95,
    preco_sugerido: 34.9,
    stl_url: 'https://drive.google.com/exemplo-stl',
    modelo: {
      origem: 'repositorio',
      licenca: 'CC BY 4.0',
      autor: 'fulano',
      url: 'https://exemplo.com/modelo',
    },
  };

  it('deve retornar 401 sem autenticação válida', async () => {
    const req = new Request('http://localhost/api/agencia/produto-rascunho', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadValido),
    });
    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it('deve retornar 400 se faltar campo obrigatório', async () => {
    const req = new Request('http://localhost/api/agencia/produto-rascunho', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...payloadValido,
        nome: '', // vazio
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Erro de validação');
    expect(body.campos).toContain('nome');
  });

  it('deve criar o produto como rascunho com status 201 na primeira requisição', async () => {
    const req = new Request('http://localhost/api/agencia/produto-rascunho', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadValido),
    });
    const res = await POST(req);

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({
      produto_id: 'prod-doc-1',
      status: 'rascunho',
      criado: true,
    });

    // Validar os campos gravados no banco
    const salvo = fakeCatalogoDb.get('prod-doc-1');
    expect(salvo).toBeDefined();
    expect(salvo.userId).toBe(contaId);
    expect(salvo.status).toBe('rascunho');
    expect(salvo.origem).toBe('agencia');
    expect(salvo.visivelNaVitrine).toBe(false);
    expect(salvo.nome).toBe(payloadValido.nome);
    expect(salvo.idempotency_key).toBe(payloadValido.idempotency_key);
    expect(typeof salvo.precoFinal).toBe('number');
    expect(typeof salvo.custoBase).toBe('number');
    expect(typeof salvo.margemLucro).toBe('number');
  });

  it('deve ser idempotente: retornar 200 com criado=false se a mesma chave for reenviada', async () => {
    const req1 = new Request('http://localhost/api/agencia/produto-rascunho', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadValido),
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1.criado).toBe(true);
    const produtoIdOriginal = body1.produto_id;

    // Segunda chamada com a mesma idempotency_key
    const req2 = new Request('http://localhost/api/agencia/produto-rascunho', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadValido),
    });
    const res2 = await POST(req2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2).toEqual({
      produto_id: produtoIdOriginal,
      status: 'rascunho',
      criado: false,
    });

    // Não deve duplicar registros no banco
    expect(fakeCatalogoDb.size).toBe(1);
  });

  it('deve aceitar modelo.origem="cad" com licenca, autor e url como null', async () => {
    const payloadCad = {
      ...payloadValido,
      idempotency_key: 'nicho-cad-v1',
      modelo: {
        origem: 'cad',
        licenca: null,
        autor: null,
        url: null,
      },
    };

    const req = new Request('http://localhost/api/agencia/produto-rascunho', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveReal}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadCad),
    });
    const res = await POST(req);

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.criado).toBe(true);
  });
});

