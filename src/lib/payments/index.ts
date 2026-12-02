import { MockProvider } from './mock-provider';
import { RazorpayProvider } from './razorpay-provider';
import type { PaymentProvider } from './types';

/**
 * Single switchboard for payment processing.
 * To swap MockProvider for real Razorpay, change this file (or set PAYMENT_PROVIDER=razorpay).
 */
export function getPaymentProvider(): PaymentProvider {
  if (process.env.PAYMENT_PROVIDER === 'razorpay') {
    return new RazorpayProvider();
  }
  return new MockProvider();
}

export type { PaymentProvider, OrderForPayment, CreatePaymentResult, WebhookHandleResult } from './types';
