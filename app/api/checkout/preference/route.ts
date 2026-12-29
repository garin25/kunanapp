import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { createOrderReservationSchema } from '@/core/application/dtos/order.dto';
import { CreateOrderReservationUseCase } from '@/core/application/use-cases/orders/create-order-reservation.use-case';
import { OrderReservationError } from '@/core/domain/errors/order-reservation.error';
import { PrismaOrderRepository } from '@/infrastructure/database/repositories/prisma-order.repository';
import { createMercadoPagoPreference } from '@/lib/mercadopago';

export const dynamic = 'force-dynamic';

const orderRepository = new PrismaOrderRepository();
const createOrderUseCase = new CreateOrderReservationUseCase(orderRepository);

async function releaseOrderReservation(orderId: number): Promise<boolean> {
  try {
    await orderRepository.decideOrder(orderId, 'discard');
    return true;
  } catch (error) {
    console.error(
      `[checkout/preference] No se pudo liberar la reserva del pedido ${orderId}.`,
      error
    );
    return false;
  }
}

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_MP_ENABLED !== 'true') {
    return NextResponse.json(
      { error: 'Los pagos con Mercado Pago no están habilitados.' },
      { status: 503 }
    );
  }
  if (!process.env.MP_ACCESS_TOKEN) {
    return NextResponse.json(
      { error: 'MP_ACCESS_TOKEN no está configurado.' },
      { status: 503 }
    );
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'El contenido de la solicitud no es válido.' },
      { status: 400 }
    );
  }

  const validated = createOrderReservationSchema.safeParse(input);
  if (!validated.success) {
    return NextResponse.json(
      { error: validated.error.issues[0]?.message ?? 'El pedido no es válido.' },
      { status: 400 }
    );
  }

  try {
    const order = await createOrderUseCase.execute(
      validated.data,
      'MERCADO_PAGO'
    );
    let preference: Awaited<ReturnType<typeof createMercadoPagoPreference>>;

    try {
      preference = await createMercadoPagoPreference({
        orderId: order.id,
        expiresAt: order.expiraEn,
        origin: new URL(request.url).origin,
        items: order.items.map((item) => ({
          title: item.nombreVariante
            ? `${item.nombreProducto} (${item.nombreVariante})`
            : item.nombreProducto,
          quantity: item.cantidad,
          unitPrice: item.precioUnitario,
        })),
      });

      const saved = await orderRepository.setMercadoPagoPreference(
        order.id,
        preference.id
      );
      if (!saved) {
        throw new Error('No se pudo asociar la preferencia al pedido.');
      }
    } catch (error) {
      console.error(
        `[checkout/preference] No se pudo crear la preferencia del pedido ${order.id}.`,
        error
      );
      const released = await releaseOrderReservation(order.id);
      return NextResponse.json(
        {
          error: released
            ? 'No se pudo iniciar el pago con Mercado Pago. No se reservó stock; intentá nuevamente.'
            : `No se pudo iniciar el pago y no fue posible liberar automáticamente la reserva del pedido ${order.id}. Contactanos para resolverlo.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      orderId: order.id,
      initPoint: preference.initPoint,
    });
  } catch (error) {
    if (error instanceof ZodError || error instanceof OrderReservationError) {
      return NextResponse.json(
        {
          error:
            error instanceof ZodError
              ? (error.issues[0]?.message ?? 'El pedido no es válido.')
              : error.message,
        },
        { status: 400 }
      );
    }
    console.error('[checkout/preference] Error inesperado:', error);
    return NextResponse.json(
      { error: 'No se pudo preparar el pedido para el pago.' },
      { status: 500 }
    );
  }
}
