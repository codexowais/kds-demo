export interface OrderForPayment {
  id: string;
  tenant_id: string;
  total_paise: number;
  order_token: string;
}

export interface CreatePaymentResult {
  provider: string;
  providerOrderId: string;
  amountPaise: number;
  currency: string;
}

export interface WebhookHandleResult {
  ok: boolean;
  idempotent?: boolean;
  orderId?: string;
  status?: string;
  error?: string;
  statusCode?: number;
}

export interface PaymentProvider {
  readonly name: string;
  createPayment(order: OrderForPayment): Promise<CreatePaymentResult>;
  handleWebhook(req: Request): Promise<WebhookHandleResult>;
}
