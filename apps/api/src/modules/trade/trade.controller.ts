import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { QuotesService, type QuoteInput } from './quotes.service';
import {
  TradeAccountService,
  type TradeAccountInput,
} from './trade-account.service';

/** A buyer's own trade account and quotes. */
@Controller('trade')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('BUYER')
export class TradeController {
  constructor(
    private readonly accounts: TradeAccountService,
    private readonly quotes: QuotesService,
  ) {}

  @Get('account')
  async account(@CurrentUser() user: AuthenticatedUser) {
    return { account: await this.accounts.mine(user.userId) };
  }

  @Post('account')
  async apply(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: TradeAccountInput,
  ) {
    return { account: await this.accounts.apply(user.userId, body ?? {}) };
  }

  @Get('quotes')
  listQuotes(@CurrentUser() user: AuthenticatedUser) {
    return this.quotes.list(user.userId);
  }

  @Post('quotes')
  createQuote(@CurrentUser() user: AuthenticatedUser, @Body() body: QuoteInput) {
    return this.quotes.create(user.userId, body ?? {});
  }

  @Get('quotes/:id')
  quote(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.quotes.get(user.userId, id);
  }

  @Delete('quotes/:id')
  removeQuote(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.quotes.remove(user.userId, id);
  }
}

/** Staff: review trade account applications. */
@Controller('trade/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class TradeAdminController {
  constructor(private readonly accounts: TradeAccountService) {}

  @Get('accounts')
  list(@Query('status') status?: string) {
    return this.accounts.list(status);
  }

  @Post('accounts/:id/decision')
  decide(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: { status?: unknown; note?: unknown },
  ) {
    return this.accounts.decide(id, body ?? {}, user.userId);
  }
}
