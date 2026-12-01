'use client';

import type { StatusConfig } from '@/components/ui/Badge';

import type { PayAccount } from '@/lib/domain/payAccount';

import { TicketDetail, type SaveResult } from './TicketDetail';
import type {
  CarModel,
  CorporateBuyer,
  FilmPriceRow,
  InsurancePlan,
  OptionListName,
  PriceMatrixRow,
  RetailCustomer,
  Shop,
  ShopInfo,
  StockRow,
  Ticket,
  TicketSavePayload,
} from './types';

/**
 * Client boundary for the detail/new form. The page passes serializable data
 * plus the `saveAction`/`optionAction` server actions (which DO cross the RSC
 * boundary) and a plain `capabilities` map; this wrapper rebuilds `canDo`.
 */
export function TicketDetailClient({
  initialTicket,
  isNew,
  shops,
  accessibleShops,
  statuses,
  capabilities,
  canSeeHistory = false,
  currentUserId,
  currentUserName,
  initialOptions,
  initialStock,
  withdrawals,
  initialCarModels,
  initialPriceMatrix,
  filmPriceMatrix,
  initialRetailCustomers,
  initialCorporateBuyers,
  shopInfo,
  saveAction,
  optionAction,
  deleteAction,
  unlockAction,
  attachmentUrlAction,
  corporateBuyerAction,
  carModelAction,
  extrasAction,
  techAction,
  finnixDocAction,
  payAccounts = [],
  payAccountAction,
  serviceVisitAction,
  serviceVisitDeleteAction,
  canDeleteAnyMemo = false,
  memoAddAction,
  memoDeleteAction,
  insurancePlans,
  insuranceAction,
  insuranceDeleteAction,
  documentAction,
}: {
  initialTicket: Ticket;
  isNew: boolean;
  shops: Shop[];
  accessibleShops?: Shop[];
  statuses: StatusConfig[];
  capabilities: Record<string, boolean>;
  /** Role admin — the ประวัติการแก้ไข button (migration 0061). */
  canSeeHistory?: boolean;
  currentUserId: string;
  currentUserName: string;
  initialOptions: Record<OptionListName, string[]>;
  initialStock: StockRow[];
  /** การเบิกใช้ภายในที่ผูกกับใบงานนี้ — อ่านอย่างเดียว (0093). */
  withdrawals?: {
    id: number;
    item: string;
    qty: number;
    type: string;
    by: string;
    date: string;
    status: string;
    reason: string;
  }[];
  initialCarModels: CarModel[];
  initialPriceMatrix: PriceMatrixRow[];
  filmPriceMatrix: FilmPriceRow[];
  initialRetailCustomers: RetailCustomer[];
  initialCorporateBuyers: CorporateBuyer[];
  shopInfo: Record<string, ShopInfo>;
  saveAction: (payload: TicketSavePayload) => Promise<SaveResult>;
  optionAction: (
    listKey: OptionListName,
    values: string[],
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteAction?: (ticketId: string) => Promise<{ ok: boolean; error?: string }>;
  unlockAction?: (ticketId: string) => Promise<{ ok: boolean; error?: string }>;
  attachmentUrlAction?: (path: string) => Promise<{ url?: string; error?: string }>;
  corporateBuyerAction?: (input: {
    name: string;
    address: string;
    taxId: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  carModelAction?: (input: {
    model: string;
    brand: string;
    carType: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  extrasAction?: (input: {
    ticketId: string;
    extras: Record<string, unknown>;
  }) => Promise<{ ok: boolean; error?: string }>;
  techAction?: (input: {
    ticketId: string;
    shop: string;
    extras: Record<string, unknown>;
    techByCategory: Record<string, string[]>;
    actualQty: Record<string, number>[];
    /** ในจำนวนข้างบน เป็นของงานแก้เท่าไหร่ (migration 0091). */
    reworkQty?: Record<string, number>[];
  }) => Promise<SaveResult>;
  finnixDocAction?: (input: {
    ticketId: string;
    docNos: string[];
  }) => Promise<{ ok: boolean; error?: string }>;
  payAccounts?: PayAccount[];
  payAccountAction?: (input: {
    ticketId: string;
    accountId: number | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  serviceVisitAction?: (input: {
    id?: number;
    ticketId: string;
    visit: Record<string, unknown>;
    points: { seq: number; position: string; detail: string; note: string }[];
    claim?: { policyId: number; bigUsed: number; smallUsed: number; detail: string } | null;
  }) => Promise<{ ok: boolean; error?: string; id?: number }>;
  serviceVisitDeleteAction?: (id: number) => Promise<{ ok: boolean; error?: string }>;
  /**
   * ลบข้อความ MEMO ของคนอื่นได้ไหม — แอดมินโดยบทบาท ตรงกับกติกาใน RLS (0082).
   *
   * ไม่ใช่ `canSeeHistory` ที่บังเอิญเป็นค่าเดียวกันวันนี้: ปุ่มนี้กับสิทธิ์
   * เห็นประวัติการแก้ไข ไม่มีเหตุผลที่จะต้องเปลี่ยนไปด้วยกันตลอดไป
   */
  canDeleteAnyMemo?: boolean;
  /** MEMO — เขียนเพิ่มทีละข้อความ ไม่ผ่านปุ่มบันทึกใบงาน (migration 0082) */
  memoAddAction?: (input: {
    ticketId: string;
    body: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  memoDeleteAction?: (input: {
    id: number;
    ticketId: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  insurancePlans?: InsurancePlan[];
  insuranceAction?: (input: {
    id?: number;
    ticketId: string;
    policy: Record<string, unknown>;
    claims: Record<string, unknown>[];
  }) => Promise<{ ok: boolean; error?: string; id?: number }>;
  insuranceDeleteAction?: (id: number) => Promise<{ ok: boolean; error?: string }>;
  documentAction?: (input: {
    ticketId: string;
    docType: string;
    docNo: string;
    buyerName: string;
    buyerTaxId: string;
    buyerAddress: string;
    amount: number;
  }) => Promise<{ ok: boolean; error?: string }>;
}) {
  const canDo = (key: string) => !!capabilities[key];
  return (
    <TicketDetail
      initialTicket={initialTicket}
      isNew={isNew}
      shops={shops}
      accessibleShops={accessibleShops}
      statuses={statuses}
      canDo={canDo}
      canSeeHistory={canSeeHistory}
      currentUserId={currentUserId}
      currentUserName={currentUserName}
      initialOptions={initialOptions}
      initialStock={initialStock}
      withdrawals={withdrawals}
      initialCarModels={initialCarModels}
      initialPriceMatrix={initialPriceMatrix}
      filmPriceMatrix={filmPriceMatrix}
      initialRetailCustomers={initialRetailCustomers}
      initialCorporateBuyers={initialCorporateBuyers}
      shopInfo={shopInfo}
      saveAction={saveAction}
      optionAction={optionAction}
      deleteAction={deleteAction}
      unlockAction={unlockAction}
      attachmentUrlAction={attachmentUrlAction}
      corporateBuyerAction={corporateBuyerAction}
      carModelAction={carModelAction}
      extrasAction={extrasAction}
      techAction={techAction}
      finnixDocAction={finnixDocAction}
      payAccounts={payAccounts}
      payAccountAction={payAccountAction}
      serviceVisitAction={serviceVisitAction}
      serviceVisitDeleteAction={serviceVisitDeleteAction}
      canDeleteAnyMemo={canDeleteAnyMemo}
      memoAddAction={memoAddAction}
      memoDeleteAction={memoDeleteAction}
      insurancePlans={insurancePlans}
      insuranceAction={insuranceAction}
      insuranceDeleteAction={insuranceDeleteAction}
      documentAction={documentAction}
    />
  );
}
