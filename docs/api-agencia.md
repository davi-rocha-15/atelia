# Documentação da API da Agência Fenix 3D

Esta API permite que a agência de IA da **Fenix 3D** (executada em um servidor externo) realize duas operações no AtelIA:
1. Calcular o custo de impressão 3D e sugerir preço de venda utilizando as configurações reais da conta e a fórmula de markup.
2. Cadastrar produtos no AtelIA como rascunhos invisíveis na vitrine, com suporte a idempotência.

---

## 1. Segurança & Autenticação

- **Multi-conta**: A agência é vinculada estritamente à conta definida na variável `AGENCIA_CONTA_ID`. A API nunca lê nem grava dados de outra conta.
- **Cabeçalho**: Todas as requisições devem incluir:
  ```http
  Authorization: Bearer <SUA_CHAVE_SECRETA>
  ```
- **Validação de Hash**: O servidor do AtelIA não armazena a chave em texto plano, apenas o seu hash **SHA-256 (hex)** na variável `AGENCIA_API_KEY_HASH`. A validação é feita em tempo constante (`crypto.timingSafeEqual`) contra ataques de timing.
- **Erro de Autenticação**: Sem chave válida, a API responde `401 Unauthorized` sem detalhes no corpo.
- **Rate Limit**: Limite de **60 requisições por minuto** por chave.
  > **Nota de Arquitetura**: O rate limiter atual é mantido em memória, o que significa que o limite é aplicado por instância serverless ativa. Isto é plenamente aceitável para o volume atual da agência. Caso a API venha a ter dezenas de instâncias concorrentes, pode-se migrar para um storage distribuído (ex.: Upstash Redis).

---

## 2. Geração da Chave e Variáveis de Ambiente

### Como gerar a chave e o hash SHA-256

Você pode gerar uma chave aleatória segura e seu respectivo hash executando o seguinte comando no terminal:

```bash
# 1. Gerar a chave secreta (guarde este valor no servidor da Agência):
CHAVE=$(openssl rand -hex 32)
echo "Sua Chave (enviar no Bearer token): $CHAVE"

# 2. Gerar o hash SHA-256 correspondente (configurar no AtelIA):
HASH=$(echo -n "$CHAVE" | openssl dgst -sha256 | awk '{print $NF}')
echo "Seu Hash (AGENCIA_API_KEY_HASH): $HASH"
```

Alternativamente, em Node.js:
```javascript
const crypto = require('crypto');
const chave = crypto.randomBytes(32).toString('hex');
const hash = crypto.createHash('sha256').update(chave, 'utf-8').digest('hex');
console.log({ chave, hash });
```

### Variáveis de Ambiente no Deploy (Vercel / Produção)

Adicione no painel da Vercel (ou no arquivo `.env.local` para testes locais):

| Variável | Descrição | Exemplo |
| :--- | :--- | :--- |
| `AGENCIA_CONTA_ID` | UID da conta da Fenix 3D no Firebase Auth | `6vW8B7m3x2F6XvvRDXbKSRw7` |
| `AGENCIA_API_KEY_HASH` | Hash SHA-256 (em formato hexadecimal minúsculo) | `a3b1c2d4...` |

---

## 3. Configurações de Custo no Firestore

As configurações de materiais, energia, perdas e canais ficam escopadas exclusivamente pelo `userId` no documento:
`configuracoes_agencia/{AGENCIA_CONTA_ID}`

Regras de segurança no `firestore.rules` garantem que apenas o próprio dono da conta pode ler e alterar essas informações via cliente web.

Estrutura JSON do documento no Firestore:

```json
{
  "userId": "<AGENCIA_CONTA_ID>",
  "materiais": {
    "PLA": 0.10,
    "ABS": 0.12,
    "PETG": 0.14
  },
  "energia": {
    "kwh_preco": 0.85,
    "impressoras": {
      "AD5X": 350,
      "Ender3": 200
    }
  },
  "perda_falha_percentual": 5,
  "embalagem_unitaria": 1.50,
  "margem_padrao": 40,
  "canais": {
    "mercado_livre": {
      "percentual": 16,
      "taxa_fixa": 6.00
    },
    "shopee": {
      "percentual": 20,
      "taxa_fixa": 4.00
    }
  }
}
```

*Se algum campo estiver `null` ou não configurado, a API retorna `null` para aquele cálculo e inclui a explicação na lista `observacoes` da resposta.*

---

## 4. Contrato dos Endpoints & Exemplos cURL

### 4.1. Health Check: `GET /api/agencia/saude`

Serve para verificar se o servidor está online e validar a chave de autenticação.

#### Resposta de Sucesso: `200 OK`
```json
{
  "ok": true,
  "conta": "6vW8B7m3x2F6XvvRDXbKSRw7"
}
```

#### Exemplo cURL:
```bash
curl -X GET "https://seu-dominio.com/api/agencia/saude" \
  -H "Authorization: Bearer <SUA_CHAVE_SECRETA>"
```

---

### 4.2. Calcular Custo: `POST /api/agencia/calcular-custo`

Calcula o custo de impressão 3D (material + energia + perda + embalagem) e aplica a fórmula de markup:
```
preco_sugerido = (custoBase + taxa_fixa) / (1 − (margem_padrao + canal_percentual)/100)
```
*A taxa fixa do canal é incorporada no numerador do markup para proteger o lucro líquido real.*

#### Corpo da Requisição:
```json
{
  "gramas": 42.5,
  "tempo_impressao_min": 95,
  "material": "PLA",
  "cores": 1,
  "impressora": "AD5X",
  "canal": "mercado_livre",
  "preco_alvo": 39.9
}
```
*Campos `cores`, `impressora`, `canal` e `preco_alvo` são opcionais.*

#### Resposta de Sucesso: `200 OK`
```json
{
  "custo_material": 4.25,
  "custo_energia": 0.60,
  "custo_total": 4.85,
  "preco_sugerido": 34.9,
  "taxas_canal": 6.98,
  "preco_liquido": 27.92,
  "lucro_liquido": 23.07,
  "margem_lucro_percentual": 57.82,
  "margem_multiplo": 5.76,
  "observacoes": []
}
```
*Campos de retorno:*
- `custo_material`: gramas × preço/grama do material.
- `custo_energia`: (tempo_min / 60) × (watts / 1000) × preço kWh.
- `custo_total` (`custoBase`): material + energia + perda por falha (%) + embalagem unitária.
- `preco_sugerido`: calculado com markup incluindo a taxa fixa no custo base.
- `taxas_canal`: percentual sobre o preço de venda + taxa fixa unitária.
- `preco_liquido`: preço de venda − taxas do canal.
- `lucro_liquido`: `preco_liquido − custoBase`.
- `margem_lucro_percentual`: `(lucro_liquido / preco_final) × 100` (onde `preco_final = preco_alvo` se informado, senão `preco_sugerido`).
- `margem_multiplo`: `preco_liquido / custoBase`.
- `observacoes`: lista de alertas caso algum item não esteja configurado (resultando em `null`).

#### Resposta de Erro de Validação: `400 Bad Request`
```json
{
  "error": "Erro de validação nos campos informados.",
  "campos": ["gramas", "material"],
  "detalhes": [
    { "campo": "gramas", "mensagem": "gramas deve ser maior que zero" }
  ]
}
```

#### Exemplo cURL:
```bash
curl -X POST "https://seu-dominio.com/api/agencia/calcular-custo" \
  -H "Authorization: Bearer <SUA_CHAVE_SECRETA>" \
  -H "Content-Type: application/json" \
  -d '{
    "gramas": 42.5,
    "tempo_impressao_min": 95,
    "material": "PLA",
    "cores": 1,
    "impressora": "AD5X",
    "canal": "mercado_livre",
    "preco_alvo": 39.9
  }'
```

---

### 4.3. Criar Rascunho de Produto: `POST /api/agencia/produto-rascunho`

Cria o produto na coleção `catalogo` vinculado à conta da agência.
- O produto entra com:
  - `status: "rascunho"`
  - `origem: "agencia"`
  - `visivelNaVitrine: false`
- Os campos `precoFinal`, `custoBase` e `margemLucro` são preenchidos com o cálculo do AtelIA.
- **Idempotência**: Se já existir um produto com a mesma `idempotency_key` pertencente à conta, a rota não duplica o produto e devolve `200 OK` com `criado: false` e o mesmo `produto_id`.

#### Corpo da Requisição:
```json
{
  "idempotency_key": "nicho-123-v1",
  "nome": "Organizador de cabos de mesa",
  "descricao_curta": "Prende até 5 cabos na borda da mesa.",
  "nicho": "organizadores de cabos",
  "material": "PLA",
  "gramas": 42.5,
  "tempo_impressao_min": 95,
  "preco_sugerido": 34.9,
  "stl_url": "https://drive.google.com/exemplo-arquivo.stl",
  "modelo": {
    "origem": "repositorio",
    "licenca": "CC BY 4.0",
    "autor": "fulano",
    "url": "https://makerworld.com/models/123"
  }
}
```
*`modelo.origem` aceita `"repositorio"` ou `"cad"`. Quando `"cad"`, `licenca`, `autor` e `url` podem vir `null`.*

#### Resposta de Criação: `201 Created`
```json
{
  "produto_id": "ABC123xyzDocId",
  "status": "rascunho",
  "criado": true
}
```

#### Resposta de Idempotência: `200 OK`
```json
{
  "produto_id": "ABC123xyzDocId",
  "status": "rascunho",
  "criado": false
}
```

#### Exemplo cURL:
```bash
curl -X POST "https://seu-dominio.com/api/agencia/produto-rascunho" \
  -H "Authorization: Bearer <SUA_CHAVE_SECRETA>" \
  -H "Content-Type: application/json" \
  -d '{
    "idempotency_key": "nicho-123-v1",
    "nome": "Organizador de cabos de mesa",
    "descricao_curta": "Prende até 5 cabos na borda da mesa.",
    "nicho": "organizadores de cabos",
    "material": "PLA",
    "gramas": 42.5,
    "tempo_impressao_min": 95,
    "preco_sugerido": 34.9,
    "stl_url": "https://drive.google.com/exemplo-arquivo.stl",
    "modelo": {
      "origem": "repositorio",
      "licenca": "CC BY 4.0",
      "autor": "fulano",
      "url": "https://makerworld.com/models/123"
    }
  }'
```

---

## 5. Visualização no Painel do AtelIA

1. **Vitrine Pública**: Rascunhos da agência (`status === 'rascunho'` ou `visivelNaVitrine === false`) **não são exibidos** para clientes na vitrine pública.
2. **Painel "Meus Produtos"**:
   - Os rascunhos são exibidos com o badge destacado **"Rascunho — Agência"**.
   - Ao lado de cada rascunho, há o botão **"Ativar Produto"**, que atualiza o documento para `status: "ativo"` e `visivelNaVitrine: true`, tornando a peça ativa no catálogo e elegível para a vitrine.

