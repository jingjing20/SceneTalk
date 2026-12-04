import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MasteryDerivationService } from './mastery-derivation.service';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

@Module({
  imports: [AuthModule],
  controllers: [ReviewController],
  providers: [MasteryDerivationService, ReviewService],
  exports: [MasteryDerivationService, ReviewService],
})
export class ReviewModule {}
