import { Controller, Get, Module } from '@nestjs/common';
import { PrismaModule } from './common/prisma.service';
import { Public } from './common/decorators';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { TasksModule } from './tasks/tasks.module';
import { InventoryModule } from './inventory/inventory.module';
import { JobsModule } from './jobs/jobs.module';
import { TransactionsModule } from './transactions/transactions.module';
import { ReportsModule } from './reports/reports.module';
import { SearchModule } from './search/search.module';

@Controller()
class HealthController {
  @Public()
  @Get('health')
  health() {
    return { ok: true, service: 'nagar-api' };
  }
}

@Module({
  imports: [PrismaModule, AuthModule, UsersModule, TasksModule, InventoryModule, JobsModule, TransactionsModule, ReportsModule, SearchModule],
  controllers: [HealthController],
})
export class AppModule {}
