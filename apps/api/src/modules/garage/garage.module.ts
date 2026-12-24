import { Module } from '@nestjs/common';
import { GarageService } from './garage.service';
import { GarageController } from './garage.controller';
import { SavedPartsController } from './saved-parts.controller';
import { SavedPartsService } from './saved-parts.service';
import { AuthModule } from '../auth/auth.module';

/** What a buyer's account remembers: their vehicles and their saved parts. */
@Module({
  imports: [AuthModule],
  providers: [GarageService, SavedPartsService],
  controllers: [GarageController, SavedPartsController],
  exports: [GarageService],
})
export class GarageModule {}
