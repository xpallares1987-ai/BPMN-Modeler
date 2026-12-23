/**
 * @fileoverview Default Schemas & Freight Forwarding Example Templates - Atlas-Logistics Platform
 * 
 * Provides reference BPMN 2.0 processes, DMN 1.3 decision tables, and form-js definitions
 * covering international multimodal logistics (FCL/LCL ocean, air freight, customs, dangerous goods).
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

// --- BPMN 2.0 PROCESS EXAMPLES ---
import { fclExportBpmn } from './examples/bpmn/fcl-export';
import { freightForwardingBpmn } from './examples/bpmn/freight-forwarding-end-to-end';
import { lclExportBpmn } from './examples/bpmn/lcl-export';
import { airFreightImportBpmn } from './examples/bpmn/air-freight-import';
import { customsClearanceBpmn } from './examples/bpmn/customs-clearance';
import { crossDockTransshipmentBpmn } from './examples/bpmn/cross-dock-transshipment';
import { dangerousGoodsHandlingBpmn } from './examples/bpmn/dangerous-goods-handling';
import { coldChainPharmaBpmn } from './examples/bpmn/cold-chain-pharma';
import { freightClaimsManagementBpmn } from './examples/bpmn/freight-claims-management';
import { iotSensorExceptionBpmn } from './examples/bpmn/iot-sensor-exception';

// --- DMN 1.3 DECISION TABLE EXAMPLES ---
import { activityCostDictionaryDmn } from './examples/dmn/activity-cost-dictionary';
import { carbonEmissionCalculatorDmn } from './examples/dmn/carbon-emission-calculator';
import { freightRateRoutingDmn } from './examples/dmn/freight-rate-routing';
import { freightFeeCalculationDmn } from './examples/dmn/freight-fee-calculation';
import { incotermsLiabilityDmn } from './examples/dmn/incoterms-liability-matrix';
import { dangerousGoodsAcceptanceDmn } from './examples/dmn/dangerous-goods-acceptance';
import { containerDemurrageDmn } from './examples/dmn/container-demurrage-calculator';
import { cargoInsuranceRateDmn } from './examples/dmn/insurance-rate';
import { routingContainerSelectionDmn } from './examples/dmn/routing-container-selection';
import { carrierSelectionDmn } from './examples/dmn/carrier-selection';
import { riskAssessmentDmn } from './examples/dmn/risk-assessment';
import { importDutyCalculatorDmn } from './examples/dmn/import-duty-calculator';

// --- FORM-JS SCHEMAS ---
import { freightQuoteForm } from './examples/form/freight-quote-form';
import { bookingRequestForm } from './examples/form/booking-request';
import { shippingInstructionVgmForm } from './examples/form/shipping-instruction-vgm';
import { dangerousGoodsDeclarationForm } from './examples/form/dangerous-goods-declaration';
import { reeferTemperatureLogForm } from './examples/form/reefer-temperature-log';
import { customsDeclarationForm } from './examples/form/customs-declaration';
import { billOfLadingForm } from './examples/form/bill-of-lading';
import { damageReportForm } from './examples/form/damage-report';

/** Default active BPMN XML template (FCL Ocean Export). */
export const bpmnXml = fclExportBpmn;

/** Default active DMN XML template (Routing & Container Selection). */
export const dmnXml = routingContainerSelectionDmn;

/** Default active Form JSON template (Export Booking Request). */
export const formJson = bookingRequestForm;

const ensureString = (data: any) => typeof data === 'string' ? data : JSON.stringify(data, null, 2);

/**
 * Categorized freight forwarding example schemas for UI selection and template seeding.
 */
export const EXAMPLES = {
  bpmn: [
    { id: 'fcl-export', name: 'FCL Export', data: bpmnXml },
    { id: 'freight-forwarding-end-to-end', name: 'End-to-End Freight', data: freightForwardingBpmn },
    { id: 'lcl-export', name: 'LCL Export', data: lclExportBpmn },
    { id: 'air-freight-import', name: 'Air Freight Import', data: airFreightImportBpmn },
    { id: 'customs-clearance', name: 'Customs Clearance', data: customsClearanceBpmn },
    { id: 'cross-dock-transshipment', name: 'Cross-Dock Transshipment', data: crossDockTransshipmentBpmn },
    { id: 'dangerous-goods-handling', name: 'Dangerous Goods Handling', data: dangerousGoodsHandlingBpmn },
    { id: 'cold-chain-pharma', name: 'Cold Chain Pharma', data: coldChainPharmaBpmn },
    { id: 'freight-claims-management', name: 'Freight Claims Management', data: freightClaimsManagementBpmn },
    { id: 'iot-sensor-exception', name: 'IoT Sensor Exception', data: iotSensorExceptionBpmn }
  ],
  dmn: [
    { id: 'activity-cost-dictionary', name: 'Activity Cost Dictionary', data: activityCostDictionaryDmn },
    { id: 'carbon-emission-calculator', name: 'Scope 3 Carbon Emission Calculator', data: carbonEmissionCalculatorDmn },
    { id: 'freight-rate-routing', name: 'Freight Rate Routing Optimization', data: freightRateRoutingDmn },
    { id: 'freight-fee-calculation', name: 'Freight Fee Calculation', data: freightFeeCalculationDmn },
    { id: 'incoterms-liability-matrix', name: 'Incoterms 2020 Liability Matrix', data: incotermsLiabilityDmn },
    { id: 'dangerous-goods-acceptance', name: 'DG Modal Acceptance & Surcharge', data: dangerousGoodsAcceptanceDmn },
    { id: 'container-demurrage-calculator', name: 'Demurrage & Detention Free-Time', data: containerDemurrageDmn },
    { id: 'insurance-rate', name: 'Cargo Marine Insurance Rate', data: cargoInsuranceRateDmn },
    { id: 'routing-container-selection', name: 'Routing & Container Selection', data: routingContainerSelectionDmn },
    { id: 'carrier-selection', name: 'Ocean Carrier Selection', data: carrierSelectionDmn },
    { id: 'risk-assessment', name: 'Customs Risk Assessment', data: riskAssessmentDmn },
    { id: 'import-duty-calculator', name: 'Import Duty Calculator', data: importDutyCalculatorDmn }
  ],
  form: [
    { id: 'freight-quote-form', name: 'Freight Instant Quote Form', data: ensureString(freightQuoteForm) },
    { id: 'booking-request', name: 'Export Booking Request Form', data: ensureString(bookingRequestForm) },
    { id: 'shipping-instruction-vgm', name: 'SOLAS VGM & Shipping Instruction', data: ensureString(shippingInstructionVgmForm) },
    { id: 'dangerous-goods-declaration', name: 'Dangerous Goods Transport Declaration', data: ensureString(dangerousGoodsDeclarationForm) },
    { id: 'reefer-temperature-log', name: 'Reefer Cold Chain Inspection Log', data: ensureString(reeferTemperatureLogForm) },
    { id: 'customs-declaration', name: 'Customs Import Declaration', data: ensureString(customsDeclarationForm) },
    { id: 'bill-of-lading', name: 'Multimodal Bill of Lading', data: ensureString(billOfLadingForm) },
    { id: 'damage-report', name: 'Cargo Exception / Damage Report', data: ensureString(damageReportForm) }
  ]
};
