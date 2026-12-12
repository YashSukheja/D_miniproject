import { BadRequestException } from '@nestjs/common';

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
export function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
export function parseDate(value: string | undefined, fallback = new Date()) {
  if (!value) return fallback;
  const d = new Date(value);
  if (isNaN(d.getTime())) throw new BadRequestException(`Invalid date: ${value}`);
  return d;
}
export function isOverdue(job: { dueDate: Date; status: string }) {
  return ['CREATED', 'ASSIGNED', 'IN_PROGRESS'].includes(job.status) && endOfDay(job.dueDate) < new Date();
}
export function round(n: number) {
  return Math.round(n * 100) / 100;
}
