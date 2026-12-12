import {
  BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Min } from 'class-validator';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser, R } from '../common/constants';
import { moveStock } from '../common/stock';
import { round } from '../common/helpers';

class CreateItemDto {
  @IsString() code: string;
  @IsString() name: string;
  @IsIn(['READYMADE', 'FABRIC']) category: string;
  @IsOptional() @IsString() garmentType?: string;
  @IsIn(['pieces', 'metres']) unit: string;
  @IsOptional() @IsNumber() @Min(0) quantity?: number;
  @IsOptional() @IsNumber() @Min(0) reorderLevel?: number;
  @IsOptional() @IsInt() @Min(0) price?: number;
  @IsOptional() @IsString() supplier?: string;
}

class UpdateItemDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() garmentType?: string;
  @IsOptional() @IsNumber() @Min(0) reorderLevel?: number;
  @IsOptional() @IsInt() @Min(0) price?: number;
  @IsOptional() @IsString() supplier?: string;
}

class MovementDto {
  @IsIn(['RECEIPT', 'ADJUSTMENT', 'RETURN']) reason: string;
  /** Positive for receipts/returns. Adjustments may be negative (damage, count correction). */
  @IsNumber() change: number;
  @IsString() note: string;
  @IsOptional() @IsString() reference?: string;
}

class BulkImportDto {
  /** CSV text: code,name,category,unit,quantity,reorderLevel,price,garmentType,supplier */
  @IsString() csv: string;
}

class CreateCustodyDto {
  @IsString() customerName: string;
  @IsOptional() @IsString() customerPhone?: string;
  @IsString() description: string;
  @IsOptional() @IsIn(['pieces', 'metres']) unit?: string;
  @IsNumber() @IsPositive() received: number;
  @IsOptional() @IsInt() jobId?: number;
}

class ReturnCustodyDto {
  @IsNumber() @IsPositive() quantity: number;
}

const movementInclude = {
  item: { select: { id: true, code: true, name: true, unit: true } },
  user: { select: { id: true, name: true } },
};

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  async summary() {
    const items = await this.prisma.item.findMany();
    const custody = await this.prisma.custodyMaterial.findMany();
    const readymade = items.filter((i) => i.category === 'READYMADE');
    const fabric = items.filter((i) => i.category === 'FABRIC');
    const low = items.filter((i) => i.quantity <= i.reorderLevel);
    return {
      readymadePieces: round(readymade.reduce((s, i) => s + i.quantity, 0)),
      readymadeItems: readymade.length,
      fabricMetres: round(fabric.reduce((s, i) => s + i.quantity, 0)),
      fabricItems: fabric.length,
      // Customer material is reported separately and is never added to shop totals.
      custodyMetres: round(custody.reduce((s, c) => s + (c.received - c.used - c.returned), 0)),
      custodyLots: custody.filter((c) => c.received - c.used - c.returned > 0).length,
      lowStock: low.map((i) => ({ id: i.id, code: i.code, name: i.name, quantity: i.quantity, reorderLevel: i.reorderLevel, unit: i.unit })),
    };
  }

  async items(q?: string, category?: string, status?: string) {
    const items = await this.prisma.item.findMany({
      where: {
        category: category || undefined,
        OR: q ? [{ name: { contains: q } }, { code: { contains: q } }, { garmentType: { contains: q } }] : undefined,
      },
      orderBy: [{ category: 'desc' }, { code: 'asc' }],
    });
    const withStatus = items.map((i) => ({ ...i, low: i.quantity <= i.reorderLevel }));
    if (status === 'low') return withStatus.filter((i) => i.low);
    if (status === 'ok') return withStatus.filter((i) => !i.low);
    return withStatus;
  }

  async item(id: number) {
    const item = await this.prisma.item.findUnique({
      where: { id },
      include: { movements: { include: movementInclude, orderBy: { createdAt: 'desc' }, take: 20 } },
    });
    if (!item) throw new NotFoundException('Item not found');
    const planned = await this.prisma.jobMaterial.findMany({
      where: { itemId: id, job: { status: { not: 'DELIVERED' } } },
      include: { job: { select: { id: true, customerName: true, status: true } } },
    });
    return { ...item, low: item.quantity <= item.reorderLevel, plannedForJobs: planned };
  }

  async createItem(dto: CreateItemDto, me: AuthUser) {
    const code = dto.code.trim().toUpperCase();
    if (await this.prisma.item.findUnique({ where: { code } })) throw new BadRequestException(`Item code ${code} already exists`);
    const { quantity = 0, ...rest } = dto;
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.item.create({ data: { ...rest, code, quantity: 0, reorderLevel: dto.reorderLevel ?? 0 } });
      if (quantity > 0) {
        await moveStock(tx, { itemId: item.id, change: quantity, reason: 'RECEIPT', userId: me.id, note: 'Opening stock' });
      }
      return tx.item.findUnique({ where: { id: item.id } });
    });
  }

  updateItem(id: number, dto: UpdateItemDto) {
    // Quantity is deliberately NOT editable here: it only changes through movements.
    return this.prisma.item.update({ where: { id }, data: dto });
  }

  recordMovement(id: number, dto: MovementDto, me: AuthUser) {
    if (dto.reason !== 'ADJUSTMENT' && dto.change <= 0) throw new BadRequestException('Receipts and returns must be positive');
    return this.prisma.$transaction((tx) =>
      moveStock(tx, { itemId: id, change: dto.change, reason: dto.reason, userId: me.id, note: dto.note, reference: dto.reference }),
    );
  }

  movements(q?: string, reason?: string, date?: string, itemId?: number) {
    let range: { gte: Date; lte: Date } | undefined;
    if (date) {
      const d = new Date(date);
      range = { gte: new Date(d.setHours(0, 0, 0, 0)), lte: new Date(d.setHours(23, 59, 59, 999)) };
    }
    return this.prisma.stockMovement.findMany({
      where: {
        reason: reason || undefined,
        itemId,
        createdAt: range,
        OR: q ? [{ item: { code: { contains: q } } }, { item: { name: { contains: q } } }, { reference: { contains: q } }, { note: { contains: q } }] : undefined,
      },
      include: movementInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async bulkImport(dto: BulkImportDto, me: AuthUser) {
    const lines = dto.csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines[0]?.toLowerCase().startsWith('code')) lines.shift(); // header row
    const results: { line: number; code: string; result: string }[] = [];
    for (const [i, line] of lines.entries()) {
      const [code, name, category, unit, qty, reorder, price, garmentType, supplier] = line.split(',').map((c) => c?.trim());
      const lineNo = i + 1;
      try {
        if (!code || !name) throw new Error('code and name are required');
        const cat = (category || '').toUpperCase();
        if (!['READYMADE', 'FABRIC'].includes(cat)) throw new Error('category must be READYMADE or FABRIC');
        const u = (unit || '').toLowerCase();
        if (!['pieces', 'metres'].includes(u)) throw new Error('unit must be pieces or metres');
        const quantity = Number(qty || 0);
        if (isNaN(quantity) || quantity < 0) throw new Error('quantity must be a positive number');
        const existing = await this.prisma.item.findUnique({ where: { code: code.toUpperCase() } });
        await this.prisma.$transaction(async (tx) => {
          const item = existing ?? await tx.item.create({
            data: {
              code: code.toUpperCase(), name, category: cat, unit: u, reorderLevel: Number(reorder || 0),
              price: price ? Number(price) : null, garmentType: garmentType || null, supplier: supplier || null,
            },
          });
          if (quantity > 0) {
            await moveStock(tx, { itemId: item.id, change: quantity, reason: 'IMPORT', userId: me.id, note: 'Bulk import' });
          }
        });
        results.push({ line: lineNo, code, result: existing ? `added ${quantity} to existing item` : 'created' });
      } catch (e: any) {
        results.push({ line: lineNo, code: code || '?', result: `skipped: ${e.message}` });
      }
    }
    return { imported: results.filter((r) => !r.result.startsWith('skipped')).length, results };
  }

  // ---- Customer custody (D4) ----
  async custody() {
    const rows = await this.prisma.custodyMaterial.findMany({
      include: { job: { select: { id: true, garmentType: true, status: true } }, receivedBy: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((c) => ({ ...c, remaining: round(c.received - c.used - c.returned) }));
  }

  createCustody(dto: CreateCustodyDto, me: AuthUser) {
    return this.prisma.custodyMaterial.create({ data: { ...dto, unit: dto.unit ?? 'metres', receivedById: me.id } });
  }

  async returnCustody(id: number, dto: ReturnCustodyDto) {
    const c = await this.prisma.custodyMaterial.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Custody record not found');
    const remaining = round(c.received - c.used - c.returned);
    if (dto.quantity > remaining) throw new BadRequestException(`Only ${remaining} ${c.unit} remaining in custody`);
    return this.prisma.custodyMaterial.update({
      where: { id },
      data: { returned: round(c.returned + dto.quantity), returnedAt: new Date() },
    });
  }
}

@Controller()
export class InventoryController {
  constructor(private inv: InventoryService) {}

  @Get('inventory/summary')
  summary() {
    return this.inv.summary();
  }

  @Get('items')
  items(@Query('q') q?: string, @Query('category') category?: string, @Query('status') status?: string) {
    return this.inv.items(q, category, status);
  }

  @Get('items/:id')
  item(@Param('id', ParseIntPipe) id: number) {
    return this.inv.item(id);
  }

  @Roles(...R.STOCK)
  @Post('items')
  createItem(@Body() dto: CreateItemDto, @CurrentUser() me: AuthUser) {
    return this.inv.createItem(dto, me);
  }

  @Roles(...R.STOCK)
  @Patch('items/:id')
  updateItem(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateItemDto) {
    return this.inv.updateItem(id, dto);
  }

  @Roles(...R.STOCK)
  @Post('items/:id/movements')
  movement(@Param('id', ParseIntPipe) id: number, @Body() dto: MovementDto, @CurrentUser() me: AuthUser) {
    return this.inv.recordMovement(id, dto, me);
  }

  @Roles(...R.STOCK)
  @Post('items/bulk-import')
  bulkImport(@Body() dto: BulkImportDto, @CurrentUser() me: AuthUser) {
    return this.inv.bulkImport(dto, me);
  }

  @Get('movements')
  movements(@Query('q') q?: string, @Query('reason') reason?: string, @Query('date') date?: string, @Query('itemId') itemId?: string) {
    return this.inv.movements(q, reason, date, itemId ? Number(itemId) : undefined);
  }

  @Get('custody')
  custody() {
    return this.inv.custody();
  }

  @Roles(...R.STOCK, 'EMPLOYEE')
  @Post('custody')
  createCustody(@Body() dto: CreateCustodyDto, @CurrentUser() me: AuthUser) {
    return this.inv.createCustody(dto, me);
  }

  @Roles(...R.STOCK, 'EMPLOYEE')
  @Post('custody/:id/return')
  returnCustody(@Param('id', ParseIntPipe) id: number, @Body() dto: ReturnCustodyDto) {
    return this.inv.returnCustody(id, dto);
  }
}

@Module({ controllers: [InventoryController], providers: [InventoryService] })
export class InventoryModule {}
