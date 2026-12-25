import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SearchModule } from '../search/search.module';
import { QuotesService } from './quotes.service';
import { TradeAccountService } from './trade-account.service';
import { TradeAdminController, TradeController } from './trade.controller';

/** The trade desk: company details on an account, and quotes from a parts list. */
@Module({
  imports: [AuthModule, SearchModule],
  providers: [TradeAccountService, QuotesService],
  controllers: [TradeController, TradeAdminController],
})
export class TradeModule {}
