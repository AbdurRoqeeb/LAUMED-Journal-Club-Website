import { useState } from 'react';
import OrdersModule from './OrdersModule';
import ProductsModule from './ProductsModule';
import PaymentSettings from './PaymentSettings';

type Tab = 'orders' | 'products' | 'payment';

const TABS: { id: Tab; label: string }[] = [
  { id: 'orders', label: 'Orders' },
  { id: 'products', label: 'Products' },
  { id: 'payment', label: 'Payment settings' },
];

export default function BooksModule({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [tab, setTabState] = useState<Tab>(() => {
    try {
      const saved = localStorage.getItem('laumed-books-tab');
      if (saved === 'orders' || saved === 'products' || saved === 'payment') return saved;
    } catch { /* storage can be unavailable */ }
    return 'orders';
  });
  const setTab = (t: Tab) => {
    setTabState(t);
    try { localStorage.setItem('laumed-books-tab', t); } catch { /* remembering is a convenience only */ }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === t.id ? 'bg-brand text-white' : 'border border-line text-cream/80 hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'orders' && <OrdersModule />}
      {tab === 'products' && <ProductsModule />}
      {tab === 'payment' && <PaymentSettings canEdit={isSuperAdmin} />}
    </div>
  );
}