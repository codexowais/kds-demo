import { NextResponse } from 'next/server';
import { getPaymentProvider } from '@/lib/payments';

export async function POST(req: Request) {
  const provider = getPaymentProvider();
  const result = await provider.handleWebhook(req);

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || 'Webhook processing failed' },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    idempotent: result.idempotent ?? false,
    orderId: result.orderId,
    status: result.status,
  });
}
