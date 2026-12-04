import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  APPOINTMENT_TYPES,
  CLINICAL_DOCUMENT_TYPES,
  ENCOUNTER_TYPES,
  EYE_LATERALITIES,
  MEDICAL_HISTORY_CATEGORIES,
  PATIENT_STATUSES,
  REFRACTION_TYPES,
  REPRESENTATIVE_RELATIONSHIPS,
  type AppointmentType,
  type ClinicalDocumentType,
  type EncounterType,
  type EyeLaterality,
  type MedicalHistoryCategory,
  type PatientStatus,
  type RefractionType,
  type RepresentativeRelationship,
} from '@optica/validators';

export class CreatePatientDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  firstName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  preferredName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dateOfBirth?: string | null;

  @ApiPropertyOptional({
    enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'],
  })
  @IsOptional()
  @IsIn(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'])
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY' | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  bloodGroup?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  occupation?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  primaryContact?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  emergencyContact?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  medicalAlertSummary?: string | null;
}

export class UpdatePatientDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  preferredName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dateOfBirth?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  bloodGroup?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  occupation?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  primaryContact?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  emergencyContact?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  medicalAlertSummary?: string | null;

  @ApiPropertyOptional({ enum: PATIENT_STATUSES })
  @IsOptional()
  @IsIn(PATIENT_STATUSES)
  status?: PatientStatus;
}

export class AddRepresentativeDto {
  @ApiProperty()
  @IsUUID()
  representativeCustomerId!: string;

  @ApiProperty({ enum: REPRESENTATIVE_RELATIONSHIPS })
  @IsIn(REPRESENTATIVE_RELATIONSHIPS)
  relationship!: RepresentativeRelationship;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGuardian?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAuthorizedRepresentative?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  authorizationBasis?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  validFrom?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  validUntil?: string | null;
}

export class AddMedicalHistoryDto {
  @ApiProperty({ enum: MEDICAL_HISTORY_CATEGORIES })
  @IsIn(MEDICAL_HISTORY_CATEGORIES)
  category!: MedicalHistoryCategory;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  source?: string | null;
}

export class CreateAppointmentDto {
  @ApiProperty()
  @IsUUID()
  patientId!: string;

  @ApiProperty()
  @IsString()
  appointmentDate!: string;

  @ApiProperty()
  @IsString()
  startTime!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(240)
  durationMinutes?: number;

  @ApiPropertyOptional({ enum: APPOINTMENT_TYPES })
  @IsOptional()
  @IsIn(APPOINTMENT_TYPES)
  appointmentType?: AppointmentType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  assignedOptometristId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  assignedDoctorId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  bookingCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  guardianCustomerId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class RescheduleAppointmentDto {
  @ApiProperty()
  @IsString()
  appointmentDate!: string;

  @ApiProperty()
  @IsString()
  startTime!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(240)
  durationMinutes?: number;
}

export class CancelAppointmentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class CreateEncounterDto {
  @ApiProperty()
  @IsUUID()
  patientId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  appointmentId?: string | null;

  @ApiPropertyOptional({ enum: ENCOUNTER_TYPES })
  @IsOptional()
  @IsIn(ENCOUNTER_TYPES)
  encounterType?: EncounterType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  chiefComplaint?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  optometristId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  doctorId?: string | null;
}

export class UpdateEncounterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  chiefComplaint?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clinicalNotes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  followUpDate?: string | null;
}

export class RecordVisualAcuityDto {
  @ApiProperty({ enum: EYE_LATERALITIES })
  @IsIn(EYE_LATERALITIES)
  eye!: EyeLaterality;

  @ApiProperty({ example: 'SNELLEN' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  measurementType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  distanceVision?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  nearVision?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  aidedVision?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  unaidedVision?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  pinholeVision?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class RecordRefractionDto {
  @ApiProperty({ enum: REFRACTION_TYPES })
  @IsIn(REFRACTION_TYPES)
  refractionType!: RefractionType;

  @ApiProperty({ enum: EYE_LATERALITIES })
  @IsIn(EYE_LATERALITIES)
  eye!: EyeLaterality;

  @ApiPropertyOptional()
  @IsOptional()
  sphere?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  cylinder?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  axis?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  add?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  prism?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  prismBase?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  visualAcuity?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  pupillaryDistance?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class RecordMeasurementDto {
  @ApiProperty({ example: 'IOP' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  measurementCode!: string;

  @ApiProperty({ example: 'Intraocular Pressure' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  measurementName!: string;

  @ApiProperty({ example: '14' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  value!: string;

  @ApiPropertyOptional({ example: 'mmHg' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string | null;

  @ApiPropertyOptional({ enum: EYE_LATERALITIES })
  @IsOptional()
  @IsIn(EYE_LATERALITIES)
  eye?: EyeLaterality | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  method?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class PrescriptionItemInputDto {
  @ApiProperty({ enum: EYE_LATERALITIES })
  @IsIn(EYE_LATERALITIES)
  eye!: EyeLaterality;

  @ApiPropertyOptional()
  @IsOptional()
  sphere?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  cylinder?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  axis?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  add?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  prism?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  prismBase?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  distancePd?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  nearPd?: string | number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lensTypeRecommendation?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  usageRecommendation?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CreatePrescriptionDto {
  @ApiProperty()
  @IsUUID()
  patientId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  encounterId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expiryDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  clinicalNotes?: string | null;

  @ApiProperty({ type: [PrescriptionItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PrescriptionItemInputDto)
  items!: PrescriptionItemInputDto[];
}

export class CreateExternalPrescriptionDto {
  @ApiProperty()
  @IsUUID()
  patientId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  externalPrescriberName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  clinicOrHospitalName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  registrationNumber?: string | null;

  @ApiProperty()
  @IsString()
  prescriptionDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  expiryDate?: string | null;

  @ApiProperty()
  @IsObject()
  measurements!: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  documentReference?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class RejectExternalPrescriptionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class CreateClinicalDocumentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  encounterId?: string | null;

  @ApiProperty({ enum: CLINICAL_DOCUMENT_TYPES })
  @IsIn(CLINICAL_DOCUMENT_TYPES)
  documentType!: ClinicalDocumentType;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  storageReference!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class UpdateClinicSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(240)
  defaultAppointmentDurationMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(1825)
  defaultPrescriptionValidDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireDoctorReviewForComp?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  queuePrefix?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  operatingHours?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  allowedAppointmentTypes?: string[];
}
