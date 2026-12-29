import { NextResponse } from 'next/server';

import { PrismaOrderRepository } from '@/infrastructure/database/repositories/prisma-order.repository';
import {
  getMercadoPagoPayment,
  verifyMercadoPagoWebhookSignature,
} from '@/lib/mercadopago';
import type { MercadoPagoOrderLookup } from '@/core/domain/repositories/order.repository.interface';

export const dynamic = 'force-dynamic';

const orderRepository = new PrismaOrderRepository();

function readNotificationId(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return String(value);
  }
  return null;
}

function parseOrderId(externalReference: string | null): number | null {
  if (!externalReference || !/^[1-9]\d*$/.test(externalReference)) return null;
  const orderId = Number(externalReference);
  return Number.isSafeInteger(orderId) ? orderId : null;
}

function amountToCents(amount: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  if (
    !Number.isSafeInteger(cents) ||
    cents < 1 ||
    Math.abs(amount - cents / 100) > 1e-8
  ) {
    return null;
  }
  return cents;
}

function summarizeProviderOrder(order: unknown) {
  if (!order || typeof order !== 'object') return null;
  const details = order as Record<string, unknown>;
  return {
    id: readNotificationId(details.id),
    type: typeof details.type === 'string' ? details.type : null,
  };
}

function paymentOrderDiagnostics(params: {
  paymentId: string;
  externalReference: string | null;
  preferenceId: string | null;
  providerOrder: unknown;
  currencyId: string | null;
  transactionAmount: number;
  order: MercadoPagoOrderLookup | null;
  reasons: string[];
}) {
  return {
    paymentId: params.paymentId,
    external_reference: params.externalReference,
    preference_id: params.preferenceId,
    provider_order: summarizeProviderOrder(params.providerOrder),
    currency_id: params.currencyId,
    transaction_amount: params.transactionAmount,
    order_found_in_prisma: params.order
      ? {
          id: params.order.id,
          status: params.order.status,
          paid: params.order.paid,
          paymentMethod: params.order.paymentMethod,
          totalInCents: params.order.totalInCents,
          preferenceId: params.order.preferenceId,
        }
      : null,
    rejection_reasons: params.reasons,
  };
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

    const externalReference = payment.external_reference?.trim() || null;
    const orderIdFromReference = parseOrderId(externalReference);
    const preferenceId = payment.preference_id?.trim() || null;
    const amountInCents = amountToCents(payment.transaction_amount);
    const order =
      externalReference !== null
        ? orderIdFromReference
          ? await orderRepository.findMercadoPagoOrder({
              orderId: orderIdFromReference,
            })
          : null
        : preferenceId
          ? await orderRepository.findMercadoPagoOrder({ preferenceId })
          : null;
    const rejectionReasons: string[] = [];

    if (externalReference && !orderIdFromReference) {
      rejectionReasons.push('external_reference no es un ID de pedido válido');
    }
    if (!externalReference && !preferenceId) {
      rejectionReasons.push('faltan external_reference y preference_id');
    }
    if (!order) rejectionReasons.push('no se encontró el pedido');
    if (order && order.paymentMethod !== 'MERCADO_PAGO') {
      rejectionReasons.push('el pedido no tiene una preferencia de Mercado Pago');
    }
    if (order && !order.preferenceId) {
      rejectionReasons.push('el pedido no tiene una preferencia guardada');
    }
    if (
      preferenceId &&
      order?.preferenceId &&
      preferenceId !== order.preferenceId
    ) {
      rejectionReasons.push('preference_id no coincide con el pedido');
    }
    if (
      payment.currency_id &&
      payment.currency_id.trim().toUpperCase() !== 'ARS'
    ) {
      rejectionReasons.push('currency_id no es ARS');
    }
    if (amountInCents === null) {
      rejectionReasons.push('transaction_amount no es válido');
    }
    if (
      order &&
      amountInCents !== null &&
      order.totalInCents !== amountInCents
    ) {
      rejectionReasons.push('transaction_amount no coincide con el total del pedido');
    }

    if (
      rejectionReasons.length > 0 ||
      !order ||
      !order.preferenceId ||
      amountInCents === null
    ) {
      console.warn(
        '[webhooks/mercadopago] Pago aprobado rechazado por validación.',
        paymentOrderDiagnostics({
          paymentId: payment.id,
          externalReference,
          preferenceId,
          providerOrder: payment.order,
          currencyId: payment.currency_id ?? null,
          transactionAmount: payment.transaction_amount,
          order,
          reasons: rejectionReasons,
        })
      );
      return NextResponse.json({ received: true, paid: false });
    }

    const paymentResult = await orderRepository.markOrderPaid({
      orderId: order.id,
      paymentId: payment.id,
      preferenceId: order.preferenceId,
      amountInCents,
    });
    if (!paymentResult.paid) {
      console.warn(
        '[webhooks/mercadopago] El repositorio rechazó el pago aprobado.',
        paymentOrderDiagnostics({
          paymentId: payment.id,
          externalReference,
          preferenceId,
          providerOrder: payment.order,
          currencyId: payment.currency_id ?? null,
          transactionAmount: payment.transaction_amount,
          order,
          reasons: ['rechazo del repositorio (duplicado o cambio concurrente)'],
        })
      );
    }
    if (paymentResult.requiresManualReview) {
      console.warn(
        `[webhooks/mercadopago] El pago ${payment.id} del pedido ${order.id} fue aprobado después de liberarse la reserva; requiere revisión manual.`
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
