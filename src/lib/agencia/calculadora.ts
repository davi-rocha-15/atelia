import { getAdminDb } from '@/lib/firebase-admin';
import type { AgenciaConfig, CalcularCustoInput, CalcularCustoOutput } from './types';

export const CONFIG_PADRAO: AgenciaConfig = {
  materiais: {
    PLA: null,
    ABS: null,
    PETG: null,
  },
  energia: {
    kwh_preco: null,
    impressoras: {
      AD5X: null,
    },
  },
  perda_falha_percentual: null,
  embalagem_unitaria: null,
  margem_padrao: null,
  canais: {
    mercado_livre: { percentual: null, taxa_fixa: null },
    shopee: { percentual: null, taxa_fixa: null },
  },
};

/**
 * Obtém ou inicializa as configurações da agência no Firestore
 * escopadas exclusivamente pelo `userId` (`configuracoes_agencia/{userId}`).
 */
export async function obterConfiguracoesAgencia(contaId: string): Promise<AgenciaConfig> {
  const db = getAdminDb();
  const docRef = db.collection('configuracoes_agencia').doc(contaId);
  const docSnap = await docRef.get();

  if (!docSnap.exists) {
    // Cria doc inicial com valores null para o dono preencher posteriormente
    const initialConfig = {
      userId: contaId,
      ...CONFIG_PADRAO,
      createdAt: new Date().toISOString(),
    };
    await docRef.set(initialConfig);
    return initialConfig;
  }

  return docSnap.data() as AgenciaConfig;
}

/**
 * Lógica pura de cálculo de custos e precificação para impressão 3D,
 * reaproveitando o modelo de markup do PricingWizard.
 */
export function executarCalculo(
  input: CalcularCustoInput,
  config: AgenciaConfig
): CalcularCustoOutput {
  const observacoes: string[] = [];

  // 1. Custo de Material
  let custo_material: number | null = null;
  const precoGrama = config.materiais?.[input.material];

  if (typeof precoGrama === 'number' && precoGrama >= 0) {
    custo_material = Number((input.gramas * precoGrama).toFixed(2));
  } else {
    observacoes.push(`Custo por grama do material '${input.material}' não configurado.`);
  }

  // 2. Custo de Energia
  let custo_energia: number | null = null;
  const kwhPreco = config.energia?.kwh_preco;
  const impressoraNome = input.impressora;
  const watts = impressoraNome
    ? config.energia?.impressoras?.[impressoraNome]
    : undefined;

  const temKwhPreco = typeof kwhPreco === 'number' && kwhPreco >= 0;
  const temWatts = typeof watts === 'number' && watts >= 0;

  if (temKwhPreco && temWatts) {
    const horas = input.tempo_impressao_min / 60;
    const kwhConsumido = horas * (watts / 1000);
    custo_energia = Number((kwhConsumido * kwhPreco).toFixed(2));
  } else {
    if (!temKwhPreco) {
      observacoes.push('Preço do kWh não configurado.');
    }
    if (!impressoraNome) {
      observacoes.push('Impressora não informada para cálculo de energia.');
    } else if (!temWatts) {
      observacoes.push(`Consumo (Watts) da impressora '${impressoraNome}' não configurado.`);
    }
  }

  // 3. Custo Base Total (Impressão 3D)
  // custoBase = material + energia + perda por falha + embalagem unitária
  let custo_total: number | null = null;

  if (custo_material !== null && custo_energia !== null) {
    const somaMatEnergia = custo_material + custo_energia;

    // Perda por falha
    let custoPerda = 0;
    if (typeof config.perda_falha_percentual === 'number' && config.perda_falha_percentual >= 0) {
      custoPerda = somaMatEnergia * (config.perda_falha_percentual / 100);
    } else if (config.perda_falha_percentual === null) {
      observacoes.push('Percentual de perda por falha não configurado (considerado R$ 0,00).');
    }

    // Embalagem unitária
    let custoEmbalagem = 0;
    if (typeof config.embalagem_unitaria === 'number' && config.embalagem_unitaria >= 0) {
      custoEmbalagem = config.embalagem_unitaria;
    } else if (config.embalagem_unitaria === null) {
      observacoes.push('Custo de embalagem unitária não configurado (considerado R$ 0,00).');
    }

    custo_total = Number((somaMatEnergia + custoPerda + custoEmbalagem).toFixed(2));
  } else {
    observacoes.push('Custo total não pôde ser calculado por falta de dados de material ou energia.');
  }

  // 4. Preço Sugerido (Fórmula de Markup do PricingWizard: preco = (custoBase + taxa_fixa) / (1 - (margem_padrao + canal_percentual)/100))
  let preco_sugerido: number | null = null;
  const margemLucro = typeof config.margem_padrao === 'number' ? config.margem_padrao : null;

  const canalConfig = input.canal ? config.canais?.[input.canal] : undefined;
  const canalPct = typeof canalConfig?.percentual === 'number' ? canalConfig.percentual : 0;
  const canalTaxaFixa = typeof canalConfig?.taxa_fixa === 'number' ? canalConfig.taxa_fixa : 0;

  if (typeof input.preco_alvo === 'number' && input.preco_alvo > 0) {
    preco_sugerido = Number(input.preco_alvo.toFixed(2));
  } else if (custo_total !== null && margemLucro !== null) {
    const somaPercentuais = (margemLucro + canalPct) / 100;
    const safePercentageSum = somaPercentuais >= 1 ? 0.99 : somaPercentuais;
    const divisor = 1 - safePercentageSum;

    if (divisor > 0) {
      // A taxa fixa entra somando ao custoBase no numerador do markup para não corroer o lucro
      preco_sugerido = Number(((custo_total + canalTaxaFixa) / divisor).toFixed(2));
    }
  } else {
    if (margemLucro === null) {
      observacoes.push('Margem padrão de lucro não configurada.');
    }
  }

  // 5. Taxas de Canal (Percentual + Taxa Fixa)
  let taxas_canal: number | null = null;
  const preco_final = typeof input.preco_alvo === 'number' && input.preco_alvo > 0 ? input.preco_alvo : preco_sugerido;
  const precoBaseVenda = preco_final;

  if (input.canal) {
    if (!canalConfig || (canalConfig.percentual === null && canalConfig.taxa_fixa === null)) {
      observacoes.push(`Taxas para o canal '${input.canal}' não configuradas.`);
    } else if (precoBaseVenda !== null) {
      const pct = typeof canalConfig.percentual === 'number' ? canalConfig.percentual : 0;
      const fixa = typeof canalConfig.taxa_fixa === 'number' ? canalConfig.taxa_fixa : 0;
      taxas_canal = Number(((precoBaseVenda * (pct / 100)) + fixa).toFixed(2));
    } else {
      observacoes.push(`Não foi possível calcular taxas para o canal '${input.canal}' sem preço de venda.`);
    }
  } else {
    observacoes.push('Canal de venda não informado.');
  }

  // 6. Preço Líquido (preço sugerido/final - taxas do canal)
  let preco_liquido: number | null = null;
  if (precoBaseVenda !== null) {
    if (taxas_canal !== null) {
      preco_liquido = Number((precoBaseVenda - taxas_canal).toFixed(2));
    } else if (!input.canal) {
      preco_liquido = precoBaseVenda;
    } else {
      observacoes.push('Preço líquido não calculado devido à ausência das taxas do canal informado.');
    }
  }

  // 7. Lucro Líquido (preco_liquido - custoBase)
  let lucro_liquido: number | null = null;
  if (preco_liquido !== null && custo_total !== null) {
    lucro_liquido = Number((preco_liquido - custo_total).toFixed(2));
  } else {
    observacoes.push('Lucro líquido não calculado (custoBase ou preço líquido ausente).');
  }

  // 8. Margem de Lucro Percentual (lucro_liquido / preco_final * 100)
  let margem_lucro_percentual: number | null = null;
  if (lucro_liquido !== null && preco_final !== null && preco_final > 0) {
    margem_lucro_percentual = Number(((lucro_liquido / preco_final) * 100).toFixed(2));
  } else {
    observacoes.push('Margem de lucro percentual não calculada (preço final ou lucro líquido ausente).');
  }

  // 9. Margem Múltiplo (preco_liquido / custoBase)
  let margem_multiplo: number | null = null;
  if (preco_liquido !== null && custo_total !== null && custo_total > 0) {
    margem_multiplo = Number((preco_liquido / custo_total).toFixed(2));
  } else {
    observacoes.push('Múltiplo de margem não calculado (custoBase ou preço líquido ausente).');
  }

  return {
    custo_material,
    custo_energia,
    custo_total,
    preco_sugerido,
    taxas_canal,
    preco_liquido,
    lucro_liquido,
    margem_lucro_percentual,
    margem_multiplo,
    observacoes,
  };
}

/**
 * Função principal assíncrona consumida pela API
 */
export async function calcularCusto(
  input: CalcularCustoInput,
  contaId: string
): Promise<CalcularCustoOutput> {
  const config = await obterConfiguracoesAgencia(contaId);
  return executarCalculo(input, config);
}

