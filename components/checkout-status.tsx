import { prisma } from '@/lib/prisma';

export type CheckoutReturnStatus = 'exito' | 'error' | 'pendiente';
export type CheckoutSearchParams = Record<
  string,
  string | string[] | undefined
>;

const currencyFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
});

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

  const heading = order?.pagado
    ? 'Pago aprobado'
    : returnStatus === 'error'
      ? 'El pago no se completó'
      : returnStatus === 'pendiente'
        ? 'Pago pendiente'
        : 'Estamos verificando tu pago';
  const message = order
    ? order.pagado
      ? 'Recibimos la confirmación de Mercado Pago. Tu pedido quedó registrado.'
      : order.estado === 'EXPIRADO' || order.estado === 'DESCARTADO'
        ? 'El pedido ya no tiene una reserva activa. Contactanos para revisar su estado.'
        : returnStatus === 'error'
          ? 'Podés volver a intentarlo o escribirnos para coordinar el pago.'
          : 'La confirmación puede demorar unos instantes. Esta página mostrará el estado registrado del pedido.'
    : 'No pudimos encontrar el pedido. Contactanos y te ayudamos a verificarlo.';
  const orderStatusLabel = order?.pagado
    ? 'Pagado'
    : order?.estado === 'PENDIENTE'
      ? 'Pendiente'
      : order?.estado === 'CONFIRMADO'
        ? 'Confirmado'
        : order?.estado === 'DESCARTADO'
          ? 'Descartado'
          : order?.estado === 'EXPIRADO'
            ? 'Expirado'
            : null;

  const whatsappNumber = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '';
  const itemsSummary =
    order?.items.map(
      (item) =>
        `• ${item.nombreProducto}${item.nombreVariante ? ` (${item.nombreVariante})` : ''} x${item.cantidad} — ${currencyFormatter.format(Number(item.precioUnitario) * item.cantidad)}`
    ) ?? [];
  const whatsappMessage = order
    ? [
        `Hola Kunan, te comparto el resumen del pedido #${order.id}.`,
        '',
        ...itemsSummary,
        '',
        `Total: ${currencyFormatter.format(Number(order.total))}`,
        `Estado del pago: ${order.pagado ? 'aprobado' : 'pendiente'}`,
      ].join('\n')
    : '';
  const whatsappUrl =
    /^\d{10,15}$/.test(whatsappNumber) && order
      ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`
      : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf8f3] px-4 py-12 text-[#262320]">
      <section className="w-full max-w-lg rounded-2xl border border-[#e9e0d4] bg-[#fffdf9] p-7 shadow-sm sm:p-10">
        <p className="text-xs font-semibold tracking-[0.16em] text-[#766e66] uppercase">
          Kunan · Checkout
        </p>
        <h1 className="mt-3 text-2xl font-semibold">{heading}</h1>
        <p className="mt-3 text-sm leading-6 text-[#5d554d]">{message}</p>
        {order && (
          <div className="mt-6 border-y border-[#e9e0d4] py-4 text-sm">
            <p className="font-semibold">Pedido #{order.id}</p>
            <p className="mt-1 text-[#766e66]">
              Estado: {orderStatusLabel}
            </p>
            <p className="mt-2 font-semibold">
              Total: {currencyFormatter.format(Number(order.total))}
            </p>
          </div>
        )}
        <div className="mt-7 flex flex-col gap-3">
          <a
            href="/"
            className="rounded-full bg-[#262320] px-5 py-3 text-center text-xs font-semibold tracking-[0.1em] text-white uppercase"
          >
            Volver a la tienda
          </a>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[#e9e0d4] px-5 py-3 text-center text-xs font-semibold tracking-[0.1em] uppercase"
            >
              Enviar resumen por WhatsApp
            </a>
          )}
        </div>
      </section>
    </main>
  );
}
