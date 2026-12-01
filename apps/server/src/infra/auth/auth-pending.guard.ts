import { Injectable, ServiceUnavailableException, type CanActivate } from '@nestjs/common';

@Injectable()
export class AuthPendingGuard implements CanActivate {
  canActivate(): never {
    throw new ServiceUnavailableException('Authentication is not yet available.');
  }
}
