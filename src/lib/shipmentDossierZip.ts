/**
 * @fileoverview Bundles Customer Freight Quote PDF, Commercial Invoice PDF,
 * Export Packing List PDF, Ocean Bill of Lading (B/L) PDF, and Incoterms 2020
 * cost-split CSV + manifest README into a single client-side Shipment Dossier ZIP.
 */

import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import {
  calculateIncotermCostBreakdown,
  getDefaultIncotermCostAssumptions,
  getIncotermRule,
  type CarrierRateCard,
  type EvaluatedCarrierOption,
  type FreightQuoteRequest,
  type IncotermLocalCostAssumptions,
} from './freightQuoteEngine';
import {
  generateCustomerFreightQuotePdfBlob,
  type QuotePdfCurrencyOptions,
} from './freightQuotePdf';
import {
  generateBillOfLadingPdfBlob,
  generateCommercialInvoicePdfBlob,
  generatePackingListPdfBlob,
  type ShippingDocumentPayload,
} from './shippingDocumentPdf';

const PORT_LABELS: Record<string, string> = {
  CNSHA: 'Shanghai, China',
  CNSZX: 'Shenzhen, China',
  SGSIN: 'Singapore',
  NLRTM: 'Rotterdam, Netherlands',
  ESBCN: 'Barcelona, Spain',
  DEHAM: 'Hamburg, Germany',
  USLAX: 'Los Angeles, USA',
  USNYC: 'New York, USA',
};

function parseLanePorts(tradeLane: string): {
  polCode: string;
  polName: string;
  podCode: string;
  podName: string;
} {
  const parts = tradeLane.split(/→|->/).map((s) => s.trim().toUpperCase());
  const polCode = parts[0] || 'CNSHA';
  const podCode = parts[1] || 'NLRTM';
  return {
    polCode,
    polName: PORT_LABELS[polCode] || polCode,
    podCode,
    podName: PORT_LABELS[podCode] || podCode,
  };
}

export interface ShipmentDossierZipParams {
  request: FreightQuoteRequest;
  options: EvaluatedCarrierOption[];
  selectedOption: EvaluatedCarrierOption;
  selectedRateCard: CarrierRateCard | null;
  assumptions?: IncotermLocalCostAssumptions;
  currencyOptions?: QuotePdfCurrencyOptions;
}

export async function exportShipmentDossierZip(
  params: ShipmentDossierZipParams
): Promise<{ fileName: string; filesIncluded: string[]; sizeBytes: number }> {
  const { request, options, selectedOption, currencyOptions } = params;
  const activeUnitCount =
    request.equipmentType === 'LCL'
      ? Math.max(1, request.lclCbm)
      : Math.max(1, request.containerCount);
  const assumptions =
    params.assumptions ?? getDefaultIncotermCostAssumptions(request.equipmentType, activeUnitCount);

  const { polCode, polName, podCode, podName } = parseLanePorts(request.tradeLane);
  const incotermRule = getIncotermRule(request.incoterm);
  const breakdown = calculateIncotermCostBreakdown({
    incoterm: request.incoterm,
    cargoValueUsd: request.cargoValueUsd,
    equipmentType: request.equipmentType,
    unitCount: activeUnitCount,
    oceanAndSurchargesUsd: selectedOption.oceanBaseUsd + selectedOption.bafAndSurchargesUsd,
    originThcUsd: selectedOption.originChargesUsd,
    destThcUsd: selectedOption.destChargesUsd,
    assumptions,
  });

  const containerSize: '20DC' | '40DC' | '40HC' =
    request.equipmentType === '20DC' || request.equipmentType === '40DC'
      ? request.equipmentType
      : '40HC';
  const containerCount = request.equipmentType === 'LCL' ? 1 : Math.max(1, request.containerCount);
  const estCbm =
    request.equipmentType === 'LCL'
      ? Math.max(1, request.lclCbm)
      : containerSize === '20DC'
        ? containerCount * 28
        : containerSize === '40DC'
          ? containerCount * 56
          : containerCount * 66;
  const estGrossWeightKg = Math.round(estCbm * 265);

  const docPayload: ShippingDocumentPayload = {
    documentNumber: request.quoteRef,
    issueDate: new Date().toISOString().slice(0, 10),
    shipperName: 'SeaFlow Verified Exporter Ltd.',
    shipperAddress: `${polName} Export Free Trade Zone, Terminal Gate 4`,
    consigneeName: request.customerName || 'Valued Shipper',
    consigneeAddress: `${podName} Distribution & Customs Receiving Hub`,
    polCode,
    polName,
    podCode,
    podName,
    carrierName: selectedOption.carrier,
    serviceLoop: selectedOption.serviceLoop,
    incoterm: request.incoterm,
    containerSize,
    containerCount,
    cargoDescription:
      request.equipmentType === 'LCL'
        ? `Consolidated General Cargo (${request.lclCbm} CBM)`
        : `Commercial Containerized Cargo (${containerCount} × ${containerSize})`,
    hsCode: '8541.43',
    grossWeightKg: estGrossWeightKg,
    volumeCbm: estCbm,
    isHazardous: false,
    declaredCargoValueUsd: request.cargoValueUsd,
    oceanFreightUsd: selectedOption.oceanBaseUsd + selectedOption.bafAndSurchargesUsd,
    totalLandedCostUsd: breakdown.totalLandedCostUsd,
    customsDutyUsd: breakdown.importDutyUsd,
    importVatUsd: breakdown.importVatUsd,
    transitDays: selectedOption.transitDays,
    matchedDmnRuleSummary: `${selectedOption.carrier} (${selectedOption.alliance}) · ${request.incoterm}`,
  };

  const [quotePdf, invoicePdf, packingListPdf, bolPdf] = await Promise.all([
    generateCustomerFreightQuotePdfBlob(request, options, selectedOption, currencyOptions),
    generateCommercialInvoicePdfBlob(docPayload),
    generatePackingListPdfBlob(docPayload),
    generateBillOfLadingPdfBlob(docPayload),
  ]);

  const zip = new JSZip();
  zip.file(quotePdf.fileName, quotePdf.blob);
  zip.file(invoicePdf.fileName, invoicePdf.blob);
  zip.file(packingListPdf.fileName, packingListPdf.blob);
  zip.file(bolPdf.fileName, bolPdf.blob);

  const csvHeader = 'Stage,Cost Component,Location,Total USD,Seller USD,Buyer USD,Paid By,Risk Bearer\n';
  const csvRows = breakdown.stages
    .map(
      (stage) =>
        `"${stage.shortLabel}","${stage.label.replace(/"/g, '""')}","${stage.locationTag}",${stage.totalUsd.toFixed(2)},${stage.sellerUsd.toFixed(2)},${stage.buyerUsd.toFixed(2)},"${stage.costParty}","${stage.riskBearer}"`
    )
    .join('\n');
  const csvFileName = `Incoterms-2020-Split-${request.quoteRef.replace(/[^a-zA-Z0-9-_]+/g, '-')}.csv`;
  zip.file(csvFileName, csvHeader + csvRows + '\n');

  const readmeText = [
    `SeaFlow Shipment Dossier — ${request.quoteRef}`,
    `Generated: ${new Date().toISOString()}`,
    `==================================================`,
    `Customer: ${request.customerName}`,
    `Trade Lane: ${request.tradeLane} (${polName} -> ${podName})`,
    `Carrier: ${selectedOption.carrier} (${selectedOption.serviceLoop})`,
    `Transit Time: ${selectedOption.transitDays} days`,
    `Equipment: ${request.equipmentType === 'LCL' ? `LCL ${request.lclCbm} CBM` : `${request.containerCount} x ${request.equipmentType}`}`,
    `Incoterms® 2020: ${incotermRule.code} — ${incotermRule.name}`,
    `Risk Transfer Point: ${incotermRule.riskTransferPoint}`,
    `Seller Logistics & Tax Share (USD): $${breakdown.sellerLogisticsUsd.toLocaleString()} (${breakdown.sellerSharePct.toFixed(1)}%)`,
    `Buyer Logistics & Tax Share (USD): $${breakdown.buyerLogisticsUsd.toLocaleString()} (${breakdown.buyerSharePct.toFixed(1)}%)`,
    `Total Door-to-Door Landed Estimate (USD): $${breakdown.totalLandedCostUsd.toLocaleString()}`,
    `Display Currency: ${currencyOptions?.currency ?? 'USD'}`,
    ``,
    `Included Files:`,
    `1. ${quotePdf.fileName} (Customer Sell Rates Only)`,
    `2. ${invoicePdf.fileName}`,
    `3. ${packingListPdf.fileName}`,
    `4. ${bolPdf.fileName}`,
    `5. ${csvFileName}`,
    ``,
    `NOTE: Internal forwarder buy costs and gross margins are intentionally excluded from this customer-ready dossier.`,
  ].join('\n');
  zip.file('DOSSIER-README.txt', readmeText);

  const safeRef = request.quoteRef.replace(/[^a-zA-Z0-9-_]+/g, '-') || 'SHIPMENT';
  const fileName = `Shipment-Dossier-${safeRef}.zip`;
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  saveAs(zipBlob, fileName);

  return {
    fileName,
    filesIncluded: [
      quotePdf.fileName,
      invoicePdf.fileName,
      packingListPdf.fileName,
      bolPdf.fileName,
      csvFileName,
      'DOSSIER-README.txt',
    ],
    sizeBytes: zipBlob.size,
  };
}
