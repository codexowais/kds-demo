import crypto from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/server';
import type {
  CreatePaymentResult,
  OrderForPayment,
  PaymentProvider,
  WebhookHandleResult,
} from './types';

export class MockProvider implements PaymentProvider {
  readonly name = 'mock';

  async createPayment(order: OrderForPayment): Promise<CreatePaymentResult> {
    const supabase = createAdminClient();
    const providerOrderId = `mock_ord_${crypto.randomBytes(6).toString('hex')}`;

    const { error } = await supabase.from('payments').insert({
      tenant_id: order.tenant_id,
      order_id: order.id,
      provider: this.name,
      provider_order_id: providerOrderId,
      amount_paise: order.total_paise,
      currency: 'INR',
      status: 'created',
    });

    if (error) {
      throw new Error(`Failed to create mock payment record: ${error.message}`);
    }

    return {
      provider: this.name,
      providerOrderId,
      amountPaise: order.total_paise,
      currency: 'INR',
    };
  }

  async handleWebhook(req: Request): Promise<WebhookHandleResult> {
    let body: {
      event_id?: string;
      event?: string;
      order_id?: string;
      payment_id?: string;
      amount_paise?: number;
      reason?: string;
    };

    try {
      body = await req.json();
    } catch {
      return { ok: false, error: 'Invalid JSON payload', statusCode: 400 };
    }

    const { event_id, event, order_id, payment_id, amount_paise, reason } = body;

    if (!event_id || !event || !order_id) {
      return { ok: false, error: 'Missing event_id, event, or order_id', statusCode: 400 };
    }

    const supabase = createAdminClient();

    if (event === 'payment.failed') {
      await supabase
        .from('payments')
        .update({
          status: 'failed',
          raw_response: body,
          updated_at: new Date().toISOString(),
        })
        .eq('order_id', order_id)
        .eq('status', 'created');

      return {
        ok: true,
        orderId: order_id,
        status: 'failed',
        error: reason || 'Payment failed',
      };
    }

    if (event !== 'payment.captured') {
      return { ok: false, error: `Unsupported event: ${event}`, statusCode: 400 };
    }

    if (typeof amount_paise !== 'number' || amount_paise < 0) {
      return { ok: false, error: 'Missing or invalid amount_paise', statusCode: 400 };
    }

    const providerPaymentId =
      payment_id || `mock_pay_${crypto.randomBytes(6).toString('hex')}`;

    const { data, error } = await supabase.rpc('capture_payment_and_advance_order', {
      p_event_id: event_id,
      p_provider: this.name,
      p_event_type: event,
      p_order_id: order_id,
      p_provider_payment_id: providerPaymentId,
      p_amount_paise: amount_paise,
      p_payload: body,
    });

    if (error) {
      const statusCode = error.message.includes('Amount mismatch') ? 400 : 500;
      return { ok: false, error: error.message, statusCode };
    }

    return {
      ok: true,
      idempotent: Boolean(data?.idempotent),
      orderId: data?.order_id ?? order_id,
      status: data?.status ?? 'new',
    };
  }
}
