import type {
  Order,
  OrderAction,
  OrderPaymentMethod,
  OrderStatus,
} from '../entities/order.entity';

export interface ProductStockInfo {
  id: number;
  nombre: string;
  precioBase: number;
  stockGeneral: number | null;
  variantes: {
    id: number;
    nombreAtributo: string;
    valorAtributo: string;
    stock: number;
    precioModificador: number | null;
  }[];
}

export interface ReservationLineInput {
  productId: number;
  variantId: number | null;
  quantity: number;
}

export interface CreatedOrderResult {
  id: number;
  expiraEn: Date;
  total: number;
  items: {
    nombreProducto: string;
    nombreVariante: string | null;
    precioUnitario: number;
    cantidad: number;
  }[];
}

export interface MercadoPagoOrderPaymentResult {
  paid: boolean;
  status: OrderStatus | null;
  requiresManualReview: boolean;
}

export interface MercadoPagoOrderLookup {
  id: number;
  status: OrderStatus;
  paid: boolean;
  paymentMethod: OrderPaymentMethod;
  totalInCents: number;
  preferenceId: string | null;
}

export interface AdminOrdersPage {
  orders: {
    id: number;
    status: OrderStatus;
    paid: boolean;
    paymentMethod: OrderPaymentMethod;
    total: number;
    deliveryMethod: string;
    deliveryDetails: string;
    expiresAt: string;
    createdAt: string;
    items: {
      id: number;
      productName: string;
      variantName: string | null;
      unitPrice: number;
      quantity: number;
    }[];
  }[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface ReservationAvailability {
  unavailableItem: string;
  isReserved: boolean;
  availableItems: string[];
}

export interface IOrderRepository {
  findProductsWithVariantsByIds(productIds: number[]): Promise<Map<number, ProductStockInfo>>;
  findProductWithVariantsById(productId: number): Promise<ProductStockInfo | null>;
  executeReservationTransaction(params: {
    lines: ReservationLineInput[];
    deliveryMethod: string;
    deliveryDetails: string;
    paymentMethod: OrderPaymentMethod;
    expiresAt: Date;
    productsMap: Map<number, ProductStockInfo>;
  }): Promise<CreatedOrderResult>;
  hasActiveReservation(productId: number, variantId?: number | null): Promise<boolean>;
  expireOrders(cutoffDate?: Date): Promise<number>;
  setMercadoPagoPreference(orderId: number, preferenceId: string): Promise<boolean>;
  findMercadoPagoOrder(params: {
    orderId?: number;
    preferenceId?: string;
  }): Promise<MercadoPagoOrderLookup | null>;
  markOrderPaid(params: {
    orderId: number;
    paymentId: string;
    preferenceId: string;
    amountInCents: number;
  }): Promise<MercadoPagoOrderPaymentResult>;
  decideOrder(orderId: number, decision: OrderAction): Promise<OrderStatus>;
  getAdminOrdersPage(page: number, pageSize?: number): Promise<AdminOrdersPage>;
}
