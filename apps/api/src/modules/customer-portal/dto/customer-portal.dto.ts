import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class PortalRegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(16)
  inviteToken?: string;
}

export class PortalLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsUUID()
  organizationId?: string;
}

export class PortalRefreshDto {
  @IsOptional()
  @IsString()
  @MinLength(16)
  refreshToken?: string;
}

export class PortalForgotPasswordDto {
  @IsEmail()
  email!: string;
}

export class PortalResetPasswordDto {
  @IsString()
  @MinLength(16)
  token!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}

export class PortalVerifyEmailDto {
  @IsString()
  @MinLength(16)
  token!: string;
}

export class PortalSelectOrganizationDto {
  @IsUUID()
  organizationId!: string;
}

export class PortalAcceptInviteDto {
  @IsString()
  @MinLength(16)
  inviteToken!: string;
}

export class PortalUpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  gender?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  preferredChannel?: string;
}

export class PortalFamilyRequestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  memberName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  relationshipType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class PortalBookAppointmentDto {
  @IsUUID()
  branchId!: string;

  @IsDateString()
  appointmentDate!: string;

  @IsDateString()
  startTime!: string;

  @IsDateString()
  endTime!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appointmentType?: string;

  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class PortalCancelAppointmentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class PortalRescheduleAppointmentDto {
  @IsDateString()
  appointmentDate!: string;

  @IsDateString()
  startTime!: string;

  @IsDateString()
  endTime!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class PortalUpdateNotificationPreferencesDto {
  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  smsEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  whatsappEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  inAppEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  marketingOptIn?: boolean;
}

export class PortalCreateSupportTicketDto {
  @IsEnum([
    'GENERAL',
    'ORDER',
    'APPOINTMENT',
    'PRESCRIPTION',
    'BILLING',
    'COMPLAINT',
    'OTHER',
  ])
  category!:
    | 'GENERAL'
    | 'ORDER'
    | 'APPOINTMENT'
    | 'PRESCRIPTION'
    | 'BILLING'
    | 'COMPLAINT'
    | 'OTHER';

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  subject!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsUUID()
  orderId?: string;

  @IsOptional()
  @IsUUID()
  appointmentId?: string;
}

export class PortalSupportReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;
}
