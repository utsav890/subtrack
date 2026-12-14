import { User, GroupMember, GroupRole, UserRole } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      user?: User & {
        groupMember?: GroupMember;
        groupRole?: GroupRole;
      };
    }
  }
}