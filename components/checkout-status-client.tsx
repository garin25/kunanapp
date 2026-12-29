'use client';

import { useEffect, useState } from 'react';

import type { CheckoutReturnStatus } from '@/components/checkout-status';

type CheckoutOrder = {
  id: number;
  status: string;
  paid: boolean;
  total: number;
  items: {
    productName: string;
    variantName: string | null;
    quantity: number;
    unitPrice: number;
  }[];
};

const pollIntervalMs = 3_000;
const pollDurationMs = 45_000;
const currencyFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
});

const orderStatusLabels: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  POR_PREPARAR: 'Por preparar',
  LISTO: 'Listo para entregar',
  ENTREGADO: 'Entregado',
  REVISION_MANUAL: 'Revisión manual',
  CONFIRMADO: 'Confirmado (histórico)',
  DESCARTADO: 'Descartado',
  EXPIRADO: 'Expirado',
};

export function CheckoutStatusClient({
  returnStatus,
  whatsappNumber,
  order: initialOrder,
}: {
  returnStatus: CheckoutReturnStatus;
  whatsappNumber: string;
  order: CheckoutOrder | null;
}) {
  const [paid, setPaid] = useState(initialOrder?.paid ?? false);
  const [orderStatus, setOrderStatus] = useState(
    initialOrder?.status ?? null
  );
  const [polling, setPolling] = useState(
    Boolean(initialOrder && !initialOrder.paid)
  );
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);

  useEffect(() => {
    if (!initialOrder || paid || !polling) return;

    let active = true;
    let timeoutId: number;
    let controller: AbortController | undefined;
    const startedAt = Date.now();

    const finishPolling = () => {
      setPolling(false);
      setPollTimedOut(true);
    };

    const checkOrderStatus = async () => {
      if (!active) return;
      if (Date.now() - startedAt >= pollDurationMs) {
        finishPolling();
        return;
      }

      controller = new AbortController();
      try {
        const response = await fetch(
          `/api/checkout/orders/${initialOrder.id}/status`,
          { cache: 'no-store', signal: controller.signal }
        );
        if (response.ok) {
          const result: unknown = await response.json();
          if (result && typeof result === 'object') {
            const statusResult = result as Record<string, unknown>;
            if (typeof statusResult.status === 'string') {
              setOrderStatus(statusResult.status);
            }
            if (statusResult.paid === true) {
              setPaid(true);
              setPolling(false);
              return;
            }
          }
        }
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === 'AbortError')) {
          console.error('No se pudo consultar el estado del pago.', error);
        }
      }

      if (!active) return;
      const remainingMs = pollDurationMs - (Date.now() - startedAt);
      if (remainingMs <= 0) {
        finishPolling();
      } else {
        timeoutId = window.setTimeout(
          checkOrderStatus,
          Math.min(pollIntervalMs, remainingMs)
        );
      }
    };

    timeoutId = window.setTimeout(checkOrderStatus, pollIntervalMs);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller?.abort();
    };
  }, [initialOrder, paid, pollAttempt, polling]);

  const heading = paid
    ? 'Pago confirmado'
    : polling
      ? 'Estamos verificando tu pago'
      : pollTimedOut
        ? 'Pago pendiente de confirmación'
        : returnStatus === 'error'
          ? 'El pago no se completó'
          : returnStatus === 'pendiente'
            ? 'Pago pendiente'
            : 'Estamos verificando tu pago';

  const message = paid
    ? 'Recibimos la confirmación de Mercado Pago. Tu pedido quedó registrado.'
    : pollTimedOut
      ? 'No recibimos la confirmación dentro de 45 segundos. Si ya pagaste, podés reintentar la consulta o enviarnos el resumen por WhatsApp.'
      : polling
        ? 'Estamos consultando el estado de tu pago. Esta pantalla se actualizará automáticamente.'
        : initialOrder &&
            (orderStatus === 'EXPIRADO' || orderStatus === 'DESCARTADO')
          ? 'El pedido ya no tiene una reserva activa. Contactanos para revisar su estado.'
          : returnStatus === 'error'
            ? 'Podés volver a intentarlo o escribirnos para coordinar el pago.'
            : 'La confirmación puede demorar unos instantes. Si el estado no cambia, podés reintentar la consulta.';

  const orderStatusLabel = paid
    ? 'Pagado'
    : orderStatus
      ? (orderStatusLabels[orderStatus] ?? orderStatus)
      : null;
  const whatsappMessage = initialOrder
    ? [
        `Hola Kunan, te comparto el resumen del pedido #${initialOrder.id}.`,
        '',
        ...initialOrder.items.map(
          (item) =>
            `• ${item.productName}${item.variantName ? ` (${item.variantName})` : ''} x${item.quantity} — ${currencyFormatter.format(item.unitPrice * item.quantity)}`
        ),
        '',
        `Total: ${currencyFormatter.format(initialOrder.total)}`,
        `Estado del pago: ${paid ? 'aprobado' : 'pendiente'}`,
      ].join('\n')
    : '';
  const whatsappUrl =
    /^\d{10,15}$/.test(whatsappNumber) && initialOrder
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
        {initialOrder && (
          <div className="mt-6 border-y border-[#e9e0d4] py-4 text-sm">
            <p className="font-semibold">Pedido #{initialOrder.id}</p>
            <p className="mt-1 text-[#766e66]">
              Estado: {orderStatusLabel}
            </p>
            <p className="mt-2 font-semibold">
              Total: {currencyFormatter.format(initialOrder.total)}
            </p>
          </div>
        )}
        <div className="mt-7 flex flex-col gap-3">
          {pollTimedOut && (
            <button
              type="button"
              onClick={() => {
                setPollTimedOut(false);
                setPolling(true);
                setPollAttempt((attempt) => attempt + 1);
              }}
              className="rounded-full bg-[#262320] px-5 py-3 text-center text-xs font-semibold tracking-[0.1em] text-white uppercase"
            >
              Reintentar consulta
            </button>
          )}
          <a
            href="/"
            className="rounded-full border border-[#e9e0d4] px-5 py-3 text-center text-xs font-semibold tracking-[0.1em] uppercase"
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
