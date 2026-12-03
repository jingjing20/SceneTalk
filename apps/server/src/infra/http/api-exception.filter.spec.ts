import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter';

describe('ApiExceptionFilter', () => {
  function createHost() {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;
    return { host, status, json };
  }

  it('preserves structured code and message for HttpException', () => {
    const filter = new ApiExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(
      new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid input' }),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ code: 'VALIDATION_ERROR', message: 'Invalid input' });
  });

  it('masks unexpected internal errors without leaking stack or raw details', () => {
    const filter = new ApiExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(new Error('raw postgres password leaked'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
  });
});
