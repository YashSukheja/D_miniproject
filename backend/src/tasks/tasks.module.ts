import {
  Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser, R, TASK_STATUSES } from '../common/constants';

class CreateTaskDto {
  @IsInt() assigneeId: number;
  @IsString() title: string;
  @IsOptional() @IsString() notes?: string;
  @IsDateString() dueDate: string;
  @IsOptional() @IsIn(TASK_STATUSES) status?: string;
}

class UpdateTaskDto {
  @IsOptional() @IsIn(TASK_STATUSES) status?: string;
  @IsOptional() @IsString() addNote?: string;
}

const include = {
  assignee: { select: { id: true, name: true, role: true } },
  assignedBy: { select: { id: true, name: true } },
};

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService) {}

  list(me: AuthUser, assigneeId?: number, status?: string) {
    const isMgmt = R.MGMT.includes(me.role);
    return this.prisma.task.findMany({
      where: {
        // Non-managers only ever see their own work.
        assigneeId: isMgmt ? assigneeId : me.id,
        status: status || undefined,
      },
      include,
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
    });
  }

  create(dto: CreateTaskDto, me: AuthUser) {
    return this.prisma.task.create({
      data: {
        title: dto.title, notes: dto.notes, assigneeId: dto.assigneeId, assignedById: me.id,
        dueDate: new Date(dto.dueDate), status: dto.status ?? 'PENDING',
      },
      include,
    });
  }

  async update(id: number, dto: UpdateTaskDto, me: AuthUser) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundException('Task not found');
    if (task.assigneeId !== me.id && !R.MGMT.includes(me.role)) {
      throw new ForbiddenException('You can only update work assigned to you');
    }
    const stamp = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const notes = dto.addNote
      ? `${task.notes ? task.notes + '\n' : ''}[${stamp} · ${me.name}] ${dto.addNote}`
      : undefined;
    return this.prisma.task.update({ where: { id }, data: { status: dto.status, notes }, include });
  }
}

@Controller('tasks')
export class TasksController {
  constructor(private tasks: TasksService) {}

  @Get()
  list(@CurrentUser() me: AuthUser, @Query('assigneeId') assigneeId?: string, @Query('status') status?: string) {
    return this.tasks.list(me, assigneeId ? Number(assigneeId) : undefined, status);
  }

  @Roles(...R.MGMT)
  @Post()
  create(@Body() dto: CreateTaskDto, @CurrentUser() me: AuthUser) {
    return this.tasks.create(dto, me);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateTaskDto, @CurrentUser() me: AuthUser) {
    return this.tasks.update(id, dto, me);
  }
}

@Module({ controllers: [TasksController], providers: [TasksService] })
export class TasksModule {}
