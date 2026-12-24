import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SearchModule } from '../search/search.module';
import { PartAlertsController } from './part-alerts.controller';
import { PartAlertsRunner } from './part-alerts.runner';
import { PartAlertsService } from './part-alerts.service';

/** "Tell me when one arrives": buyers' alerts for parts they could not find. */
@Module({
  imports: [AuthModule, SearchModule],
  providers: [PartAlertsService, PartAlertsRunner],
  controllers: [PartAlertsController],
})
export class AlertsModule {}
