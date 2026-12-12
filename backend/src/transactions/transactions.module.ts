import {
  BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Min } from 'class-validator';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser, R, ref } from '../common/constants';
import { moveStock } from '../common/stock';
import { endOfDay, parseDate, startOfDay } from '../common/helpers';

const MODES = ['CASH', 'UPI', 'CARD'];

class CreateTxnDto {
  @IsIn(['RETAIL_SALE', 'TAILORING_INCOME', 'ADVANCE', 'EXPENSE']) type: string;
  @IsOptional() @IsString() billNo?: string;
  @IsString() description: string;
  @IsInt() @IsPositive() amount: number;
  @IsOptional() @IsIn(MODES) paymentMode?: string;
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @IsInt() jobId?: number;
  /** RETAIL_SALE: optionally link the stock item sold, so stock is reduced with a SALE movement */
  @IsOptional() @IsInt() itemId?: number;
  @IsOptional() @IsNumber() @IsPositive() quantity?: number;
}

class SettleDto {
  @IsInt() jobId: number;
  @IsOptional() @IsString() billNo?: string;
  /** The full amount earned for the job (advance included). */
  @IsInt() @Min(0) totalAmount: number;
  @IsOptional() @IsIn(MODES) paymentMode?: string;
}

const include = {
  user: { select: { id: true, name: true } },
  job: { select: { id: true, customerName: true, garmentType: true } },
  appliedTo: { select: { id: true, billNo: true } },
  advances: { select: { id: true, billNo: true, amount: true } },
};

@Injectable()
export class TransactionsService {
  constructor(private prisma: PrismaService) {}

  async list(f: { from?: string; to?: string; type?: string; q?: string }) {
    const from = startOfDay(parseDate(f.from, new Date(Date.now() - 30 * 864e5)));
    const to = endOfDay(parseDate(f.to));
    const rows = await this.prisma.transaction.findMany({
      where: {
        date: { gte: from, lte: to },
        type: f.type || undefined,
        OR: f.q ? [{ billNo: { contains: f.q } }, { description: { contains: f.q } }] : undefined,
      },
      include,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
    });
    return rows.map((t) => this.decorate(t));
  }

  private decorate<T extends { id: number; jobId: number | null; type: string; appliedToId: number | null }>(t: T) {
    return {
      ...t,
      ref: ref.txn(t.id),
      jobRef: t.jobId ? ref.job(t.jobId) : null,
      // Advances stay unearned until they are applied at settlement.
      treatment:
        t.type === 'ADVANCE' ? (t.appliedToId ? 'Advance - applied at settlement' : 'Advance - unearned')
        : t.type === 'EXPENSE' ? 'Expense'
        : 'Earned income',
    };
  }

  async get(id: number) {
    const t = await this.prisma.transaction.findUnique({ where: { id }, include });
    if (!t) throw new NotFoundException('Transaction not found');
    return this.decorate(t);
  }

  async create(dto: CreateTxnDto, me: AuthUser) {
    if (dto.type === 'ADVANCE' && !dto.jobId) throw new BadRequestException('An advance must be linked to a tailoring job');
    if (dto.type === 'TAILORING_INCOME' && dto.jobId) {
      throw new BadRequestException('Use "Settle job" for tailoring income on a job, so advances are applied exactly once');
    }
    if (dto.jobId && !(await this.prisma.job.findUnique({ where: { id: dto.jobId } }))) throw new NotFoundException('Job not found');
    if (dto.itemId && dto.type !== 'RETAIL_SALE') throw new BadRequestException('Only retail sales can reduce stock');
    if (dto.itemId && !dto.quantity) throw new BadRequestException('Enter the quantity sold');

    return this.prisma.$transaction(async (tx) => {
      const t = await tx.transaction.create({
        data: {
          type: dto.type, billNo: dto.billNo, description: dto.description, amount: dto.amount,
          paymentMode: dto.paymentMode ?? 'CASH', date: dto.date ? new Date(dto.date) : new Date(),
          jobId: dto.jobId, itemId: dto.itemId, quantity: dto.quantity, userId: me.id,
        },
      });
      if (dto.itemId) {
        await moveStock(tx, {
          itemId: dto.itemId, change: -dto.quantity!, reason: 'SALE', userId: me.id,
          reference: dto.billNo ? `Bill ${dto.billNo}` : ref.txn(t.id), note: 'Retail sale',
        });
      }
      if (dto.type === 'ADVANCE') {
        await tx.jobEvent.create({ data: { jobId: dto.jobId!, userId: me.id, note: `Advance of Rs ${dto.amount} received (unearned)` } });
      }
      return t;
    });
  }

  /** Settle a job: apply every unapplied advance ONCE and record the earned tailoring income. */
  async settle(dto: SettleDto, me: AuthUser) {
    const job = await this.prisma.job.findUnique({ where: { id: dto.jobId }, include: { transactions: true } });
    if (!job) throw new NotFoundException('Job not found');
    if (job.transactions.some((t) => t.type === 'TAILORING_INCOME')) throw new BadRequestException('This job is already settled');
    const advances = job.transactions.filter((t) => t.type === 'ADVANCE' && !t.appliedToId);
    const applied = advances.reduce((s, a) => s + a.amount, 0);
    if (dto.totalAmount < applied) throw new BadRequestException(`Total cannot be less than the advance already received (Rs ${applied})`);

    const incomeId = await this.prisma.$transaction(async (tx) => {
      const income = await tx.transaction.create({
        data: {
          type: 'TAILORING_INCOME', billNo: dto.billNo, amount: dto.totalAmount, advanceApplied: applied,
          paymentMode: dto.paymentMode ?? 'CASH', jobId: job.id, userId: me.id,
          description: `${job.garmentType}${job.isAlteration ? ' - alteration' : ''} - ${applied ? `settled (advance Rs ${applied} applied)` : 'fully settled'}`,
        },
      });
      // updateMany with appliedToId: null guarantees an advance is applied only once.
      await tx.transaction.updateMany({ where: { id: { in: advances.map((a) => a.id) }, appliedToId: null }, data: { appliedToId: income.id } });
      await tx.jobEvent.create({
        data: { jobId: job.id, userId: me.id, note: `Settled: Rs ${dto.totalAmount} earned (Rs ${dto.totalAmount - applied} received now${applied ? `, Rs ${applied} advance applied` : ''})` },
      });
      return income.id;
    });
    return this.get(incomeId);
  }
}

@Controller('transactions')
export class TransactionsController {
  constructor(private txns: TransactionsService) {}

  @Roles(...R.FRONT_DESK)
  @Get()
  list(@Query('from') from?: string, @Query('to') to?: string, @Query('type') type?: string, @Query('q') q?: string) {
    return this.txns.list({ from, to, type, q });
  }

  @Roles(...R.FRONT_DESK)
  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.txns.get(id);
  }

  @Roles(...R.FRONT_DESK)
  @Post()
  create(@Body() dto: CreateTxnDto, @CurrentUser() me: AuthUser) {
    return this.txns.create(dto, me);
  }

  @Roles(...R.FRONT_DESK)
  @Post('settle')
  settle(@Body() dto: SettleDto, @CurrentUser() me: AuthUser) {
    return this.txns.settle(dto, me);
  }
}

@Module({ controllers: [TransactionsController], providers: [TransactionsService] })
export class TransactionsModule {}
