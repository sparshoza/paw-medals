export type StoredSession = {
  token: string;
  expiresAt: string;
  personaDogId: string | null;
  personaEnrollmentId: string | null;
};
