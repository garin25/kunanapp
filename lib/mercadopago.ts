import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const mercadoPagoApiUrl = 'https://api.mercadopago.com';

const preferenceResponseSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  init_point: z.string().url(),
});

const paymentAmountSchema = z
  .union([
    z.number().finite(),
    z.string().regex(/^\d+(?:\.\d+)?$/),
  ])
  .transform(Number);

const paymentResponseSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  status: z.string(),
  transaction_amount: paymentAmountSchema,
  currency_id: z.string().nullable().optional(),
  external_reference: z
    .union([z.string(), z.number()])
    .transform(String)
    .nullable()
    .optional(),
  preference_id: z
    .union([z.string(), z.number()])
    .transform(String)
    .nullable()
    .optional(),
  order: z.unknown().optional(),
});

export type MercadoPagoCheckoutItem = {
  title: string;
  quantity: number;
  unitPrice: number;
};

export type MercadoPagoPayment = z.infer<typeof paymentResponseSchema>;

export class MercadoPagoApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'MercadoPagoApiError';
  }
}

export async function createMercadoPagoPreference(params: {
  orderId: number;
  expiresAt: Date;
  origin: string;
  items: MercadoPagoCheckoutItem[];
}) {
  const accessToken = process.env.MP_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error('MP_ACCESS_TOKEN no está configurado.');
  }

  const orderId = String(params.orderId);
  const returnUrl = (status: string) =>
    `${params.origin}/checkout/${status}?orderId=${encodeURIComponent(orderId)}`;

  const response = await fetch(`${mercadoPagoApiUrl}/checkout/preferences`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      items: params.items.map((item) => ({
        title: item.title,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        currency_id: 'ARS',
      })),
      external_reference: orderId,
      notification_url: `${params.origin}/api/webhooks/mercadopago`,
      back_urls: {
        success: returnUrl('exito'),
        failure: returnUrl('error'),
        pending: returnUrl('pendiente'),
      },
      auto_return: 'approved',
      expires: true,
      expiration_date_from: new Date().toISOString(),
      expiration_date_to: params.expiresAt.toISOString(),
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new MercadoPagoApiError(
      'Mercado Pago no pudo crear la preferencia.',
      response.status
    );
  }

  const parsed = preferenceResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('Mercado Pago devolvió una preferencia inválida.');
  }

  return {
    id: parsed.data.id,
    initPoint: parsed.data.init_point,
  };
}

export async function getMercadoPagoPayment(
  paymentId: string
): Promise<MercadoPagoPayment> {
  const accessToken = process.env.MP_ACCESS_TOKEN;
  if (!accessToken) {
    throw new Error('MP_ACCESS_TOKEN no está configurado.');
  }

  const response = await fetch(
    `${mercadoPagoApiUrl}/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }
  );
  if (!response.ok) {
    throw new MercadoPagoApiError(
      'No se pudo consultar el pago en Mercado Pago.',
      response.status
    );
  }

  const parsed = paymentResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('Mercado Pago devolvió datos de pago inválidos.');
  }
  return parsed.data;
}

export function verifyMercadoPagoWebhookSignature(params: {
  secret: string;
  signature: string | null;
  requestId: string | null;
  dataId: string;
}): boolean {
  if (!params.signature || !params.requestId) return false;

  const signatureParts = new Map(
    params.signature.split(',').map((part) => {
      const [key, ...value] = part.trim().split('=');
      return [key, value.join('=')];
    })
  );
  const timestamp = signatureParts.get('ts');
  const receivedHash = signatureParts.get('v1');
  if (
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    !receivedHash ||
    !/^[\da-f]{64}$/i.test(receivedHash)
  ) {
    return false;
  }

  const manifest = `id:${params.dataId.toLowerCase()};request-id:${params.requestId};ts:${timestamp};`;
  const expectedHash = createHmac('sha256', params.secret)
    .update(manifest)
    .digest();
  const receivedHashBuffer = Buffer.from(receivedHash, 'hex');

  return (
    expectedHash.length === receivedHashBuffer.length &&
    timingSafeEqual(expectedHash, receivedHashBuffer)
  );
}
