UPDATE pedidos
SET metodo_pago = 'MERCADO_PAGO'
WHERE mercado_pago_preference_id IS NOT NULL
   OR mercado_pago_payment_id IS NOT NULL;

UPDATE pedidos
SET estado = 'POR_PREPARAR'
WHERE metodo_pago = 'MERCADO_PAGO'
  AND pagado = true
  AND estado IN ('PENDIENTE', 'CONFIRMADO');

UPDATE pedidos
SET estado = 'REVISION_MANUAL'
WHERE metodo_pago = 'MERCADO_PAGO'
  AND pagado = true
  AND estado IN ('EXPIRADO', 'DESCARTADO');
