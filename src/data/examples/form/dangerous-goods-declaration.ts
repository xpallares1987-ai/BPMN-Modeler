export const dangerousGoodsDeclarationForm = {
  "schemaVersion": 8,
  "exporter": {
    "name": "form-js",
    "version": "1.4.0"
  },
  "components": [
    {
      "type": "text",
      "id": "Field_DG_Header",
      "text": "# Dangerous Goods Transport Declaration (IMDG / IATA DGR)"
    },
    {
      "type": "textfield",
      "id": "Field_UNNumber",
      "key": "unNumber",
      "label": "UN Identification Number (e.g., UN1993, UN3480)",
      "validate": { "required": true }
    },
    {
      "type": "textfield",
      "id": "Field_PSN",
      "key": "properShippingName",
      "label": "Proper Shipping Name (PSN)",
      "validate": { "required": true }
    },
    {
      "type": "select",
      "id": "Field_HazardClass",
      "key": "hazardClass",
      "label": "Primary Hazard Class / Division",
      "values": [
        { "label": "Class 1: Explosives", "value": "1" },
        { "label": "Class 2.1: Flammable Gas", "value": "2.1" },
        { "label": "Class 3: Flammable Liquids", "value": "3" },
        { "label": "Class 4.1: Flammable Solids", "value": "4.1" },
        { "label": "Class 5.1: Oxidizers", "value": "5.1" },
        { "label": "Class 6.1: Toxic Substances", "value": "6.1" },
        { "label": "Class 8: Corrosive Substances", "value": "8" },
        { "label": "Class 9: Miscellaneous Dangerous Goods", "value": "9" }
      ],
      "validate": { "required": true }
    },
    {
      "type": "select",
      "id": "Field_PackingGroup",
      "key": "packingGroup",
      "label": "Packaging Group",
      "values": [
        { "label": "PG I (Great Danger)", "value": "PG I" },
        { "label": "PG II (Medium Danger)", "value": "PG II" },
        { "label": "PG III (Minor Danger)", "value": "PG III" },
        { "label": "Not Applicable", "value": "N/A" }
      ]
    },
    {
      "type": "number",
      "id": "Field_FlashPoint",
      "key": "flashPointCelsius",
      "label": "Flash Point (°C, if Class 3)"
    },
    {
      "type": "number",
      "id": "Field_NetQuantity",
      "key": "netQuantityKg",
      "label": "Total Net Dangerous Goods Quantity (KG/L)",
      "validate": { "required": true, "min": 0.1 }
    },
    {
      "type": "textfield",
      "id": "Field_EmergencyContact",
      "key": "emergency24hContact",
      "label": "24/7 Emergency Telephone & Technical Contact (Chemtrec / Local)",
      "validate": { "required": true }
    },
    {
      "type": "checkbox",
      "id": "Field_ShipperDeclaration",
      "key": "shipperCertified",
      "label": "I certify that the materials are properly classified, packaged, marked, and placarded according to applicable international transport regulations."
    }
  ],
  "type": "default",
  "id": "Form_DG_Declaration"
};
