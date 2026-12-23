export const billOfLadingForm = JSON.stringify({
  "schemaVersion": 8,
  "exporter": {
    "name": "form-js",
    "version": "1.4.0"
  },
  "components": [
    {
      "type": "text",
      "text": "# Bill of Lading (BoL)",
      "id": "Field_Title"
    },
    {
      "type": "textfield",
      "label": "Shipper Name",
      "key": "shipperName",
      "id": "Field_Shipper",
      "validate": {
        "required": true
      }
    },
    {
      "type": "textfield",
      "label": "Consignee Name",
      "key": "consigneeName",
      "id": "Field_Consignee",
      "validate": {
        "required": true
      }
    },
    {
      "type": "textfield",
      "label": "Vessel/Voyage",
      "key": "vesselVoyage",
      "id": "Field_Vessel",
      "validate": {
        "required": true
      }
    },
    {
      "type": "textfield",
      "label": "Port of Loading",
      "key": "pol",
      "id": "Field_POL"
    },
    {
      "type": "textfield",
      "label": "Port of Discharge",
      "key": "pod",
      "id": "Field_POD"
    },
    {
      "type": "textarea",
      "label": "Description of Goods",
      "key": "goodsDescription",
      "id": "Field_Goods"
    }
  ]
}, null, 2);
