export const freightQuoteForm = JSON.stringify({
  "components": [
    {
      "text": "# Freight Quote Request",
      "type": "text",
      "id": "Field_Title"
    },
    {
      "label": "Customer Name",
      "type": "textfield",
      "layout": { "row": "Row_1", "columns": 6 },
      "id": "Field_CustomerName",
      "key": "customerName",
      "validate": { "required": true }
    },
    {
      "label": "Route Type",
      "type": "select",
      "layout": { "row": "Row_1", "columns": 6 },
      "id": "Field_RouteType",
      "key": "routeType",
      "values": [
        { "label": "Domestic", "value": "Domestic" },
        { "label": "International", "value": "International" }
      ],
      "validate": { "required": true }
    },
    {
      "label": "Total Weight & Unit",
      "type": "weightWithUnit",
      "layout": { "row": "Row_2", "columns": 6 },
      "id": "Field_Weight",
      "key": "totalWeight",
      "defaultUnit": "KG",
      "unitOptions": [
        { "label": "KG", "value": "KG" },
        { "label": "LBS", "value": "LBS" },
        { "label": "MT", "value": "MT" }
      ],
      "validate": { "required": true, "min": 1 }
    },
    {
      "label": "Cargo Description",
      "type": "textarea",
      "layout": { "row": "Row_3", "columns": 12 },
      "id": "Field_Description",
      "key": "description"
    },
    {
      "action": "submit",
      "label": "Request Quote",
      "type": "button",
      "layout": { "row": "Row_4", "columns": 12 },
      "id": "Field_SubmitBtn",
      "key": "submitBtn"
    }
  ],
  "type": "default",
  "id": "Form_FreightQuote",
  "executionPlatform": "Camunda Cloud",
  "executionPlatformVersion": "8.2.0",
  "exporter": {
    "name": "Camunda Modeler",
    "version": "5.10.0"
  },
  "schemaVersion": 10
}, null, 2);
