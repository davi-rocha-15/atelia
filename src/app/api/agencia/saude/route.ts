import { NextResponse } from 'next/server';
import { autenticarAgencia } from '@/lib/agencia/auth';
import { verificarLimite } from '@/lib/agencia/rate-limit';

export async function GET(request: Request) {
  const auth = autenticarAgencia(request);
  if (!auth.ok) {
    return auth.response;
  }

  const rate = verificarLimite(auth.contaId);
  if (!rate.permitido) {
    return NextResponse.json(
      { error: 'Limite de requisições excedido. Tente novamente mais tarde.' },
      {
        status: 429,
        headers: {
          'Retry-After': Math.ceil(rate.resetEmMs / 1000).toString(),
        },
      }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      conta: auth.contaId,
    },
    { status: 200 }
  );
}

