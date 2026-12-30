# Kunan

## PostgreSQL

Configure `DATABASE_URL` in `front/.env`. The Prisma schema maps the existing PostgreSQL tables in `prisma/schema.prisma`.

Install dependencies and generate the Prisma client before running the app:

```sh
npm install
npm run db:generate
npm run dev
```

`npm run db:push` synchronizes the Prisma schema with the configured database. Run it after pulling schema changes to add the required tables and columns.

## Admin access

The admin panel requires these server-only environment variables in `front/.env`:

- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `AUTH_SECRET` (at least 32 characters)

The login creates an HTTP-only, signed session cookie. The panel and all product and taxonomy mutations verify that session on the server.

Product images are stored as URLs because the database schema has URL columns but no file-storage service. Enter publicly accessible HTTP(S) URLs or paths served by the app.

### Hero carousel and Cloudinary

The hero carousel is stored in `hero_slides`. Run the SQL in
[`prisma/hero-slides.sql`](./prisma/hero-slides.sql) once in the Neon SQL Editor,
then deploy the application. The admin panel can add, edit, reorder, and delete
slides. Uploaded hero images are stored in the separate Cloudinary folder
`kunan-hero`; Cloudinary creates the folder on the first upload. Deleting a
slide also deletes its Cloudinary image. Product images remain separate in
`kunan-productos`.

Set these server-only variables in `front/.env` and in the production hosting
environment. Never expose them with a `NEXT_PUBLIC_` prefix or paste the API
secret into chat:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

Uploads accept JPG, PNG, WebP, or AVIF images up to 10 MB. Existing local hero
images remain as a fallback until at least one slide has been saved from the
admin panel.

## WhatsApp order reservations

The customer checkout creates a `PENDIENTE` order and temporarily reserves stock before opening WhatsApp or Checkout Pro. WhatsApp orders stay reserved until an admin confirms payment; this moves them to `POR_PREPARAR`. Mercado Pago moves an order to `POR_PREPARAR` and sets it paid only after the signed webhook confirms the approved payment, preference, reference, and amount. The reservation already reduces available stock, so confirming payment makes that deduction permanent without decrementing stock a second time.

From `POR_PREPARAR`, the admin can mark a paid order `LISTO` and then `ENTREGADO`. Only unpaid `PENDIENTE` orders can be discarded or expire, restoring reserved stock. Paid orders cannot be cancelled or release stock without a refund/review. If an approved Mercado Pago notification arrives after stock was released, the order becomes `REVISION_MANUAL` and requires manual resolution. `CONFIRMADO` remains only for historical records; it is not written by the new flow.

After running `npm run db:push`, execute `prisma/order-payment-state-backfill.sql` once against the same PostgreSQL database. It identifies older Mercado Pago orders by their stored preference/payment IDs, advances already-paid orders into the appropriate operational state, and leaves historical `CONFIRMADO` WhatsApp orders unpaid rather than inferring that they were paid.

Set `NEXT_PUBLIC_WHATSAPP_NUMBER` in the project-root `.env` file and in the production hosting environment. Use the international number with digits only (no `+`, spaces, or hyphens), for example `5491163524877`. This public variable sets the destination for both checkout orders and the WhatsApp link in the footer; restart the development server after changing it.

Change `ORDER_RESERVATION_HOURS` in `lib/order-config.ts` to adjust the reservation duration. On Vercel, `vercel.json` schedules expiration checks once per day (`0 4 * * *`). Set a strong `CRON_SECRET` environment variable in the deployment so the scheduled endpoint can authenticate. Expired reservations are also released during checkout when a new reservation is created and when the admin opens the orders panel.

### Mercado Pago Checkout Pro

Checkout Pro is optional. Set `NEXT_PUBLIC_MP_ENABLED=true` to show the Mercado Pago payment option. Configure `MP_ACCESS_TOKEN` and `MP_WEBHOOK_SECRET` as server-only variables in the project-root `.env` and the production hosting environment. Keep `NEXT_PUBLIC_MP_ENABLED=false` until the credentials and webhook are configured. The webhook URL is `/api/webhooks/mercadopago`; configure that URL in Mercado Pago to send payment notifications. The server recalculates item prices and reserves stock from the database, then accepts a payment only after verifying its signature, approved status, order reference, preference, currency, and amount. Approval sets `pagado` and moves the order directly to `POR_PREPARAR`; it is no longer an expiring reservation.

Payment preferences expire with the order's stock reservation. Update `ORDER_RESERVATION_HOURS` in `lib/order-config.ts` to change this duration. If an approval arrives after the reservation was already released, the admin order list flags it for manual review. The customer return pages are `/checkout/exito`, `/checkout/error`, and `/checkout/pendiente`; unpaid orders are checked every three seconds for up to 45 seconds, with a manual retry option if payment confirmation is delayed.

After pulling this schema change, run `npm run db:push` against the configured PostgreSQL database before deploying the updated app.

Featured products store their badge text, badge color, and whether they appear on the homepage.
