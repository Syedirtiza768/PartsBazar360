import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { SavedPartsService } from './saved-parts.service';

@Controller('saved-parts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('BUYER')
export class SavedPartsController {
  constructor(private readonly savedParts: SavedPartsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.savedParts.list(user.userId);
  }

  @Post('merge')
  merge(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { partIds?: unknown },
  ) {
    return this.savedParts.merge(user.userId, body?.partIds);
  }

  @Put(':partId')
  save(@CurrentUser() user: AuthenticatedUser, @Param('partId') partId: string) {
    return this.savedParts.save(user.userId, partId);
  }

  @Delete(':partId')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('partId') partId: string,
  ) {
    return this.savedParts.remove(user.userId, partId);
  }
}
