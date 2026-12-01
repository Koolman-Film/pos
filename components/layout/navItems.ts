/**
 * The sidebar's navigation registry — a direct port of the prototype's
 * `NAV_ITEMS` (reference/v0.4/finnix-film.html:167-175), with a `href` added
 * because the port navigates by URL instead of by `setView(item.id)`.
 *
 * `id` is the permission key checked against `role_permissions` where
 * `permission_type = 'nav'` (see `SessionContext.hasNav`). Keep the ids exactly
 * as the prototype/seed spell them — in particular the tickets module is
 * `list`, not `tickets`.
 *
 * SHARED FILE: every module route registers here, once, in Task 12. Module
 * tasks must NOT add entries of their own — see the Wave 4 rules in
 * docs/superpowers/plans/2026-07-23-finnix-film-port-EXECUTION.md.
 */
export type NavItem = {
  /** `role_permissions.permission_key` for `permission_type = 'nav'`. */
  id: string;
  label: string;
  /** Font Awesome icon class, e.g. `fa-gauge-high`. */
  icon: string;
  href: string;
  /**
   * Shown to role `admin` only, and never offered in จัดการสิทธิ์. The admin role
   * passes every `hasNav` check already; leaving the item out of the grantable
   * list is what keeps it from ever being handed to anybody else.
   */
  adminOnly?: boolean;
};

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'แดชบอร์ด', icon: 'fa-gauge-high', href: '/dashboard' },
  { id: 'list', label: 'Book งาน', icon: 'fa-clipboard-list', href: '/tickets' },
  { id: 'customers', label: 'ทะเบียนลูกค้า', icon: 'fa-address-book', href: '/customers' },
  { id: 'wholesale', label: 'ขายส่ง', icon: 'fa-truck-fast', href: '/wholesale' },
  { id: 'stock', label: 'สต็อกสินค้า', icon: 'fa-boxes-stacked', href: '/stock' },
  { id: 'commission', label: 'ค่าคอมมิชชั่น', icon: 'fa-percent', href: '/commission' },
  // Just ค่าใช้จ่าย now. It was บัญชี/ค่าใช้จ่าย while it was the only place
  // money was handled; การจัดการเงิน/บัญชี below owns the accounts, the
  // transfers and the reconciliation, so this module is the expense ledger and
  // nothing else, and the two names should not both claim to be บัญชี.
  { id: 'accounting', label: 'ค่าใช้จ่าย', icon: 'fa-file-invoice-dollar', href: '/accounting' },
  /*
    การจัดการเงิน/บัญชี — the money register.

    Its own module rather than a panel inside ค่าใช้จ่าย, because it is a
    different job for different people: opening balances, moving money between
    accounts and reconciling against the bank are the bookkeeper’s work, and the
    shop asked for it to be shut to everyone else. A nav key is the only gate
    that does that — a panel would inherit whoever can see expenses.
  */
  { id: 'revenue', label: 'รายได้', icon: 'fa-sack-dollar', href: '/revenue' },
  { id: 'money', label: 'การจัดการเงิน/บัญชี', icon: 'fa-vault', href: '/money' },
  /*
    รายงานการเงิน (migration 0074) — the owners' financial reports. Its own key
    so it can be given without the money register, and the money register
    without it; แอดมิน and ผู้บริหาร by default.

    The key is still `dailyReport` although the module is now called
    รายงานการเงิน and lives at /finance-report (ร้านขอ 1 ธ.ค. 2569). Renaming it
    would mean a migration to re-seed role_permissions, and the shop setting the
    same two roles again by hand, to arrive at exactly what is already true.
  */
  {
    id: 'dailyReport',
    label: 'รายงานการเงิน',
    icon: 'fa-file-invoice',
    href: '/finance-report',
  },
  { id: 'permissions', label: 'จัดการสิทธิ์', icon: 'fa-user-shield', href: '/permissions' },
  /*
    ประวัติการใช้งาน (migration 0061) — แอดมินเท่านั้น, as the shop decided on
    19 ก.ย. 2569. It is the record of who changed what; a role that could be
    granted it could be granted the means to see who is watching.
  */
  {
    id: 'activity',
    label: 'ประวัติการใช้งาน',
    icon: 'fa-clock-rotate-left',
    href: '/activity',
    adminOnly: true,
  },
];

/**
 * Which nav entry a pathname belongs to.
 *
 * Replaces the prototype's `view==='new'||view==='detail' ? 'list' : view`
 * special case (finnix-film.html:4405): sub-routes such as `/tickets/new` or
 * `/tickets/<id>` keep their parent module highlighted. The longest matching
 * `href` wins, so a future nested module cannot be shadowed by a shorter one.
 */
export function resolveActiveNavId(
  items: readonly NavItem[],
  pathname: string,
): string | undefined {
  let best: NavItem | undefined;
  for (const item of items) {
    const matches = pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (matches && (!best || item.href.length > best.href.length)) best = item;
  }
  return best?.id;
}
