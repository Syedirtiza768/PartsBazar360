import { Controller, Get, Param, Header } from '@nestjs/common';
import { VehicleService } from './vehicle.service';

@Controller('vehicles')
export class VehicleController {
  constructor(private readonly vehicleService: VehicleService) {}

  @Get('makes')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async getMakes() {
    return this.vehicleService.getMakes();
  }

  @Get('makes/:makeId/models')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async getModels(@Param('makeId') makeId: string) {
    return this.vehicleService.getModelsByMake(makeId);
  }

  // The picker's third and fourth steps: a year, then the configurations
  // whose generation covers it.
  @Get('models/:modelId/years')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async getYears(@Param('modelId') modelId: string) {
    return this.vehicleService.getYearsByModel(modelId);
  }

  @Get('models/:modelId/years/:year/configurations')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async getConfigurationsForYear(
    @Param('modelId') modelId: string,
    @Param('year') year: string,
  ) {
    return this.vehicleService.getConfigurationsByModelYear(modelId, year);
  }

  // Generation-based steps, kept so a browser still running the previous
  // storefront bundle keeps working through a deploy.
  @Get('models/:modelId/generations')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async getGenerations(@Param('modelId') modelId: string) {
    return this.vehicleService.getGenerationsByModel(modelId);
  }

  @Get('generations/:generationId/configurations')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  async getConfigurations(@Param('generationId') generationId: string) {
    return this.vehicleService.getConfigurationsByGeneration(generationId);
  }
}
