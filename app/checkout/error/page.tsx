import {
  CheckoutStatus,
  type CheckoutSearchParams,
} from '@/components/checkout-status';

export const dynamic = 'force-dynamic';

export default async function CheckoutErrorPage({
  searchParams,
}: {
  searchParams: Promise<CheckoutSearchParams>;
}) {
  return (
    <CheckoutStatus
      returnStatus="error"
      searchParams={await searchParams}
    />
  );
}
