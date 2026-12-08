import { CorruptedStorageError } from '@/repositories';

export class AdminAuthError extends Error {
  constructor(message = 'Invalid admin credentials') {
    super(message);
    this.name = 'AdminAuthError';
  }
}

export class AdminConfigError extends Error {
  constructor(message = 'ADMIN_SECRET is not configured on the server') {
    super(message);
    this.name = 'AdminConfigError';
  }
}

export class LoginThrottledError extends Error {
  public readonly resetAtMs: number;

  constructor(resetAtMs: number) {
    super('Too many failed login attempts. Please wait before trying again.');
    this.name = 'LoginThrottledError';
    this.resetAtMs = resetAtMs;
  }
}

export class ReportNotFoundError extends Error {
  constructor(id: string) {
    super(`Report "${id}" was not found`);
    this.name = 'ReportNotFoundError';
  }
}

export class InvalidTransitionError extends Error {
  constructor(currentStatus: string, action: string) {
    super(`Cannot ${action} a report that is already "${currentStatus}"`);
    this.name = 'InvalidTransitionError';
  }
}

export class ObstacleResolutionStorageError extends CorruptedStorageError {
  constructor() {
    super('Could not save the resolved obstacle. Please try again.');
    this.name = 'ObstacleResolutionStorageError';
  }
}
