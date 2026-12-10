import { Module } from '@nestjs/common';
import { VehicleService } from './vehicle.service';
import { VehicleController } from './vehicle.controller';
import { SearchModule } from '../search/search.module';

@Module({
  // SearchModule supplies OpenSearchService: the picker lists the vehicle
  // configurations the buyer index has parts for.
  imports: [SearchModule],
  providers: [VehicleService],
  controllers: [VehicleController],
  exports: [VehicleService],
})
export class VehicleModule {}
