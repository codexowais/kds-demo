'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Coffee, Lock, Mail } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface StaffLoginFormProps {
  title: string;
  subtitle: string;
  defaultRole?: 'barista' | 'manager';
}

export default function StaffLoginForm({
  title,
  subtitle,
  defaultRole = 'barista',
}: StaffLoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error: authErr } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (authErr) {
      setError(authErr.message);
      setLoading(false);
      return;
    }

    router.refresh();
  };

  const fillDemo = (role: 'barista' | 'manager') => {
    setEmail(
      role === 'manager'
        ? 'manager@roastandco.demo'
        : 'barista@roastandco.demo'
    );
    setPassword('DemoCafe#2026');
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#231915] flex items-center justify-center p-4">
      <div className="max-w-sm w-full rounded-3xl bg-white border border-[#E7DFD3] p-7 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#8B3A1E] text-white">
            <Coffee className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="text-xs text-[#6E5D53]">{subtitle}</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#5C4D44] flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5" />
              Staff Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="barista@roastandco.demo"
              className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm outline-none focus:border-[#8B3A1E]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#5C4D44] flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-11 rounded-xl border border-[#D8CCBC] bg-[#FAF6F0] px-3.5 text-sm outline-none focus:border-[#8B3A1E]"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-12 rounded-2xl bg-[#8B3A1E] text-white font-semibold text-sm hover:opacity-95 disabled:opacity-50 transition"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="pt-3 border-t border-[#F0E9DF] space-y-2">
          <p className="text-[11px] text-center text-[#8C7A6B]">Quick-fill demo credentials</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('barista')}
              className={`min-h-10 rounded-xl border text-xs font-medium transition ${
                defaultRole === 'barista'
                  ? 'border-[#8B3A1E] bg-[#FAF6F0] text-[#8B3A1E]'
                  : 'border-[#E7DFD3] text-[#5C4D44] hover:bg-[#FAF6F0]'
              }`}
            >
              Demo Barista
            </button>
            <button
              type="button"
              onClick={() => fillDemo('manager')}
              className={`min-h-10 rounded-xl border text-xs font-medium transition ${
                defaultRole === 'manager'
                  ? 'border-[#8B3A1E] bg-[#FAF6F0] text-[#8B3A1E]'
                  : 'border-[#E7DFD3] text-[#5C4D44] hover:bg-[#FAF6F0]'
              }`}
            >
              Demo Manager
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
