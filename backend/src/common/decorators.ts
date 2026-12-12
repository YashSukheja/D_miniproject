import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from './constants';

export const IS_PUBLIC = 'isPublic';
export const ROLES_KEY = 'roles';

/** Endpoint needs no login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Only these roles may call the endpoint (checked by RolesGuard on the server). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** The logged-in user taken from the verified JWT. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest().user;
});
