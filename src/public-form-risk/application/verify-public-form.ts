export const PUBLIC_FORM_VERIFIER = Symbol('PUBLIC_FORM_VERIFIER');

export type PublicFormAction =
  'teacher_login' | 'teacher_register' | 'room_join';

export type Assessment =
  | { valid: false }
  | {
      valid: true;
      action: string;
      hostname: string;
      createdAt: number;
      score: number;
    };

export interface PublicFormAssessmentPort {
  assess(token: string, action: PublicFormAction): Promise<Assessment>;
}

export interface RiskPolicy {
  origins: readonly string[];
  thresholds: Record<PublicFormAction, number>;
}

export const publicFormErrors = {
  RECAPTCHA_REQUIRED: {
    status: 400,
    message:
      'No se pudo iniciar la verificación de seguridad. Vuelve a intentarlo.',
  },
  RECAPTCHA_REJECTED: {
    status: 403,
    message: 'No pudimos verificar tu solicitud. Vuelve a intentarlo.',
  },
  RECAPTCHA_UNAVAILABLE: {
    status: 503,
    message:
      'La verificación de seguridad no está disponible en este momento. Inténtalo más tarde.',
  },
} as const;

export class PublicFormRiskError extends Error {
  constructor(readonly code: keyof typeof publicFormErrors) {
    super(publicFormErrors[code].message);
  }
}

export class PublicFormVerifier {
  private readonly enforcement?: {
    policy: RiskPolicy;
    provider: PublicFormAssessmentPort;
  };

  constructor();
  constructor(policy: RiskPolicy, provider: PublicFormAssessmentPort);
  constructor(policy?: RiskPolicy, provider?: PublicFormAssessmentPort) {
    if (policy && provider) this.enforcement = { policy, provider };
  }

  async verify(action: PublicFormAction, token: unknown, origin: unknown) {
    if (!this.enforcement) return;
    const { policy, provider } = this.enforcement;
    if (typeof token !== 'string' || !/^\S{1,4096}$/u.test(token))
      throw new PublicFormRiskError('RECAPTCHA_REQUIRED');
    if (typeof origin !== 'string' || !policy.origins.includes(origin))
      throw new PublicFormRiskError('RECAPTCHA_REJECTED');

    let assessment: Assessment;
    try {
      assessment = await provider.assess(token, action);
    } catch {
      throw new PublicFormRiskError('RECAPTCHA_UNAVAILABLE');
    }
    if (!assessment.valid) throw new PublicFormRiskError('RECAPTCHA_REJECTED');

    const age = Date.now() - assessment.createdAt;
    if (
      assessment.action !== action ||
      assessment.hostname !== new URL(origin).hostname ||
      !Number.isFinite(age) ||
      age < 0 ||
      age > 120_000 ||
      !Number.isFinite(assessment.score) ||
      assessment.score < policy.thresholds[action] ||
      assessment.score > 1
    )
      throw new PublicFormRiskError('RECAPTCHA_REJECTED');
  }
}
