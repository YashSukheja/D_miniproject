/**
 * Demo data for Nagar Boutique Management.
 * Mirrors the illustrative data in the project document (dates are relative to today).
 * Run: npm run db:setup (first time) or npm run reset-db (wipe and reseed).
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const DAY = 864e5;
const at = (daysFromToday: number, hour = 11, min = 0) => {
  const d = new Date(Date.now() + daysFromToday * DAY);
  d.setHours(hour, min, 0, 0);
  if (daysFromToday === 0 && d.getTime() > Date.now()) {
    // Seed run early in the day: squeeze "today" entries into the time already passed, keeping their order.
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return new Date(start.getTime() + ((hour * 60 + min) / (24 * 60)) * (Date.now() - start.getTime()));
  }
  return d;
};

async function move(itemId: number, change: number, reason: string, userId: number, when: Date, extra: { note?: string; reference?: string; jobId?: number } = {}) {
  const item = await prisma.item.findUniqueOrThrow({ where: { id: itemId } });
  const balanceAfter = Math.round((item.quantity + change) * 100) / 100;
  await prisma.item.update({ where: { id: itemId }, data: { quantity: balanceAfter } });
  await prisma.stockMovement.create({ data: { itemId, change, balanceAfter, reason, userId, createdAt: when, ...extra } });
}

async function main() {
  // wipe (children first)
  await prisma.jobEvent.deleteMany();
  await prisma.jobMaterial.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.transaction.updateMany({ data: { appliedToId: null } });
  await prisma.transaction.deleteMany();
  await prisma.custodyMaterial.deleteMany();
  await prisma.task.deleteMany();
  await prisma.job.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
  // restart ids so references match the README (SQLite only)
  await prisma.$executeRawUnsafe(`DELETE FROM sqlite_sequence`).catch(() => undefined);

  const hash = await bcrypt.hash('nagar123', 10);
  const mk = (name: string, email: string, role: string, phone: string) =>
    prisma.user.create({ data: { name, email, role, phone, passwordHash: hash } });
  const aarav = await mk('Aarav Shah', 'owner@nagar.test', 'OWNER', '98200 00001');
  const nisha = await mk('Nisha Shah', 'manager@nagar.test', 'MANAGER', '98200 00002');
  const pooja = await mk('Pooja Rao', 'employee@nagar.test', 'EMPLOYEE', '98200 00003');
  const ravi = await mk('Ravi Patel', 'inventory@nagar.test', 'INVENTORY', '98200 00004');
  const farah = await mk('Farah Khan', 'tailor@nagar.test', 'TAILOR', '98200 00005');

  // ---- Stock items (D2) with opening receipts (D3) ----
  const item = (code: string, name: string, category: string, unit: string, reorderLevel: number, price: number | null, garmentType: string | null, supplier: string) =>
    prisma.item.create({ data: { code, name, category, unit, reorderLevel, price, garmentType, supplier, quantity: 0 } });
  const sr01 = await item('SR-01', 'Banarasi silk saree', 'READYMADE', 'pieces', 3, 4800, 'Saree', 'Varanasi Weaves');
  const bl02 = await item('BL-02', 'Ivory blouse', 'READYMADE', 'pieces', 3, 2200, 'Blouse', 'Shree Garments');
  const su03 = await item('SU-03', 'Cotton suit', 'READYMADE', 'pieces', 2, 1800, 'Suit', 'Shree Garments');
  const sr04 = await item('SR-04', 'Handloom cotton saree', 'READYMADE', 'pieces', 3, 1500, 'Saree', 'Bengal Looms');
  const fb01 = await item('FB-01', 'Cotton lining', 'FABRIC', 'metres', 10, 120, null, 'City Fabrics');
  const fb02 = await item('FB-02', 'Silk fabric', 'FABRIC', 'metres', 5, 650, null, 'City Fabrics');

  const opening = at(-10, 10);
  await move(sr01.id, 18, 'RECEIPT', ravi.id, opening, { note: 'Opening stock' });
  await move(bl02.id, 3, 'RECEIPT', ravi.id, opening, { note: 'Opening stock' });
  await move(su03.id, 6, 'RECEIPT', ravi.id, opening, { note: 'Opening stock' });
  await move(sr04.id, 14, 'RECEIPT', ravi.id, opening, { note: 'Opening stock' });
  await move(fb01.id, 35, 'RECEIPT', ravi.id, opening, { note: 'Opening stock' });
  await move(fb02.id, 12, 'RECEIPT', ravi.id, opening, { note: 'Opening stock' });

  // ---- Tailoring jobs (D5) ----
  const job = async (data: { customerName: string; customerPhone: string; garmentType: string; isAlteration?: boolean; status: string; due: number; price: number; tailor?: boolean; measurements?: Record<string, string>; designNotes?: string; created: number; deliveredAt?: Date }) => {
    const j = await prisma.job.create({
      data: {
        customerName: data.customerName, customerPhone: data.customerPhone, garmentType: data.garmentType,
        isAlteration: data.isAlteration ?? false, status: data.status, dueDate: at(data.due, 18), price: data.price,
        tailorId: data.tailor === false ? null : farah.id, createdById: pooja.id, createdAt: at(data.created, 11),
        measurements: JSON.stringify(data.measurements ?? {}), designNotes: data.designNotes, deliveredAt: data.deliveredAt,
      },
    });
    const flow = ['CREATED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'DELIVERED'];
    const labels: Record<string, string> = { CREATED: 'Job created', ASSIGNED: 'Assigned to Farah Khan', IN_PROGRESS: 'Marked in progress', COMPLETED: 'Marked completed', DELIVERED: 'Marked delivered' };
    for (const [i, s] of flow.slice(0, flow.indexOf(data.status) + 1).entries()) {
      await prisma.jobEvent.create({ data: { jobId: j.id, status: s, note: labels[s], userId: s === 'IN_PROGRESS' || s === 'COMPLETED' ? farah.id : s === 'ASSIGNED' ? nisha.id : pooja.id, createdAt: at(data.created + i * 0.5, 12) } });
    }
    return j;
  };

  const blouse = { Bust: '34', Waist: '28', 'Shoulder': '14', 'Sleeve length': '10', 'Blouse length': '15', 'Armhole': '16' };
  const j1 = await job({ customerName: 'Tara Sen', customerPhone: '98111 11038', garmentType: 'Suit', isAlteration: true, status: 'DELIVERED', due: -2, price: 1500, created: -6, deliveredAt: at(-2, 17), designNotes: 'Take in waist by 1 inch, shorten sleeves.' });
  const j2 = await job({ customerName: 'Riya Nair', customerPhone: '98111 11039', garmentType: 'Designer blouse', status: 'COMPLETED', due: 0, price: 2500, created: -7, measurements: blouse, designNotes: 'Boat neck, back knot with tassels.' });
  const j3 = await job({ customerName: 'Kavya Shah', customerPhone: '98111 11040', garmentType: 'Blouse', isAlteration: true, status: 'ASSIGNED', due: -1, price: 400, created: -4, designNotes: 'Sleeve-length adjustment; customer garment held in custody. No shop fabric required.' });
  const j4 = await job({ customerName: 'Ananya Rao', customerPhone: '98111 11041', garmentType: 'Cotton suit', status: 'IN_PROGRESS', due: 1, price: 2200, created: -3, measurements: { Bust: '36', Waist: '30', Hip: '38', 'Kurta length': '42', 'Pant length': '38' }, designNotes: 'Straight kurta, lined.' });
  const j5 = await job({ customerName: 'Meera Iyer', customerPhone: '98111 11042', garmentType: 'Designer blouse', status: 'ASSIGNED', due: 3, price: 3000, created: 0, measurements: blouse, designNotes: 'Sweetheart neck with zari piping. Customer silk.' });

  // J4: shop-provided lining planned 3 m and issued 3 m (stock deducted once, at issue)
  await prisma.jobMaterial.create({ data: { jobId: j4.id, source: 'SHOP', itemId: fb01.id, planned: 3, issued: 3 } });
  await move(fb01.id, -3, 'ISSUE', ravi.id, at(0, 12, 15), { jobId: j4.id, reference: `J-${1000 + j4.id}`, note: `Issued to J-${1000 + j4.id}` });
  await prisma.jobEvent.create({ data: { jobId: j4.id, userId: ravi.id, note: 'Issued 3 metres of FB-01 from shop stock', createdAt: at(0, 12, 15) } });

  // J5: customer-provided silk in custody (D4) - never shop stock
  const cf = await prisma.custodyMaterial.create({
    data: { customerName: 'Meera Iyer', customerPhone: '98111 11042', description: 'Customer silk (maroon)', unit: 'metres', received: 6, jobId: j5.id, receivedById: pooja.id, createdAt: at(0, 10, 5) },
  });
  await prisma.jobMaterial.create({ data: { jobId: j5.id, source: 'CUSTOMER', custodyId: cf.id, planned: 1.5 } });
  await prisma.jobEvent.create({ data: { jobId: j5.id, userId: pooja.id, note: 'Customer material CF-01 planned: 1.5 metres (never from shop stock)', createdAt: at(0, 10, 6) } });

  // Riya's blouse used shop silk earlier
  await prisma.jobMaterial.create({ data: { jobId: j2.id, source: 'SHOP', itemId: fb02.id, planned: 1, issued: 1, consumed: 1 } });
  await move(fb02.id, -1, 'ISSUE', ravi.id, at(-6, 12), { jobId: j2.id, reference: `J-${1000 + j2.id}`, note: `Issued to J-${1000 + j2.id}` });
  await move(fb02.id, 1, 'RECEIPT', ravi.id, at(-5, 10), { reference: 'INV-5521', note: 'Supplier receipt' });

  // ---- Stock movements today ----
  await move(sr01.id, 6, 'RECEIPT', ravi.id, at(0, 10, 20), { reference: 'INV-5540', note: 'Supplier receipt' });

  // ---- Transactions (D6) ----
  const txn = (data: { type: string; billNo: string; description: string; amount: number; userId: number; date: Date; jobId?: number; itemId?: number; quantity?: number; advanceApplied?: number; paymentMode?: string }) =>
    prisma.transaction.create({ data: { paymentMode: 'CASH', ...data } });

  // earlier days (history)
  await txn({ type: 'RETAIL_SALE', billNo: 'B-214', description: 'Handloom cotton saree - paper bill', amount: 1500, userId: pooja.id, date: at(-2, 13) });
  await txn({ type: 'EXPENSE', billNo: 'EXP-079', description: 'Shop electricity bill', amount: 2600, userId: nisha.id, date: at(-1, 16) });
  await txn({ type: 'RETAIL_SALE', billNo: 'B-218', description: 'Cotton suit - paper bill', amount: 1800, userId: nisha.id, date: at(-1, 12), paymentMode: 'UPI' });

  // today (matches the doc's daily summary)
  await txn({ type: 'RETAIL_SALE', billNo: 'B-220', description: 'Silk saree - paper bill', amount: 4800, userId: nisha.id, date: at(0, 11, 5), paymentMode: 'UPI' });
  await txn({ type: 'RETAIL_SALE', billNo: 'B-221', description: 'Ivory blouse - paper bill', amount: 2200, userId: pooja.id, date: at(0, 11, 30), itemId: bl02.id, quantity: 1 });
  await move(bl02.id, -1, 'SALE', pooja.id, at(0, 11, 30), { reference: 'Bill B-221', note: 'Retail sale' });
  await txn({ type: 'TAILORING_INCOME', billNo: 'B-222', description: 'Suit - alteration - fully settled', amount: 1500, userId: nisha.id, date: at(0, 12), jobId: j1.id });
  await txn({ type: 'ADVANCE', billNo: 'ADV-041', description: 'Designer blouse - advance (unearned)', amount: 1000, userId: nisha.id, date: at(0, 10, 10), jobId: j5.id });
  await prisma.jobEvent.create({ data: { jobId: j5.id, userId: nisha.id, note: 'Advance of Rs 1000 received (unearned until settlement)', createdAt: at(0, 10, 10) } });
  await txn({ type: 'EXPENSE', billNo: 'EXP-081', description: 'Notions and thread', amount: 800, userId: ravi.id, date: at(0, 14) });
  await txn({ type: 'EXPENSE', billNo: 'EXP-082', description: 'Local delivery service', amount: 400, userId: pooja.id, date: at(0, 15) });

  // ---- Tasks (D7) ----
  const task = (assigneeId: number, assignedById: number, title: string, due: number, status = 'PENDING', notes?: string) =>
    prisma.task.create({ data: { assigneeId, assignedById, title, dueDate: at(due, 18), status, notes } });
  await task(ravi.id, nisha.id, 'Confirm BL-02 supplier availability', 0, 'PENDING', 'BL-02 - 2 pieces remaining. Reorder point: 3. Record the supplier response before adding a stock receipt.');
  await task(ravi.id, nisha.id, 'Count silk fabric rolls', -1, 'DONE');
  await task(pooja.id, nisha.id, 'Call Kavya Shah about overdue alteration', 0, 'IN_PROGRESS');
  await task(pooja.id, nisha.id, 'Collection call - Riya Nair blouse ready', 0);
  await task(nisha.id, aarav.id, 'Fitting follow-up - Ananya Rao', 1);
  await task(aarav.id, aarav.id, 'Monthly access review', 0);

  console.log('Seeded demo data. Log in with any of these (password: nagar123):');
  console.log('  owner@nagar.test, manager@nagar.test, employee@nagar.test, inventory@nagar.test, tailor@nagar.test');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
