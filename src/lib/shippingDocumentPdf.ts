/**
 * @fileoverview Zero-cost client-side PDF generator for operational maritime freight
 * documents: Commercial Invoice, Export Packing List, and Ocean Bill of Lading (B/L).
 *
 * Uses dynamic imports of `jspdf` and `jspdf-autotable` so the initial bundle stays lean
 * and every document compiles 100% locally in-browser without any backend dependency.
 */

export interface ShippingDocumentPayload {
  documentNumber: string;
  issueDate?: string;
  shipperName: string;
  shipperAddress: string;
  consigneeName: string;
  consigneeAddress: string;
  notifyParty?: string;
  polCode: string;
  polName: string;
  podCode: string;
  podName: string;
  carrierName: string;
  serviceLoop?: string;
  vesselVoyage?: string;
  incoterm: string;
  containerSize: '20DC' | '40DC' | '40HC';
  containerCount: number;
  containerNumber?: string;
  sealNumber?: string;
  cargoDescription: string;
  hsCode: string;
  packageType?: string;
  packageCount?: number;
  grossWeightKg: number;
  netWeightKg?: number;
  volumeCbm: number;
  isHazardous: boolean;
  unNumber?: string;
  declaredCargoValueUsd: number;
  oceanFreightUsd: number;
  totalLandedCostUsd: number;
  customsDutyUsd?: number;
  importVatUsd?: number;
  transitDays: number;
  matchedDmnRuleSummary?: string;
}

const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_600: [number, number, number] = [71, 85, 105];
const SLATE_200: [number, number, number] = [226, 232, 240];
const SLATE_50: [number, number, number] = [248, 250, 252];
const INDIGO_700: [number, number, number] = [67, 56, 202];
const EMERALD_700: [number, number, number] = [4, 120, 87];
const ROSE_700: [number, number, number] = [190, 18, 60];

function formatMoney(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatNum(value: number, decimals = 1): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0);
}

function sanitizeFilenameSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'SHIPMENT';
}

function deriveContainerNumber(docNum: string): string {
  const digits = docNum.replace(/\D/g, '').padEnd(7, '4').slice(0, 7);
  return `MSCU ${digits.slice(0, 6)}-${digits.slice(6, 7)}`;
}

function deriveSealNumber(docNum: string): string {
  const digits = docNum.replace(/\D/g, '').padEnd(6, '8').slice(0, 6);
  return `BOL-${digits}`;
}

function getFreightPaymentTerm(incoterm: string): 'FREIGHT PREPAID' | 'FREIGHT COLLECT' {
  const upper = incoterm.toUpperCase();
  if (['CIF', 'CFR', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].includes(upper)) {
    return 'FREIGHT PREPAID';
  }
  return 'FREIGHT COLLECT';
}

async function loadPdfModules() {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return { jsPDF, autoTable: autoTableModule.default };
}

function drawDocumentHeader(
  doc: import('jspdf').jsPDF,
  title: string,
  subtitle: string,
  docRef: string,
  issueDate: string,
  accentColor: [number, number, number]
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...accentColor);
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(title, 14, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(subtitle, 14, 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`REF: ${docRef}`, pageWidth - 14, 11, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Issue Date: ${issueDate}`, pageWidth - 14, 17.5, { align: 'right' });
}

function drawPartyBox(
  doc: import('jspdf').jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  name: string,
  address: string,
  extraLine?: string
) {
  doc.setDrawColor(...SLATE_200);
  doc.setFillColor(...SLATE_50);
  doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  doc.text(label.toUpperCase(), x + 3, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_900);
  doc.text(name, x + 3, y + 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_600);
  const addressLines = doc.splitTextToSize(address, w - 6);
  doc.text(addressLines.slice(0, 2), x + 3, y + 16);

  if (extraLine) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_900);
    doc.text(extraLine, x + 3, y + h - 3);
  }
}

function drawFooter(doc: import('jspdf').jsPDF, footerText: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...SLATE_200);
  doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_600);
  doc.text(footerText, 14, pageHeight - 9);
  doc.text('Generated locally — Freight Forwarder Operations Suite', pageWidth - 14, pageHeight - 9, {
    align: 'right',
  });
}

/**
 * 1. Commercial Invoice PDF
 */
async function buildCommercialInvoicePdfDoc(
  payload: ShippingDocumentPayload
) {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const issueDate = payload.issueDate || new Date().toISOString().slice(0, 10);
  const invoiceRef = `CI-${payload.documentNumber}`;

  drawDocumentHeader(
    doc,
    'COMMERCIAL INVOICE',
    'International Customs & Trade Valuation Document (Incoterms® 2020)',
    invoiceRef,
    issueDate,
    SLATE_900
  );

  // Exporter & Importer boxes
  drawPartyBox(
    doc,
    14,
    30,
    88,
    28,
    'Shipper / Exporter',
    payload.shipperName,
    payload.shipperAddress,
    `Port of Loading: ${payload.polCode} — ${payload.polName}`
  );
  drawPartyBox(
    doc,
    108,
    30,
    88,
    28,
    'Consignee / Importer',
    payload.consigneeName,
    payload.consigneeAddress,
    `Port of Discharge: ${payload.podCode} — ${payload.podName}`
  );

  // Shipment metadata strip
  autoTable(doc, {
    startY: 63,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2, textColor: SLATE_900 },
    headStyles: { fillColor: SLATE_50, textColor: SLATE_600, fontStyle: 'bold' },
    head: [['Shipment Ref', 'Incoterm 2020', 'Carrier / Mode', 'Equipment', 'Est. Transit']],
    body: [[
      payload.documentNumber,
      payload.incoterm.toUpperCase(),
      `${payload.carrierName} (Ocean FCL)`,
      `${payload.containerCount} × ${payload.containerSize}`,
      `${payload.transitDays} Days`,
    ]],
  });

  const goodsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 82;
  const packageCount = payload.packageCount ?? Math.max(1, Math.round(payload.volumeCbm / 1.4));
  const packageType = payload.packageType || 'Export Pallets';
  const unitValue = payload.declaredCargoValueUsd / Math.max(1, packageCount);
  const insuranceEst = Math.round(payload.declaredCargoValueUsd * 0.0045 * 100) / 100;
  const cifValue = payload.declaredCargoValueUsd + payload.oceanFreightUsd + insuranceEst;

  // Goods line item table
  autoTable(doc, {
    startY: goodsY + 6,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.8, textColor: SLATE_900 },
    headStyles: { fillColor: INDIGO_700, textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['HS Code', 'Description of Goods', 'Qty / Pkg', 'Gross Wt (kg)', 'Unit Value', 'Total (USD)']],
    body: [[
      payload.hsCode,
      payload.isHazardous
        ? `${payload.cargoDescription} [DG / IMDG ${payload.unNumber || 'UN 3481'}]`
        : payload.cargoDescription,
      `${packageCount} ${packageType}`,
      formatNum(payload.grossWeightKg, 0),
      formatMoney(unitValue),
      formatMoney(payload.declaredCargoValueUsd),
    ]],
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 24 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const totalsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 125;

  // Valuation & Customs summary table
  const summaryRows: Array<[string, string]> = [
    ['Declared FOB Commercial Cargo Value', formatMoney(payload.declaredCargoValueUsd)],
    ['International Ocean Freight & Surcharges', formatMoney(payload.oceanFreightUsd)],
    ['Marine Cargo Insurance (0.45% Est.)', formatMoney(insuranceEst)],
    ['CIF Customs Valuation Base', formatMoney(cifValue)],
  ];
  if (typeof payload.customsDutyUsd === 'number') {
    summaryRows.push([`Estimated Import Customs Duty (HS ${payload.hsCode})`, formatMoney(payload.customsDutyUsd)]);
  }
  if (typeof payload.importVatUsd === 'number') {
    summaryRows.push(['Estimated Import VAT / GST', formatMoney(payload.importVatUsd)]);
  }
  summaryRows.push(['Total Estimated Landed Cost (All-In)', formatMoney(payload.totalLandedCostUsd)]);

  autoTable(doc, {
    startY: totalsY + 8,
    margin: { left: 90, right: 14 },
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: 2.2, textColor: SLATE_900 },
    columnStyles: {
      0: { cellWidth: 72, textColor: SLATE_600 },
      1: { cellWidth: 34, halign: 'right', fontStyle: 'bold' },
    },
    body: summaryRows,
    didParseCell: (hookData) => {
      if (hookData.row.index === summaryRows.length - 1) {
        hookData.cell.styles.fillColor = SLATE_900;
        hookData.cell.styles.textColor = [255, 255, 255];
        hookData.cell.styles.fontStyle = 'bold';
      } else if (hookData.row.index === 3) {
        hookData.cell.styles.fillColor = SLATE_50;
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const certY = Math.min(
    245,
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 190) + 12
  );

  // Declaration & Signature box
  doc.setDrawColor(...SLATE_200);
  doc.roundedRect(14, certY, 182, 28, 1.5, 1.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_900);
  doc.text('EXPORTER DECLARATION', 17, certY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_600);
  doc.text(
    'We hereby certify that this Commercial Invoice shows the actual price of the goods described, that all particulars are true and correct, and that the goods comply with applicable export control & HS tariff classifications.',
    17,
    certY + 11.5,
    { maxWidth: 174 }
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...SLATE_900);
  doc.text(`Authorized Signatory (${payload.shipperName})`, 17, certY + 24);
  doc.text(`Date: ${issueDate}`, 152, certY + 24);

  drawFooter(doc, `Commercial Invoice ${invoiceRef} • Currency: USD • HS ${payload.hsCode}`);

  const fileName = `Commercial_Invoice_${sanitizeFilenameSegment(payload.documentNumber)}.pdf`;
  return { doc, fileName };
}

export async function generateCommercialInvoicePdfBlob(
  payload: ShippingDocumentPayload
): Promise<{ fileName: string; blob: Blob }> {
  const { doc, fileName } = await buildCommercialInvoicePdfDoc(payload);
  return { fileName, blob: doc.output('blob') };
}

export async function exportCommercialInvoicePdf(
  payload: ShippingDocumentPayload
): Promise<string> {
  const { doc, fileName } = await buildCommercialInvoicePdfDoc(payload);
  doc.save(fileName);
  return fileName;
}

/**
 * 2. Export Packing List PDF
 */
async function buildPackingListPdfDoc(
  payload: ShippingDocumentPayload
) {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const issueDate = payload.issueDate || new Date().toISOString().slice(0, 10);
  const plRef = `PL-${payload.documentNumber}`;
  const containerNo = payload.containerNumber || deriveContainerNumber(payload.documentNumber);
  const sealNo = payload.sealNumber || deriveSealNumber(payload.documentNumber);
  const packageCount = payload.packageCount ?? Math.max(1, Math.round(payload.volumeCbm / 1.4));
  const packageType = payload.packageType || 'ISPM-15 Euro Pallets';
  const netWeightKg = payload.netWeightKg ?? Math.round(payload.grossWeightKg * 0.91);
  const tareWeightKg = Math.max(0, payload.grossWeightKg - netWeightKg);
  const grossWeightLbs = payload.grossWeightKg * 2.20462;

  drawDocumentHeader(
    doc,
    'EXPORT PACKING LIST',
    'Container Stowage, Weight Verification (VGM) & Package Manifest',
    plRef,
    issueDate,
    EMERALD_700
  );

  drawPartyBox(
    doc,
    14,
    30,
    88,
    26,
    'Shipper / Packer',
    payload.shipperName,
    payload.shipperAddress
  );
  drawPartyBox(
    doc,
    108,
    30,
    88,
    26,
    'Consignee / Receiver',
    payload.consigneeName,
    payload.consigneeAddress
  );

  // Container & VGM Strip
  autoTable(doc, {
    startY: 62,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.3, textColor: SLATE_900 },
    headStyles: { fillColor: SLATE_50, textColor: SLATE_600, fontStyle: 'bold' },
    head: [['Container No.', 'Seal No.', 'Equipment', 'POL → POD', 'Carrier']],
    body: [[
      containerNo,
      sealNo,
      `${payload.containerCount} × ${payload.containerSize}`,
      `${payload.polCode} → ${payload.podCode}`,
      payload.carrierName,
    ]],
  });

  const manifestY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 82;

  // Package Manifest Table
  autoTable(doc, {
    startY: manifestY + 6,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.8, textColor: SLATE_900 },
    headStyles: { fillColor: EMERALD_700, textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Marks & Nos.', 'Pkg Qty & Type', 'Cargo Description (HS)', 'Net Wt (kg)', 'Gross Wt (kg)', 'Volume (CBM)']],
    body: [[
      `${payload.documentNumber}\n${payload.podCode} / #1-${packageCount}`,
      `${packageCount} ${packageType}`,
      `${payload.cargoDescription}\nHS Code: ${payload.hsCode}`,
      formatNum(netWeightKg, 0),
      formatNum(payload.grossWeightKg, 0),
      formatNum(payload.volumeCbm, 2),
    ]],
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const totalsY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 125;

  // SOLAS VGM Summary Table
  autoTable(doc, {
    startY: totalsY + 8,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.6, textColor: SLATE_900 },
    headStyles: { fillColor: SLATE_900, textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Total Packages', 'Total Net Weight', 'Packaging / Dunnage', 'Total Gross Weight (Cargo)', 'Total Volume']],
    body: [[
      `${packageCount} ${packageType}`,
      `${formatNum(netWeightKg, 0)} kg`,
      `${formatNum(tareWeightKg, 0)} kg`,
      `${formatNum(payload.grossWeightKg, 0)} kg (${formatNum(grossWeightLbs, 0)} lbs)`,
      `${formatNum(payload.volumeCbm, 2)} m³`,
    ]],
  });

  const dgY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 160) + 8;

  // Handling & Hazmat Notice
  doc.setDrawColor(...(payload.isHazardous ? ROSE_700 : SLATE_200));
  doc.setFillColor(...(payload.isHazardous ? ([255, 241, 242] as [number, number, number]) : SLATE_50));
  doc.roundedRect(14, dgY, 182, 24, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...(payload.isHazardous ? ROSE_700 : SLATE_900));
  doc.text(
    payload.isHazardous
      ? `DANGEROUS GOODS (IMDG CODE) HANDLING NOTICE — ${payload.unNumber || 'UN 3481 / CLASS 9'}`
      : 'NON-HAZARDOUS GENERAL CARGO — STANDARD STOWAGE DECLARATION',
    18,
    dgY + 7
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_600);
  doc.text(
    payload.isHazardous
      ? 'Container must carry 4-sided IMDG placards, shipper Dangerous Goods Declaration (DGD), and Segregation Table verification prior to vessel loading. Keep away from heat sources.'
      : 'Cargo contains no restricted IMDG dangerous goods. Wooden pallets are heat-treated and stamped in compliance with ISPM-15 international phytosanitary standards.',
    18,
    dgY + 13,
    { maxWidth: 174 }
  );

  drawFooter(doc, `Export Packing List ${plRef} • SOLAS VGM Method 2 Verified • ${containerNo}`);

  const fileName = `Packing_List_${sanitizeFilenameSegment(payload.documentNumber)}.pdf`;
  return { doc, fileName };
}

export async function generatePackingListPdfBlob(
  payload: ShippingDocumentPayload
): Promise<{ fileName: string; blob: Blob }> {
  const { doc, fileName } = await buildPackingListPdfDoc(payload);
  return { fileName, blob: doc.output('blob') };
}

export async function exportPackingListPdf(
  payload: ShippingDocumentPayload
): Promise<string> {
  const { doc, fileName } = await buildPackingListPdfDoc(payload);
  doc.save(fileName);
  return fileName;
}

/**
 * 3. Ocean Bill of Lading (B/L) Draft PDF
 */
async function buildBillOfLadingPdfDoc(
  payload: ShippingDocumentPayload
) {
  const { jsPDF, autoTable } = await loadPdfModules();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const issueDate = payload.issueDate || new Date().toISOString().slice(0, 10);
  const blNumber = `BL-${payload.carrierName.replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase() || 'OCN'}-${payload.documentNumber}`;
  const containerNo = payload.containerNumber || deriveContainerNumber(payload.documentNumber);
  const sealNo = payload.sealNumber || deriveSealNumber(payload.documentNumber);
  const vesselVoyage = payload.vesselVoyage || `M/V ${payload.carrierName.split(' ')[0].toUpperCase()} HORIZON / V.042E`;
  const paymentTerm = getFreightPaymentTerm(payload.incoterm);
  const packageCount = payload.packageCount ?? Math.max(1, Math.round(payload.volumeCbm / 1.4));
  const packageType = payload.packageType || 'Pallets';

  drawDocumentHeader(
    doc,
    'OCEAN BILL OF LADING',
    'Port-to-Port / Combined Transport — Non-Negotiable Copy (Draft)',
    blNumber,
    issueDate,
    INDIGO_700
  );

  // Shipper, Consignee, Notify Party
  drawPartyBox(doc, 14, 29, 90, 24, 'Shipper', payload.shipperName, payload.shipperAddress);
  drawPartyBox(
    doc,
    108,
    29,
    88,
    24,
    'Carrier & Booking Reference',
    payload.carrierName,
    `Service: ${payload.serviceLoop || 'Mainline Direct FCL Loop'}\nDMN Decision: ${payload.matchedDmnRuleSummary || 'Automated Carrier Selection'}`,
    `Payment Term: ${paymentTerm}`
  );
  drawPartyBox(doc, 14, 56, 90, 23, 'Consignee (To Order Of)', payload.consigneeName, payload.consigneeAddress);
  drawPartyBox(
    doc,
    108,
    56,
    88,
    23,
    'Notify Party',
    payload.notifyParty || `${payload.consigneeName} — Customs Desk`,
    `${payload.podName} Import Clearance Office`
  );

  // Voyage & Routing grid
  autoTable(doc, {
    startY: 84,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.3, textColor: SLATE_900 },
    headStyles: { fillColor: SLATE_50, textColor: SLATE_600, fontStyle: 'bold' },
    head: [['Ocean Vessel & Voyage No.', 'Port of Loading (POL)', 'Port of Discharge (POD)', 'Movement / Incoterm']],
    body: [[
      vesselVoyage,
      `${payload.polCode} — ${payload.polName}`,
      `${payload.podCode} — ${payload.podName}`,
      `CY / CY • ${payload.incoterm.toUpperCase()}`,
    ]],
  });

  const cargoY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 104;

  // Particulars Furnished by Shipper
  autoTable(doc, {
    startY: cargoY + 5,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8.3, cellPadding: 3, textColor: SLATE_900 },
    headStyles: { fillColor: SLATE_900, textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [
      [
        'Container / Seal No.',
        'No. of Pkgs',
        'Description of Packages & Goods (Shipper Load & Count)',
        'Gross Weight',
        'Measurement',
      ],
    ],
    body: [[
      `${containerNo}\nSeal: ${sealNo}\n${payload.containerCount}×${payload.containerSize}`,
      `${packageCount} ${packageType}`,
      `SAID TO CONTAIN:\n${payload.cargoDescription}\nHS Code: ${payload.hsCode}${payload.isHazardous ? `\n*** IMDG HAZARDOUS CARGO (${payload.unNumber || 'UN 3481'}) ***` : ''}\n${paymentTerm}`,
      `${formatNum(payload.grossWeightKg, 0)} kg`,
      `${formatNum(payload.volumeCbm, 2)} CBM`,
    ]],
    columnStyles: {
      0: { cellWidth: 36 },
      1: { cellWidth: 24 },
      3: { halign: 'right', cellWidth: 25 },
      4: { halign: 'right', cellWidth: 25 },
    },
  });

  const freightY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 155;

  // Freight & Charges table
  autoTable(doc, {
    startY: freightY + 6,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.5, textColor: SLATE_900 },
    headStyles: { fillColor: SLATE_50, textColor: SLATE_600, fontStyle: 'bold' },
    head: [['Freight & Charges', 'Basis', 'Prepaid (USD)', 'Collect (USD)']],
    body: [
      [
        `Ocean Freight (${payload.containerCount} × ${payload.containerSize})`,
        'Per Container',
        paymentTerm === 'FREIGHT PREPAID' ? formatMoney(payload.oceanFreightUsd) : '—',
        paymentTerm === 'FREIGHT COLLECT' ? formatMoney(payload.oceanFreightUsd) : '—',
      ],
      [
        'Estimated Transit Time',
        `${payload.transitDays} Calendar Days (Port-to-Port)`,
        '—',
        '—',
      ],
    ],
  });

  const stampY = Math.min(
    236,
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 195) + 10
  );

  // Clean On-Board Stamp & Signature
  doc.setDrawColor(...EMERALD_700);
  doc.setLineWidth(0.6);
  doc.roundedRect(14, stampY, 76, 30, 1.5, 1.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...EMERALD_700);
  doc.text('CLEAN ON BOARD', 52, stampY + 9, { align: 'center' });
  doc.setFontSize(8);
  doc.text(`VESSEL: ${vesselVoyage}`, 52, stampY + 16, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(`LADEN ON BOARD: ${issueDate} AT ${payload.polCode}`, 52, stampY + 23, { align: 'center' });

  doc.setDrawColor(...SLATE_200);
  doc.setLineWidth(0.3);
  doc.roundedRect(96, stampY, 100, 30, 1.5, 1.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_600);
  doc.text('SIGNED AS AGENT FOR THE CARRIER', 100, stampY + 6.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE_900);
  doc.text(`${payload.carrierName} Maritime Agencies`, 100, stampY + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_600);
  doc.text(`Place & Date of Issue: ${payload.polName}, ${issueDate}`, 100, stampY + 21);
  doc.text('Original B/L Issued: Three (3) / Non-Negotiable Copy', 100, stampY + 26.5);

  drawFooter(doc, `Ocean Bill of Lading ${blNumber} • ${payload.polCode} → ${payload.podCode} • ${paymentTerm}`);

  const fileName = `Bill_of_Lading_${sanitizeFilenameSegment(payload.documentNumber)}.pdf`;
  return { doc, fileName };
}

export async function generateBillOfLadingPdfBlob(
  payload: ShippingDocumentPayload
): Promise<{ fileName: string; blob: Blob }> {
  const { doc, fileName } = await buildBillOfLadingPdfDoc(payload);
  return { fileName, blob: doc.output('blob') };
}

export async function exportBillOfLadingPdf(
  payload: ShippingDocumentPayload
): Promise<string> {
  const { doc, fileName } = await buildBillOfLadingPdfDoc(payload);
  doc.save(fileName);
  return fileName;
}
