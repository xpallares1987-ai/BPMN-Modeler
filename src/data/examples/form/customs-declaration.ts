export const customsDeclarationForm = {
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
      "validate": { "required": true }
    },
    {
      "type": "textfield",
      "key": "HS_Code",
      "label": "Harmonized System (HS) Code",
      "validate": { "required": true, "pattern": "^\\d{6,10}$" }
    },
    {
      "type": "textarea",
      "key": "Goods_Description",
      "label": "Detailed Description of Goods",
      "validate": { "required": true }
    },
    {
      "type": "number",
      "key": "Customs_Value",
      "label": "Customs Value",
      "validate": { "required": true }
    },
    {
      "type": "select",
      "key": "Currency",
      "label": "Currency",
      "values": [
        { "label": "USD - US Dollar", "value": "USD" },
        { "label": "EUR - Euro", "value": "EUR" },
        { "label": "CNY - Chinese Yuan", "value": "CNY" }
      ]
    },
    {
      "type": "textfield",
      "key": "Country_Of_Origin",
      "label": "Country of Origin (ISO)",
      "validate": { "required": true, "pattern": "^[A-Z]{2}$" }
    },
    {
      "type": "checkbox",
      "key": "Dangerous_Goods",
      "label": "Contains Dangerous Goods (DG)"
    }
  ],
  "type": "default",
  "id": "Form_CustomsDeclaration"
};
