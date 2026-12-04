import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
import { ClinicNumberService } from './clinic-number.service';
import { ClinicQueueController } from './clinic-queue.controller';
import { ClinicQueueService } from './clinic-queue.service';
import { ClinicSettingsController } from './clinic-settings.controller';
import { ClinicSettingsService } from './clinic-settings.service';
import { EncountersController } from './encounters.controller';
import { EncountersService } from './encounters.service';
import { ExternalPrescriptionsController } from './external-prescriptions.controller';
import { ExternalPrescriptionsService } from './external-prescriptions.service';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';
import { PrescriptionsController } from './prescriptions.controller';
import { PrescriptionsService } from './prescriptions.service';

@Module({
  controllers: [
    ClinicSettingsController,
    PatientsController,
    AppointmentsController,
    ClinicQueueController,
    EncountersController,
    PrescriptionsController,
    ExternalPrescriptionsController,
  ],
  providers: [
    ClinicNumberService,
    ClinicSettingsService,
    PatientsService,
    AppointmentsService,
    ClinicQueueService,
    EncountersService,
    PrescriptionsService,
    ExternalPrescriptionsService,
  ],
  exports: [
    ClinicNumberService,
    ClinicSettingsService,
    PatientsService,
    AppointmentsService,
    ClinicQueueService,
    EncountersService,
    PrescriptionsService,
    ExternalPrescriptionsService,
  ],
})
export class ClinicModule {}
