export interface AgenciaConfig {
  userId?: string;
  materiais?: Record<string, number | null>; // R$/g por material
  energia?: {
    kwh_preco?: number | null; // R$ por kWh
    impressoras?: Record<string, number | null>; // Watts por modelo de impressora
  };
  perda_falha_percentual?: number | null; // % sobre (material + energia)
  embalagem_unitaria?: number | null; // R$ por unidade
  margem_padrao?: number | null; // % margem de lucro no markup
  canais?: Record<
    string,
    {
      percentual?: number | null; // % taxa do canal
      taxa_fixa?: number | null; // R$ taxa fixa por unidade
    }
  >;
}

export interface CalcularCustoInput {
  gramas: number;
  tempo_impressao_min: number;
  material: string;
  cores?: number;
  impressora?: string;
  canal?: string;
  preco_alvo?: number;
}

export interface CalcularCustoOutput {
  custo_material: number | null;
  custo_energia: number | null;
  custo_total: number | null;
  preco_sugerido: number | null;
  taxas_canal: number | null;
  preco_liquido: number | null;
  lucro_liquido: number | null;
  margem_lucro_percentual: number | null;
  margem_multiplo: number | null;
  observacoes: string[];
}

export interface Modelo3D {
  origem: 'repositorio' | 'cad';
  licenca: string | null;
  autor: string | null;
  url: string | null;
}

export interface ProdutoRascunhoInput {
  idempotency_key: string;
  nome: string;
  descricao_curta: string;
  nicho: string;
  material: string;
  gramas: number;
  tempo_impressao_min: number;
  preco_sugerido: number;
  stl_url: string;
  modelo: Modelo3D;
}

