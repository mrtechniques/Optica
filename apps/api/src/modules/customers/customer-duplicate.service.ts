import { Injectable } from '@nestjs/common';
import {
  normalizeEmailAddress,
  normalizePhoneNumber,
} from '@optica/validators';
import { PrismaService } from '../../database/prisma.service';
import { CheckDuplicateCustomerDto } from './dto/customer.dto';

export interface DuplicateMatchItem {
  id: string;
  customerNumber: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  primaryPhone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  category: string;
  status: string;
  createdAt: Date;
  matchReasons: string[];
  hasExactContactMatch: boolean;
}

export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  hasExactContactMatch: boolean;
  matches: DuplicateMatchItem[];
}

@Injectable()
export class CustomerDuplicateService {
  constructor(private readonly prisma: PrismaService) {}

  async findPotentialDuplicates(
    organizationId: string,
    input: CheckDuplicateCustomerDto,
  ): Promise<DuplicateCheckResult> {
    const phones = Array.from(
      new Set(
        [
          normalizePhoneNumber(input.primaryPhone),
          normalizePhoneNumber(input.secondaryPhone),
        ].filter((v): v is string => Boolean(v)),
      ),
    );

    const emails = Array.from(
      new Set(
        [
          normalizeEmailAddress(input.email),
          normalizeEmailAddress(input.alternativeEmail),
        ].filter((v): v is string => Boolean(v)),
      ),
    );

    const firstName = input.firstName?.trim() || '';
    const lastName = input.lastName?.trim() || '';
    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();

    const orClauses: Array<Record<string, unknown>> = [];

    for (const phone of phones) {
      orClauses.push(
        { normalizedPhone: phone },
        { normalizedSecondaryPhone: phone },
        {
          contacts: {
            some: {
              organizationId,
              normalizedValue: phone,
            },
          },
        },
      );
    }

    for (const email of emails) {
      orClauses.push(
        { normalizedEmail: email },
        { normalizedAlternativeEmail: email },
        {
          contacts: {
            some: {
              organizationId,
              normalizedValue: email,
            },
          },
        },
      );
    }

    if (fullName.length >= 3) {
      orClauses.push({
        displayName: { equals: fullName, mode: 'insensitive' },
      });
    }
    if (firstName.length >= 3 && lastName.length >= 2) {
      orClauses.push({
        AND: [
          {
            firstName: {
              startsWith: firstName.slice(0, 4),
              mode: 'insensitive',
            },
          },
          { lastName: { equals: lastName, mode: 'insensitive' } },
        ],
      });
    }

    if (orClauses.length === 0) {
      return {
        hasDuplicates: false,
        hasExactContactMatch: false,
        matches: [],
      };
    }

    const candidates = await this.prisma.customer.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: { not: 'MERGED' },
        ...(input.excludeCustomerId
          ? { id: { not: input.excludeCustomerId } }
          : {}),
        OR: orClauses,
      },
      take: 15,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        customerNumber: true,
        firstName: true,
        lastName: true,
        displayName: true,
        primaryPhone: true,
        normalizedPhone: true,
        secondaryPhone: true,
        normalizedSecondaryPhone: true,
        email: true,
        normalizedEmail: true,
        alternativeEmail: true,
        normalizedAlternativeEmail: true,
        category: true,
        status: true,
        createdAt: true,
        contacts: {
          select: { normalizedValue: true },
        },
      },
    });

    const matches: DuplicateMatchItem[] = candidates.map((c) => {
      const reasons = new Set<string>();
      const candidatePhones = new Set(
        [
          c.normalizedPhone,
          c.normalizedSecondaryPhone,
          ...c.contacts.map((ct) => ct.normalizedValue),
        ].filter((v): v is string => Boolean(v)),
      );
      const candidateEmails = new Set(
        [
          c.normalizedEmail,
          c.normalizedAlternativeEmail,
          ...c.contacts.map((ct) => ct.normalizedValue),
        ].filter((v): v is string => Boolean(v)),
      );

      let hasExactContactMatch = false;
      for (const p of phones) {
        if (candidatePhones.has(p)) {
          reasons.add('EXACT_PHONE');
          hasExactContactMatch = true;
        }
      }
      for (const em of emails) {
        if (candidateEmails.has(em)) {
          reasons.add('EXACT_EMAIL');
          hasExactContactMatch = true;
        }
      }

      if (fullName && c.displayName.toLowerCase() === fullName.toLowerCase()) {
        reasons.add('EXACT_NAME');
      } else if (
        firstName &&
        lastName &&
        c.firstName
          .toLowerCase()
          .startsWith(firstName.slice(0, 4).toLowerCase()) &&
        (c.lastName ?? '').toLowerCase() === lastName.toLowerCase()
      ) {
        reasons.add('SIMILAR_NAME');
      }

      return {
        id: c.id,
        customerNumber: c.customerNumber,
        firstName: c.firstName,
        lastName: c.lastName,
        displayName: c.displayName,
        primaryPhone: c.primaryPhone,
        secondaryPhone: c.secondaryPhone,
        email: c.email,
        category: c.category,
        status: c.status,
        createdAt: c.createdAt,
        matchReasons: Array.from(reasons),
        hasExactContactMatch,
      };
    });

    return {
      hasDuplicates: matches.length > 0,
      hasExactContactMatch: matches.some((m) => m.hasExactContactMatch),
      matches,
    };
  }
}
