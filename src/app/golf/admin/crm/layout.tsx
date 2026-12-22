import type { Metadata } from 'next';
import { adminSans } from '@/app/admin/_components/admin-font';
import './crm-clubhouse.css';

// The CRM page is a client component, so its tab title lives here: 'Coach CRM · Admin' (GAP-R-17).
export const metadata: Metadata = { title: 'Coach CRM' };

export default async function CRMLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // /golf/admin/layout.tsx already performs the resilient session check and
  // admin-role gate for this entire subtree. Repeating both checks here added
  // another auth-server round trip to every CRM navigation and doubled the
  // chance that a transient GoTrue timeout looked like a signed-out session.
  // [data-crm] turns on Clubhouse's material (crm-clubhouse.css) from the server's first HTML.
  return (
    <div data-crm className={adminSans.variable}>
      {children}
    </div>
  );
}
