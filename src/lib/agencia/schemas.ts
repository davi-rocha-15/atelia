import { z } from 'zod';

export const calcularCustoSchema = z.object({
  gramas: z.number({
    required_error: 'gramas é obrigatório',
    invalid_type_error: 'gramas deve ser um número',
  }).positive('gramas deve ser maior que zero'),

  tempo_impressao_min: z.number({
    required_error: 'tempo_impressao_min é obrigatório',
    invalid_type_error: 'tempo_impressao_min deve ser um número',
  }).positive('tempo_impressao_min deve ser maior que zero'),

  material: z.string({
    required_error: 'material é obrigatório',
    invalid_type_error: 'material deve ser uma string',
  }).min(1, 'material não pode ser vazio'),

  cores: z.number().int('cores deve ser inteiro').positive('cores deve ser maior que zero').optional(),
  impressora: z.string().min(1).optional(),
  canal: z.string().min(1).optional(),
  preco_alvo: z.number().positive('preco_alvo deve ser maior que zero').optional(),
});

export const modeloSchema = z.object({
  origem: z.enum(['repositorio', 'cad'], {
    required_error: 'modelo.origem é obrigatório ("repositorio" ou "cad")',
  }),
  licenca: z.string().nullable(),
  autor: z.string().nullable(),
  url: z.string().url('modelo.url deve ser uma URL válida').nullable(),
});

export const produtoRascunhoSchema = z.object({
  idempotency_key: z.string({
    required_error: 'idempotency_key é obrigatório',
  }).min(1, 'idempotency_key não pode ser vazio').max(128),

  nome: z.string({
    required_error: 'nome é obrigatório',
  }).min(1, 'nome não pode ser vazio').max(200),

  descricao_curta: z.string({
    required_error: 'descricao_curta é obrigatório',
  }).min(1, 'descricao_curta não pode ser vazio').max(500),

  nicho: z.string({
    required_error: 'nicho é obrigatório',
  }).min(1, 'nicho não pode ser vazio').max(100),

  material: z.string({
    required_error: 'material é obrigatório',
  }).min(1, 'material não pode ser vazio'),

  gramas: z.number({
    required_error: 'gramas é obrigatório',
  }).positive('gramas deve ser maior que zero'),

  tempo_impressao_min: z.number({
    required_error: 'tempo_impressao_min é obrigatório',
  }).positive('tempo_impressao_min deve ser maior que zero'),

  preco_sugerido: z.number({
    required_error: 'preco_sugerido é obrigatório',
  }).positive('preco_sugerido deve ser maior que zero'),

  stl_url: z.string({
    required_error: 'stl_url é obrigatório',
  }).url('stl_url deve ser uma URL válida'),

  modelo: modeloSchema,
});

