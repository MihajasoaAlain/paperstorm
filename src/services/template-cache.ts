import PDFDocument from 'pdfkit';
import { logger } from '../utils/logger.js';

interface CerfaTemplate {
  title: string;
  subtitle: string;
  fields: { label: string; key: string; x: number; y: number }[];
  logoText: string;
}

const cerfaTemplate: CerfaTemplate = {
  title: 'CERFA N° 12100*02',
  subtitle: 'CONVENTION DE FORMATION PROFESSIONNELLE',
  logoText: 'RÉPUBLIQUE FRANÇAISE',
  fields: [
    { label: 'Nom', key: 'lastName', x: 72, y: 200 },
    { label: 'Prénom', key: 'firstName', x: 72, y: 240 },
    { label: 'Date de naissance', key: 'dateOfBirth', x: 72, y: 280 },
    { label: 'N° Sécurité Sociale', key: 'socialSecurityNumber', x: 72, y: 320 },
    { label: 'Adresse', key: 'address', x: 72, y: 360 },
    { label: 'Ville', key: 'city', x: 72, y: 400 },
    { label: 'Code Postal', key: 'zipCode', x: 350, y: 400 },
    { label: 'Téléphone', key: 'phone', x: 72, y: 440 },
    { label: 'Email', key: 'email', x: 72, y: 480 },
  ],
};

let templateCached = false;

export function getTemplate(): CerfaTemplate {
  if (!templateCached) {
    logger.info('Compiling CERFA template (first use)');
    templateCached = true;
  }
  return cerfaTemplate;
}

export function renderPdfToBuffer(
  userData: Record<string, string>
): Promise<Buffer> {
  const template = getTemplate();

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const doc = new PDFDocument({ size: 'A4', margin: 50 });

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header - Republic logo area
    doc
      .fontSize(10)
      .font('Helvetica')
      .text(template.logoText, 72, 40, { align: 'center' });

    // Decorative line
    doc
      .moveTo(72, 65)
      .lineTo(523, 65)
      .strokeColor('#003399')
      .lineWidth(2)
      .stroke();

    // Title
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .fillColor('#003399')
      .text(template.title, 72, 80, { align: 'center' });

    // Subtitle
    doc
      .fontSize(12)
      .font('Helvetica')
      .fillColor('#333333')
      .text(template.subtitle, 72, 110, { align: 'center' });

    // Separator
    doc
      .moveTo(72, 140)
      .lineTo(523, 140)
      .strokeColor('#cccccc')
      .lineWidth(1)
      .stroke();

    // Section header
    doc
      .fontSize(11)
      .font('Helvetica-Bold')
      .fillColor('#003399')
      .text('INFORMATIONS DU BÉNÉFICIAIRE', 72, 160);

    // Fields
    doc.font('Helvetica').fillColor('#000000');
    for (const field of template.fields) {
      doc.fontSize(9).fillColor('#666666').text(`${field.label} :`, field.x, field.y);
      doc
        .fontSize(11)
        .fillColor('#000000')
        .text(userData[field.key] || '_______________', field.x + 120, field.y);
    }

    // Additional sections
    const sectionY = 530;
    doc
      .moveTo(72, sectionY)
      .lineTo(523, sectionY)
      .strokeColor('#cccccc')
      .lineWidth(1)
      .stroke();

    doc
      .fontSize(11)
      .font('Helvetica-Bold')
      .fillColor('#003399')
      .text('OBJET DE LA CONVENTION', 72, sectionY + 15);

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#333333')
      .text(
        'La présente convention est conclue en application des articles L.6353-1 et L.6353-2 du Code du travail. Elle a pour objet la mise en œuvre de la formation décrite ci-après.',
        72,
        sectionY + 35,
        { width: 451, lineGap: 4 }
      );

    // Footer
    const footerY = 720;
    doc
      .moveTo(72, footerY)
      .lineTo(523, footerY)
      .strokeColor('#003399')
      .lineWidth(1)
      .stroke();

    doc
      .fontSize(8)
      .fillColor('#999999')
      .text(
        `Document généré le ${new Date().toLocaleDateString('fr-FR')} — Document ID: ${userData.documentId || 'N/A'}`,
        72,
        footerY + 10,
        { align: 'center' }
      );

    doc
      .fontSize(8)
      .text('Ce document est généré automatiquement et ne nécessite pas de signature manuscrite.', 72, footerY + 25, {
        align: 'center',
      });

    doc.end();
  });
}
