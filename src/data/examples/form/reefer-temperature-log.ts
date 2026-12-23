export const reeferTemperatureLogForm = {
  "schemaVersion": 8,
  "exporter": {
    "name": "form-js",
    "version": "1.4.0"
  },
  "components": [
    {
      "type": "text",
      "id": "Field_Reefer_Header",
      "text": "# Cold Chain Reefer Pre-Trip & Temperature Control Log"
    },
    {
      "type": "textfield",
      "id": "Field_ContainerNumber",
      "key": "containerNumber",
      "label": "Reefer Container Number (e.g., MAEU1234567)",
      "validate": { "required": true }
    },
    {
      "type": "select",
      "id": "Field_CommodityType",
      "key": "commodityType",
      "label": "Perishable Commodity Category",
      "values": [
        { "label": "Pharmaceutical / Vaccines (+2°C to +8°C)", "value": "pharma_cool" },
        { "label": "Deep Frozen Plasma / Biotech (-20°C to -80°C)", "value": "biotech_frozen" },
        { "label": "Fresh Fruit & Vegetables (+0.5°C to +4°C)", "value": "fresh_produce" },
        { "label": "Frozen Meat & Seafood (-18°C to -25°C)", "value": "frozen_meat" },
        { "label": "Confectionery / Chocolate (+14°C to +18°C)", "value": "chilled_candy" }
      ],
      "validate": { "required": true }
    },
    {
      "type": "number",
      "id": "Field_SetPointTemp",
      "key": "setPointTemperature",
      "label": "Required Set-Point Temperature (°C)",
      "validate": { "required": true }
    },
    {
      "type": "number",
      "id": "Field_Ventilation",
      "key": "ventilationCfm",
      "label": "Ventilation Air Exchange Setting (CFM / m³/h)"
    },
    {
      "type": "number",
      "id": "Field_Humidity",
      "key": "humidityPercent",
      "label": "Relative Humidity Control (%)"
    },
    {
      "type": "textfield",
      "id": "Field_LoggerSerial",
      "key": "dataLoggerSerialNo",
      "label": "IoT Digital Temperature Logger Serial Number",
      "validate": { "required": true }
    },
    {
      "type": "datetime",
      "id": "Field_PTIDate",
      "key": "ptiCompletionDate",
      "label": "Pre-Trip Inspection (PTI) Verification Timestamp",
      "validate": { "required": true }
    },
    {
      "type": "checkbox",
      "id": "Field_PreCoolingPassed",
      "key": "preCoolingVerified",
      "label": "Cargo and container pre-cooled to target set point prior to loading"
    }
  ],
  "type": "default",
  "id": "Form_Reefer_Inspection"
};
