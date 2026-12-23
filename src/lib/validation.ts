/**
 * @fileoverview Enterprise SCM Validation & Sanitization Engine - Atlas-Logistics Platform
 * 
 * Provides production-grade schema validation adhering to Level-AAA SCM architectural requirements:
 * - BPMN 2.0 / DMN 1.3 XML syntax & structure validation
 * - form-js JSON schema validation
 * - Zod-based Enterprise SCM Domain Schemas:
 *   * GSID (Global Shipment Identifier) formatting & Spain Forwarding Reference uniqueness rule
 *   * Dangerous Goods (Hazmat / IMO / UN / Packing Group) strict criteria
 *   * Bill of Lading (BL/HBL) release blocking on unpaid invoices
 *   * Multi-leg routing sequence validation
 *   * Customs channel lifecycle state decoupling
 * - Enterprise Sanitization routines against XSS and SQL injection
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import Ajv from 'ajv';
import { XMLValidator } from 'fast-xml-parser';
import { z } from 'zod';

const ajv = new Ajv();

const formJsSchema = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'number' },
    type: { type: 'string' },
    components: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          type: { type: 'string' }
        },
        required: ['type']
      }
    }
  },
  required: ['components', 'type']
};

export const validateFormSchema = ajv.compile(formJsSchema);

/**
 * Validates BPMN 2.0 XML string syntax and checks for mandatory definitions element.
 *
 * @param xml - The raw XML content of the BPMN diagram.
 * @returns Array of validation error strings, empty if valid.
 */
export const validateBpmn = (xml: string): string[] => {
  const errors: string[] = [];
  if (!xml || typeof xml !== 'string' || xml.trim() === '') {
    errors.push('BPMN file is empty');
    return errors;
  }
  
  // Advanced XML validation with fast-xml-parser
  const validationResult = XMLValidator.validate(xml);
  if (validationResult !== true) {
    errors.push(`XML Syntax Error: ${validationResult.err?.msg || 'Invalid syntax'} (Line ${validationResult.err?.line || 'unknown'})`);
    return errors;
  }
  
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "application/xml");
    const errorNode = doc.querySelector("parsererror");
    if (errorNode) {
      errors.push('Invalid XML format: ' + errorNode.textContent);
      return errors;
    }

    // Check for root definitions element
    const rootName = doc.documentElement?.localName?.toLowerCase();
    if (rootName !== 'definitions' && !xml.includes('definitions') && !xml.includes('BPMNDiagram')) {
      errors.push('Invalid BPMN file: Root <definitions> element missing');
    }
  } catch (e: any) {
    errors.push('Failed to parse XML: ' + (e?.message || 'Unknown parser error'));
    return errors;
  }

  return errors;
};

/**
 * Validates DMN 1.3 XML string syntax and root structure.
 *
 * @param xml - The raw XML content of the DMN decision table or DRD.
 * @returns Array of validation error strings, empty if valid.
 */
export const validateDmn = (xml: string): string[] => {
  const errors: string[] = [];
  if (!xml || typeof xml !== 'string' || xml.trim() === '') {
    errors.push('DMN file is empty');
    return errors;
  }

  // Advanced XML validation with fast-xml-parser
  const validationResult = XMLValidator.validate(xml);
  if (validationResult !== true) {
    errors.push(`XML Syntax Error: ${validationResult.err?.msg || 'Invalid syntax'} (Line ${validationResult.err?.line || 'unknown'})`);
    return errors;
  }
  
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "application/xml");
    const errorNode = doc.querySelector("parsererror");
    if (errorNode) {
      errors.push('Invalid XML format: ' + errorNode.textContent);
      return errors;
    }

    // Check for DMN definitions or decision
    const rootName = doc.documentElement?.localName?.toLowerCase();
    if (rootName !== 'definitions' && !xml.includes('definitions') && !xml.includes('decision')) {
      errors.push('Invalid DMN file: <definitions> element missing');
    }
  } catch (e: any) {
    errors.push('Failed to parse XML: ' + (e?.message || 'Unknown parser error'));
    return errors;
  }

  return errors;
};

/**
 * Validates form-js JSON definition string.
 *
 * @param jsonStr - The serialized JSON schema of the Form.
 * @returns Array of validation error messages.
 */
export const validateForm = (jsonStr: string): string[] => {
  const errors: string[] = [];
  if (!jsonStr || typeof jsonStr !== 'string' || jsonStr.trim() === '') {
    errors.push('Form JSON file is empty');
    return errors;
  }
  try {
    const schema = JSON.parse(jsonStr);
    
    if (typeof schema !== 'object' || schema === null) {
      errors.push('Invalid JSON structure: Schema must be an object');
      return errors;
    }

    // Check components
    if (!Array.isArray(schema.components)) {
      errors.push('Invalid Form schema: components array is required');
    }
  } catch (e: any) {
    errors.push('Invalid JSON format: ' + (e?.message || 'Syntax error'));
  }
  return errors;
};

// ============================================================================
// ENTERPRISE SCM DOMAIN VALIDATION (ZOD)
// ============================================================================

/**
 * Immutable Global Shipment Identifier (GSID) Schema.
 * Format requirement: standard enterprise notation `GSID-YYYY-[COUNTRY/PORT]-[ID]`.
 */
export const gsidSchema = z.string()
  .min(8, 'GSID is too short')
  .max(64, 'GSID exceeds maximum length of 64 characters')
  .regex(/^GSID-[A-Z0-9_-]+$/, 'GSID must adhere to standard format GSID-[PREFIX]-[IDENTIFIER]');

/**
 * Spanish Forwarding Reference Record Schema.
 */
export const forwardingReferenceRecordSchema = z.object({
  id: z.string().min(1),
  gsid: gsidSchema,
  referenceNumber: z.string().min(3).max(64),
  countryCode: z.string().length(2).toUpperCase(),
  forwarderTaxId: z.string().min(5).max(32),
  forwarderName: z.string().min(2).max(120),
  registeredAt: z.string().or(z.date()).optional()
});

export type ForwardingReferenceRecord = z.infer<typeof forwardingReferenceRecordSchema>;

/**
 * Audit result interface for SCM domain compliance checks.
 */
export interface ScmComplianceAuditResult {
  isValid: boolean;
  severity: 'INFO' | 'WARNING' | 'CRITICAL_OPERATIONAL_ERROR';
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Critical Domain Rule 1: A single GSID cannot have more than one Forwarding Reference in Spain (ES).
 * Duplication must be flagged as CRITICAL_OPERATIONAL_ERROR (High Priority).
 *
 * @param gsid - Target Global Shipment ID being checked.
 * @param references - Array of all registered forwarding references in the system.
 * @returns ScmComplianceAuditResult detailing if rule passed or failed.
 */
export const auditSpanishForwardingRefUniqueness = (
  gsid: string,
  references: ForwardingReferenceRecord[]
): ScmComplianceAuditResult => {
  if (!gsid || !Array.isArray(references)) {
    return {
      isValid: true,
      severity: 'INFO',
      code: 'ES_FORWARDING_REF_EMPTY',
      message: 'No forwarding references provided for audit.'
    };
  }

  const normalizedGsid = gsid.trim().toUpperCase();
  const matchingSpanishRefs = references.filter(
    ref => ref && ref.gsid && ref.gsid.trim().toUpperCase() === normalizedGsid && (ref.countryCode || '').trim().toUpperCase() === 'ES'
  );

  if (matchingSpanishRefs.length > 1) {
    return {
      isValid: false,
      severity: 'CRITICAL_OPERATIONAL_ERROR',
      code: 'ES_DUPLICATE_FORWARDING_REF',
      message: `Critical Operational Error (ALTA): GSID ${gsid} has ${matchingSpanishRefs.length} duplicate Forwarding References registered in Spain. Strict Spanish maritime & customs jurisdiction permits only 1 active Forwarding Reference per shipment.`,
      details: {
        gsid,
        countryCode: 'ES',
        conflictingReferences: matchingSpanishRefs.map(r => r.referenceNumber)
      }
    };
  }

  return {
    isValid: true,
    severity: 'INFO',
    code: 'ES_FORWARDING_REF_VALID',
    message: `Forwarding Reference compliance verified for GSID ${gsid} in Spain.`
  };
};

/**
 * Dangerous Goods (Hazmat) IMO/IMDG/ADR Schema validation.
 */
export const dangerousGoodsZodSchema = z.object({
  gsid: gsidSchema,
  unNumber: z.string().regex(/^UN\d{4}$/, 'UN Number must follow UNxxxx 4-digit code format (e.g. UN1993, UN1203)'),
  properShippingName: z.string().min(3, 'Proper Shipping Name is mandatory for Hazmat compliance'),
  technicalName: z.string().optional(),
  hazardClass: z.enum([
    '1.1', '1.2', '1.3', '1.4', '1.5', '1.6',
    '2.1', '2.2', '2.3',
    '3',
    '4.1', '4.2', '4.3',
    '5.1', '5.2',
    '6.1', '6.2',
    '7',
    '8',
    '9'
  ], {
    message: 'Invalid IMO/IMDG hazard class. Must be a valid IMO Class (1-9).'
  }),
  subsidiaryRisks: z.string().optional(),
  packingGroup: z.enum(['I', 'II', 'III'], {
    message: 'Packing Group must be I (Great Danger), II (Medium Danger), or III (Minor Danger).'
  }),
  flashPointCelsius: z.number().optional(),
  isMarinePollutant: z.boolean().default(false),
  emergencyContactPhone: z.string().min(7, 'Emergency contact phone (24/7) is legally mandatory for Hazmat manifests'),
  netMassKg: z.number().positive('Net explosive/chemical mass must be positive')
}).refine(data => {
  // If hazard class is 3 (Flammable Liquid), flash point in Celsius is strictly mandatory
  if (data.hazardClass === '3') {
    return data.flashPointCelsius !== undefined && !isNaN(data.flashPointCelsius);
  }
  return true;
}, {
  message: 'Flash Point in °C is mandatory for IMO Class 3 (Flammable Liquids)',
  path: ['flashPointCelsius']
});

export type DangerousGoodsDeclaration = z.infer<typeof dangerousGoodsZodSchema>;

/**
 * Bill of Lading (BL/HBL) Issuance Validation Rule:
 * Legally blocks release of original negotiable Bills of Lading if unpaid freight invoices exist.
 *
 * @param hasUnpaidInvoices - Flag indicating if pending freight/customs disbursements remain open.
 * @param requestedAction - Action requested ('ISSUE_ORIGINAL_BL' | 'WAYBILL_RELEASE' | 'AMEND')
 * @returns Compliance check result.
 */
export const validateBillOfLadingRelease = (
  hasUnpaidInvoices: boolean,
  requestedAction: 'ISSUE_ORIGINAL_BL' | 'WAYBILL_RELEASE' | 'AMEND'
): ScmComplianceAuditResult => {
  if (hasUnpaidInvoices && (requestedAction === 'ISSUE_ORIGINAL_BL' || requestedAction === 'WAYBILL_RELEASE')) {
    return {
      isValid: false,
      severity: 'CRITICAL_OPERATIONAL_ERROR',
      code: 'BL_FINANCIAL_EMBARGO_HOLD',
      message: 'Bill of Lading emission legally BLOCKED: Open unpaid invoices detected on this shipment. Commercial maritime release withheld until credit clearance.',
      details: { requestedAction, hasUnpaidInvoices }
    };
  }

  return {
    isValid: true,
    severity: 'INFO',
    code: 'BL_RELEASE_PERMITTED',
    message: 'Bill of Lading release approved from financial perspective.'
  };
};

/**
 * Customs Channel Decoupling Audit.
 * Ensures customs states (Green, Orange, Red) remain independent from physical carrier milestones (ATA/ATS).
 */
export const validateCustomsChannelStatus = (
  channel: 'GREEN' | 'ORANGE' | 'RED',
  physicalMilestone: 'PRE_ARRIVAL' | 'VESSEL_ARRIVED' | 'DISCHARGED' | 'GATE_OUT'
): ScmComplianceAuditResult => {
  // Under European Union Union Customs Code (UCC/CAU), clearance channel can be assigned prior to physical ATA
  return {
    isValid: true,
    severity: channel === 'RED' ? 'WARNING' : 'INFO',
    code: `CUSTOMS_CHANNEL_${channel}`,
    message: `Customs clearance channel ${channel} processed independently of milestone ${physicalMilestone}.`,
    details: { channel, physicalMilestone }
  };
};

// ============================================================================
// SECURITY SANITIZATION UTILITIES (XSS & SQL INJECTION PROTECTION)
// ============================================================================

/**
 * Sanitizes user-supplied string input against Cross-Site Scripting (XSS).
 *
 * @param input - Untrusted string from user input, API payload, or imported EML/MSG text.
 * @returns Safe sanitized string.
 */
export const sanitizeInput = (input: string): string => {
  if (typeof input !== 'string') return '';
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
};

/**
 * Validates and sanitizes SQL identifiers (table names, column names) to prevent SQL injection.
 *
 * @param identifier - SQL identifier name.
 * @returns Validated identifier.
 * @throws Error if identifier contains illegal characters.
 */
export const sanitizeSqlIdentifier = (identifier: string): string => {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(identifier)) {
    throw new Error(`Potential SQL Injection detected: Illegal identifier "${identifier}"`);
  }
  return identifier;
};
