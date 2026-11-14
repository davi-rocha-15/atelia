import { NextResponse } from 'next/server';
import { autenticarAgencia } from '@/lib/agencia/auth';
import { verificarLimite } from '@/lib/agencia/rate-limit';
import { calcularCustoSchema } from '@/lib/agencia/schemas';
import { calcularCusto } from '@/lib/agencia/calculadora';

export async function POST(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: 'JSON inválido no corpo da requisição.',
        campos: ['body'],
      },
      { status: 400 }
    );
  }

  const parseResult = calcularCustoSchema.safeParse(body);
  if (!parseResult.success) {
    const errorDetails = parseResult.error.issues.map((issue) => ({
      campo: issue.path.join('.'),
      mensagem: issue.message,
    }));
    const campos = parseResult.error.issues.map((i) => i.path.join('.'));

    return NextResponse.json(
      {
        error: 'Erro de validação nos campos informados.',
        campos,
        detalhes: errorDetails,
      },
      { status: 400 }
    );
  }

  try {
    const resultado = await calcularCusto(parseResult.data, auth.contaId);
    return NextResponse.json(resultado, { status: 200 });
  } catch (err) {
    console.error('Erro ao calcular custo da agência:', err);
    return NextResponse.json(
      { error: 'Erro interno ao processar cálculo de custo.' },
      { status: 500 }
    );
  }
}

