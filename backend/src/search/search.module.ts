import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser } from '../common/decorators';
import { AuthUser, R, ref } from '../common/constants';

/** Top-bar search across stock, jobs and paper bills (results limited by role). */
@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  async search(q: string, me: AuthUser) {
    q = (q || '').trim();
    if (!q) return { items: [], jobs: [], transactions: [], people: [] };
    const jobId = q.match(/^j-?(\d+)$/i);
    const [items, jobs, transactions, people] = await Promise.all([
      this.prisma.item.findMany({ where: { OR: [{ code: { contains: q } }, { name: { contains: q } }] }, take: 8 }),
      this.prisma.job.findMany({
        where: {
          tailorId: me.role === 'TAILOR' ? me.id : undefined,
          OR: [{ customerName: { contains: q } }, { customerPhone: { contains: q } }, { garmentType: { contains: q } }, ...(jobId ? [{ id: Number(jobId[1]) - 1000 }] : [])],
        },
        take: 8,
      }),
      R.FRONT_DESK.includes(me.role)
        ? this.prisma.transaction.findMany({ where: { OR: [{ billNo: { contains: q } }, { description: { contains: q } }] }, take: 8, orderBy: { date: 'desc' } })
        : [],
      this.prisma.user.findMany({ where: { name: { contains: q } }, select: { id: true, name: true, role: true }, take: 5 }),
    ]);
    return {
      items,
      jobs: jobs.map((j) => ({ ...j, price: R.FRONT_DESK.includes(me.role) ? j.price : null, ref: ref.job(j.id) })),
      transactions: transactions.map((t) => ({ ...t, ref: ref.txn(t.id) })),
      people,
    };
  }
}

@Controller('search')
export class SearchController {
  constructor(private s: SearchService) {}
  @Get()
  search(@Query('q') q: string, @CurrentUser() me: AuthUser) {
    return this.s.search(q, me);
  }
}

@Module({ controllers: [SearchController], providers: [SearchService] })
export class SearchModule {}
