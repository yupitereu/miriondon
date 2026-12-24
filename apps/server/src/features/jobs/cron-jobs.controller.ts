import { Controller, Body, Headers, Post, BadRequestException } from '@nestjs/common';
import { ApiExcludeController, ApiOperation } from '@nestjs/swagger';
import { getKstDateParts } from '@repo/domain';

import { Public } from '../auth/session.guard';

import { authorize } from './authorize';
import { MonthsService } from './months.service';
import { PricesService } from './prices.service';
import { PurgeService } from './purge.service';

@Public()
@ApiExcludeController()
@Controller('internal/jobs')
export class CronJobsController {
  constructor(
    private readonly prices: PricesService,
    private readonly months: MonthsService,
    private readonly purge: PurgeService
  ) {}
  /** 월 경계 창에서만 가계부를 준비한다. */
  @Post('months')
  @ApiOperation({ summary: '월별 장부 생성' })
  generate(@Headers('authorization') auth: string) {
    authorize(auth);
    return this.months.run();
  }
  /** 실행 창 이후 누락된 당월을 수동 복구한다. */
  @Post('months/replay')
  @ApiOperation({ summary: '누락 월 복구' })
  replay(@Headers('authorization') auth: string, @Body('month') month: unknown) {
    authorize(auth);
    if (typeof month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month) || month !== getKstDateParts().yearMonth) throw new BadRequestException();
    return this.months.run(month);
  }
  /** 미전달 삭제·복구 사건을 독립 보관소와 대조한다. */
  @Post('purge/reconcile')
  @ApiOperation({ summary: '삭제 사건 재처리' })
  reconcilePurge(@Headers('authorization') auth: string) {
    authorize(auth);
    return this.purge.reconcile();
  }
  /** 30일 유예가 지난 가계부를 삭제한다. */
  @Post('purge')
  @ApiOperation({ summary: '삭제 유예 만료 가계부 정리' })
  cleanup(@Headers('authorization') auth: string) {
    authorize(auth);
    return this.purge.run();
  }
  /** 한 시간 이상 지난 데모 계정을 정리한다. */
  @Post('demos')
  @ApiOperation({ summary: '만료 데모 계정 정리' })
  cleanupDemos(@Headers('authorization') auth: string) {
    authorize(auth);
    return this.purge.purgeExpiredDemos();
  }
  /** 중앙 환경에서 수집을 시작한다. */
  @Post('prices')
  @ApiOperation({ summary: '공통 시세 수집' })
  collect(@Headers('authorization') auth: string) {
    authorize(auth, 'PRICE_COLLECT_SECRET');
    return this.prices.collect();
  }
  /** 누락된 출처를 수집하고 미전달 시세를 전송한다. */
  @Post('prices/retry')
  @ApiOperation({ summary: '시세 재수집 및 재전송' })
  retry(@Headers('authorization') auth: string) {
    authorize(auth, 'PRICE_COLLECT_SECRET');
    return this.prices.collect();
  }
  /** 수출입은행 응답의 통화 코드와 앱 지원 여부를 로그로 확인한다. */
  @Post('prices/source-check')
  @ApiOperation({ summary: '환율 원본 응답 확인' })
  sourceCheck(@Headers('authorization') auth: string) {
    authorize(auth, 'PRICE_COLLECT_SECRET');
    return this.prices.inspectExchange();
  }
}
