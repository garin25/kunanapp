import { CheckoutStatusClient } from '@/components/checkout-status-client';
import { prisma } from '@/lib/prisma';

export type CheckoutReturnStatus = 'exito' | 'error' | 'pendiente';
export type CheckoutSearchParams = Record<
  string,
  string | string[] | undefined
>;

export async function CheckoutStatus({
  returnStatus,
  searchParams,
}: {
  returnStatus: CheckoutReturnStatus;
  searchParams: CheckoutSearchParams;
}) {
  const requestedId = searchParams.orderId ?? searchParams.external_reference;
  const orderId = Array.isArray(requestedId) ? requestedId[0] : requestedId;
  const parsedOrderId =
    orderId && /^\d+$/.test(orderId) ? Number(orderId) : Number.NaN;
  const order = Number.isSafeInteger(parsedOrderId)
    ? await prisma.pedido.findUnique({
        where: { id: parsedOrderId },
        select: {
          id: true,
          estado: true,
          pagado: true,
          total: true,
          items: {
            orderBy: { id: 'asc' },
            select: {
              nombreProducto: true,
              nombreVariante: true,
              cantidad: true,
              precioUnitario: true,
            },
          },
        },
      })
    : null;

  const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '';
  return (
    <CheckoutStatusClient
      returnStatus={returnStatus}
      whatsappNumber={whatsappNumber}
      order={
        order
          ? {
              id: order.id,
              status: order.estado,
              paid: order.pagado,
              total: Number(order.total),
              items: order.items.map((item) => ({
                productName: item.nombreProducto,
                variantName: item.nombreVariante,
                quantity: item.cantidad,
                unitPrice: Number(item.precioUnitario),
              })),
            }
          : null
      }
    />
  );
}
