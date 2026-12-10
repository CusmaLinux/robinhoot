import { Module } from '@nestjs/common';
import {
  PUBLIC_FORM_VERIFIER,
  PublicFormVerifier,
} from '../application/verify-public-form';
import { GoogleAssessment } from './google-assessment';
import { publicFormRiskConfig } from './public-form-risk.config';

@Module({
  providers: [
    {
      provide: PUBLIC_FORM_VERIFIER,
      useFactory: () => {
        const config = publicFormRiskConfig();
        return config
          ? new PublicFormVerifier(
              config.policy,
              new GoogleAssessment(
                config.projectId,
                config.siteKey,
                config.apiKey,
              ),
            )
          : new PublicFormVerifier();
      },
    },
  ],
  exports: [PUBLIC_FORM_VERIFIER],
})
export class PublicFormRiskModule {}
