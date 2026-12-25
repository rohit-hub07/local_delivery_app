import { User, Vendor } from '@prisma/client';
// import { Vendor } from '../generated/prisma/client.ts';
import { Server } from 'socket.io';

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

declare global {
  namespace Express {
    interface Request {
      io:Server
    }
  }
}