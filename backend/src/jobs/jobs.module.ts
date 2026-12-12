import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import {
  IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsPositive, IsString,
  Min, ValidateNested,
} from 'class-validator';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser, JOB_STATUSES, R, ref } from '../common/constants';
import { moveStock } from '../common/stock';
import { endOfDay, isOverdue, round, startOfDay } from '../common/helpers';

class MaterialPlanDto {
  @IsIn(['SHOP', 'CUSTOMER']) source: string;
  /** SHOP: the shop stock item to plan */
  @IsOptional() @IsInt() itemId?: number;
  /** CUSTOMER: an existing custody lot ... */
  @IsOptional() @IsInt() custodyId?: number;
  /** ... or a new lot received with this job */
  @IsOptional() @IsString() newCustodyDescription?: string;
  @IsOptional() @IsNumber() @IsPositive() newCustodyReceived?: number;
  @IsNumber() @IsPositive() planned: number;
}

class CreateJobDto {
  @IsString() customerName: string;
  @IsOptional() @IsString() customerPhone?: string;
  @IsString() garmentType: string;
  @IsOptional() @IsBoolean() isAlteration?: boolean;
  @IsOptional() @IsObject() measurements?: Record<string, string>;
  @IsOptional() @IsString() designNotes?: string;
  @IsDateString() dueDate: string;
  @IsOptional() @IsInt() @Min(0) price?: number;
  @IsOptional() @IsInt() tailorId?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => MaterialPlanDto) materials?: MaterialPlanDto[];
  /** Optional advance taken at booking - recorded as UNEARNED */
  @IsOptional() @IsInt() @Min(0) advanceAmount?: number;
  @IsOptional() @IsString() advanceBillNo?: string;
}

class UpdateJobDto {
  @IsOptional() @IsString() customerName?: string;
  @IsOptional() @IsString() customerPhone?: string;
  @IsOptional() @IsString() garmentType?: string;
  @IsOptional() @IsBoolean() isAlteration?: boolean;
  @IsOptional() @IsObject() measurements?: Record<string, string>;
  @IsOptional() @IsString() designNotes?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsInt() @Min(0) price?: number;
}

class AssignDto {
  @IsInt() tailorId: number;
}
class StatusDto {
  @IsIn(JOB_STATUSES) status: string;
  @IsOptional() @IsString() note?: string;
}
class QtyDto {
  @IsNumber() @IsPositive() quantity: number;
}
class PlannedDto {
  @IsNumber() @Min(0) planned: number;
}
class NoteDto {
  @IsString() note: string;
}

const listInclude = { tailor: { select: { id: true, name: true } } };

const FLOW = ['CREATED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'DELIVERED'];

@Injectable()
export class JobsService {
  constructor(private prisma: PrismaService) {}

  private decorate<T extends { id: number; dueDate: Date; status: string }>(job: T) {
    return { ...job, ref: ref.job(job.id), overdue: isOverdue(job) };
  }

  private async getJob(id: number) {
    const job = await this.prisma.job.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  /** Tailors can only touch jobs assigned to them. */
  private checkTailorOwns(job: { tailorId: number | null }, me: AuthUser) {
    if (me.role === 'TAILOR' && job.tailorId !== me.id) throw new ForbiddenException('This job is not assigned to you');
  }

  /** Prices, advances and settlements are only sent to front-desk roles. */
  private canSeeMoney(me: AuthUser) {
    return R.FRONT_DESK.includes(me.role);
  }

  private event(tx: Prisma.TransactionClient, jobId: number, userId: number, note: string, status?: string) {
    return tx.jobEvent.create({ data: { jobId, userId, note, status } });
  }

  async list(me: AuthUser, f: { q?: string; status?: string; tailorId?: number; due?: string; alteration?: string }) {
    const now = new Date();
    let dueDate: Prisma.DateTimeFilter | undefined;
    if (f.due === 'today') dueDate = { gte: startOfDay(now), lte: endOfDay(now) };
    if (f.due === 'week') dueDate = { lte: endOfDay(new Date(now.getTime() + 7 * 864e5)) };
    if (f.due === 'overdue') dueDate = { lt: startOfDay(now) };

    const idMatch = f.q?.match(/^j-?(\d+)$/i);
    const jobs = await this.prisma.job.findMany({
      where: {
        tailorId: me.role === 'TAILOR' ? me.id : f.tailorId,
        status: f.status === 'OPEN' ? { notIn: ['COMPLETED', 'DELIVERED'] } : f.status === 'PENDING' ? { in: ['CREATED', 'ASSIGNED'] } : f.status || (f.due === 'overdue' ? { notIn: ['COMPLETED', 'DELIVERED'] } : undefined),
        isAlteration: f.alteration === 'true' ? true : f.alteration === 'false' ? false : undefined,
        dueDate,
        OR: f.q
          ? [
              { customerName: { contains: f.q } },
              { customerPhone: { contains: f.q } },
              { garmentType: { contains: f.q } },
              ...(idMatch ? [{ id: Number(idMatch[1]) - 1000 }] : []),
            ]
          : undefined,
      },
      include: listInclude,
      orderBy: [{ dueDate: 'asc' }],
    });
    return jobs.map((j) => ({ ...this.decorate(j), price: this.canSeeMoney(me) ? j.price : null }));
  }

  async summary(me: AuthUser) {
    const jobs = await this.prisma.job.findMany({ where: { tailorId: me.role === 'TAILOR' ? me.id : undefined } });
    const by = (s: string[]) => jobs.filter((j) => s.includes(j.status));
    return {
      all: jobs.length,
      pending: by(['CREATED', 'ASSIGNED']).length,
      inProgress: by(['IN_PROGRESS']).length,
      completed: by(['COMPLETED']).length,
      delivered: by(['DELIVERED']).length,
      overdue: jobs.filter(isOverdue).length,
      alterations: jobs.filter((j) => j.isAlteration).length,
    };
  }

  async detail(id: number, me: AuthUser) {
    const job = await this.prisma.job.findUnique({
      where: { id },
      include: {
        tailor: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { id: true, name: true } },
        materials: { include: { item: true, custody: true } },
        events: { include: { user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
        movements: { include: { item: { select: { code: true, unit: true } }, user: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
        transactions: { orderBy: { date: 'asc' } },
      },
    });
    if (!job) throw new NotFoundException('Job not found');
    this.checkTailorOwns(job, me);
    const money = this.canSeeMoney(me);
    const advances = job.transactions.filter((t) => t.type === 'ADVANCE');
    const settlements = job.transactions.filter((t) => t.type === 'TAILORING_INCOME');
    return {
      ...this.decorate(job),
      price: money ? job.price : null,
      transactions: money ? job.transactions : [],
      events: money ? job.events : job.events.filter((e) => !/^(Advance of|Settled:)/.test(e.note)),
      measurements: JSON.parse(job.measurements || '{}'),
      materials: job.materials.map((m) => ({
        ...m,
        custodyRemaining: m.custody ? round(m.custody.received - m.custody.used - m.custody.returned) : null,
        custodyRef: m.custody ? ref.custody(m.custody.id) : null,
      })),
      payment: !money ? null : {
        price: job.price,
        unappliedAdvance: advances.filter((a) => !a.appliedToId).reduce((s, a) => s + a.amount, 0),
        settled: settlements.length > 0,
        earned: settlements.reduce((s, t) => s + t.amount, 0),
      },
    };
  }

  async create(dto: CreateJobDto, me: AuthUser) {
    if (dto.tailorId) await this.ensureTailor(dto.tailorId);
    return this.prisma.$transaction(async (tx) => {
      const job = await tx.job.create({
        data: {
          customerName: dto.customerName, customerPhone: dto.customerPhone, garmentType: dto.garmentType,
          isAlteration: dto.isAlteration ?? false, measurements: JSON.stringify(dto.measurements ?? {}),
          designNotes: dto.designNotes, dueDate: new Date(dto.dueDate), price: dto.price ?? 0,
          tailorId: dto.tailorId, status: dto.tailorId ? 'ASSIGNED' : 'CREATED', createdById: me.id,
        },
      });
      await this.event(tx, job.id, me.id, 'Job created', 'CREATED');
      if (dto.tailorId) await this.event(tx, job.id, me.id, 'Assigned to tailor', 'ASSIGNED');
      for (const m of dto.materials ?? []) await this.planMaterial(tx, job.id, m, me);
      if (dto.advanceAmount) {
        await tx.transaction.create({
          data: {
            type: 'ADVANCE', amount: dto.advanceAmount, billNo: dto.advanceBillNo, jobId: job.id, userId: me.id,
            description: `${dto.garmentType} - advance (unearned)`,
          },
        });
        await this.event(tx, job.id, me.id, `Advance of Rs ${dto.advanceAmount} received (unearned until settlement)`);
      }
      return this.decorate(job);
    });
  }

  /** Planning only records intent. It NEVER changes shop stock. */
  private async planMaterial(tx: Prisma.TransactionClient, jobId: number, m: MaterialPlanDto, me: AuthUser) {
    if (m.source === 'SHOP') {
      if (!m.itemId) throw new BadRequestException('Choose a shop stock item');
      const item = await tx.item.findUnique({ where: { id: m.itemId } });
      if (!item) throw new NotFoundException('Stock item not found');
      await tx.jobMaterial.create({ data: { jobId, source: 'SHOP', itemId: item.id, planned: m.planned } });
      await this.event(tx, jobId, me.id, `Planned ${m.planned} ${item.unit} of ${item.code} (shop stock not deducted)`);
      return;
    }
    let custodyId = m.custodyId;
    if (!custodyId) {
      if (!m.newCustodyDescription || !m.newCustodyReceived) throw new BadRequestException('Describe the customer fabric received and its quantity');
      const job = await tx.job.findUnique({ where: { id: jobId } });
      const c = await tx.custodyMaterial.create({
        data: {
          customerName: job!.customerName, customerPhone: job!.customerPhone, description: m.newCustodyDescription,
          received: m.newCustodyReceived, jobId, receivedById: me.id,
        },
      });
      custodyId = c.id;
    }
    const custody = await tx.custodyMaterial.findUnique({ where: { id: custodyId } });
    if (!custody) throw new NotFoundException('Custody record not found');
    if (custody.jobId && custody.jobId !== jobId) {
      throw new BadRequestException('This customer material belongs to another job and cannot be used here');
    }
    if (!custody.jobId) await tx.custodyMaterial.update({ where: { id: custody.id }, data: { jobId } });
    await tx.jobMaterial.create({ data: { jobId, source: 'CUSTOMER', custodyId: custody.id, planned: m.planned } });
    await this.event(tx, jobId, me.id, `Customer material ${ref.custody(custody.id)} planned: ${m.planned} ${custody.unit} (never from shop stock)`);
  }

  async addMaterial(jobId: number, dto: MaterialPlanDto, me: AuthUser) {
    const job = await this.getJob(jobId);
    if (job.status === 'DELIVERED') throw new BadRequestException('Job already delivered');
    await this.prisma.$transaction((tx) => this.planMaterial(tx, jobId, dto, me));
    return this.detail(jobId, me);
  }

  async updatePlanned(jobId: number, mid: number, dto: PlannedDto, me: AuthUser) {
    const m = await this.material(jobId, mid);
    const floor = m.source === 'SHOP' ? m.issued - m.returned : m.consumed;
    if (dto.planned < floor) throw new BadRequestException(`Planned cannot be less than ${floor} already issued/used`);
    await this.prisma.jobMaterial.update({ where: { id: mid }, data: { planned: dto.planned } });
    return this.detail(jobId, me);
  }

  private async material(jobId: number, mid: number) {
    const m = await this.prisma.jobMaterial.findUnique({ where: { id: mid }, include: { item: true, custody: true } });
    if (!m || m.jobId !== jobId) throw new NotFoundException('Material line not found on this job');
    return m;
  }

  /** Issue shop material to the job: the ONE moment shop stock is deducted. */
  async issue(jobId: number, mid: number, dto: QtyDto, me: AuthUser) {
    const m = await this.material(jobId, mid);
    if (m.source !== 'SHOP') throw new BadRequestException('Customer material is never issued from shop stock');
    const outstanding = round(m.planned - (m.issued - m.returned));
    if (dto.quantity > outstanding) {
      throw new BadRequestException(`Only ${outstanding} ${m.item!.unit} left to issue against the plan. Increase the planned quantity first.`);
    }
    await this.prisma.$transaction(async (tx) => {
      await moveStock(tx, {
        itemId: m.itemId!, change: -dto.quantity, reason: 'ISSUE', userId: me.id, jobId, reference: ref.job(jobId),
        note: `Issued to ${ref.job(jobId)}`,
      });
      await tx.jobMaterial.update({ where: { id: mid }, data: { issued: round(m.issued + dto.quantity) } });
      await this.event(tx, jobId, me.id, `Issued ${dto.quantity} ${m.item!.unit} of ${m.item!.code} from shop stock`);
    });
    return this.detail(jobId, me);
  }

  /** Record use. For shop material this uses ISSUED quantity and never deducts stock again. */
  async consume(jobId: number, mid: number, dto: QtyDto, me: AuthUser) {
    const job = await this.getJob(jobId);
    this.checkTailorOwns(job, me);
    const m = await this.material(jobId, mid);
    await this.prisma.$transaction(async (tx) => {
      if (m.source === 'SHOP') {
        const available = round(m.issued - m.returned - m.consumed);
        if (dto.quantity > available) throw new BadRequestException(`Only ${available} ${m.item!.unit} issued and unused. Issue material before consuming it.`);
        await tx.jobMaterial.update({ where: { id: mid }, data: { consumed: round(m.consumed + dto.quantity) } });
        await this.event(tx, jobId, me.id, `Consumed ${dto.quantity} ${m.item!.unit} of issued ${m.item!.code} (no further stock change)`);
      } else {
        const c = m.custody!;
        const remaining = round(c.received - c.used - c.returned);
        if (dto.quantity > remaining) throw new BadRequestException(`Only ${remaining} ${c.unit} of customer material remaining`);
        await tx.custodyMaterial.update({ where: { id: c.id }, data: { used: round(c.used + dto.quantity) } });
        await tx.jobMaterial.update({ where: { id: mid }, data: { consumed: round(m.consumed + dto.quantity) } });
        await this.event(tx, jobId, me.id, `Used ${dto.quantity} ${c.unit} of customer material ${ref.custody(c.id)}`);
      }
    });
    return this.detail(jobId, me);
  }

  /** Return issued-but-unused shop material to stock. */
  async returnToStock(jobId: number, mid: number, dto: QtyDto, me: AuthUser) {
    const m = await this.material(jobId, mid);
    if (m.source !== 'SHOP') throw new BadRequestException('Return customer material from the custody screen');
    const unused = round(m.issued - m.returned - m.consumed);
    if (dto.quantity > unused) throw new BadRequestException(`Only ${unused} ${m.item!.unit} issued and unused`);
    await this.prisma.$transaction(async (tx) => {
      await moveStock(tx, {
        itemId: m.itemId!, change: dto.quantity, reason: 'RETURN', userId: me.id, jobId, reference: ref.job(jobId),
        note: `Unused material returned from ${ref.job(jobId)}`,
      });
      await tx.jobMaterial.update({ where: { id: mid }, data: { returned: round(m.returned + dto.quantity) } });
      await this.event(tx, jobId, me.id, `Returned ${dto.quantity} ${m.item!.unit} of ${m.item!.code} to shop stock`);
    });
    return this.detail(jobId, me);
  }

  async update(id: number, dto: UpdateJobDto, me: AuthUser) {
    const job = await this.getJob(id);
    this.checkTailorOwns(job, me);
    if (me.role === 'TAILOR') {
      // Tailors may only update measurements and design notes.
      dto = { measurements: dto.measurements, designNotes: dto.designNotes };
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.job.update({
        where: { id },
        data: {
          ...dto,
          measurements: dto.measurements ? JSON.stringify(dto.measurements) : undefined,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        },
      });
      await this.event(tx, id, me.id, `Details updated (${Object.keys(dto).filter((k) => (dto as any)[k] !== undefined).join(', ')})`);
    });
    return this.detail(id, me);
  }

  private async ensureTailor(tailorId: number) {
    const t = await this.prisma.user.findUnique({ where: { id: tailorId } });
    if (!t || !t.active || t.role !== 'TAILOR') throw new BadRequestException('Choose an active tailor');
    return t;
  }

  async assign(id: number, dto: AssignDto, me: AuthUser) {
    const job = await this.getJob(id);
    if (['COMPLETED', 'DELIVERED'].includes(job.status)) throw new BadRequestException('Job is already completed');
    const t = await this.ensureTailor(dto.tailorId);
    await this.prisma.$transaction(async (tx) => {
      await tx.job.update({ where: { id }, data: { tailorId: t.id, status: job.status === 'CREATED' ? 'ASSIGNED' : job.status } });
      await this.event(tx, id, me.id, `Assigned to ${t.name}`, job.status === 'CREATED' ? 'ASSIGNED' : undefined);
    });
    return this.detail(id, me);
  }

  /** Workflow: Created -> Assigned -> In progress -> Completed -> Delivered (one step at a time). */
  async setStatus(id: number, dto: StatusDto, me: AuthUser) {
    const job = await this.getJob(id);
    this.checkTailorOwns(job, me);
    const from = FLOW.indexOf(job.status);
    const to = FLOW.indexOf(dto.status);
    const isMgmt = R.MGMT.includes(me.role);
    if (to === from) throw new BadRequestException('Job is already in that stage');
    if (to > from + 1) throw new BadRequestException(`Next stage is ${FLOW[from + 1]}; stages cannot be skipped`);
    if (to < from && !isMgmt) throw new ForbiddenException('Only a manager or owner can move a job back a stage');
    if (dto.status === 'ASSIGNED' && !job.tailorId) throw new BadRequestException('Assign a tailor first');
    if (me.role === 'TAILOR' && !['IN_PROGRESS', 'COMPLETED'].includes(dto.status)) {
      throw new ForbiddenException('Tailors can mark jobs in progress or completed');
    }
    if (dto.status === 'DELIVERED' && !R.FRONT_DESK.includes(me.role)) {
      throw new ForbiddenException('Delivery is recorded at the front desk');
    }
    const label = dto.status.replace('_', ' ').toLowerCase();
    await this.prisma.$transaction(async (tx) => {
      await tx.job.update({
        where: { id },
        data: { status: dto.status, deliveredAt: dto.status === 'DELIVERED' ? new Date() : to < from ? null : undefined },
      });
      await this.event(tx, id, me.id, `Marked ${label}${dto.note ? ' - ' + dto.note : ''}`, dto.status);
    });
    return this.detail(id, me);
  }

  async addNote(id: number, dto: NoteDto, me: AuthUser) {
    const job = await this.getJob(id);
    this.checkTailorOwns(job, me);
    await this.prisma.jobEvent.create({ data: { jobId: id, userId: me.id, note: dto.note } });
    return this.detail(id, me);
  }

  async setImage(id: number, file: Express.Multer.File | undefined, me: AuthUser) {
    if (!file) throw new BadRequestException('Choose an image file');
    const job = await this.getJob(id);
    this.checkTailorOwns(job, me);
    await this.prisma.job.update({ where: { id }, data: { designImageUrl: `/uploads/${file.filename}` } });
    await this.prisma.jobEvent.create({ data: { jobId: id, userId: me.id, note: 'Design reference image attached' } });
    return this.detail(id, me);
  }
}

const imageUpload = FileInterceptor('image', {
  storage: diskStorage({
    destination: join(process.cwd(), 'uploads'),
    filename: (_req, file, cb) => cb(null, `design-${Date.now()}${extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype)),
});

@Controller('jobs')
export class JobsController {
  constructor(private jobs: JobsService) {}

  @Get()
  list(
    @CurrentUser() me: AuthUser,
    @Query('q') q?: string, @Query('status') status?: string, @Query('tailorId') tailorId?: string,
    @Query('due') due?: string, @Query('alteration') alteration?: string,
  ) {
    return this.jobs.list(me, { q, status, due, alteration, tailorId: tailorId ? Number(tailorId) : undefined });
  }

  @Get('summary')
  summary(@CurrentUser() me: AuthUser) {
    return this.jobs.summary(me);
  }

  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() me: AuthUser) {
    return this.jobs.detail(id, me);
  }

  @Roles(...R.FRONT_DESK)
  @Post()
  create(@Body() dto: CreateJobDto, @CurrentUser() me: AuthUser) {
    return this.jobs.create(dto, me);
  }

  @Roles(...R.FRONT_DESK, 'TAILOR')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateJobDto, @CurrentUser() me: AuthUser) {
    return this.jobs.update(id, dto, me);
  }

  @Roles(...R.MGMT)
  @Post(':id/assign')
  assign(@Param('id', ParseIntPipe) id: number, @Body() dto: AssignDto, @CurrentUser() me: AuthUser) {
    return this.jobs.assign(id, dto, me);
  }

  @Roles(...R.FRONT_DESK, 'TAILOR')
  @Post(':id/status')
  status(@Param('id', ParseIntPipe) id: number, @Body() dto: StatusDto, @CurrentUser() me: AuthUser) {
    return this.jobs.setStatus(id, dto, me);
  }

  @Post(':id/notes')
  note(@Param('id', ParseIntPipe) id: number, @Body() dto: NoteDto, @CurrentUser() me: AuthUser) {
    return this.jobs.addNote(id, dto, me);
  }

  @Roles(...R.FRONT_DESK, 'INVENTORY')
  @Post(':id/materials')
  addMaterial(@Param('id', ParseIntPipe) id: number, @Body() dto: MaterialPlanDto, @CurrentUser() me: AuthUser) {
    return this.jobs.addMaterial(id, dto, me);
  }

  @Roles(...R.FRONT_DESK, 'INVENTORY')
  @Patch(':id/materials/:mid')
  planned(@Param('id', ParseIntPipe) id: number, @Param('mid', ParseIntPipe) mid: number, @Body() dto: PlannedDto, @CurrentUser() me: AuthUser) {
    return this.jobs.updatePlanned(id, mid, dto, me);
  }

  @Roles(...R.STOCK)
  @Post(':id/materials/:mid/issue')
  issue(@Param('id', ParseIntPipe) id: number, @Param('mid', ParseIntPipe) mid: number, @Body() dto: QtyDto, @CurrentUser() me: AuthUser) {
    return this.jobs.issue(id, mid, dto, me);
  }

  @Roles(...R.STOCK, 'TAILOR')
  @Post(':id/materials/:mid/consume')
  consume(@Param('id', ParseIntPipe) id: number, @Param('mid', ParseIntPipe) mid: number, @Body() dto: QtyDto, @CurrentUser() me: AuthUser) {
    return this.jobs.consume(id, mid, dto, me);
  }

  @Roles(...R.STOCK)
  @Post(':id/materials/:mid/return')
  returnToStock(@Param('id', ParseIntPipe) id: number, @Param('mid', ParseIntPipe) mid: number, @Body() dto: QtyDto, @CurrentUser() me: AuthUser) {
    return this.jobs.returnToStock(id, mid, dto, me);
  }

  @Roles(...R.FRONT_DESK, 'TAILOR')
  @Post(':id/image')
  @UseInterceptors(imageUpload)
  image(@Param('id', ParseIntPipe) id: number, @UploadedFile() file: Express.Multer.File, @CurrentUser() me: AuthUser) {
    return this.jobs.setImage(id, file, me);
  }
}

@Module({ controllers: [JobsController], providers: [JobsService] })
export class JobsModule {}
