import { User, Vendor } from '@prisma/client';

export type AuthUser = Pick<User, 'id' | 'name' | 'role' | 'phone' | 'address' | 'email' | 'emailVerified'>;

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

declare global {
  namespace Express {
    interface Request {
      vendor?:Vendor
    }
  }
}
