export const ROLES = ['OWNER', 'MANAGER', 'EMPLOYEE', 'INVENTORY', 'TAILOR'] as const;
export type Role = (typeof ROLES)[number];

export const JOB_STATUSES = ['CREATED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'DELIVERED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const TXN_TYPES = ['RETAIL_SALE', 'TAILORING_INCOME', 'ADVANCE', 'EXPENSE'] as const;
export const MOVEMENT_REASONS = ['RECEIPT', 'SALE', 'ISSUE', 'RETURN', 'ADJUSTMENT', 'IMPORT'] as const;
export const TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE'] as const;

/** Groups of roles used by @Roles() on endpoints. Enforced on the backend. */
export const R = {
  ADMIN: ['OWNER'] as Role[],
  MGMT: ['OWNER', 'MANAGER'] as Role[],
  STOCK: ['OWNER', 'MANAGER', 'INVENTORY'] as Role[],
  FRONT_DESK: ['OWNER', 'MANAGER', 'EMPLOYEE'] as Role[],
  ALL: [...ROLES] as Role[],
};

/** Display references, derived from ids (e.g. job 41 -> J-1041). */
export const ref = {
  job: (id: number) => `J-${1000 + id}`,
  movement: (id: number) => `MV-${200 + id}`,
  custody: (id: number) => `CF-${String(id).padStart(2, '0')}`,
  task: (id: number) => `TASK-${String(id).padStart(3, '0')}`,
  txn: (id: number) => `TX-${String(id).padStart(3, '0')}`,
};

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}
