import {
  CheckoutStatus,
  type CheckoutSearchParams,
} from '@/components/checkout-status';

export const dynamic = 'force-dynamic';

export default async function CheckoutPendingPage({
  searchParams,
}: {
  searchParams: Promise<CheckoutSearchParams>;
}) {
  return (
    <CheckoutStatus
      returnStatus="pendiente"
      searchParams={await searchParams}
    />
  );
}
