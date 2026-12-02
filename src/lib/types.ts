export type OrderStatus =
  | 'pending_payment'
  | 'new'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'cancelled';

export interface BrandConfig {
  primaryColor: string;
  accentColor: string;
  logoText: string;
  logoUrl: string | null;
  tagline: string;
}

export interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  brand: BrandConfig;
}

export interface Modifier {
  id: string;
  group_id: string;
  name: string;
  price_delta_paise: number;
  is_available: boolean;
  sort_order: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  min_select: number;
  max_select: number;
  sort_order: number;
  modifiers: Modifier[];
}

export interface MenuItem {
  id: string;
  category_id: string;
  name: string;
  description: string;
  price_paise: number;
  is_available: boolean;
  sort_order: number;
  modifier_group_ids: string[];
}

export interface Category {
  id: string;
  name: string;
  sort_order: number;
}

export function formatPaise(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export const GST_RATE = 0.05; // 5% restaurant GST
