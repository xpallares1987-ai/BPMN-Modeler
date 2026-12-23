export const damageReportForm = {
  "schemaVersion": 8,
  "exporter": {
    "name": "form-js",
    "version": "1.3.1"
  },
  "components": [
    {
      "type": "text",
      "id": "Field_header",
      "text": "# Cargo Exception / Damage Report"
    },
    {
      "type": "textfield",
      "id": "Field_hawb",
      "key": "hawb",
      "label": "House Waybill / Bill of Lading Number",
      "validate": { "required": true }
    },
    {
      "type": "datetime",
      "id": "Field_inspectionDate",
      "key": "inspectionDate",
      "label": "Date of Inspection",
      "validate": { "required": true }
    },
    {
      "type": "select",
      "id": "Field_damageType",
      "key": "damageType",
      "label": "Type of Damage",
      "values": [
        { "label": "Water Damage", "value": "water" },
        { "label": "Crushed / Dented", "value": "crushed" },
        { "label": "Pilferage / Missing", "value": "pilferage" },
        { "label": "Temperature Excursion", "value": "temperature" }
      ]
    },
    {
      "type": "textarea",
      "id": "Field_description",
      "key": "description",
      "label": "Detailed Description of Damage"
    },
    {
      "type": "checkbox",
      "id": "Field_surveyorReq",
      "key": "surveyorRequested",
      "label": "Independent Surveyor Required?"
    }
  ],
  "type": "default",
  "id": "damage_report"
};
