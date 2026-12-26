/**
 * @fileoverview Client-side Customer Freight Quotation PDF generator using jsPDF & jspdf-autotable.
 * Generates branded, customer-facing multi-carrier freight proposals showing only customer Sell Rates
 * (never leaking internal forwarder buy costs or gross margin).
 */

import {
  getIncotermRule,
  type EvaluatedCarrierOption,
  type FreightQuoteRequest,
} from './freightQuoteEngine';
import {
  formatCurrencyFromUsd,
  getDefaultFxRates,
  type FxRateMap,
  type SupportedCurrency,
} from './currencyFx';

const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_600: [number, number, number] = [71, 85, 105];
const SLATE_200: [number, number, number] = [226, 232, 240];
const SLATE_50: [number, number, number] = [248, 250, 252];
const INDIGO_700: [number, number, number] = [67, 56, 202];
const EMERALD_700: [number, number, number] = [4, 120, 87];

export interface QuotePdfCurrencyOptions {
  currency?: SupportedCurrency;
  fxRates?: FxRateMap;
}

async function buildCustomerFreightQuotePdfDoc(
  request: FreightQuoteRequest,
  options: EvaluatedCarrierOption[],
  selectedOption: EvaluatedCarrierOption,
  currencyOptions?: QuotePdfCurrencyOptions
) {
  const currency: SupportedCurrency = currencyOptions?.currency ?? 'USD';
  const fxRates: FxRateMap = currencyOptions?.fxRates ?? getDefaultFxRates();
  const fmtMoney = (val: number) => formatCurrencyFromUsd(val, currency, fxRates);

  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  const issueDate = new Date();
  const validUntil = new Date(issueDate.getTime() + Math.max(1, request.validityDays) * 86400000);
  const incotermRule = getIncotermRule(request.incoterm);

  // Header Banner
  doc.setFillColor(...SLATE_900);
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('FREIGHT QUOTATION & SERVICE PROPOSAL', margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('SeaFlow Global Freight Forwarding · International Ocean & Multimodal Desk', margin, 54);
  doc.text(
    `Quote Ref: ${request.quoteRef}  |  Issued: ${issueDate.toISOString().slice(0, 10)}  |  Valid Until: ${validUntil.toISOString().slice(0, 10)}`,
    margin,
    70
  );

  // Shipment Summary Strip
  let cursorY = 108;
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_200);
  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 74, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_600);
  doc.text('PREPARED FOR', margin + 12, cursorY + 18);
  doc.text('TRADE LANE', margin + 190, cursorY + 18);
  doc.text('EQUIPMENT & VOLUME', margin + 325, cursorY + 18);
  doc.text('INCOTERMS® 2020', margin + 450, cursorY + 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...SLATE_900);
  doc.text(request.customerName || 'Valued Shipper', margin + 12, cursorY + 34);
  doc.text(request.tradeLane, margin + 190, cursorY + 34);
  doc.text(
    request.equipmentType === 'LCL'
      ? `LCL · ${request.lclCbm} CBM`
      : `${request.containerCount} × ${request.equipmentType}`,
    margin + 325,
    cursorY + 34
  );
  doc.setTextColor(...INDIGO_700);
  doc.text(`${request.incoterm}`, margin + 450, cursorY + 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_600);
  doc.text(
    `Recommended Carrier: ${selectedOption.carrier} (${selectedOption.serviceLoop}) · Est. Transit: ${selectedOption.transitDays} days · Declared Cargo Value: ${fmtMoney(request.cargoValueUsd)}`,
    margin + 12,
    cursorY + 58
  );

  // Recommended Quote Total Callout
  cursorY += 90;
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 50, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...INDIGO_700);
  doc.text(`RECOMMENDED OPTION — ${selectedOption.carrier.toUpperCase()} (${selectedOption.alliance})`, margin + 14, cursorY + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_600);
  doc.text(
    `Free Time: ${selectedOption.freeTimeDemurrageDays}d Demurrage / ${selectedOption.freeTimeDetentionDays}d Detention · Schedule Reliability: ${selectedOption.reliabilityPct}% · Est. CO2e: ${(selectedOption.co2KgTotal / 1000).toFixed(2)} t`,
    margin + 14,
    cursorY + 36
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...EMERALD_700);
  doc.text(fmtMoney(selectedOption.sellTotalUsd), pageWidth - margin - 14, cursorY + 31, { align: 'right' });

  // Multi-Carrier Option Comparison Table (Customer Sell Rates Only)
  cursorY += 70;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...SLATE_900);
  doc.text('1. Carrier Routing & Pricing Comparison', margin, cursorY);

  autoTable(doc, {
    startY: cursorY + 10,
    margin: { left: margin, right: margin },
    head: [['Carrier', 'Service Loop', 'Transit', 'Reliability', 'Free Time (D/D)', `Total Quote (${currency})`]],
    body: options.map((opt) => [
      opt.rateCardId === selectedOption.rateCardId ? `${opt.carrier} ★` : opt.carrier,
      opt.serviceLoop,
      `${opt.transitDays} days`,
      `${opt.reliabilityPct}%`,
      `${opt.freeTimeDemurrageDays}d / ${opt.freeTimeDetentionDays}d`,
      fmtMoney(opt.sellTotalUsd),
    ]),
    headStyles: {
      fillColor: SLATE_900,
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: SLATE_900,
    },
    columnStyles: {
      5: { halign: 'right', fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: SLATE_50,
    },
  });

  const afterCompY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 110) + 22;

  // Selected Option Customer Breakdown (proportional markup blended cleanly into Ocean Freight)
  const sellOceanAndMargin = selectedOption.oceanBaseUsd + selectedOption.marginUsd;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...SLATE_900);
  doc.text(`2. Itemized Charges — ${selectedOption.carrier} (${request.incoterm})`, margin, afterCompY);

  const chargeRows: Array<[string, string, string]> = [
    [
      'Ocean Freight & Slot Allocation',
      request.equipmentType === 'LCL'
        ? `${request.lclCbm} CBM LCL Consolidation`
        : `${request.containerCount} × ${request.equipmentType}`,
      fmtMoney(sellOceanAndMargin),
    ],
    ['BAF, PSS & Route Disruption Surcharges', 'Fuel & active maritime corridor adjustment', fmtMoney(selectedOption.bafAndSurchargesUsd)],
    ['Origin Terminal Handling & Export Docs', 'BL issuance, VGM, ENS/AMS security filing', fmtMoney(selectedOption.originChargesUsd)],
    ['Destination Port & Release Fees', `Per ${request.incoterm} responsibility scope`, fmtMoney(selectedOption.destChargesUsd)],
  ];

  if (selectedOption.insuranceUsd > 0) {
    chargeRows.push(['Marine Cargo Insurance', `${request.incoterm} coverage (110% CIF value)`, fmtMoney(selectedOption.insuranceUsd)]);
  }
  if (selectedOption.customsAndDutyEstimateUsd > 0) {
    chargeRows.push(['Estimated Import Customs & Duties', 'DDP landed clearance estimate', fmtMoney(selectedOption.customsAndDutyEstimateUsd)]);
  }
  chargeRows.push([
    `TOTAL QUOTED AMOUNT (${currency})`,
    currency === 'USD'
      ? `Valid for ${request.validityDays} days from issue`
      : `FX Rate: 1 USD = ${fxRates[currency]} ${currency} · Valid ${request.validityDays}d`,
    fmtMoney(selectedOption.sellTotalUsd),
  ]);

  autoTable(doc, {
    startY: afterCompY + 10,
    margin: { left: margin, right: margin },
    head: [['Charge Component', 'Basis / Scope', `Amount (${currency})`]],
    body: chargeRows,
    headStyles: {
      fillColor: INDIGO_700,
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: SLATE_900,
    },
    columnStyles: {
      2: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.row.index === chargeRows.length - 1) {
        data.cell.styles.fillColor = [238, 242, 255];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = INDIGO_700;
      }
    },
  });

  const afterBreakdownY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterCompY + 140) + 22;

  // Incoterms & Conditions Box
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_200);
  doc.roundedRect(margin, afterBreakdownY, pageWidth - margin * 2, 92, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_900);
  doc.text(`INCOTERMS® 2020 SUMMARY (${incotermRule.code} — ${incotermRule.name}) & TERMS`, margin + 12, afterBreakdownY + 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_600);
  const termsLines = [
    `• Risk Transfer Point: ${incotermRule.riskTransferPoint} | Insurance: ${incotermRule.insuranceRequired}.`,
    `• Free Time: ${selectedOption.freeTimeDemurrageDays} days port demurrage and ${selectedOption.freeTimeDetentionDays} days equipment detention included; standard carrier tariff applies thereafter.`,
    `• Rates subject to space/equipment availability and General Rate Increases (GRI) at time of booking confirmation.`,
    request.notes ? `• Special Notes: ${request.notes}` : '• Generated locally via SeaFlow Freight Forwarder Modeling Suite (zero external transmission).',
  ];
  let lineY = afterBreakdownY + 34;
  for (const line of termsLines) {
    const wrapped = doc.splitTextToSize(line, pageWidth - margin * 2 - 24);
    doc.text(wrapped, margin + 12, lineY);
    lineY += wrapped.length * 11 + 3;
  }

  const safeSlug = request.quoteRef.replace(/[^a-zA-Z0-9-_]+/g, '-');
  const fileName = `Freight-Quote-${safeSlug}${currency !== 'USD' ? `-${currency}` : ''}.pdf`;
  return { doc, fileName };
}

export async function generateCustomerFreightQuotePdfBlob(
  request: FreightQuoteRequest,
  options: EvaluatedCarrierOption[],
  selectedOption: EvaluatedCarrierOption,
  currencyOptions?: QuotePdfCurrencyOptions
): Promise<{ fileName: string; blob: Blob }> {
  const { doc, fileName } = await buildCustomerFreightQuotePdfDoc(
    request,
    options,
    selectedOption,
    currencyOptions
  );
  return { fileName, blob: doc.output('blob') };
}

export async function exportCustomerFreightQuotePdf(
  request: FreightQuoteRequest,
  options: EvaluatedCarrierOption[],
  selectedOption: EvaluatedCarrierOption,
  currencyOptions?: QuotePdfCurrencyOptions
): Promise<string> {
  const { doc, fileName } = await buildCustomerFreightQuotePdfDoc(
    request,
    options,
    selectedOption,
    currencyOptions
  );
  doc.save(fileName);
  return fileName;
}
