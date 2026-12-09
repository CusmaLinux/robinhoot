export const ACCESS_TOKEN_SECONDS = 15 * 60;

export const TEACHER_SESSION_LIMITS = {
  standard: { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 },
  persistent: {
    idleSeconds: 7 * 24 * 60 * 60,
    absoluteSeconds: 30 * 24 * 60 * 60,
  },
};

export interface TeacherSessionIdentity {
  id: string;
  userId: string;
  tokenVersion: number;
}

export interface TeacherSession extends TeacherSessionIdentity {
  rememberMe: boolean;
  absoluteExpiresAt: Date;
}

export interface TeacherSessionAccount {
  email: string;
  roles: string[];
}
