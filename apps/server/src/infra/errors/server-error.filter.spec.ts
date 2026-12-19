import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import { jest } from '@jest/globals';

import { ServerErrorFilter } from './server-error.filter';

const makeHost = (req: Record<string, unknown>) => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const res = { headersSent: false, status };
  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res
    })
  } as unknown as ArgumentsHost;
  return { host, res, status, json };
};

describe('ServerErrorFilter', () => {
  it('4xx HttpException은 DB 기록과 메일 알림 없이 응답만 전달한다', async () => {
    const insert = jest.fn();
    const sendServerErrorAlert = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const filter = new ServerErrorFilter({ orm: { insert } } as never, { sendServerErrorAlert } as never);
    const { host, status, json } = makeHost({ method: 'POST', originalUrl: '/feedback' });

    await filter.catch(new BadRequestException('잘못된 요청'), host);

    expect(insert).not.toHaveBeenCalled();
    expect(sendServerErrorAlert).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ message: '잘못된 요청', error: 'Bad Request', statusCode: 400 });
  });

  it('500 예외는 쿼리스트링을 제거해 DB에 저장하고 쿨다운 동안 중복 메일을 막는다', async () => {
    const returning = jest.fn<() => Promise<Array<{ id: string }>>>().mockResolvedValue([{ id: 'err-1' }]);
    const values = jest.fn().mockReturnValue({ returning });
    const insert = jest.fn().mockReturnValue({ values });
    const sendServerErrorAlert = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const filter = new ServerErrorFilter({ orm: { insert } } as never, { sendServerErrorAlert } as never);

    const req = {
      method: 'PATCH',
      originalUrl: '/ledgers/123/expenses?token=secret-value',
      headers: { 'user-agent': 'Mozilla/5.0' },
      authenticated: { user: { id: 'user-1' } }
    };
    const error = Object.assign(new Error('DB failure'), { cause: { code: '23505' } });

    const first = makeHost(req);
    await filter.catch(error, first.host);

    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        method: 'PATCH',
        path: '/ledgers/123/expenses',
        statusCode: 500,
        errorName: 'Error',
        errorMessage: 'DB failure',
        errorCode: '23505',
        userAgent: 'Mozilla/5.0'
      })
    );
    expect(sendServerErrorAlert).toHaveBeenCalledTimes(1);
    expect(first.status).toHaveBeenCalledWith(500);
    expect(first.json).toHaveBeenCalledWith({ statusCode: 500, message: 'Internal server error' });

    // 동일 에러 재발 시 DB에는 남기되 10분 쿨다운 동안 메일은 중복 발송하지 않는다.
    const second = makeHost(req);
    await filter.catch(error, second.host);
    expect(insert).toHaveBeenCalledTimes(2);
    expect(sendServerErrorAlert).toHaveBeenCalledTimes(1);
  });

  it('에러 저장 중 DB 오류가 나도 500 HTTP 응답은 정상 반환한다', async () => {
    const insert = jest.fn().mockImplementation(() => {
      throw new Error('connection refused');
    });
    const sendServerErrorAlert = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const filter = new ServerErrorFilter({ orm: { insert } } as never, { sendServerErrorAlert } as never);
    const { host, status, json } = makeHost({ method: 'GET', originalUrl: '/settlement/monthly' });

    await filter.catch(new Error('boom'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ statusCode: 500, message: 'Internal server error' });
    expect(sendServerErrorAlert).toHaveBeenCalledTimes(1);
  });
});
