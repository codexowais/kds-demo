import type {
  CreatePaymentResult,
  OrderForPayment,
  PaymentProvider,
  WebhookHandleResult,
} from './types';

/**
 * RazorpayProvider stub — drop-in replacement for MockProvider.
 *
 * To activate real Razorpay:
 * 1. `npm install razorpay`
 * 2. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET in .env
 * 3. Implement createPayment() and handleWebhook() below
 * 4. Swap `MockProvider` for `RazorpayProvider` in `src/lib/payments/index.ts`
 */
export class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay';

  async createPayment(order: OrderForPayment): Promise<CreatePaymentResult> {
    // TODO(razorpay): Initialize Razorpay SDK with process.env.RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET
    // TODO(razorpay): Call razorpay.orders.create({ amount: order.total_paise, currency: 'INR', receipt: order.id })
    // TODO(razorpay): Insert row into `payments` table with provider='razorpay' and provider_order_id=rzpOrder.id
    void order;
    throw new Error('RazorpayProvider.createPayment is not implemented yet. Switch PAYMENT_PROVIDER=mock.');
  }

  async handleWebhook(req: Request): Promise<WebhookHandleResult> {
    // TODO(razorpay): Read raw body text with `await req.text()`
    // TODO(razorpay): Verify `x-razorpay-signature` header using HMAC-SHA256 with process.env.RAZORPAY_WEBHOOK_SECRET
    // TODO(razorpay): Extract `event_id` (header `x-razorpay-event-id`), `payload.payment.entity.order_id`, `amount`
    // TODO(razorpay): Call `supabase.rpc('capture_payment_and_advance_order', ...)` for idempotent capture
    void req;
    throw new Error('RazorpayProvider.handleWebhook is not implemented yet. Switch PAYMENT_PROVIDER=mock.');
  }
}
