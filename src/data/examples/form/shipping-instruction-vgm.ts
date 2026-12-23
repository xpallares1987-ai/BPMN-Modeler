export const shippingInstructionVgmForm = {
  "schemaVersion": 8,
  "exporter": {
    "name": "form-js",
    "version": "1.4.0"
  },
  "components": [
    {
      "type": "text",
      "id": "Field_VGM_Header",
      "text": "# SOLAS Verified Gross Mass (VGM) & Shipping Instruction"
    },
    {
      "type": "textfield",
      "id": "Field_BookingRef",
      "key": "carrierBookingReference",
      "label": "Ocean Carrier Booking Reference",
      "validate": { "required": true }
    },
    {
      "type": "textfield",
      "id": "Field_ContainerNo",
      "key": "containerNumber",
      "label": "Container ISO Number (4 letters + 7 digits)",
      "validate": { "required": true }
    },
    {
      "type": "textfield",
      "id": "Field_HighSecuritySeal",
      "key": "boltSealNumber",
      "label": "ISO 17712 High-Security Bolt Seal Number",
      "validate": { "required": true }
    },
    {
      "type": "select",
      "id": "Field_VGMMethod",
      "key": "vgmDeterminationMethod",
      "label": "SOLAS VGM Determination Method",
      "values": [
        { "label": "Method 1: Weighing the packed and sealed container on calibrated weighbridge", "value": "method_1" },
        { "label": "Method 2: Calculating tare weight + individual cargo/dunnage/pallet packages", "value": "method_2" }
      ],
      "validate": { "required": true }
    },
    {
      "type": "weightWithUnit",
      "id": "Field_VGMWeight",
      "key": "verifiedGrossMass",
      "label": "Verified Gross Mass (VGM)",
      "defaultUnit": "KG",
      "unitOptions": [
        { "label": "KG (Kilograms)", "value": "KG" },
        { "label": "LBS (Pounds)", "value": "LBS" }
      ],
      "validate": { "required": true, "min": 100 }
    },
    {
      "type": "textfield",
      "id": "Field_WeighingStation",
      "key": "certifiedWeighingStationId",
      "label": "Certified Scale / Weighing Station Registration No."
    },
    {
      "type": "textfield",
      "id": "Field_AuthorizedSignatory",
      "key": "authorizedSignatoryName",
      "label": "Full Name of Authorized Signatory (Shipper / Forwarder)",
      "validate": { "required": true }
    }
  ],
  "type": "default",
  "id": "Form_SOLAS_VGM"
};
