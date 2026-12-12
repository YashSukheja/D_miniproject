import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module,
  NotFoundException, Param, ParseIntPipe, Patch, Post,
} from '@nestjs/common';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser, R, ROLES } from '../common/constants';
import { isOverdue } from '../common/helpers';

class CreateUserDto {
  @IsString() name: string;
  @IsEmail() email: string;
  @IsOptional() @IsString() phone?: string;
  @IsIn(ROLES) role: string;
  @IsString() @MinLength(6) password: string;
}

class UpdateUserDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsIn(ROLES) role?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MinLength(6) password?: string;
}

/** What each role may do - shown on the employee profile and enforced by @Roles on endpoints. */
export const PERMISSIONS: Record<string, string[]> = {
  OWNER: ['Everything, including managing staff access and roles'],
  MANAGER: ['Inventory, tailoring, transactions and reports', 'Assign work to employees', 'Cannot change roles or access'],
  EMPLOYEE: ['Record paper-bill sales and advances', 'Create tailoring jobs', 'View stock and the team directory', 'Update own assigned work'],
  INVENTORY: ['Add items, receipts, adjustments and bulk import', 'Record customer fabric custody', 'Issue material to tailoring jobs', 'Update own assigned work'],
  TAILOR: ['View assigned jobs', 'Update job progress and measurements', 'Record material consumption', 'Stock changes need inventory permission'],
};

const publicFields = { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true };

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async list() {
    const users = await this.prisma.user.findMany({
      select: {
        ...publicFields,
        tailorJobs: { where: { status: { not: 'DELIVERED' } }, select: { id: true, status: true, dueDate: true } },
        tasks: { where: { status: { not: 'DONE' } }, select: { id: true, title: true, dueDate: true } },
      },
      orderBy: { id: 'asc' },
    });
    return users.map(({ tailorJobs, tasks, ...u }) => ({
      ...u,
      openJobs: tailorJobs.filter((j) => j.status !== 'COMPLETED').length,
      readyJobs: tailorJobs.filter((j) => j.status === 'COMPLETED').length,
      overdueJobs: tailorJobs.filter(isOverdue).length,
      openTasks: tasks.length,
      nextDue: [...tasks.map((t) => t.dueDate), ...tailorJobs.filter((j) => j.status !== 'COMPLETED').map((j) => j.dueDate)]
        .sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
    }));
  }

  async profile(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...publicFields,
        tailorJobs: { where: { status: { not: 'DELIVERED' } }, orderBy: { dueDate: 'asc' } },
        tasks: { orderBy: { dueDate: 'asc' }, include: { assignedBy: { select: { name: true } } } },
      },
    });
    if (!user) throw new NotFoundException('Employee not found');
    return {
      ...user,
      tailorJobs: user.tailorJobs.map(({ price, ...j }) => ({ ...j, overdue: isOverdue(j) })),
      permissions: PERMISSIONS[user.role],
    };
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase().trim();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new BadRequestException('Email already in use');
    const user = await this.prisma.user.create({
      data: { name: dto.name, email, phone: dto.phone, role: dto.role, passwordHash: await bcrypt.hash(dto.password, 10) },
      select: publicFields,
    });
    return user;
  }

  async update(id: number, dto: UpdateUserDto, me: AuthUser) {
    if (id === me.id && (dto.role && dto.role !== 'OWNER' || dto.active === false)) {
      throw new ForbiddenException('You cannot remove your own owner access');
    }
    const { password, ...rest } = dto;
    return this.prisma.user.update({
      where: { id },
      data: { ...rest, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) },
      select: publicFields,
    });
  }
}

@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Get('permissions')
  permissions() {
    return PERMISSIONS;
  }

  @Get(':id')
  profile(@Param('id', ParseIntPipe) id: number) {
    return this.users.profile(id);
  }

  @Roles(...R.ADMIN)
  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Roles(...R.ADMIN)
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto, @CurrentUser() me: AuthUser) {
    return this.users.update(id, dto, me);
  }
}

@Module({ controllers: [UsersController], providers: [UsersService] })
export class UsersModule {}
