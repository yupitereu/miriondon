import { Body, Controller, Headers, Module, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApiExcludeController, ApiOperation } from '@nestjs/swagger';

import { DatabaseModule } from '../../infra/database/database.module';
import { Public } from '../auth/session.guard';

import { authorize } from './authorize';
import { PricesService } from './prices.service';

@Public()
@ApiExcludeController()
@Controller('internal/jobs')
class ReceiverController {
  constructor(private readonly prices: PricesService) {}
  /** 환경별 공유 비밀로 검증된 시세만 수신한다. */
  @Post('prices/receive')
  @ApiOperation({ summary: '공통 시세 수신' })
  receive(@Headers('authorization') auth: string, @Body() body: unknown) {
    authorize(auth, 'PRICE_RECEIVE_SECRET');
    return this.prices.receive(body);
  }
}

@Module({ imports: [DatabaseModule], providers: [PricesService], controllers: [ReceiverController], exports: [PricesService] })
export class ReceiverModule {}

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), ReceiverModule] })
export class ReceiverAppModule {}
