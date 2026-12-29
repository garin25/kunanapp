import { NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const { orderId: rawOrderId } = await params;
  const orderId = /^\d+$/.test(rawOrderId) ? Number(rawOrderId) : Number.NaN;
  if (!Number.isSafeInteger(orderId) || orderId < 1) {
    return NextResponse.json(
      { error: 'El identificador del pedido no es válido.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const order = await prisma.pedido.findUnique({
    where: { id: orderId },
    select: { pagado: true, estado: true },
  });
  if (!order) {
    return NextResponse.json(
      { error: 'No se encontró el pedido.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    { paid: order.pagado, status: order.estado },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
