import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PartAlertsService } from './part-alerts.service';

@Controller('alerts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('BUYER')
export class PartAlertsController {
  constructor(private readonly alerts: PartAlertsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.alerts.list(user.userId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { query?: unknown },
  ) {
    return this.alerts.create(user.userId, body?.query);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.alerts.remove(user.userId, id);
  }
}
