import { describe, it, expect } from 'vitest';
import { executarCalculo } from '@/lib/agencia/calculadora';
import type { AgenciaConfig, CalcularCustoInput } from '@/lib/agencia/types';

describe('Calculadora de Impressão 3D (Markup PricingWizard)', () => {
  const configCompleta: AgenciaConfig = {
    materiais: {
      PLA: 0.10, // R$ 0,10 por grama
      PETG: 0.12,
    },
    energia: {
      kwh_preco: 0.80, // R$ 0,80 por kWh
      impressoras: {
        AD5X: 350, // 350 Watts
      },
    },
    perda_falha_percentual: 5, // 5%
    embalagem_unitaria: 1.50, // R$ 1,50
    margem_padrao: 40, // 40%
    canais: {
      mercado_livre: {
        percentual: 16, // 16%
        taxa_fixa: 6.00, // R$ 6,00
      },
    },
  };

  it('deve calcular corretamente todos os campos com configuração completa', () => {
    const input: CalcularCustoInput = {
      gramas: 100, // custo mat = 100 * 0.10 = 10.00
      tempo_impressao_min: 120, // 2h * 0.350kW * 0.80 = 0.56
      material: 'PLA',
      impressora: 'AD5X',
      canal: 'mercado_livre',
    };

    // soma mat + energ = 10.56
    // perda = 10.56 * 0.05 = 0.528 -> 0.53
    // embalagem = 1.50
    // custo_total = 10.56 + 0.528 + 1.50 = 12.588 -> 12.59
    // markup divisor: 1 - (40% + 16%)/100 = 1 - 0.56 = 0.44
    // preco_sugerido = 12.588 / 0.44 = 28.609 -> 28.61
    // taxa_canal = (28.61 * 0.16) + 6.00 = 4.5776 + 6.00 = 10.58
    // preco_liquido = 28.61 - 10.58 = 18.03
    // margem_multiplo = 18.03 / 12.59 = 1.43

    const res = executarCalculo(input, configCompleta);

    expect(res.custo_material).toBe(10.00);
    expect(res.custo_energia).toBe(0.56);
    expect(res.custo_total).toBe(12.59);
    // preco_sugerido = (12.59 + 6.00) / (1 - (0.40 + 0.16)) = 18.59 / 0.44 = 42.25
    expect(res.preco_sugerido).toBe(42.25);
    // taxa_canal = (42.25 * 0.16) + 6.00 = 12.76
    expect(res.taxas_canal).toBe(12.76);
    // preco_liquido = 42.25 - 12.76 = 29.49
    expect(res.preco_liquido).toBe(29.49);
    // lucro_liquido = 29.49 - 12.59 = 16.90
    expect(res.lucro_liquido).toBe(16.90);
    // margem_lucro_percentual = (16.90 / 42.25) * 100 = 40.00%
    expect(res.margem_lucro_percentual).toBe(40.00);
    // margem_multiplo = 29.49 / 12.59 = 2.34
    expect(res.margem_multiplo).toBe(2.34);
  });

  it('deve retornar null em campos dependentes quando dados estão ausentes e registrar em observacoes', () => {
    const configVazia: AgenciaConfig = {
      materiais: { PLA: null },
      energia: { kwh_preco: null, impressoras: { AD5X: null } },
      margem_padrao: null,
      perda_falha_percentual: null,
      embalagem_unitaria: null,
      canais: { mercado_livre: { percentual: null, taxa_fixa: null } },
    };

    const input: CalcularCustoInput = {
      gramas: 50,
      tempo_impressao_min: 60,
      material: 'PLA',
      impressora: 'AD5X',
      canal: 'mercado_livre',
    };

    const res = executarCalculo(input, configVazia);

    expect(res.custo_material).toBeNull();
    expect(res.custo_energia).toBeNull();
    expect(res.custo_total).toBeNull();
    expect(res.preco_sugerido).toBeNull();
    expect(res.taxas_canal).toBeNull();
    expect(res.preco_liquido).toBeNull();
    expect(res.lucro_liquido).toBeNull();
    expect(res.margem_lucro_percentual).toBeNull();
    expect(res.margem_multiplo).toBeNull();
    expect(res.observacoes.length).toBeGreaterThan(0);
    expect(res.observacoes.some((obs) => obs.includes('material'))).toBe(true);
    expect(res.observacoes.some((obs) => obs.includes('kWh'))).toBe(true);
  });

  it('deve respeitar preco_alvo informado pelo usuário', () => {
    const input: CalcularCustoInput = {
      gramas: 50,
      tempo_impressao_min: 60,
      material: 'PLA',
      impressora: 'AD5X',
      canal: 'mercado_livre',
      preco_alvo: 50.00,
    };

    const res = executarCalculo(input, configCompleta);

    expect(res.preco_sugerido).toBe(50.00);
    // taxa do canal sobre preco_alvo: 50 * 0.16 + 6 = 14.00
    expect(res.taxas_canal).toBe(14.00);
    // preco liquido: 50 - 14 = 36.00
    expect(res.preco_liquido).toBe(36.00);
    expect(res.lucro_liquido).toBe(28.96);
    expect(res.margem_lucro_percentual).toBe(57.92);
  });
});

