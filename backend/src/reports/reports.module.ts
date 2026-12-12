import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser, R, ref } from '../common/constants';
import { endOfDay, isOverdue, parseDate, round, startOfDay } from '../common/helpers';

const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);

/** Process 6.0 Generate Reports. No profit / net-earnings calculation in version 1. */
@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async daily(dateStr?: string) {
    const d = parseDate(dateStr);
    const txns = await this.prisma.transaction.findMany({
      where: { date: { gte: startOfDay(d), lte: endOfDay(d) } },
      include: { user: { select: { name: true } } },
      orderBy: { date: 'asc' },
    });
    const of = (t: string) => txns.filter((x) => x.type === t);
    const retail = of('RETAIL_SALE');
    const tailoring = of('TAILORING_INCOME');
    const advances = of('ADVANCE');
    const expenses = of('EXPENSE');
    const appliedAdvance = tailoring.reduce((s, t) => s + t.advanceApplied, 0);
    return {
      date: startOfDay(d),
      rows: [
        { category: 'Retail sales', entries: retail.length, amount: sum(retail), treatment: 'Earned income' },
        { category: 'Tailoring income', entries: tailoring.length, amount: sum(tailoring), treatment: appliedAdvance ? `Earned income (incl. Rs ${appliedAdvance} advance applied)` : 'Earned income' },
        { category: 'Total earned income', entries: retail.length + tailoring.length, amount: sum(retail) + sum(tailoring), treatment: 'Retail + tailoring only', total: true },
        { category: 'Customer advances', entries: advances.length, amount: sum(advances), treatment: 'Unearned - excluded from income' },
        { category: 'Business expenses', entries: expenses.length, amount: sum(expenses), treatment: 'Expense records - not subtracted here' },
      ],
      cashReceived: sum(retail) + sum(tailoring) - appliedAdvance + sum(advances),
      transactions: txns.map((t) => ({ ...t, ref: ref.txn(t.id) })),
    };
  }

  async stock() {
    const items = await this.prisma.item.findMany({ orderBy: [{ category: 'desc' }, { code: 'asc' }] });
    const custody = await this.prisma.custodyMaterial.findMany({ orderBy: { createdAt: 'desc' } });
    const ready = items.filter((i) => i.category === 'READYMADE');
    const fabric = items.filter((i) => i.category === 'FABRIC');
    return {
      readymadePieces: round(ready.reduce((s, i) => s + i.quantity, 0)),
      fabricMetres: round(fabric.reduce((s, i) => s + i.quantity, 0)),
      lowStockCount: items.filter((i) => i.quantity <= i.reorderLevel).length,
      items: items.map((i) => ({ ...i, low: i.quantity <= i.reorderLevel })),
      custody: custody.map((c) => ({ ...c, ref: ref.custody(c.id), remaining: round(c.received - c.used - c.returned) })),
      custodyMetres: round(custody.reduce((s, c) => s + c.received - c.used - c.returned, 0)),
    };
  }

  async employeeWork() {
    const users = await this.prisma.user.findMany({
      where: { active: true },
      include: {
        tailorJobs: { where: { status: { not: 'DELIVERED' } } },
        tasks: true,
        movements: { where: { createdAt: { gte: startOfDay(new Date(Date.now() - 30 * 864e5)) } } },
        transactions: { where: { date: { gte: startOfDay(new Date(Date.now() - 30 * 864e5)) } } },
      },
      orderBy: { id: 'asc' },
    });
    return users.map((u) => ({
      id: u.id, name: u.name, role: u.role,
      openJobs: u.tailorJobs.filter((j) => j.status !== 'COMPLETED').length,
      readyJobs: u.tailorJobs.filter((j) => j.status === 'COMPLETED').length,
      overdueJobs: u.tailorJobs.filter(isOverdue).length,
      openTasks: u.tasks.filter((t) => t.status !== 'DONE').length,
      doneTasks: u.tasks.filter((t) => t.status === 'DONE').length,
      movements30d: u.movements.length,
      bills30d: u.transactions.length,
    }));
  }

  /** Overview / dashboard. Financial figures only for roles that may see transactions. */
  async overview(me: AuthUser) {
    const today = new Date();
    const canMoney = R.FRONT_DESK.includes(me.role);
    const jobWhere = me.role === 'TAILOR' ? { tailorId: me.id } : {};

    const [items, custody, openJobs, movements, todayTxns, recentTxns, myTasks] = await Promise.all([
      this.prisma.item.findMany(),
      this.prisma.custodyMaterial.findMany(),
      this.prisma.job.findMany({
        where: { ...jobWhere, status: { not: 'DELIVERED' } },
        include: { tailor: { select: { name: true } } },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.stockMovement.findMany({
        include: { item: { select: { code: true, name: true, unit: true } }, user: { select: { name: true } } },
        orderBy: { createdAt: 'desc' }, take: 5,
      }),
      canMoney ? this.prisma.transaction.findMany({ where: { date: { gte: startOfDay(today), lte: endOfDay(today) } } }) : [],
      canMoney
        ? this.prisma.transaction.findMany({ include: { user: { select: { name: true } } }, orderBy: [{ date: 'desc' }, { id: 'desc' }], take: 6 })
        : [],
      this.prisma.task.findMany({ where: { assigneeId: me.id, status: { not: 'DONE' } }, orderBy: { dueDate: 'asc' } }),
    ]);

    const shopItems = items.filter((i) => i.category === 'READYMADE');
    const fabric = items.filter((i) => i.category === 'FABRIC');
    const low = items.filter((i) => i.quantity <= i.reorderLevel);
    const pending = openJobs.filter((j) => j.status !== 'COMPLETED');
    const overdue = openJobs.filter(isOverdue);
    const retailToday = todayTxns.filter((t) => t.type === 'RETAIL_SALE');
    const expensesToday = todayTxns.filter((t) => t.type === 'EXPENSE');
    const tomorrowEnd = endOfDay(new Date(today.getTime() + 864e5));

    const desk = [
      ...openJobs.filter((j) => j.status === 'COMPLETED').map((j) => ({ jobId: j.id, ref: ref.job(j.id), text: `${j.customerName} · ${j.garmentType} ready for collection`, kind: 'ready' })),
      ...overdue.map((j) => ({ jobId: j.id, ref: ref.job(j.id), text: `${j.customerName} · ${Math.ceil((startOfDay(today).getTime() - startOfDay(j.dueDate).getTime()) / 864e5)} day(s) overdue`, kind: 'overdue' })),
      ...pending.filter((j) => !isOverdue(j) && j.dueDate <= tomorrowEnd).map((j) => ({ jobId: j.id, ref: ref.job(j.id), text: `${j.customerName} · ${j.garmentType} due ${endOfDay(j.dueDate) <= endOfDay(today) ? 'today' : 'tomorrow'}`, kind: 'due' })),
    ];

    return {
      role: me.role,
      stats: {
        shopPieces: round(shopItems.reduce((s, i) => s + i.quantity, 0)),
        fabricMetres: round(fabric.reduce((s, i) => s + i.quantity, 0)),
        custodyMetres: round(custody.reduce((s, c) => s + c.received - c.used - c.returned, 0)),
        salesToday: canMoney ? sum(retailToday) : null,
        salesBills: retailToday.length,
        pendingJobs: pending.length,
        pendingBreakdown: {
          pending: pending.filter((j) => ['CREATED', 'ASSIGNED'].includes(j.status)).length,
          inProgress: pending.filter((j) => j.status === 'IN_PROGRESS').length,
          overdue: overdue.length,
        },
        expensesToday: canMoney ? sum(expensesToday) : null,
        expenseEntries: expensesToday.length,
      },
      lowStock: low.map((i) => ({ id: i.id, code: i.code, name: i.name, quantity: i.quantity, reorderLevel: i.reorderLevel, unit: i.unit, supplier: i.supplier })),
      overdue: overdue.map((j) => ({ id: j.id, ref: ref.job(j.id), customerName: j.customerName, dueDate: j.dueDate })),
      desk,
      jobs: pending.slice(0, 6).map((j) => ({ ...j, price: canMoney ? j.price : null, ref: ref.job(j.id), overdue: isOverdue(j) })),
      movements: movements.map((m) => ({ ...m, ref: ref.movement(m.id) })),
      transactions: recentTxns,
      myTasks: myTasks.map((t) => ({ ...t, ref: ref.task(t.id) })),
    };
  }

  /** Bell icon: things that need attention. */
  async alerts(me: AuthUser) {
    const items = await this.prisma.item.findMany();
    const jobs = await this.prisma.job.findMany({
      where: { status: { notIn: ['COMPLETED', 'DELIVERED'] }, tailorId: me.role === 'TAILOR' ? me.id : undefined },
    });
    const tasks = await this.prisma.task.findMany({ where: { assigneeId: me.id, status: { not: 'DONE' }, dueDate: { lte: endOfDay(new Date()) } } });
    const list = [
      ...items.filter((i) => i.quantity <= i.reorderLevel).map((i) => ({ kind: 'stock', text: `Low stock: ${i.code} ${i.name} (${i.quantity} ${i.unit} left)`, href: '/dashboard/inventory' })),
      ...jobs.filter(isOverdue).map((j) => ({ kind: 'job', text: `Overdue: ${ref.job(j.id)} ${j.customerName}`, href: `/dashboard/tailoring/${j.id}` })),
      ...tasks.map((t) => ({ kind: 'task', text: `Task due: ${t.title}`, href: '/dashboard/team' })),
    ];
    return { count: list.length, list };
  }
}

@Controller('reports')
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get('overview')
  overview(@CurrentUser() me: AuthUser) {
    return this.reports.overview(me);
  }

  @Get('alerts')
  alerts(@CurrentUser() me: AuthUser) {
    return this.reports.alerts(me);
  }

  @Roles(...R.MGMT)
  @Get('daily')
  daily(@Query('date') date?: string) {
    return this.reports.daily(date);
  }

  @Roles(...R.STOCK)
  @Get('stock')
  stock() {
    return this.reports.stock();
  }

  @Roles(...R.MGMT)
  @Get('employee-work')
  employeeWork() {
    return this.reports.employeeWork();
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
