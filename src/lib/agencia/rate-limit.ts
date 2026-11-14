interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitRecord>();

/**
 * Limita requisições por chave em memória (por instância serverless).
 * Padrão: 60 requisições por minuto.
 */
export function verificarLimite(
  chave: string,
  maxRequests = 60,
  windowMs = 60_000
): { permitido: boolean; restante: number; resetEmMs: number } {
  const agora = Date.now();

  // Limpeza de entradas expiradas esporadicamente para evitar acúmulo de memória
  if (rateLimitStore.size > 1000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (v.resetAt <= agora) {
        rateLimitStore.delete(k);
      }
    }
  }

  const registro = rateLimitStore.get(chave);

  if (!registro || registro.resetAt <= agora) {
    rateLimitStore.set(chave, {
      count: 1,
      resetAt: agora + windowMs,
    });
    return {
      permitido: true,
      restante: maxRequests - 1,
      resetEmMs: windowMs,
    };
  }

  if (registro.count >= maxRequests) {
    return {
      permitido: false,
      restante: 0,
      resetEmMs: Math.max(0, registro.resetAt - agora),
    };
  }

  registro.count += 1;
  return {
    permitido: true,
    restante: maxRequests - registro.count,
    resetEmMs: Math.max(0, registro.resetAt - agora),
  };
}

/**
 * Helper para testes: limpa o storage em memória.
 */
export function resetarRateLimitStore(): void {
  rateLimitStore.clear();
}

