import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { CustomerPortalAccessService } from './customer-portal-access.service';

@Injectable()
export class CustomerPortalDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly accessService: CustomerPortalAccessService,
  ) {}

  private signAccessToken(payload: {
    organizationId: string;
    customerId: string;
    documentId: string;
    category: string;
  }): { signedToken: string; expiresAt: string } {
    const expiresAtDate = new Date(Date.now() + 5 * 60 * 1000);
    const secret =
      this.configService.get<string>('PORTAL_JWT_SECRET') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      'optica-doc-access-secret';
    const raw = `${payload.organizationId}:${payload.customerId}:${payload.documentId}:${payload.category}:${expiresAtDate.toISOString()}`;
    const sig = createHmac('sha256', secret).update(raw).digest('hex');
    return {
      signedToken: `${Buffer.from(raw).toString('base64url')}.${sig}`,
      expiresAt: expiresAtDate.toISOString(),
    };
  }

  async requestDocumentAccess(
    organizationId: string,
    customerId: string,
    documentId: string,
  ) {
    const clinicalDoc = await this.prisma.clinicalDocument.findFirst({
      where: { id: documentId, organizationId },
    });
    if (clinicalDoc) {
      await this.accessService.assertPatientAccess(
        organizationId,
        customerId,
        clinicalDoc.patientId,
      );
      if (!clinicalDoc.storageReference) {
        throw new ServiceUnavailableException(
          'Document storage object is not yet available for download',
        );
      }

      const token = this.signAccessToken({
        organizationId,
        customerId,
        documentId: clinicalDoc.id,
        category: 'CLINICAL_DOCUMENT',
      });

      return {
        documentId: clinicalDoc.id,
        fileName: clinicalDoc.fileName,
        category: 'CLINICAL_DOCUMENT',
        accessUrl: `/api/v1/portal/documents/${clinicalDoc.id}/access?token=${token.signedToken}`,
        expiresAt: token.expiresAt,
      };
    }

    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id: documentId,
        organizationId,
        sale: {
          OR: [{ customerId }, { payerCustomerId: customerId }],
        },
      },
      select: { id: true, invoiceNumber: true },
    });
    if (invoice) {
      const token = this.signAccessToken({
        organizationId,
        customerId,
        documentId: invoice.id,
        category: 'SALES_INVOICE',
      });
      return {
        documentId: invoice.id,
        fileName: `${invoice.invoiceNumber}.html`,
        category: 'SALES_INVOICE',
        accessUrl: `/api/v1/portal/invoices/${invoice.id}/print`,
        expiresAt: token.expiresAt,
      };
    }

    throw new NotFoundException(
      'Permitted document not found for this customer',
    );
  }
}
