export const bookingRequestForm = {
  "schemaVersion": 8,
  "exporter": {
    "name": "form-js",
    "version": "1.4.0"
  },
  "components": [
    {
      "type": "textfield",
      "key": "GSID",
      "label": "Global Shipment ID (GSID)",
      "validate": { "required": true, "pattern": "^.+$" }
    },
    {
      "type": "textfield",
      "key": "Shipper_Name",
      "label": "Shipper Name",
      "validate": { "required": true }
    },
    {
      "type": "textfield",
      "key": "Consignee_Name",
      "label": "Consignee Name",
      "validate": { "required": true }
    },
    {
      "type": "select",
      "key": "POL",
      "label": "Port of Loading",
      "values": [
        { "label": "Shanghai (CNSHA)", "value": "CNSHA" },
        { "label": "Hamburg (DEHAM)", "value": "DEHAM" },
        { "label": "Singapore (SGSIN)", "value": "SGSIN" }
      ]
    },
    {
      "type": "select",
      "key": "POD",
      "label": "Port of Discharge",
      "values": [
        { "label": "Barcelona (ESBCN)", "value": "ESBCN" },
        { "label": "New York (USNYC)", "value": "USNYC" },
        { "label": "Rotterdam (NLRTM)", "value": "NLRTM" }
      ]
    },
    {
      "type": "select",
      "key": "Incoterm",
      "label": "Incoterm",
      "values": [
        { "label": "FOB", "value": "FOB" },
        { "label": "EXW", "value": "EXW" },
        { "label": "CIF", "value": "CIF" },
        { "label": "DAP", "value": "DAP" }
      ]
    },
    {
      "type": "select",
      "key": "Container_Type",
      "label": "Container Type",
      "values": [
        { "label": "20DC", "value": "20DC" },
        { "label": "40HC", "value": "40HC" },
        { "label": "45HC", "value": "45HC" }
      ]
    },
    {
      "type": "weightWithUnit",
      "key": "Cargo_Weight",
      "label": "Cargo Gross Weight",
      "defaultUnit": "KG",
      "unitOptions": [
        { "label": "KG (Kilograms)", "value": "KG" },
        { "label": "LBS (Pounds)", "value": "LBS" },
        { "label": "MT (Metric Tons)", "value": "MT" }
      ],
      "validate": { "required": true, "min": 1 }
    }
  ],
  "type": "default",
  "id": "Form_BookingRequest"
};
