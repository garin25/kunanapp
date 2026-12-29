export type OrderStatus =
  | 'PENDIENTE'
  | 'POR_PREPARAR'
  | 'LISTO'
  | 'ENTREGADO'
  | 'REVISION_MANUAL'
  | 'CONFIRMADO'
  | 'DESCARTADO'
  | 'EXPIRADO';
export type OrderPaymentMethod = 'WHATSAPP' | 'MERCADO_PAGO';
export type OrderAction =
  | 'confirm_payment'
  | 'mark_ready'
  | 'mark_delivered'
  | 'discard';

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  variantId: number | null;
  productName: string;
  variantName: string | null;
  unitPrice: number;
  quantity: number;
}

export interface Order {
  id: number;
  status: OrderStatus;
  paid: boolean;
  paymentMethod: OrderPaymentMethod;
  total: number;
  deliveryMethod: string;
  deliveryDetails: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  items: OrderItem[];
}
