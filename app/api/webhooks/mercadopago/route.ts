import { NextResponse } from 'next/server';

import { PrismaOrderRepository } from '@/infrastructure/database/repositories/prisma-order.repository';
import {
  getMercadoPagoPayment,
  verifyMercadoPagoWebhookSignature,
} from '@/lib/mercadopago';

export const dynamic = 'force-dynamic';

const orderRepository = new PrismaOrderRepository();

function readNotificationId(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return String(value);
  }
  return null;
}

export async function POST(request: Request) {
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;
  if (!webhookSecret || !process.env.MP_ACCESS_TOKEN) {
    return NextResponse.json(
      { error: 'La integración de notificaciones de Mercado Pago no está configurada.' },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'La notificación no contiene JSON válido.' },
      { status: 400 }
    );
  }

  const notification =
    body && typeof body === 'object'
      ? (body as Record<string, unknown>)
      : {};
  const data =
    notification.data && typeof notification.data === 'object'
      ? (notification.data as Record<string, unknown>)
      : {};
  const notificationType =
    notification.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic');
  if (notificationType !== 'payment') {
    return NextResponse.json({ received: true, ignored: true });
  }

  const queryId = readNotificationId(
    url.searchParams.get('data.id') ?? url.searchParams.get('id')
  );
  const bodyId = readNotificationId(data.id);
  if (queryId && bodyId && queryId !== bodyId) {
    return NextResponse.json(
      { error: 'El identificador de pago de la notificación no coincide.' },
      { status: 400 }
    );
  }
  const notificationId = queryId ?? bodyId;
  if (!notificationId) {
    return NextResponse.json(
      { error: 'Falta el identificador del pago.' },
      { status: 400 }
    );
  }

  const validSignature = verifyMercadoPagoWebhookSignature({
    secret: webhookSecret,
    signature: request.headers.get('x-signature'),
    requestId: request.headers.get('x-request-id'),
    dataId: queryId ?? notificationId,
  });
  if (!validSignature) {
    return NextResponse.json({ error: 'Firma inválida.' }, { status: 401 });
  }

  try {
    const payment = await getMercadoPagoPayment(notificationId);
    if (payment.id !== notificationId) {
      return NextResponse.json(
        { error: 'El pago consultado no coincide con la notificación.' },
        { status: 400 }
      );
    }
    if (payment.status !== 'approved') {
      return NextResponse.json({ received: true, paid: false });
    }

    const orderId = Number(payment.external_reference);
    const preferenceId = payment.preference_id;
    const amountInCents = Math.round(payment.transaction_amount * 100);
    if (
      !Number.isSafeInteger(orderId) ||
      orderId < 1 ||
      !preferenceId ||
      payment.currency_id !== 'ARS' ||
      !Number.isSafeInteger(amountInCents)
    ) {
      console.warn(
        `[webhooks/mercadopago] Pago aprobado ${payment.id} sin datos válidos del pedido.`
      );
      return NextResponse.json({ received: true, paid: false });
    }

    const paymentResult = await orderRepository.markOrderPaid({
      orderId,
      paymentId: payment.id,
      preferenceId,
      amountInCents,
    });
    if (!paymentResult.paid) {
      console.warn(
        `[webhooks/mercadopago] No se pudo asociar el pago ${payment.id} al pedido ${orderId}; verificá referencia, preferencia y monto.`
      );
    }
    if (paymentResult.requiresManualReview) {
      console.warn(
        `[webhooks/mercadopago] El pago ${payment.id} del pedido ${orderId} fue aprobado después de liberarse la reserva; requiere revisión manual.`
      );
    }
    return NextResponse.json({
      received: true,
      paid: paymentResult.paid,
      status: paymentResult.status,
      requiresManualReview: paymentResult.requiresManualReview,
    });
  } catch (error) {
    console.error('[webhooks/mercadopago] No se pudo procesar el pago:', error);
    return NextResponse.json(
      { error: 'No se pudo procesar la notificación del pago.' },
      { status: 500 }
    );
  }
}
