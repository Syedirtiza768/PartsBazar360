import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ListingPipelineService } from './listing-pipeline.service';
import { CostAnalysisService } from './cost-analysis.service';
import { ListingPipelineController } from './listing-pipeline.controller';

@Module({
  imports: [AuthModule],
  providers: [ListingPipelineService, CostAnalysisService],
  controllers: [ListingPipelineController],
  exports: [ListingPipelineService, CostAnalysisService],
})
export class ListingPipelineModule {}
