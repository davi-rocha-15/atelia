import { NextResponse } from 'next/server';
import { autenticarAgencia } from '@/lib/agencia/auth';
import { verificarLimite } from '@/lib/agencia/rate-limit';
import { produtoRascunhoSchema } from '@/lib/agencia/schemas';
import { calcularCusto } from '@/lib/agencia/calculadora';
import { getAdminDb } from '@/lib/firebase-admin';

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

  const parseResult = produtoRascunhoSchema.safeParse(body);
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

  const dados = parseResult.data;

  try {
    const db = getAdminDb();

    // 1. Verificação de Idempotência restrita à conta da agência
    const existingSnap = await db
      .collection('catalogo')
      .where('userId', '==', auth.contaId)
      .where('idempotency_key', '==', dados.idempotency_key)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const existingDoc = existingSnap.docs[0];
      const docData = existingDoc.data();
      return NextResponse.json(
        {
          produto_id: existingDoc.id,
          status: docData.status || 'rascunho',
          criado: false,
        },
        { status: 200 }
      );
    }

    // 2. Realizar cálculo para alimentar campos padrão do catálogo
    let precoFinal = dados.preco_sugerido;
    let custoBase = 0;
    let margemLucro = 0;

    try {
      const resultadoCalc = await calcularCusto(
        {
          gramas: dados.gramas,
          tempo_impressao_min: dados.tempo_impressao_min,
          material: dados.material,
        },
        auth.contaId
      );

      if (resultadoCalc.preco_sugerido !== null) {
        precoFinal = resultadoCalc.preco_sugerido;
      }
      if (resultadoCalc.custo_total !== null) {
        custoBase = resultadoCalc.custo_total;
      }
      if (resultadoCalc.margem_multiplo !== null) {
        margemLucro = resultadoCalc.margem_multiplo;
      }
    } catch (calcError) {
      console.warn('Cálculo automático de custos falhou, utilizando valores padrão:', calcError);
    }

    // 3. Criar produto na coleção 'catalogo'
    const novoProduto = {
      ...dados,
      userId: auth.contaId,
      status: 'rascunho',
      origem: 'agencia',
      visivelNaVitrine: false,
      precoFinal,
      custoBase,
      margemLucro,
      categoria: dados.nicho,
      createdAt: new Date().toISOString(),
    };

    const docRef = await db.collection('catalogo').add(novoProduto);

    return NextResponse.json(
      {
        produto_id: docRef.id,
        status: 'rascunho',
        criado: true,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Erro ao cadastrar rascunho de produto da agência:', err);
    return NextResponse.json(
      { error: 'Erro interno ao salvar rascunho do produto.' },
      { status: 500 }
    );
  }
}

