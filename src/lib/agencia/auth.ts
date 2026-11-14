import crypto from 'crypto';
import { NextResponse } from 'next/server';

export interface AuthSuccess {
  ok: true;
  contaId: string;
}

export interface AuthFailure {
  ok: false;
  response: NextResponse;
}

export type AuthResult = AuthSuccess | AuthFailure;

/**
 * Autentica requisições da agência via header `Authorization: Bearer <chave>`.
 * Compara o hash SHA-256 da chave em tempo constante contra `AGENCIA_API_KEY_HASH`.
 * Em caso de falha, retorna 401 sem detalhes.
 */
export function autenticarAgencia(request: Request): AuthResult {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      response: new NextResponse(null, { status: 401 }),
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      ok: false,
      response: new NextResponse(null, { status: 401 }),
    };
  }

  const expectedHash = process.env.AGENCIA_API_KEY_HASH?.trim();
  const contaId = process.env.AGENCIA_CONTA_ID?.trim();

  if (!expectedHash || !contaId) {
    return {
      ok: false,
      response: new NextResponse(null, { status: 401 }),
    };
  }

  const tokenHash = crypto.createHash('sha256').update(token, 'utf-8').digest('hex');

  const tokenBuffer = Buffer.from(tokenHash, 'utf-8');
  const expectedBuffer = Buffer.from(expectedHash, 'utf-8');

  if (tokenBuffer.length !== expectedBuffer.length) {
    return {
      ok: false,
      response: new NextResponse(null, { status: 401 }),
    };
  }

  const isMatch = crypto.timingSafeEqual(tokenBuffer, expectedBuffer);
  if (!isMatch) {
    return {
      ok: false,
      response: new NextResponse(null, { status: 401 }),
    };
  }

  return {
    ok: true,
    contaId,
  };
}

