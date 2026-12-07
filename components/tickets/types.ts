// Client-side ticket shape used by the Tickets module UI. This mirrors the
// prototype's in-memory `t` object (reference/v0.4/finnix-film.html:239-269,
// BLANK_TICKET at :269) rather than any single database row — the server pages
// map the normalized DB rows (tickets / ticket_items / ticket_item_positions /
// ticket_payments) into this shape and the server actions map it back.

export type DiscountType = 'percent' | 'amount' | null;

/** รายได้ = this branch earned it · รับแทน = collected here, owed to Finnix. */
export type RevenueKind = 'รายได้' | 'รับแทน';

export type TicketPosition = { position: string; product: string; price: number | string };

export type TicketItem = {
  category: string;
  booked: string;
  bookedPrice: number | string;
  sold: string;
  soldPrice: number | string;
  discountType?: DiscountType;
  discountValue?: number | string;
  positions?: TicketPosition[];
  interested?: string;
  interestedPrice?: number | string;
  actualQtyMap?: Record<string, number | string>;
  /**
   * ในจำนวนที่ใช้จริง เป็นของงานแก้เท่าไหร่ (migration 0091).
   *
   * "ส่วนหนึ่งของ" ไม่ใช่ "เพิ่มจาก" — `actualQtyMap` ยังเป็นยอดรวมที่ตัดไป
   * ทั้งหมดเหมือนเดิม สต็อกจึงเดินตามตัวนั้นตัวเดียว ไม่มีการตัดซ้ำ
   */
  reworkQtyMap?: Record<string, number | string>;
  autoInsurance?: boolean;
  /**
   * รายได้สาขา หรือ รับแทน Finnix — ทีละรายการ (migration 0068).
   *
   * 0031 asked this of the whole ticket, on the grounds that a job was either
   * ours or held. One job sells several ชนิดสินค้า and only some of them may
   * belong to another branch (ร้านแจ้ง 25 ก.ย. 2569), so the answer belongs on
   * the line. Absent means รายได้, which is what every line was before.
   */
  revenueKind?: RevenueKind;
  /**
   * บาทของบรรทัดนี้ที่เป็นรายได้ Finnix ส่วนที่เหลือเป็นของสาขา (migration 0084).
   *
   * แทนที่ธง `revenueKind` ซึ่งตอบได้แค่ทั้งบรรทัดหรือไม่เอาเลย — ของจริงมี
   * กรณีที่ลำโพง 4,500 เป็นของ Finnix แค่ 1,500 ธงยังอยู่เพราะฐานข้อมูลคำนวณ
   * มันจากตัวเลขนี้ให้ และของเก่าที่ยังไม่มีตัวเลขก็อ่านจากธงได้
   */
  finnixAmount?: number | string;
  /**
   * เลขที่เอกสารใน PEAK ของรายการนี้ เมื่อเป็นรายได้ Finnix (migration 0073).
   *
   * Per line, not per job: Finnix issues its documents by ชนิดสินค้า, so a job
   * with two of their products has two numbers (ร้านเลือก 26 ก.ย. 2569).
   */
  finnixDocNo?: string;
  /**
   * วันที่รับงาน/ส่งงานของบรรทัดนี้ — ว่าง = ใช้วันของใบงาน (migration 0089).
   *
   * ของที่ลูกค้ากลับมาซื้อเพิ่มทีหลัง ถูกเพิ่มลงในใบงานใบเดิม แต่มันไม่ได้ส่ง
   * มอบวันเดียวกับงานแรก สองช่องนี้คือที่ที่ความจริงข้อนั้นอยู่ได้ โดยไม่ต้อง
   * แตกประวัติของรถคันเดียวออกเป็นหลายใบ
   *
   * ว่างคือคำตอบที่ถูกสำหรับงานที่ทำรอบเดียว ซึ่งเป็นงานส่วนใหญ่ — ไม่ใช่
   * ข้อมูลที่ขาด
   */
  receivedAt?: string;
  deliveredAt?: string;
};

export type TicketPayment = {
  type: string;
  method: string;
  amount: number | string;
  /**
   * วันที่รับเงินจริง — `YYYY-MM-DD`, the ticket's `paid_at`.
   *
   * ยอดขาย and สมุดบัญชีแหล่งเงิน both count money on this day, so it is the
   * day the money ARRIVED, not the day somebody typed the row in. It used to
   * have no field on the form at all and was filled in as "today" on every
   * save (migration 0060).
   */
  date?: string;
  /**
   * คีย์ประจำรายการ that survives a save — see `newPaymentUid`. Without it the
   * server cannot tell which stored row an incoming one is, and a save that
   * carried no date moved the money to today.
   */
  uid?: string;
  attachments?: string[];
};

export type TicketExtra = {
  checked?: boolean;
  // free-form per-extra detail (map link, slide legs, service count, …)
  [key: string]: unknown;
};

export type StatusHistoryEntry = { status: string; date: Date };

/** One numbered row of จุดพิเศษลูกค้าต้องการแก้ไข on the service sheet. */
export const SERVICE_VISIT = 'เซอร์วิส';
export const CLAIM_VISIT = 'เคลมประกัน';
export type ServiceVisitKind = typeof SERVICE_VISIT | typeof CLAIM_VISIT;

export type ServiceVisitPoint = {
  seq: number;
  position: string;
  detail: string;
  note: string;
};

/**
 * One visit the car actually made, recorded against the ticket that entitled it
 * (migration 0020).
 *
 * The ticket's `extras.Service` holds the ENTITLEMENT — how many visits were
 * sold and when the next one is due. This is the record of what happened: when
 * the car came in, who worked on it, what was checked and what was fixed.
 */
export type ServiceVisit = {
  /** Absent until saved. */
  id?: number;
  /**
   * เซอร์วิส = ครั้งที่ลูกค้าซื้อไว้ · เคลมประกัน = มาเคลมอย่างเดียว (migration 0067).
   *
   * A เคลมประกัน visit is a real visit — who, when, which panel — but it is not
   * one of the package's, so it does not count against ใช้ไป X / Y ครั้ง and is
   * numbered in its own sequence. Absent means เซอร์วิส, which is what every
   * visit recorded before 0067 was.
   */
  kind?: ServiceVisitKind;
  /** 1..N within the ticket AND the kind, issued by the database. */
  visitNo: number;
  plate: string;
  receivedAt: string;
  receivedTime: string;
  deliveredAt: string;
  deliveredTime: string;
  salesBy: string;
  qcBy: string;
  technicians: string[];
  /**
   * ชื่อสินค้าฟิล์มที่ใช้ — a snapshot, so an old sheet reprints the film that
   * was actually fitted. The SKU name already carries the thickness, so there is
   * nothing else to record.
   */
  filmProduct: string;
  /** null = nobody has said yet, which is not the same as "ไม่รอ". */
  customerWaits: boolean | null;
  overallOk: boolean | null;
  /** Part name -> result, keyed by the SERVICE_*_PARTS lists. */
  checks: Record<string, string>;
  notes: string;
  points: ServiceVisitPoint[];
  /**
   * เคลมประกันในการเซอร์วิสครั้งนี้ (migration 0059) — null when the visit did
   * not use the cover. Saved with the visit, in the same transaction.
   */
  claim?: VisitClaim | null;
};

/** What a visit claims from a policy; dates and technician are the visit’s own. */
export type VisitClaim = {
  id?: number;
  policyId: number;
  bigUsed: number;
  smallUsed: number;
  detail: string;
};

/**
 * แผนประกัน — the branch price list the counter picks from (migration 0023).
 *
 * Cover is two counts, not a sentence: "ครอบคลุม 2 ชิ้นใหญ่, 20 ชิ้นเล็ก" is
 * `bigPieces` and `smallPieces`, which is what lets the shop answer "เหลือกี่
 * ชิ้น" once claims start coming in. `terms` carries anything else the plan says.
 */
export type InsurancePlan = {
  id: number;
  /** null/undefined = ทุกสาขา. */
  shop?: string | null;
  name: string;
  price: number;
  bigPieces: number;
  smallPieces: number;
  months: number;
  terms: string;
  active: boolean;
};

/** การเคลมหนึ่งครั้ง — หักจำนวนชิ้นออกจากความคุ้มครอง. */
export type InsuranceClaim = {
  id?: number;
  claimedAt: string;
  bigUsed: number;
  smallUsed: number;
  detail: string;
  technician: string;
  /**
   * วันรับรถ/ส่งมอบรถ ของการเคลมครั้งนี้ (migration 0041).
   *
   * The claim’s OWN visit, not the job the warranty came from. Date and a
   * free-text time kept apart, the same shape `ServiceVisit` uses: the shop
   * often knows when a car arrived long before it knows when it goes back.
   */
  receivedAt?: string;
  receivedTime?: string;
  deliveredAt?: string;
  deliveredTime?: string;
  /**
   * The service visit the claim was made at (0059), and its ครั้งที่. Absent
   * on claims recorded before claims moved to the visit.
   */
  serviceVisitId?: number | null;
  visitNo?: number;
};

/**
 * กรมธรรม์ที่ขายแล้ว — one sale, with its own date and its own money.
 *
 * Never part of the ticket total, whenever it was sold: ประกัน can be bought
 * with the install or months later on a closed ticket, and one rule for both is
 * what keeps a finished job from having its numbers moved. Revenue is read from
 * `soldAt`.
 *
 * Every field is a SNAPSHOT of the plan at the moment of sale. Editing a plan
 * next year must not reach backwards into what a customer already bought.
 */
export type InsurancePolicy = {
  /** Absent until saved. */
  id?: number;
  ticketId?: string;
  plate: string;
  planName: string;
  price: number;
  bigPieces: number;
  smallPieces: number;
  terms: string;
  /** วันที่ขาย — the revenue date, not necessarily the ticket’s. */
  soldAt: string;
  startsAt: string;
  endsAt: string;
  notes: string;
  /**
   * การรับเงินค่าประกัน — ของกรมธรรม์เอง ไม่ใช่ของใบงาน (migration 0071).
   *
   * A job is often delivered, paid in full and locked before the customer
   * comes back for the cover, so the premium cannot be collected on the
   * ticket: the lock refuses new payments on it. It is received here instead,
   * on its own day, into its own แหล่งเงิน (ร้านแจ้ง 26 ก.ย. 2569).
   */
  paidAmount: number;
  paidAt: string;
  /** แหล่งเงินที่เงินเข้า — matched by name, like every other payment. */
  paidMethod: string;
  /**
   * หลักฐานการรับเงินค่าประกัน — storage path ไม่ใช่ชื่อไฟล์ (migration 0083).
   *
   * การรับเงินทุกทางในระบบแนบสลิปได้อยู่แล้ว ยกเว้นก้อนนี้ ซึ่งเป็นก้อนที่มัก
   * โอนเข้ามาทีหลังสุด — ตอนกระทบยอดจึงเป็นก้อนเดียวที่ต้องไปไล่หาสลิปจากแชท
   */
  paidAttachments: string[];
  claims: InsuranceClaim[];
};

/**
 * หนึ่งข้อความใน MEMO ของใบงาน (migration 0082).
 *
 * ทุก field มาจากฐานข้อมูล ไม่มีอันไหนที่หน้าจอตั้งเองได้นอกจาก `body` — ชื่อ
 * คนเขียนกับเวลาถูก trigger ประทับ เพราะคำถามที่ช่องนี้ตอบคือ "ใครพิมพ์ไว้"
 */
export type TicketMemo = {
  id: number;
  body: string;
  /** auth.users id ของคนเขียน — null คือเขียนจากฝั่งระบบ ใช้ดูว่าลบได้ไหม */
  authorId: string | null;
  /** ชื่อ ณ ตอนที่เขียน ไม่ใช่ชื่อปัจจุบัน */
  authorName: string;
  /** ISO timestamp */
  createdAt: string;
};

export type Ticket = {
  id: string;
  shop: string;
  customer: string;
  phone: string;
  plate: string;
  carType: string;
  brand: string;
  model: string;
  color: string;
  serviceType: string;
  status: string;
  bookingChannel: string;
  techByCategory: Record<string, string[]>;
  dropOffDateObj: Date;
  pickupDateObj: Date;
  extras: Record<string, TicketExtra>;
  items: TicketItem[];
  payments: TicketPayment[];
  notes?: string;
  /**
   * หมายเหตุแยกตามชนิดสินค้า — keyed by `TicketItem.category`.
   *
   * ใบงานติดตั้ง prints one page per category, so a single ticket-wide note put
   * the film instructions on the audio page and vice versa. This is the note
   * that belongs to one category's page; `notes` stays the ticket-wide one and
   * prints on every sheet.
   */
  notesByCategory?: Record<string, string>;
  /**
   * งานฟิล์มกันรอย — the ticked entries of the paper form's "Option / รายการแถม"
   * row (see WRAP_OPTIONS). Values, not flags, so an option the shop later
   * renames does not silently un-tick every old ticket.
   */
  wrapOptions?: string[];
  qcPhotos?: string[];
  /**
   * An album of QC photos hosted somewhere else — Google Drive and the like.
   *
   * A walk-around of one car runs to dozens of photos, which is a slow upload on
   * shop wifi and a lot of storage for something the shop already keeps in a
   * drive. This holds the album's URL instead; it counts as QC evidence exactly
   * like an upload does, and it is what gets shared with the customer when set.
   */
  qcAlbumUrl?: string;
  /**
   * MEMO — ข้อความภายในของใบงานนี้ เรียงเก่าไปใหม่เหมือนช่องแชท (migration 0082).
   *
   * แยกจาก `notes` โดยตั้งใจ: `notes` ถูกพิมพ์ลงใบงานทุกใบและใบเสนอราคา
   * ส่วนนี่เห็นเฉพาะในระบบ การรวมสองอย่างนี้เข้าด้วยกันจะทำให้บทสนทนาภายใน
   * หลุดไปอยู่ในมือลูกค้า
   */
  memos?: TicketMemo[];
  /** Visits recorded against this ticket, newest first. */
  serviceVisits?: ServiceVisit[];
  /**
   * How many visits this PLATE has had across every ticket. The entitlement is
   * per ticket, but "รถคันนี้เซอร์วิสไปกี่ครั้ง" is a question about the car.
   */
  serviceVisitsForPlate?: number;
  /** ประกันที่ขายจากใบงานนี้ ใหม่สุดก่อน (migration 0023). */
  insurancePolicies?: InsurancePolicy[];
  /**
   * ประกันทุกฉบับของทะเบียนนี้ ข้ามใบงาน — "รถคันนี้เคยทำประกันอะไรไว้บ้าง".
   * Each carries its own ticket id so the list can link back.
   */
  insuranceForPlate?: InsurancePolicy[];
  /**
   * ใบงานนี้เป็นรายได้ของสาขา หรือเงินที่รับแทน Finnix (migration 0031).
   *
   * 'รับแทน' means the customer paid here for a job that belongs to another
   * Finnix shop: the cash was collected, so it stays on the payments, but it
   * is not this branch’s takings and is kept out of every sales figure.
   * Absent counts as รายได้ — the ticket predates the choice.
   */
  revenueKind?: 'รายได้' | 'รับแทน';
  /**
   * บัญชีรับชำระ printed on the ใบเสนอราคา (migration 0062). Saved on its own
   * the moment it is picked — see `setTicketPayAccount` — not with the form.
   */
  payToAccountId?: number | null;
  /** `tickets.created_at` — when the ticket was first saved. Read-only. */
  createdAt?: string;
  createdBy?: string;
  /**
   * QC ผู้รับผิดชอบ — the one person who signed off the work on this ticket.
   *
   * Separate from `qcPhotos`, which is the evidence, and from the ช่าง who
   * did the fitting: QC is the check on their work, so the same name filling
   * both boxes is a fact worth being able to see. Printed on the ใบงานติดตั้ง
   * and carried onto the ใบเคลมประกัน and ใบเซอร์วิส, which both ask for it.
   */
  qcBy?: string;
  statusHistory?: StatusHistoryEntry[];
  installConfirmed?: boolean;
  installConfirmedAt?: string;
  /**
   * Closed record — ส่งมอบแล้ว and paid in full (migration 0017). Read-only in
   * the form; only a `list.unlock` holder can reopen it.
   */
  locked?: boolean;
};

// Row shapes the list receives (a projection of the ticket for the list view).
export type TicketListRow = {
  id: string;
  shop: string;
  customer: string;
  plate: string;
  /** ยี่ห้อ/รุ่น — shown beside the plate, because a plate alone is hard to picture. */
  brand?: string;
  model?: string;
  /** Searched, not shown: what a customer reads out when they ring about their car. */
  phone?: string;
  color?: string;
  carType?: string;
  bookingChannel?: string;
  serviceType?: string;
  status: string;
  // discountType is narrowed to the two non-null variants so the row is
  // structurally assignable to lib/domain's `TicketForTotals`.
  items: {
    category?: string;
    /** สินค้าที่ขาย / ที่จอง — searched, so a job can be found by what went on the car. */
    sold?: string;
    booked?: string;
    soldPrice: number;
    discountType?: 'percent' | 'amount';
    discountValue?: number;
    /**
     * สองค่านี้ไม่เกี่ยวกับเงิน — ป้าย "ยังไม่ตัดสต็อก" บนแถวอ่านจากมัน
     * (ร้านขอ 7 ธ.ค. 2569) คำถาม "ใบไหนลงมือแล้วแต่ของยังไม่ถูกตัด" ต้องตอบได้
     * โดยไม่ต้องเปิดทีละใบ เหมือนที่ `attachments` ทำให้ตอบเรื่องสลิปได้
     */
    positions?: { product: string }[];
    actualQtyMap?: Record<string, number | string>;
  }[];
  /**
   * ยอดที่รับแล้ว และไฟล์แนบของแต่ละแถว.
   *
   * `attachments` ไม่ได้ใช้คำนวณเงิน แต่รายการใบงานติดป้าย "ยังไม่แนบหลักฐาน"
   * จากมัน — คำถาม "ใบไหนยังขาดสลิป" ต้องตอบได้โดยไม่ต้องเปิดทีละใบ
   */
  payments: { amount: number; attachments?: string[] }[];
  dropOffDateObj?: Date | null;
  pickupDateObj?: Date | null;
  techByCategory?: Record<string, string[]>;
  /** Set only on rows from the bin (`loadDeletedTicketList`). */
  deletedAt?: Date | null;
  deletedByName?: string;
};

export type Shop = { id: string; name: string };

export type StockRow = {
  id: number;
  name: string;
  shortName: string;
  category: string;
  shop: string;
  qty: number;
  cost: number;
  sellPrice: number;
  serviceCount?: number;
};

export type CarModel = { model: string; brand: string; carType: string };
export type PriceMatrixRow = { carType: string; product: string; price: number };
/**
 * One cell of ตั้งราคาฟิล์ม/กันรอย.
 *
 * `shop` is '' for the ราคากลาง every branch falls back to, or a shop id for a
 * branch that charges its own price (migration 0029) — the same product does
 * sell for different money at different branches.
 */
export type FilmPriceRow = {
  category: string;
  product: string;
  position: string;
  carType: string;
  price: number;
  shop?: string;
};
export type RetailCustomer = { id: number; name: string; phone: string };
export type CorporateBuyer = { name: string; address: string; taxId: string };
export type ShopInfo = {
  /**
   * สาขานี้จดทะเบียนภาษีมูลค่าเพิ่ม (migration 0035).
   *
   * Only a registered branch may issue a ใบกำกับภาษี. Today that is
   * เชียงใหม่ alone, but it is data rather than a branch id in the code:
   * a shop that registers next year ticks a box in จัดการสิทธิ์.
   */
  vatRegistered?: boolean;
  companyName?: string;
  address?: string;
  phone?: string;
  taxId?: string;
  paymentChannels?: string[];
};

// The full bag of admin-managed option lists + lookups a TicketDetail needs.
// Every `*` list is a value list persisted in `option_lists`; the `set*`
// callbacks persist through the `updateOptionList` server action and update
// local state optimistically.
export type OptionListName =
  | 'booking_channels'
  | 'service_types'
  | 'car_types'
  | 'car_brands'
  | 'time_slots'
  | 'film_positions'
  | 'wrap_positions'
  | 'extra_options'
  | 'slide_types'
  | 'technicians'
  | 'product_categories'
  | 'service_items'
  | 'payment_methods';

// The serializable payload the create/update server actions accept. Dates are
// ISO strings; everything is plain JSON so it survives the Server Action POST.
export type TicketSavePayload = {
  id: string; // '' / 'JT-NEW-*' for a create; the real id for an update
  isNew: boolean;
  shop: string;
  customer: string;
  phone: string;
  plate: string;
  carType: string;
  brand: string;
  model: string;
  color: string;
  serviceType: string;
  status: string;
  bookingChannel: string;
  revenueKind: 'รายได้' | 'รับแทน';
  techByCategory: Record<string, string[]>;
  dropOffDate: string;
  pickupDate: string;
  extras: Record<string, unknown>;
  items: {
    category: string;
    booked: string;
    bookedPrice: number;
    sold: string;
    soldPrice: number;
    /** สินค้าที่สนใจ — the cheer-up baseline (`ticket_items.interested`). */
    interested: string;
    interestedPrice: number;
    discountType: DiscountType;
    discountValue: number | null;
    positions: { position: string; product: string; price: number }[];
    /**
     * Product -> quantity actually used. Persisted to `ticket_items.actual_qty`
     * and diffed against the stored value on save to drive automatic stock
     * movement (see lib/stock/movements.ts).
     */
    actualQty: Record<string, number>;
    /** ในจำนวนข้างบน เป็นของงานแก้เท่าไหร่ (migration 0091). */
    reworkQty: Record<string, number>;
    /** รายได้สาขา / รับแทน Finnix สำหรับรายการนี้ (migration 0068). */
    revenueKind: RevenueKind;
    /** เลขที่เอกสาร PEAK ของรายการนี้ (migration 0073). */
    finnixDocNo: string;
    /** วันของบรรทัดนี้ — ว่าง = ใช้วันของใบงาน (migration 0089). */
    receivedAt: string;
    deliveredAt: string;
  }[];
  payments: {
    type: string;
    method: string;
    amount: number;
    paidAt: string;
    /**
     * The row's own key (migration 0060). The server keeps a stored row's
     * `paid_at` when a save arrives without one, and this is how it knows
     * which stored row that is.
     */
    uid: string;
    /** Storage paths in the `ticket-attachments` bucket (migration 0018). */
    attachments: string[];
  }[];
};

export const BRAND_TH: Record<string, string> = {
  Toyota: 'โตโยต้า',
  Honda: 'ฮอนด้า',
  Mazda: 'มาสด้า',
  Isuzu: 'อีซูซุ',
  Ford: 'ฟอร์ด',
  Nissan: 'นิสสัน',
  Mitsubishi: 'มิตซูบิชิ',
  Suzuki: 'ซูซูกิ',
  MG: 'เอ็มจี',
  BMW: 'บีเอ็มดับเบิลยู',
  Mercedes: 'เมอร์เซเดส',
};
export const MODEL_TH: Record<string, string> = {
  Vios: 'วีออส',
  City: 'ซิตี้',
  Camry: 'แคมรี่',
  'D-Max': 'ดีแม็กซ์',
  Jazz: 'แจ๊ส',
  Yaris: 'ยาริส',
  Civic: 'ซีวิค',
  Altis: 'อัลติส',
  Ranger: 'เรนเจอร์',
  '2': 'ทู',
  Fortuner: 'ฟอร์จูนเนอร์',
  Revo: 'รีโว่',
  Almera: 'อัลเมร่า',
};
