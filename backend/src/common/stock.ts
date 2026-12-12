import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { round } from './helpers';

/**
 * The ONLY place where shop stock quantity changes.
 * Every change writes a StockMovement with quantity, date, employee and reason,
 * and stock can never go below zero.
 */
export async function moveStock(
  tx: Prisma.TransactionClient,
  input: { itemId: number; change: number; reason: string; userId: number; note?: string; reference?: string; jobId?: number },
) {
  if (!input.change) throw new BadRequestException('Quantity must not be zero');
  const item = await tx.item.findUnique({ where: { id: input.itemId } });
  if (!item) throw new NotFoundException('Stock item not found');
  const balanceAfter = round(item.quantity + input.change);
  if (balanceAfter < 0) {
    throw new BadRequestException(`Not enough stock for ${item.code}: available ${item.quantity} ${item.unit}`);
  }
  await tx.item.update({ where: { id: item.id }, data: { quantity: balanceAfter } });
  return tx.stockMovement.create({
    data: {
      itemId: item.id, change: round(input.change), balanceAfter, reason: input.reason,
      userId: input.userId, note: input.note, reference: input.reference, jobId: input.jobId,
    },
    include: { item: true, user: { select: { id: true, name: true } } },
  });
}
