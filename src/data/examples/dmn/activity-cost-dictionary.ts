export const activityCostDictionaryDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="Definitions_TaskCosts" name="Activity-Based Costing" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_ActivityCost" name="Activity Cost Dictionary">
    <decisionTable id="DecisionTable_ActivityCost" hitPolicy="UNIQUE">
      <input id="Input_TaskName" label="Task / Activity Name">
        <inputExpression id="LiteralExpression_TaskName" typeRef="string">
          <text>taskName</text>
        </inputExpression>
      </input>
      <output id="Output_Cost" label="Cost ($)" name="cost" typeRef="integer" />
      <rule id="Rule_1">
        <inputEntry id="In1"><text>"Export Packaging"</text></inputEntry>
        <outputEntry id="Out1"><text>150</text></outputEntry>
      </rule>
      <rule id="Rule_2">
        <inputEntry id="In2"><text>"Loading at Origin"</text></inputEntry>
        <outputEntry id="Out2"><text>200</text></outputEntry>
      </rule>
      <rule id="Rule_3">
        <inputEntry id="In3"><text>"Export Customs"</text></inputEntry>
        <outputEntry id="Out3"><text>350</text></outputEntry>
      </rule>
      <rule id="Rule_4">
        <inputEntry id="In4"><text>"Origin Inland Freight"</text></inputEntry>
        <outputEntry id="Out4"><text>400</text></outputEntry>
      </rule>
      <rule id="Rule_5">
        <inputEntry id="In5"><text>"Origin Terminal Handling"</text></inputEntry>
        <outputEntry id="Out5"><text>300</text></outputEntry>
      </rule>
      <rule id="Rule_6">
        <inputEntry id="In6"><text>"Loading on Vessel"</text></inputEntry>
        <outputEntry id="Out6"><text>250</text></outputEntry>
      </rule>
      <rule id="Rule_7">
        <inputEntry id="In7"><text>"Main Carriage"</text></inputEntry>
        <outputEntry id="Out7"><text>2500</text></outputEntry>
      </rule>
      <rule id="Rule_8">
        <inputEntry id="In8"><text>"Destination Terminal Handling"</text></inputEntry>
        <outputEntry id="Out8"><text>300</text></outputEntry>
      </rule>
      <rule id="Rule_9">
        <inputEntry id="In9"><text>"Import Customs"</text></inputEntry>
        <outputEntry id="Out9"><text>350</text></outputEntry>
      </rule>
      <rule id="Rule_10">
        <inputEntry id="In10"><text>"Delivery to Destination"</text></inputEntry>
        <outputEntry id="Out10"><text>450</text></outputEntry>
      </rule>
      <rule id="Rule_11">
        <inputEntry id="In11"><text>"Unloading"</text></inputEntry>
        <outputEntry id="Out11"><text>150</text></outputEntry>
      </rule>
      <rule id="Rule_12">
        <inputEntry id="In12"><text>"Cargo Insurance"</text></inputEntry>
        <outputEntry id="Out12"><text>600</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>`;
