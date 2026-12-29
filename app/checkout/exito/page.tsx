import {
  CheckoutStatus,
  type CheckoutSearchParams,
} from '@/components/checkout-status';

export const dynamic = 'force-dynamic';

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<CheckoutSearchParams>;
}) {
  return (
    <CheckoutStatus
      returnStatus="exito"
      searchParams={await searchParams}
    />
  );
}
