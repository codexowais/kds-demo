import Link from 'next/link';
import { connection } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { signTableQr } from '@/lib/qr';
import DemoWorkspace from '@/components/demo/DemoWorkspace';

export const instant = false;

export default async function DemoPage() {
  await connection();
  const supabase = createAdminClient();

  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, name')
    .eq('slug', 'roast-and-co')
    .maybeSingle();

  if (!tenant) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#231915] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-white border border-[#E7DFD3] p-8 text-center space-y-3">
          <h1 className="text-xl font-bold">Demo Cafe Not Seeded</h1>
          <p className="text-sm text-[#6E5D53]">
            Run the SQL migration in Supabase and execute <code className="bg-[#FAF6F0] px-1.5 py-0.5 rounded">npm run seed</code> to populate Roast &amp; Co.
          </p>
          <Link href="/" className="inline-block text-sm font-semibold text-[#8B3A1E] underline">
            Back Home
          </Link>
        </div>
      </div>
    );
  }

  const { data: tableRows } = await supabase
    .from('tables')
    .select('id, label, qr_secret')
    .eq('tenant_id', tenant.id)
    .order('label');

  const tables = (tableRows || []).map((t) => {
    const sig = signTableQr(tenant.id, t.id, t.qr_secret);
    return {
      id: t.id,
      label: t.label,
      signedUrl: `/order?table=${encodeURIComponent(t.id)}&sig=${encodeURIComponent(sig)}`,
    };
  });

  return <DemoWorkspace cafeName={tenant.name} tables={tables} />;
}
