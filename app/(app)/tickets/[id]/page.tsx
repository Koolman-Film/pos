import { notFound } from 'next/navigation';

import { TicketDetailClient } from '@/components/tickets/TicketDetailClient';
import { getSessionContext } from '@/lib/auth/session';
import { fmtThaiDate } from '@/lib/domain/format';
import { loadPayAccounts } from '@/lib/money/payAccounts';
import { createClient } from '@/lib/supabase/server';

import {
  addTicketMemo,
  deleteTicketMemo,
  deleteTicket,
  getTicketAttachmentUrl,
  deleteServiceVisit,
  saveCarModel,
  saveCorporateBuyer,
  saveServiceVisit,
  saveInsurancePolicy,
  deleteInsurancePolicy,
  recordTicketDocument,
  saveTicket,
  saveTicketExtras,
  saveTicketTech,
  saveTicketItemFinnixDocs,
  setTicketPayAccount,
  unlockTicket,
  updateOptionList,
} from '../actions';
import {
  loadDetailRegistries,
  loadInsurancePlans,
  loadShops,
  loadStatuses,
  loadTicket,
} from '../data';

export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSessionContext();

  const supabase = await createClient();

  /*
    การเบิกใช้ภายในที่ผูกกับใบงานนี้ (0093).

    อ่านที่นี่ ไม่ใช่ใน loadTicket เพราะมันไม่ใช่ส่วนหนึ่งของใบงาน — เป็นของที่
    ออกจากคลังไปเพื่องานนี้ และ RLS ของตาราง withdrawals กรองสาขาให้เองอยู่แล้ว
  */
  const { data: wdRows } = await supabase
    .from('withdrawals')
    .select('id, item, qty, type, status, withdrawn_by, withdrawn_at, reason')
    .eq('ticket_id', id)
    .order('withdrawn_at', { ascending: false })
    .order('id', { ascending: false });
  const withdrawals = (wdRows ?? []).map((w) => ({
    id: w.id,
    item: w.item,
    qty: Number(w.qty || 0),
    type: w.type,
    by: w.withdrawn_by,
    date: fmtThaiDate(w.withdrawn_at ? new Date(w.withdrawn_at) : null),
    status: w.status,
    reason: w.reason ?? '',
  }));
  const [ticket, shops, statuses, registries, payAccounts] = await Promise.all([
    loadTicket(id),
    loadShops(),
    loadStatuses(),
    loadDetailRegistries(),
    loadPayAccounts(supabase, session.accessibleShopIds),
  ]);
  // RLS already scopes which tickets are visible; a miss is a genuine 404.
  if (!ticket) notFound();

  // After the ticket, because the plans a branch may sell depend on its shop.
  const insurancePlans = await loadInsurancePlans(ticket.shop);

  return (
    <TicketDetailClient
      initialTicket={ticket}
      isNew={false}
      shops={shops}
      statuses={statuses}
      capabilities={{
        'list.createNew': session.canDo('list.createNew'),
        'list.printSheet': session.canDo('list.printSheet'),
        'options.manage': session.canDo('options.manage'),
        'list.delete': session.canDo('list.delete'),
        'list.unlock': session.canDo('list.unlock'),
      }}
      // ประวัติการแก้ไข — admin by ROLE, like the page it opens (0061). Not a
      // capability: those are what จัดการสิทธิ์ hands out, and this is not.
      canSeeHistory={session.roleId === 'admin'}
      // MEMO: ลบของคนอื่นได้เฉพาะแอดมิน — เงื่อนไขเดียวกับที่ RLS บังคับ (0082)
      canDeleteAnyMemo={session.roleId === 'admin'}
      currentUserId={session.userId}
      currentUserName={session.name}
      initialOptions={registries.options}
      initialStock={registries.stock}
      withdrawals={withdrawals}
      initialCarModels={registries.carModels}
      initialPriceMatrix={registries.priceMatrix}
      filmPriceMatrix={registries.filmPriceMatrix}
      initialRetailCustomers={registries.retailCustomers}
      initialCorporateBuyers={registries.corporateBuyers}
      shopInfo={registries.shopInfo}
      saveAction={saveTicket}
      optionAction={updateOptionList}
      deleteAction={deleteTicket}
      unlockAction={unlockTicket}
      attachmentUrlAction={getTicketAttachmentUrl}
      corporateBuyerAction={saveCorporateBuyer}
      carModelAction={saveCarModel}
      extrasAction={saveTicketExtras}
      techAction={saveTicketTech}
      finnixDocAction={saveTicketItemFinnixDocs}
      payAccounts={payAccounts}
      payAccountAction={setTicketPayAccount}
      serviceVisitAction={saveServiceVisit}
      serviceVisitDeleteAction={deleteServiceVisit}
      insurancePlans={insurancePlans}
      insuranceAction={saveInsurancePolicy}
      insuranceDeleteAction={deleteInsurancePolicy}
      documentAction={recordTicketDocument}
      memoAddAction={addTicketMemo}
      memoDeleteAction={deleteTicketMemo}
    />
  );
}
