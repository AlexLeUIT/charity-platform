import type { NextFunction, Request, Response } from 'express';
import {
  readSession,
  readSessionToken,
  CHARITY_SESSION_COOKIE,
  STAFF_SESSION_COOKIE,
  STUDENT_SESSION_COOKIE,
} from './session.middleware';
import type { CharityRole, CharitySession, StaffRole, StaffSession, StudentSession } from './session.middleware';

function requireStaff(role?: StaffRole) {
  return (request: Request, response: Response, next: NextFunction) => {
    const session = readSession(readSessionToken(request.headers.cookie, STAFF_SESSION_COOKIE));

    if (!session || session.kind !== 'staff') {
      response.status(401).json({ error: 'Login required' });
      return;
    }

    if (role && session.role !== role) {
      response.status(403).json({ error: `This action requires role ${role}` });
      return;
    }

    response.locals.session = session;
    next();
  };
}

function requireStudent(options: { allowTemporaryPassword?: boolean } = {}) {
  return (request: Request, response: Response, next: NextFunction) => {
    const session = readSession(readSessionToken(request.headers.cookie, STUDENT_SESSION_COOKIE));

    if (!session || session.kind !== 'student') {
      response.status(401).json({ error: 'Student login required' });
      return;
    }

    if (session.mustChangePassword && !options.allowTemporaryPassword) {
      response.status(403).json({ error: 'Change your temporary password first' });
      return;
    }

    response.locals.session = session;
    next();
  };
}

function requireCharityMember(...roles: CharityRole[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    const session = readSession(readSessionToken(request.headers.cookie, CHARITY_SESSION_COOKIE));

    if (!session || session.kind !== 'charity') {
      response.status(401).json({ error: 'Login required' });
      return;
    }

    if (roles.length > 0 && !roles.includes(session.role)) {
      response.status(403).json({ error: `This action requires role ${roles.join(' or ')}` });
      return;
    }

    response.locals.session = session;
    next();
  };
}

function charitySessionOf(response: Response): CharitySession {
  return response.locals.session as CharitySession;
}

function staffSessionOf(response: Response): StaffSession {
  return response.locals.session as StaffSession;
}

function studentSessionOf(response: Response): StudentSession {
  return response.locals.session as StudentSession;
}

export { requireStaff, requireStudent, requireCharityMember, charitySessionOf, staffSessionOf, studentSessionOf };
