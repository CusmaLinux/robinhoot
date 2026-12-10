import type {
  Assessment,
  PublicFormAction,
  PublicFormAssessmentPort,
} from '../application/verify-public-form';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readAssessment(value: unknown): Assessment {
  if (isRecord(value) && isRecord(value.tokenProperties)) {
    const { valid, action, hostname, createTime } = value.tokenProperties;
    if (valid === false) return { valid: false };

    const score = isRecord(value.riskAnalysis)
      ? value.riskAnalysis.score
      : undefined;
    if (
      valid === true &&
      typeof action === 'string' &&
      typeof hostname === 'string' &&
      typeof createTime === 'string' &&
      typeof score === 'number' &&
      Number.isFinite(score) &&
      score >= 0 &&
      score <= 1
    ) {
      const createdAt = Date.parse(createTime);
      if (Number.isFinite(createdAt))
        return { valid, action, hostname, createdAt, score };
    }
  }
  throw new Error('Invalid Google assessment response');
}

export class GoogleAssessment implements PublicFormAssessmentPort {
  private readonly endpoint: URL;

  constructor(
    projectId: string,
    private readonly siteKey: string,
    private readonly apiKey: string,
    private readonly request: typeof fetch = fetch,
  ) {
    this.endpoint = new URL('https://recaptchaenterprise.googleapis.com');
    this.endpoint.pathname = `/v1/projects/${encodeURIComponent(projectId)}/assessments`;
  }

  async assess(token: string, action: PublicFormAction): Promise<Assessment> {
    try {
      const response = await this.request(this.endpoint.href, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(2_000),
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.apiKey,
        },
        body: JSON.stringify({
          event: { token, expectedAction: action, siteKey: this.siteKey },
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Google assessment failed');
      }
      const payload: unknown = await response.json();
      return readAssessment(payload);
    } catch {
      throw new Error('Google assessment unavailable');
    }
  }
}
