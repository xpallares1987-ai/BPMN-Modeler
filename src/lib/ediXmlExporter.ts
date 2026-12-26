/**
 * @fileoverview Standards-aligned EDI (UN/EDIFACT IFTMBF / IFTMCS) and XML
 * Booking / Shipping Instruction exporter with strict XML escaping.
 */

export interface EdiBookingPayload {
  bookingRef: string;
  quoteRef?: string;
  customerName: string;
  shipperName: string;
  consigneeName: string;
  carrier: string;
  tradeLane: string;
  polCode: string;
  podCode: string;
  equipmentType: string;
  containerCount: number;
  incoterm: string;
  etdIso: string;
  etaIso: string;
  grossWeightKg: number;
  volumeCbm: number;
  commodityDescription: string;
  hsCode?: string;
  isHazmat?: boolean;
}

export type EdiExportFormat = 'edifact-iftmbf' | 'edifact-iftmcs' | 'xml-booking';

export function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeEdiValue(value: string): string {
  // Escape EDIFACT release character and structural delimiters (: + ' ?)
  return String(value)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\?/g, '??')
    .replace(/:/g, '?:')
    .replace(/\+/g, '?+')
    .replace(/'/g, "?'")
    .trim();
}

function formatEdiDate(isoDate: string): string {
  const digits = String(isoDate).replace(/[^0-9]/g, '');
  return digits.length >= 8 ? digits.slice(0, 8) : '20260101';
}

export function generateEdifactMessage(
  payload: EdiBookingPayload,
  messageType: 'IFTMBF' | 'IFTMCS'
): string {
  const now = new Date();
  const stampDate = now.toISOString().slice(2, 10).replace(/-/g, '');
  const stampTime = now.toISOString().slice(11, 16).replace(/:/g, '');
  const ctrlRef = sanitizeEdiValue(payload.bookingRef).replace(/[^A-Z0-9]/gi, '').slice(0, 14) || 'REF001';
  const msgLabel = messageType === 'IFTMBF' ? '335' : '340';
  const weight = Math.max(0, Math.round(payload.grossWeightKg));
  const cbm = Math.max(0, Number(payload.volumeCbm.toFixed(2)));
  const count = Math.max(1, Math.round(payload.containerCount));

  const segments: string[] = [
    `UNA:+.? '`,
    `UNB+UNOC:3+${sanitizeEdiValue(payload.shipperName).slice(0, 20).toUpperCase()}+${sanitizeEdiValue(payload.carrier).slice(0, 20).toUpperCase()}+${stampDate}:${stampTime}+${ctrlRef}'`,
    `UNH+1+${messageType}:D:99B:UN'`,
    `BGM+${msgLabel}+${sanitizeEdiValue(payload.bookingRef)}+9'`,
    `DTM+137:${formatEdiDate(payload.etdIso)}:102'`,
    `DTM+132:${formatEdiDate(payload.etaIso)}:102'`,
    `TOD+6++${sanitizeEdiValue(payload.incoterm)}'`,
    `RFF+BN:${sanitizeEdiValue(payload.bookingRef)}'`,
    ...(payload.quoteRef ? [`RFF+QT:${sanitizeEdiValue(payload.quoteRef)}'`] : []),
    `LOC+9+${sanitizeEdiValue(payload.polCode).slice(0, 5).toUpperCase()}:139:6'`,
    `LOC+11+${sanitizeEdiValue(payload.podCode).slice(0, 5).toUpperCase()}:139:6'`,
    `NAD+CZ+${sanitizeEdiValue(payload.shipperName)}'`,
    `NAD+CN+${sanitizeEdiValue(payload.consigneeName)}'`,
    `NAD+CA+${sanitizeEdiValue(payload.carrier)}'`,
    `GID+1+${count}:CT'`,
    `FTX+AAA+++${sanitizeEdiValue(payload.commodityDescription).slice(0, 70)}'`,
    ...(payload.hsCode ? [`PCI+30+${sanitizeEdiValue(payload.hsCode)}'`] : []),
    `MEA+AAE+G+KGM:${weight}'`,
    `MEA+AAE+AAW+MTQ:${cbm}'`,
    `EQD+CN++${sanitizeEdiValue(payload.equipmentType)}:102:5'`,
    `EQN+${count}'`,
    ...(payload.isHazmat ? [`DGS+IMD'`] : []),
  ];

  // Segment count inside UNH..UNT inclusive
  const bodySegmentCount = segments.length - 1;
  segments.push(`UNT+${bodySegmentCount}+1'`);
  segments.push(`UNZ+1+${ctrlRef}'`);

  return segments.join('\n');
}

export function generateBookingXml(payload: EdiBookingPayload): string {
  const createdAt = new Date().toISOString();
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<ShippingBookingMessage schemaVersion="2.0" generatedAt="${escapeXml(createdAt)}">`,
    `  <Header>`,
    `    <BookingReference>${escapeXml(payload.bookingRef)}</BookingReference>`,
    payload.quoteRef ? `    <QuoteReference>${escapeXml(payload.quoteRef)}</QuoteReference>` : null,
    `    <Carrier>${escapeXml(payload.carrier)}</Carrier>`,
    `    <Incoterm>${escapeXml(payload.incoterm)}</Incoterm>`,
    `    <TradeLane>${escapeXml(payload.tradeLane)}</TradeLane>`,
    `  </Header>`,
    `  <Parties>`,
    `    <Customer>${escapeXml(payload.customerName)}</Customer>`,
    `    <Shipper>${escapeXml(payload.shipperName)}</Shipper>`,
    `    <Consignee>${escapeXml(payload.consigneeName)}</Consignee>`,
    `  </Parties>`,
    `  <Routing>`,
    `    <PortOfLoading>${escapeXml(payload.polCode)}</PortOfLoading>`,
    `    <PortOfDischarge>${escapeXml(payload.podCode)}</PortOfDischarge>`,
    `    <EstimatedDeparture>${escapeXml(payload.etdIso)}</EstimatedDeparture>`,
    `    <EstimatedArrival>${escapeXml(payload.etaIso)}</EstimatedArrival>`,
    `  </Routing>`,
    `  <Equipment>`,
    `    <Type>${escapeXml(payload.equipmentType)}</Type>`,
    `    <Quantity>${Math.max(1, Math.round(payload.containerCount))}</Quantity>`,
    `  </Equipment>`,
    `  <Cargo>`,
    `    <Description>${escapeXml(payload.commodityDescription)}</Description>`,
    payload.hsCode ? `    <HsCode>${escapeXml(payload.hsCode)}</HsCode>` : null,
    `    <GrossWeightKg>${Math.max(0, Math.round(payload.grossWeightKg))}</GrossWeightKg>`,
    `    <VolumeCbm>${Math.max(0, Number(payload.volumeCbm.toFixed(2)))}</VolumeCbm>`,
    `    <Hazardous>${payload.isHazmat ? 'true' : 'false'}</Hazardous>`,
    `  </Cargo>`,
    `</ShippingBookingMessage>`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export function exportEdiPayload(
  payload: EdiBookingPayload,
  format: EdiExportFormat
): { filename: string; content: string; mimeType: string } {
  const safeRef = payload.bookingRef.replace(/[^A-Za-z0-9_-]/g, '_') || 'booking';
  if (format === 'edifact-iftmbf') {
    return {
      filename: `${safeRef}-IFTMBF.edi`,
      content: generateEdifactMessage(payload, 'IFTMBF'),
      mimeType: 'text/plain;charset=utf-8',
    };
  }
  if (format === 'edifact-iftmcs') {
    return {
      filename: `${safeRef}-IFTMCS.edi`,
      content: generateEdifactMessage(payload, 'IFTMCS'),
      mimeType: 'text/plain;charset=utf-8',
    };
  }
  return {
    filename: `${safeRef}-booking.xml`,
    content: generateBookingXml(payload),
    mimeType: 'application/xml;charset=utf-8',
  };
}
